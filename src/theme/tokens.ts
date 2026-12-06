export type ThemePreference = "system" | "light" | "dark";
export type ResolvedThemeMode = "light" | "dark";

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const RADII = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
  full: 999,
} as const;

export const TYPOGRAPHY = {
  display: { fontSize: 28, lineHeight: 34, fontWeight: "800" as const, letterSpacing: -0.6 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: "800" as const, letterSpacing: -0.4 },
  section: { fontSize: 16, lineHeight: 22, fontWeight: "700" as const, letterSpacing: -0.2 },
  body: { fontSize: 15, lineHeight: 22, fontWeight: "400" as const, letterSpacing: 0 },
  bodyMedium: { fontSize: 14, lineHeight: 20, fontWeight: "600" as const, letterSpacing: 0 },
  caption: { fontSize: 12, lineHeight: 17, fontWeight: "500" as const, letterSpacing: 0 },
  micro: { fontSize: 11, lineHeight: 14, fontWeight: "700" as const, letterSpacing: 0.4 },
  hanziHero: { fontSize: 48, lineHeight: 56, fontWeight: "700" as const, letterSpacing: 0 },
  hanziLarge: { fontSize: 32, lineHeight: 38, fontWeight: "700" as const, letterSpacing: 0 },
  hanziBody: { fontSize: 18, lineHeight: 27, fontWeight: "500" as const, letterSpacing: 0 },
  mono: { fontSize: 12, lineHeight: 17, fontWeight: "500" as const, fontFamily: "monospace" },
} as const;

export const TABULAR_NUMS = {
  fontVariant: ["tabular-nums" as const],
};

export interface ThemeToneColors {
  1: string;
  2: string;
  3: string;
  4: string;
  0: string;
}

export interface ThemeCanvasColors {
  bg: string;
  border: string;
  grid: string;
  guide: string;
  ghost: string;
  nextHint: string;
  animate: string;
  completed: string;
  freehand: string;
  active: string;
}

export interface ThemeColors {
  bgCanvas: string;
  bgSurface: string;
  bgSurfaceElevated: string;
  bgSurfaceSubtle: string;
  bgSurfaceHover: string;
  borderSubtle: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textOnAccent: string;
  accentPrimary: string;
  accentPrimaryPressed: string;
  accentSoft: string;
  accentBorder: string;
  accentText: string;
  warmAccent: string;
  warmSoft: string;
  warmBorder: string;
  warmText: string;
  success: string;
  successSoft: string;
  successBorder: string;
  successText: string;
  warning: string;
  warningSoft: string;
  warningBorder: string;
  warningText: string;
  danger: string;
  dangerSoft: string;
  dangerBorder: string;
  dangerText: string;
  info: string;
  infoSoft: string;
  infoBorder: string;
  infoText: string;
  userBubbleBg: string;
  userBubbleBorder: string;
  userBubbleText: string;
  userBubbleMeta: string;
  tutorBubbleBg: string;
  tutorBubbleBorder: string;
  tones: ThemeToneColors;
  canvas: ThemeCanvasColors;
  shadowColor: string;
  shadowOpacity: number;
  shadowRadius: number;
  elevation: number;
}

export interface AppTheme {
  mode: ResolvedThemeMode;
  colors: ThemeColors;
  spacing: typeof SPACING;
  radii: typeof RADII;
  typography: typeof TYPOGRAPHY;
}

