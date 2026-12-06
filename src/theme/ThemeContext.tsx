import * as SystemUI from "expo-system-ui";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useColorScheme } from "react-native";
import { loadThemePreference, saveThemePreference } from "@/storage/secureStore";
import {
  type AppTheme,
  type ResolvedThemeMode,
  type ThemePreference,
  resolveTheme,
} from "@/theme/tokens";

interface ThemeContextValue {
  theme: AppTheme;
  preference: ThemePreference;
  resolvedMode: ResolvedThemeMode;
  isDark: boolean;
  setPreference: (pref: ThemePreference) => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>("system");

  useEffect(() => {
    let mounted = true;
    void loadThemePreference().then((saved) => {
      if (mounted && saved) {
        setPreferenceState(saved);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const theme = useMemo(
    () => resolveTheme(preference, systemScheme),
    [preference, systemScheme],
  );

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(theme.colors.bgCanvas).catch(() => undefined);
  }, [theme.colors.bgCanvas]);

  const setPreference = useCallback(async (pref: ThemePreference) => {
    setPreferenceState(pref);
    await saveThemePreference(pref).catch(() => undefined);
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      preference,
      resolvedMode: theme.mode,
      isDark: theme.mode === "dark",
      setPreference,
    }),
    [preference, setPreference, theme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}

export function useThemedStyles<T>(factory: (theme: AppTheme) => T): T {
  const { theme } = useTheme();
  return useMemo(() => factory(theme), [factory, theme]);
}
