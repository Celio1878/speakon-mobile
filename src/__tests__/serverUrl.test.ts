import { describe, expect, test } from "bun:test";
import {
  DEFAULT_LOOPBACK_SERVER_URL,
  buildVoiceWsUrl,
  normalizeServerUrl,
  parsePairingUri,
} from "../lib/serverUrl";

describe("normalizeServerUrl", () => {
  test("accepts loopback USB adb reverse URL", () => {
    expect(normalizeServerUrl(`${DEFAULT_LOOPBACK_SERVER_URL}/`)).toBe(
      "http://127.0.0.1:8000",
    );
  });

  test("accepts private RFC1918 LAN HTTP URLs", () => {
    expect(normalizeServerUrl("http://192.168.1.42:8000/")).toBe("http://192.168.1.42:8000");
    expect(normalizeServerUrl("http://10.0.0.15:8000")).toBe("http://10.0.0.15:8000");
    expect(normalizeServerUrl("http://172.16.5.9:8000")).toBe("http://172.16.5.9:8000");
  });

  test("rejects cleartext public hosts", () => {
    expect(() => normalizeServerUrl("http://example.com:8000")).toThrow();
    expect(() => normalizeServerUrl("not-a-url")).toThrow();
  });

  test("parsePairingUri extracts normalized LAN URL and pairing code", () => {
    expect(parsePairingUri("speakon://pair?u=http://192.168.1.42:8000/&c=abc12345")).toEqual({
      serverUrl: "http://192.168.1.42:8000",
      code: "abc12345",
    });
    expect(parsePairingUri("speakon://pair?u=http://evil.example/c=abc12345")).toBeNull();
    expect(parsePairingUri("https://example.com")).toBeNull();
  });

  test("buildVoiceWsUrl converts HTTP and HTTPS origins to WebSocket URLs", () => {
    expect(buildVoiceWsUrl("http://192.168.1.42:8000/", "sess-1")).toBe(
      "ws://192.168.1.42:8000/ws/sessions/sess-1/voice",
    );
    expect(buildVoiceWsUrl("https://desktop.local:8443", "sess-2")).toBe(
      "wss://desktop.local:8443/ws/sessions/sess-2/voice",
    );
  });
});