export const LIGHT_THEME: AppTheme = {
  mode: "light",
  spacing: SPACING,
  radii: RADII,
  typography: TYPOGRAPHY,
  colors: {
    bgCanvas: "#F6F4EF",
    bgSurface: "#FFFFFF",
    bgSurfaceElevated: "#FDFCFA",
    bgSurfaceSubtle: "#EFECE5",
    bgSurfaceHover: "#E6E1D7",
    borderSubtle: "#E5E0D5",
    borderStrong: "#D1C9BC",
    textPrimary: "#181A17",
    textSecondary: "#575B54",
    textMuted: "#787C73",
    textOnAccent: "#FFFFFF",
    accentPrimary: "#0E7C66",
    accentPrimaryPressed: "#0B6452",
    accentSoft: "#E4F3EE",
    accentBorder: "#8ED0BE",
    accentText: "#0A5E4D",
    warmAccent: "#C26D2D",
    warmSoft: "#FBF0E6",
    warmBorder: "#E8BA94",
    warmText: "#9A4D18",
    success: "#15803D",
    successSoft: "#E7F6EC",
    successBorder: "#86EFAC",
    successText: "#166534",
    warning: "#B45309",
    warningSoft: "#FEF3C7",
    warningBorder: "#F59E0B",
    warningText: "#92400E",
    danger: "#BE123C",
    dangerSoft: "#FFE4E8",
    dangerBorder: "#FDA4AF",
    dangerText: "#9F1239",
    info: "#0369A1",
    infoSoft: "#E0F2FE",
    infoBorder: "#7DD3FC",
    infoText: "#075985",
    userBubbleBg: "#0E7C66",
    userBubbleBorder: "#0B6452",
    userBubbleText: "#FFFFFF",
    userBubbleMeta: "#CCF0E6",
    tutorBubbleBg: "#FFFFFF",
    tutorBubbleBorder: "#E5E0D5",
    tones: {
      1: "#C81E45",
      2: "#B45309",
      3: "#0E7C66",
      4: "#0369A1",
      0: "#6B7067",
    },
    canvas: {
      bg: "#FAF7F0",
      border: "#D6CEBF",
      grid: "#E2D9C8",
      guide: "rgba(24,26,23,0.22)",
      ghost: "rgba(24,26,23,0.11)",
      nextHint: "rgba(14,124,102,0.58)",
      animate: "rgba(194,109,45,0.90)",
      completed: "#0E7C66",
      freehand: "#1C1F1B",
      active: "#C26D2D",
    },
    shadowColor: "#181A17",
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 2,
  },
};

export const DARK_THEME: AppTheme = {
  mode: "dark",
  spacing: SPACING,
  radii: RADII,
  typography: TYPOGRAPHY,
  colors: {
    bgCanvas: "#111311",
    bgSurface: "#1A1D1A",
    bgSurfaceElevated: "#212521",
    bgSurfaceSubtle: "#151815",
    bgSurfaceHover: "#272C27",
    borderSubtle: "#2A2F2A",
    borderStrong: "#3B423B",
    textPrimary: "#F4F2EC",
    textSecondary: "#B2B5AC",
    textMuted: "#84887F",
    textOnAccent: "#FFFFFF",
    accentPrimary: "#13876E",
    accentPrimaryPressed: "#0F6F5A",
    accentSoft: "#132B25",
    accentBorder: "#2BB896",
    accentText: "#4CD4B0",
    warmAccent: "#E08E4B",
    warmSoft: "#2B1E14",
    warmBorder: "#7A4721",
    warmText: "#F4B07A",
    success: "#22C55E",
    successSoft: "#11281B",
    successBorder: "#1F6E43",
    successText: "#6EE7B7",
    warning: "#F59E0B",
    warningSoft: "#2A1F0D",
    warningBorder: "#854D0E",
    warningText: "#FCD34D",
    danger: "#E11D48",
    dangerSoft: "#2E1319",
    dangerBorder: "#881337",
    dangerText: "#FDA4AF",
    info: "#38BDF8",
    infoSoft: "#112533",
    infoBorder: "#0369A1",
    infoText: "#7DD3FC",
    userBubbleBg: "#16362E",
    userBubbleBorder: "#286B5A",
    userBubbleText: "#F4F2EC",
    userBubbleMeta: "#7BE0C3",
    tutorBubbleBg: "#1A1D1A",
    tutorBubbleBorder: "#2A2F2A",
    tones: {
      1: "#FB7185",
      2: "#FBBF24",
      3: "#4CD4B0",
      4: "#60A5FA",
      0: "#A8ACA2",
    },
    canvas: {
      bg: "#141714",
      border: "#343B34",
      grid: "#262C26",
      guide: "rgba(244,242,236,0.28)",
      ghost: "rgba(244,242,236,0.14)",
      nextHint: "rgba(76,212,176,0.65)",
      animate: "rgba(244,176,122,0.92)",
      completed: "#4CD4B0",
      freehand: "#F4F2EC",
      active: "#E08E4B",
    },
    shadowColor: "#000000",
    shadowOpacity: 0.24,
    shadowRadius: 10,
    elevation: 2,
  },
};

export function resolveTheme(
  preference: ThemePreference,
  systemScheme: "light" | "dark" | null | undefined,
): AppTheme {
  const mode: ResolvedThemeMode =
    preference === "system" ? (systemScheme === "light" ? "light" : "dark") : preference;
  return mode === "light" ? LIGHT_THEME : DARK_THEME;
}

export function getCardShadowStyle(theme: AppTheme) {
  return {
    shadowColor: theme.colors.shadowColor,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: theme.colors.shadowOpacity,
    shadowRadius: theme.colors.shadowRadius,
    elevation: theme.mode === "light" ? theme.colors.elevation : 0,
  };
}
