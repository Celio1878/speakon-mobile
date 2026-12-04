import { describe, expect, it } from "bun:test";
import type { AndroidConfig } from "@expo/config-plugins";
import { applyAndroidLocalNetwork, applyIosLocalNetwork } from "../../plugins/withLocalNetwork";

describe("withLocalNetwork Expo Config Plugin", () => {
  it("enables Android usesCleartextTraffic and local audio/camera permissions cleanly", () => {
    const mockManifest = {
      manifest: {
        application: [{ $: { "android:name": ".MainApplication" } }],
        "uses-permission": [{ $: { "android:name": "android.permission.INTERNET" } }],
      },
    } as unknown as AndroidConfig.Manifest.AndroidManifest;

    const result = applyAndroidLocalNetwork(mockManifest);
    const app = result.manifest.application?.[0];
    expect(app?.$["android:usesCleartextTraffic"]).toBe("true");
    const permNames = (result.manifest["uses-permission"] ?? []).map(
      (p) => p.$?.["android:name"],
    );
    expect(permNames).toContain("android.permission.RECORD_AUDIO");
    expect(permNames).toContain("android.permission.CAMERA");
    expect(permNames).toContain("android.permission.MODIFY_AUDIO_SETTINGS");
  });

  it("enables iOS NSAllowsLocalNetworking and required privacy descriptions", () => {
    const plist = applyIosLocalNetwork({});
    expect(plist.NSAppTransportSecurity).toEqual({ NSAllowsLocalNetworking: true });
    expect(typeof plist.NSLocalNetworkUsageDescription).toBe("string");
    expect(typeof plist.NSMicrophoneUsageDescription).toBe("string");
    expect(typeof plist.NSCameraUsageDescription).toBe("string");
    expect(plist.ITSAppUsesNonExemptEncryption).toBe(false);
    expect(plist.NSBonjourServices).toContain("_http._tcp");
  });
});
