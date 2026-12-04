const {
  AndroidConfig,
  withAndroidManifest,
  withInfoPlist,
} = require("@expo/config-plugins");

const REQUIRED_ANDROID_PERMISSIONS = [
  "android.permission.INTERNET",
  "android.permission.RECORD_AUDIO",
  "android.permission.CAMERA",
  "android.permission.MODIFY_AUDIO_SETTINGS",
];

/**
 * Enable Android cleartext LAN/loopback traffic and audio/camera permissions.
 * @param {import("@expo/config-plugins").AndroidConfig.Manifest.AndroidManifest} manifest
 */
function applyAndroidLocalNetwork(manifest) {
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  app.$["android:usesCleartextTraffic"] = "true";

  const existing = manifest.manifest["uses-permission"] ?? [];
  const names = new Set(
    existing.map((item) => item.$?.["android:name"]).filter(Boolean),
  );
  for (const permission of REQUIRED_ANDROID_PERMISSIONS) {
    if (!names.has(permission)) {
      existing.push({ $: { "android:name": permission } });
      names.add(permission);
    }
  }
  manifest.manifest["uses-permission"] = existing;
  return manifest;
}

/**
 * Enable iOS local networking and required privacy usage descriptions.
 * @param {import("@expo/config-plugins").InfoPlist} infoPlist
 */
function applyIosLocalNetwork(infoPlist) {
  const existingAts = infoPlist.NSAppTransportSecurity ?? {};
  const existingBonjour = Array.isArray(infoPlist.NSBonjourServices)
    ? infoPlist.NSBonjourServices
    : [];

  return {
    ...infoPlist,
    NSAppTransportSecurity: {
      ...existingAts,
      NSAllowsLocalNetworking: true,
    },
    NSLocalNetworkUsageDescription:
      "SpeakOn connects to your local desktop orchestrator on Wi-Fi to run private GPU speech recognition, Ollama tutoring, and voice synthesis.",
    NSMicrophoneUsageDescription:
      "SpeakOn uses the microphone for Push-to-Talk and Hands-Free spoken language practice.",
    NSCameraUsageDescription:
      "SpeakOn uses the camera to scan your desktop server QR pairing code.",
    ITSAppUsesNonExemptEncryption: false,
    NSBonjourServices: existingBonjour.includes("_http._tcp")
      ? existingBonjour
      : [...existingBonjour, "_http._tcp"],
  };
}

/**
 * Expo Config Plugin allowing local desktop HTTP communication on Android and iOS LAN/loopback.
 * @type {import("@expo/config-plugins").ConfigPlugin}
 */
const withLocalNetwork = (config) => {
  const withAndroid = withAndroidManifest(config, (cfg) => {
    cfg.modResults = applyAndroidLocalNetwork(cfg.modResults);
    return cfg;
  });

  return withInfoPlist(withAndroid, (cfg) => {
    cfg.modResults = applyIosLocalNetwork(cfg.modResults);
    return cfg;
  });
};

module.exports = withLocalNetwork;
module.exports.default = withLocalNetwork;
module.exports.withLocalNetwork = withLocalNetwork;
module.exports.applyAndroidLocalNetwork = applyAndroidLocalNetwork;
module.exports.applyIosLocalNetwork = applyIosLocalNetwork;
