import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { Pressable, type StyleProp, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { useTheme } from "@/theme/ThemeContext";
import { RADII, SPACING } from "@/theme/tokens";

export type BadgeTone = "neutral" | "accent" | "success" | "warning" | "danger" | "info";

interface BadgeProps {
  label: string;
  tone?: BadgeTone;
  dot?: boolean;
  icon?: ComponentProps<typeof Ionicons>["name"];
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}

export function Badge({
  label,
  tone = "neutral",
  dot = false,
  icon,
  onPress,
  style,
}: BadgeProps) {
  const { theme } = useTheme();
  const c = theme.colors;

  const palette = {
    neutral: { bg: c.bgSurfaceSubtle, border: c.borderSubtle, text: c.textSecondary, dot: c.textMuted },
    accent: { bg: c.accentSoft, border: c.accentBorder, text: c.accentText, dot: c.accentPrimary },
    success: { bg: c.successSoft, border: c.successBorder, text: c.successText, dot: c.success },
    warning: { bg: c.warmSoft, border: c.warmBorder, text: c.warmText, dot: c.warmAccent },
    danger: { bg: c.dangerSoft, border: c.dangerBorder, text: c.dangerText, dot: c.danger },
    info: { bg: c.infoSoft, border: c.infoBorder, text: c.infoText, dot: c.info },
  }[tone];

  const inner = (
    <View
      style={[
        styles.base,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
        },
        style,
      ]}
    >
      {dot ? <View style={[styles.dot, { backgroundColor: palette.dot }]} /> : null}
      {icon ? <Ionicons name={icon} size={12} color={palette.text} /> : null}
      <Text style={[styles.text, { color: palette.text }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );

  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => pressed && { opacity: 0.8 }}>
        {inner}
      </Pressable>
    );
  }

  return inner;
}

const styles = StyleSheet.create({
  base: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.xs + 1,
    borderWidth: 1,
    borderRadius: RADII.full,
    paddingHorizontal: 9,
    paddingVertical: 4,
    alignSelf: "flex-start",
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  text: {
    fontSize: 11,
    fontWeight: "700",
  },
});
