import type { ConfigContext, ExpoConfig } from "@expo/config";
import { AndroidConfig, type ConfigPlugin, withGradleProperties } from "@expo/config-plugins";
import { version } from "./package.json";
import { withLocalNetwork } from "./plugins/withLocalNetwork";

const withCustomGradleJvmArgs: ConfigPlugin = (config) => {
  return withGradleProperties(config, (cfg) => {
    AndroidConfig.BuildProperties.updateAndroidBuildProperty(
      cfg.modResults,
      "org.gradle.jvmargs",
      "-Xmx4096m -XX:MaxMetaspaceSize=1024m -XX:+HeapDumpOnOutOfMemoryError",
      { removePropWhenValueIsNull: false },
    );
    AndroidConfig.BuildProperties.updateAndroidBuildProperty(
      cfg.modResults,
      "org.gradle.workers.max",
      "4",
      { removePropWhenValueIsNull: false },
    );
    return cfg;
  });
};

export default ({ config }: ConfigContext): ExpoConfig => {
  const plugins: NonNullable<ExpoConfig["plugins"]> = [
    "expo-router",
    "expo-sqlite",
    "expo-secure-store",
    [
      "expo-audio",
      {
        microphonePermission:
          "SpeakOn uses the microphone for Push-to-Talk and Hands-Free spoken language practice.",
      },
    ],
    [
      "expo-camera",
      {
        cameraPermission: "SpeakOn uses the camera to scan your desktop server QR pairing code.",
        microphonePermission: false,
      },
    ],
    "@siteed/audio-studio",
    "expo-apple-authentication",
    [
      "expo-build-properties",
      {
        android: {
          buildArchs: ["arm64-v8a", "x86_64"],
        },
      },
    ],
  ];

  const googleIosUrlScheme = process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME?.trim();
  if (googleIosUrlScheme) {
    plugins.push(["@react-native-google-signin/google-signin", { iosUrlScheme: googleIosUrlScheme }]);
  }

  return withCustomGradleJvmArgs(
    withLocalNetwork({
      ...config,
      name: "SpeakOn",
      slug: "speakon",
      version,
      orientation: "portrait",
      scheme: "speakon",
      userInterfaceStyle: "automatic",
      platforms: ["android", "ios"],
      ios: {
        bundleIdentifier: "com.aldeon.speakon",
        supportsTablet: true,
        usesAppleSignIn: process.env.EXPO_PUBLIC_APPLE_SIGNIN_ENABLED === "true",
      },
      android: {
        package: "com.aldeon.speakon",
      },
      plugins,
      experiments: {
        typedRoutes: true,
      },
    }),
  );
};
