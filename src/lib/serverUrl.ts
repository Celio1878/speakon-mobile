export const DEFAULT_LOOPBACK_SERVER_URL = "http://127.0.0.1:8000";

const PRIVATE_IPV4_RE =
  /^(127\.0\.0\.1|localhost|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})$/;

/**
 * Normalize and validate a SpeakOn desktop orchestrator base URL.
 * Allows loopback (USB adb reverse) and private LAN IPv4 addresses over HTTP,
 * or HTTPS endpoints.
 */
export function normalizeServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Invalid server URL");
  }

  if (parsed.protocol === "https:") {
    return parsed.origin;
  }
  if (parsed.protocol === "http:" && PRIVATE_IPV4_RE.test(parsed.hostname)) {
    return parsed.origin;
  }
  throw new Error("HTTP server URL must target loopback or a private LAN IPv4 address");
}
