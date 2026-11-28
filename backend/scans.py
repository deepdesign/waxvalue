"""
Runs price scans on their own thread and lets any number of screens follow them.

A scan used to advance only while the browser that started it was reading it, and a
screen that came back part-way through was told nothing until the end.
"""

import asyncio
import json
import logging
import threading
import time
from typing import Any, AsyncIterator, Callable, Dict, Iterable, Optional

logger = logging.getLogger(__name__)

# A scan that has reported nothing for this long is treated as stuck and may be replaced
STALE_AFTER_SECONDS = 1800


class Scan:
    """How far one scan has got."""

    def __init__(self) -> None:
        self.total = 0
        self.current = 0
        self.result: Optional[Dict[str, Any]] = None
        self.error: Optional[str] = None
        self.done = False
        self.updated = time.time()

    @property
    def running(self) -> bool:
        return not self.done and time.time() - self.updated < STALE_AFTER_SECONDS

    def record(self, event: str) -> None:
        """Take in one "data: {...}" message from the scan."""
        data = json.loads(event[len("data: "):])
        self.updated = time.time()
        if data.get("error"):
            self.error = data["error"]
        elif data.get("type") == "complete":
            self.result = data
        else:
            self.total = data.get("total", self.total)
            self.current = data.get("current", self.current)


_scans: Dict[str, Scan] = {}
_start_lock = threading.Lock()


def running_scan(session_id: str) -> Optional[Scan]:
    scan = _scans.get(session_id)
    return scan if scan and scan.running else None


def _run(events: Iterable[str], scan: Scan) -> None:
    try:
        for event in events:
            scan.record(event)
    except Exception as error:
        logger.error("Scan stopped unexpectedly: %s", error, exc_info=True)
        scan.error = str(error)
    finally:
        scan.done = True


def start_or_join(session_id: str, make_events: Callable[[], Iterable[str]]) -> Scan:
    """Return the session's running scan, starting one if there is none."""
    with _start_lock:
        scan = running_scan(session_id)
        if scan is None:
            scan = _scans[session_id] = Scan()
            threading.Thread(target=_run, args=(make_events(), scan), daemon=True).start()
    return scan


def _message(data: Dict[str, Any]) -> str:
    return f"data: {json.dumps(data)}\n\n"


async def follow(scan: Scan, interval: float = 1.0) -> AsyncIterator[str]:
    """
    Report a scan's progress until it ends. A message goes out every interval, even
    while Discogs makes the scan wait, so the connection is not dropped as idle.
    """
    sent_total = False
    while True:
        done = scan.done
        if scan.total:
            if not sent_total:
                yield _message({"type": "total", "total": scan.total})
                sent_total = True
            yield _message({"type": "progress", "current": scan.current, "total": scan.total})
        else:
            yield _message({"type": "status", "message": "Fetching inventory details..."})
        if done:
            break
        await asyncio.sleep(interval)

    if scan.result is not None:
        yield _message(scan.result)
    else:
        yield _message({"type": "error", "error": scan.error or "The scan stopped early"})
