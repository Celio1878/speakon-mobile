import * as SecureStore from "expo-secure-store";
import { DEFAULT_LOOPBACK_SERVER_URL } from "@/lib/serverUrl";

const KEY_SERVER_URL = "speakon.server_url";
const KEY_DEVICE_ID = "speakon.device_id";
const KEY_DEVICE_HEADER = "speakon.device_header";
const KEY_ACCESS_TOKEN = "speakon.access_token";
const KEY_REFRESH_TOKEN = "speakon.refresh_token";
const KEY_NATIVE_LANG = "speakon.native_lang";

export interface StoredCredentials {
  serverUrl: string;
  deviceId: string | null;
  deviceHeader: string | null;
  accessToken: string | null;
  refreshToken: string | null;
  nativeLang: "en" | "pt" | null;
}

export async function loadStoredCredentials(): Promise<StoredCredentials> {
  const [serverUrl, deviceId, deviceHeader, accessToken, refreshToken, nativeLang] =
    await Promise.all([
      SecureStore.getItemAsync(KEY_SERVER_URL),
      SecureStore.getItemAsync(KEY_DEVICE_ID),
      SecureStore.getItemAsync(KEY_DEVICE_HEADER),
      SecureStore.getItemAsync(KEY_ACCESS_TOKEN),
      SecureStore.getItemAsync(KEY_REFRESH_TOKEN),
      SecureStore.getItemAsync(KEY_NATIVE_LANG),
    ]);

  return {
    serverUrl:
      serverUrl ||
      process.env.EXPO_PUBLIC_DEFAULT_SERVER_URL?.trim() ||
      DEFAULT_LOOPBACK_SERVER_URL,
    deviceId: deviceId ?? null,
    deviceHeader: deviceHeader ?? null,
    accessToken: accessToken ?? null,
    refreshToken: refreshToken ?? null,
    nativeLang: nativeLang === "pt" || nativeLang === "en" ? nativeLang : null,
  };
}

export async function savePairingCredentials(params: {
  serverUrl: string;
  deviceId: string | null;
  deviceHeader: string | null;
}): Promise<void> {
  await SecureStore.setItemAsync(KEY_SERVER_URL, params.serverUrl);
  if (params.deviceId) {
    await SecureStore.setItemAsync(KEY_DEVICE_ID, params.deviceId);
  } else {
    await SecureStore.deleteItemAsync(KEY_DEVICE_ID);
  }
  if (params.deviceHeader) {
    await SecureStore.setItemAsync(KEY_DEVICE_HEADER, params.deviceHeader);
  } else {
    await SecureStore.deleteItemAsync(KEY_DEVICE_HEADER);
  }
}

export async function saveAuthTokens(accessToken: string, refreshToken: string): Promise<void> {
  await Promise.all([
    SecureStore.setItemAsync(KEY_ACCESS_TOKEN, accessToken),
    SecureStore.setItemAsync(KEY_REFRESH_TOKEN, refreshToken),
  ]);
}

export async function saveAppLanguage(lang: "en" | "pt"): Promise<void> {
  await SecureStore.setItemAsync(KEY_NATIVE_LANG, lang);
}

export async function clearAuthTokens(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(KEY_ACCESS_TOKEN),
    SecureStore.deleteItemAsync(KEY_REFRESH_TOKEN),
  ]);
}

export async function clearAllStoredCredentials(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(KEY_SERVER_URL),
    SecureStore.deleteItemAsync(KEY_DEVICE_ID),
    SecureStore.deleteItemAsync(KEY_DEVICE_HEADER),
    SecureStore.deleteItemAsync(KEY_ACCESS_TOKEN),
    SecureStore.deleteItemAsync(KEY_REFRESH_TOKEN),
  ]);
}
