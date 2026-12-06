import { StyleSheet } from "react-native";
import { useThemedStyles } from "@/theme/ThemeContext";
import { type AppTheme, RADII, SPACING, TYPOGRAPHY, getCardShadowStyle } from "@/theme/tokens";

export function createStudioStyles(theme: AppTheme) {
  const c = theme.colors;
  const shadow = getCardShadowStyle(theme);

  return StyleSheet.create({
    section: { gap: SPACING.md + 2 },
    card: {
      backgroundColor: c.bgSurface,
      borderColor: c.borderSubtle,
      borderWidth: 1,
      borderRadius: RADII.lg,
      padding: SPACING.lg,
      gap: SPACING.sm + 2,
      ...shadow,
    },
    insetBox: {
      backgroundColor: c.bgSurfaceSubtle,
      borderColor: c.borderSubtle,
      borderWidth: 1,
      borderRadius: RADII.md,
      padding: SPACING.md,
      gap: SPACING.xs + 2,
    },
    dividerTop: {
      paddingTop: SPACING.sm + 2,
      borderTopWidth: 1,
      borderTopColor: c.borderSubtle,
      gap: SPACING.xs + 2,
    },
    cardTitle: {
      ...TYPOGRAPHY.section,
      color: c.textPrimary,
    },
    cardSub: {
      ...TYPOGRAPHY.caption,
      color: c.textSecondary,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: SPACING.sm,
      flexWrap: "wrap",
    },
    rowBetween: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: SPACING.sm,
    },
    badge: {
      backgroundColor: c.accentSoft,
      borderColor: c.accentBorder,
      borderWidth: 1,
      borderRadius: RADII.full,
      paddingHorizontal: 9,
      paddingVertical: 3,
    },
    badgeText: {
      color: c.accentText,
      fontSize: 11,
      fontWeight: "700",
    },
    chip: {
      paddingHorizontal: 11,
      paddingVertical: 7,
      borderRadius: RADII.md,
      backgroundColor: c.bgSurfaceSubtle,
      borderColor: c.borderStrong,
      borderWidth: 1,
    },
    chipActive: {
      borderColor: c.accentBorder,
      backgroundColor: c.accentSoft,
    },
    chipText: {
      color: c.textPrimary,
      fontSize: 12,
      fontWeight: "600",
    },
    chipTextActive: {
      color: c.accentText,
      fontSize: 12,
      fontWeight: "700",
    },
    primaryBtn: {
      backgroundColor: c.accentPrimary,
      borderRadius: RADII.md,
      paddingHorizontal: 14,
      paddingVertical: 10,
      alignItems: "center",
      justifyContent: "center",
      flexDirection: "row",
      gap: 6,
    },
    secondaryBtn: {
      backgroundColor: c.bgSurfaceSubtle,
      borderColor: c.borderStrong,
      borderWidth: 1,
      borderRadius: RADII.md,
      paddingHorizontal: 12,
      paddingVertical: 8,
      alignItems: "center",
      justifyContent: "center",
      flexDirection: "row",
      gap: 6,
    },
    btnText: {
      color: c.textOnAccent,
      fontSize: 12,
      fontWeight: "700",
    },
    input: {
      backgroundColor: c.bgSurfaceSubtle,
      borderColor: c.borderStrong,
      borderWidth: 1,
      borderRadius: RADII.md,
      color: c.textPrimary,
      paddingHorizontal: 12,
      paddingVertical: 9,
      fontSize: 14,
    },
    hanziBig: {
      ...TYPOGRAPHY.hanziLarge,
      color: c.textPrimary,
    },
    hanziHero: {
      ...TYPOGRAPHY.hanziHero,
      color: c.textPrimary,
    },
    hanziBody: {
      ...TYPOGRAPHY.hanziBody,
      color: c.textPrimary,
    },
    muted: {
      ...TYPOGRAPHY.caption,
      color: c.textSecondary,
    },
    accentText: {
      color: c.accentText,
      fontSize: 12,
      fontWeight: "700",
    },
    warnText: {
      color: c.warmText,
      fontSize: 12,
      fontWeight: "600",
    },
  });
}

export function useStudioStyles() {
  return useThemedStyles(createStudioStyles);
}
