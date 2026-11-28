/**
 * API Configuration
 * 
 * Centralized configuration for API endpoints.
 * Uses environment variables for production deployment.
 */

// Get backend API URL from environment or default to remote server
export const getBackendUrl = () => {
  // BACKEND_URL is read on the server; NEXT_PUBLIC_BACKEND_URL is also available in the browser.
  return (
    process.env.BACKEND_URL ||
    process.env.NEXT_PUBLIC_BACKEND_URL ||
    'https://api.jamescutts.me'
  )
}

// Build full backend API URL
export const buildBackendUrl = (path: string) => {
  const baseUrl = getBackendUrl()
  // Remove leading slash if present to avoid double slashes
  const cleanPath = path.startsWith('/') ? path.slice(1) : path
  return `${baseUrl}/${cleanPath}`
}

