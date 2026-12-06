import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { Pressable, type StyleProp, StyleSheet, Text, type ViewStyle } from "react-native";
import { useTheme } from "@/theme/ThemeContext";
import { RADII, SPACING } from "@/theme/tokens";

export type ChipTone = "default" | "warm" | "danger" | "info";

interface ChipProps {
  label: string;
  onPress?: () => void;
  active?: boolean;
  tone?: ChipTone;
  icon?: ComponentProps<typeof Ionicons>["name"];
  compact?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Chip({
  label,
  onPress,
  active = false,
  tone = "default",
  icon,
  compact = false,
  disabled = false,
  style,
}: ChipProps) {
  const { theme } = useTheme();
  const c = theme.colors;

  const colors = active
    ? { bg: c.accentSoft, border: c.accentBorder, text: c.accentText }
    : tone === "warm"
      ? { bg: c.warmSoft, border: c.warmBorder, text: c.warmText }
      : tone === "danger"
        ? { bg: c.dangerSoft, border: c.dangerBorder, text: c.dangerText }
        : tone === "info"
          ? { bg: c.infoSoft, border: c.infoBorder, text: c.infoText }
          : { bg: c.bgSurfaceSubtle, border: c.borderStrong, text: c.textPrimary };

  return (
    <Pressable
      disabled={!onPress || disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: colors.bg,
          borderColor: colors.border,
          paddingHorizontal: compact ? 10 : 12,
          paddingVertical: compact ? 5 : 8,
          borderRadius: compact ? RADII.full : RADII.md,
          opacity: disabled ? 0.5 : pressed ? 0.84 : 1,
        },
        style,
      ]}
    >
      {icon ? <Ionicons name={icon} size={compact ? 13 : 14} color={colors.text} /> : null}
      <Text
        style={[
          styles.label,
          {
            color: colors.text,
            fontSize: compact ? 11 : 12,
          },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.xs + 1,
    borderWidth: 1,
  },
  label: {
    fontWeight: "600",
  },
});
