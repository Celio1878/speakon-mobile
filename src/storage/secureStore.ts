import * as SecureStore from "expo-secure-store";

const KEY_APP_LANG = "speakon.app_language";

export async function loadAppLanguage(): Promise<"en" | "pt" | null> {
  try {
    const val = await SecureStore.getItemAsync(KEY_APP_LANG);
    return val === "pt" || val === "en" ? val : null;
  } catch {
    return null;
  }
}

export async function saveAppLanguage(lang: "en" | "pt"): Promise<void> {
  await SecureStore.setItemAsync(KEY_APP_LANG, lang);
}
