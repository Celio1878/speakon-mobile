import type { AndroidConfig, ConfigPlugin, InfoPlist } from "@expo/config-plugins";

export declare function applyAndroidLocalNetwork(
  manifest: AndroidConfig.Manifest.AndroidManifest,
): AndroidConfig.Manifest.AndroidManifest;

export declare function applyIosLocalNetwork(infoPlist: InfoPlist): InfoPlist;

export declare const withLocalNetwork: ConfigPlugin;

export default withLocalNetwork;
