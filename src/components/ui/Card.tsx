import type { ReactNode } from "react";
import { Pressable, type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import { useTheme } from "@/theme/ThemeContext";
import { RADII, SPACING, getCardShadowStyle } from "@/theme/tokens";

export type CardVariant = "default" | "subtle" | "accent" | "warm" | "danger";

interface CardProps {
  children: ReactNode;
  variant?: CardVariant;
  padded?: boolean;
  elevated?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}

export function Card({
  children,
  variant = "default",
  padded = true,
  elevated = true,
  onPress,
  style,
}: CardProps) {
  const { theme } = useTheme();
  const c = theme.colors;

  const palette = {
    default: { bg: c.bgSurface, border: c.borderSubtle },
    subtle: { bg: c.bgSurfaceSubtle, border: c.borderSubtle },
    accent: { bg: c.accentSoft, border: c.accentBorder },
    warm: { bg: c.warmSoft, border: c.warmBorder },
    danger: { bg: c.dangerSoft, border: c.dangerBorder },
  }[variant];

  const cardStyle: StyleProp<ViewStyle> = [
    styles.base,
    {
      backgroundColor: palette.bg,
      borderColor: palette.border,
      padding: padded ? SPACING.lg : 0,
    },
    elevated && variant === "default" ? getCardShadowStyle(theme) : null,
    style,
  ];

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [cardStyle, pressed && { opacity: 0.92 }]}
      >
        {children}
      </Pressable>
    );
  }

  return <View style={cardStyle}>{children}</View>;
}

const styles = StyleSheet.create({
  base: {
    borderWidth: 1,
    borderRadius: RADII.lg,
    gap: SPACING.sm + 2,
  },
});
