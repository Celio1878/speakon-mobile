import type { ConfigContext, ExpoConfig } from "@expo/config";
import { AndroidConfig, type ConfigPlugin, withGradleProperties } from "@expo/config-plugins";
import { version } from "./package.json";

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
          "SpeakOn uses the microphone for on-device Push-to-Talk and Hands-Free spoken language practice.",
      },
    ],
    "@siteed/audio-studio",
    "llama.rn",
    [
      "expo-build-properties",
      {
        android: {
          buildArchs: ["arm64-v8a", "x86_64"],
          ndkVersion: "27.1.12297006",
        },
      },
    ],
  ];

  return withCustomGradleJvmArgs({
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
    },
    android: {
      package: "com.aldeon.speakon",
    },
    plugins,
    experiments: {
      typedRoutes: true,
    },
  });
};
