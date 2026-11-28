#!/usr/bin/env bash
# Set up the Waxvalue API on a freshly installed Ubuntu 24.04 server.
# Run as root:  bash setup-backend.sh
# Safe to run again: it keeps an existing backend/.env and sign-in sessions.
set -euo pipefail

API_DOMAIN="${API_DOMAIN:-api.jamescutts.me}"
FRONTEND_URL="${FRONTEND_URL:-https://waxvalue.jamescutts.me}"
REPO_URL="https://github.com/deepdesign/waxvalue.git"
APP_DIR="/opt/waxvalue"
BACKEND="$APP_DIR/backend"
SERVICE_USER="waxvalue"

step() { printf '\n== %s\n' "$1"; }

[ "$(id -u)" -eq 0 ] || { echo "Please run this as root."; exit 1; }

step "Updating the server and installing software"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get upgrade -yq
apt-get install -yq git curl openssl python3-venv nginx certbot python3-certbot-nginx \
    ufw fail2ban unattended-upgrades

step "Turning on the firewall (remote sign-in and web traffic only)"
ufw allow OpenSSH
ufw allow 'Nginx Full'
ufw --force enable

step "Downloading Waxvalue"
if [ -d "$APP_DIR/.git" ]; then
    git -C "$APP_DIR" pull --ff-only
else
    git clone --depth 1 --branch master "$REPO_URL" "$APP_DIR"
fi

step "Installing the API's Python packages"
id "$SERVICE_USER" >/dev/null 2>&1 ||
    useradd --system --home-dir "$APP_DIR" --shell /usr/sbin/nologin "$SERVICE_USER"
[ -d "$BACKEND/venv" ] || python3 -m venv "$BACKEND/venv"
"$BACKEND/venv/bin/pip" install -q --upgrade pip
"$BACKEND/venv/bin/pip" install -q -r "$BACKEND/requirements.txt"

step "Saving settings"
if [ -f "$BACKEND/.env" ]; then
    echo "Keeping the existing $BACKEND/.env"
else
    echo "Enter the keys from your Discogs developer settings. The secret stays hidden."
    read -rp "Discogs consumer key: " DISCOGS_KEY
    read -rsp "Discogs consumer secret: " DISCOGS_SECRET
    echo
    [ -n "$DISCOGS_KEY" ] && [ -n "$DISCOGS_SECRET" ] || { echo "Both values are needed."; exit 1; }
    (
        umask 077
        cat > "$BACKEND/.env" <<EOF
DISCOGS_CONSUMER_KEY=$DISCOGS_KEY
DISCOGS_CONSUMER_SECRET=$DISCOGS_SECRET
FRONTEND_URL=$FRONTEND_URL
SESSION_SECRET=$(openssl rand -hex 32)
LOG_LEVEL=INFO
EOF
    )
fi
# The service can read its settings, and write only its two data files.
chown root:"$SERVICE_USER" "$BACKEND/.env"
chmod 640 "$BACKEND/.env"
[ -s "$BACKEND/sessions.json" ] || echo '{}' > "$BACKEND/sessions.json"
touch "$BACKEND/discogs_rate_limit.json"
chown "$SERVICE_USER":"$SERVICE_USER" "$BACKEND/sessions.json" "$BACKEND/discogs_rate_limit.json"
chmod 600 "$BACKEND/sessions.json" "$BACKEND/discogs_rate_limit.json"

step "Starting the API"
cat > /etc/systemd/system/waxvalue-api.service <<EOF
[Unit]
Description=Waxvalue API
After=network-online.target
Wants=network-online.target

[Service]
User=$SERVICE_USER
Group=$SERVICE_USER
WorkingDirectory=$BACKEND
# Listens on this computer only; nginx handles outside traffic.
# Access logs are off because web addresses contain session IDs.
ExecStart=$BACKEND/venv/bin/uvicorn main:app --host 127.0.0.1 --port 8000 --no-access-log
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict
ReadWritePaths=$BACKEND

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable waxvalue-api
systemctl restart waxvalue-api

cat > /etc/nginx/sites-available/waxvalue-api <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $API_DOMAIN;
    access_log off;

    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        # Long inventory scans stream their progress
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 600s;
    }
}
EOF
ln -sf /etc/nginx/sites-available/waxvalue-api /etc/nginx/sites-enabled/waxvalue-api
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

step "Checking the API"
for attempt in $(seq 1 20); do
    curl -fsS -o /dev/null http://127.0.0.1:8000/openapi.json && break
    [ "$attempt" -lt 20 ] || { journalctl -u waxvalue-api -n 30 --no-pager; exit 1; }
    sleep 1
done
echo "The API is running."

step "Secure connection (HTTPS)"
SERVER_IP="$(curl -4 -fsS https://api.ipify.org || true)"
DOMAIN_IP="$(getent ahostsv4 "$API_DOMAIN" | awk 'NR==1 {print $1}')"
if [ -n "$SERVER_IP" ] && [ "$SERVER_IP" = "$DOMAIN_IP" ]; then
    echo "Certbot will ask for your email and for you to accept its terms."
    certbot --nginx -d "$API_DOMAIN" --redirect
    echo "Done. Check https://$API_DOMAIN/openapi.json"
else
    echo "$API_DOMAIN points to '${DOMAIN_IP:-nothing}', not this server ('${SERVER_IP:-unknown}')."
    echo "Update its DNS record, wait a few minutes, then run this script again."
fi
