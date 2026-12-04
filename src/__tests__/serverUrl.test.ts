import { describe, expect, test } from "bun:test";
import { DEFAULT_LOOPBACK_SERVER_URL, normalizeServerUrl } from "../lib/serverUrl";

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
});
