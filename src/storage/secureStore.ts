import * as SecureStore from "expo-secure-store";
import type { ThemePreference } from "@/theme/tokens";

const KEY_APP_LANG = "speakon.app_language";
const KEY_THEME_PREF = "speakon.theme_mode";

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

export async function loadThemePreference(): Promise<ThemePreference | null> {
  try {
    const val = await SecureStore.getItemAsync(KEY_THEME_PREF);
    return val === "system" || val === "light" || val === "dark" ? val : null;
  } catch {
    return null;
  }
}

export async function saveThemePreference(pref: ThemePreference): Promise<void> {
  await SecureStore.setItemAsync(KEY_THEME_PREF, pref);
}
