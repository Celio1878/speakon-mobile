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

export interface ParsedPairingPayload {
  serverUrl: string;
  code: string;
}

/**
 * Parse a `speakon://pair?u=http://<lan-ip>:8000&c=<code>` QR payload safely.
 */
export function parsePairingUri(raw: string): ParsedPairingPayload | null {
  const trimmed = raw.trim();
  if (!trimmed.toLowerCase().startsWith("speakon://pair")) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    const urlParam = parsed.searchParams.get("u");
    const code = parsed.searchParams.get("c")?.trim() ?? "";
    if (!urlParam || code.length < 6) {
      return null;
    }
    return {
      serverUrl: normalizeServerUrl(urlParam),
      code,
    };
  } catch {
    return null;
  }
}

/**
 * Convert a validated SpeakOn HTTP(S) origin to the WebSocket voice endpoint URL.
 */
export function buildVoiceWsUrl(serverUrl: string, sessionId: string): string {
  const normalized = normalizeServerUrl(serverUrl);
  const wsOrigin = normalized.replace(/^http:/, "ws:").replace(/^https:/, "wss:");
  return `${wsOrigin}/ws/sessions/${encodeURIComponent(sessionId)}/voice`;
}
