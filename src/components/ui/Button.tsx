import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import type { ComponentProps } from "react";
import { ActivityIndicator, Pressable, type StyleProp, StyleSheet, Text, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { useTheme } from "@/theme/ThemeContext";
import { RADII, SPACING } from "@/theme/tokens";

export type ButtonVariant = "primary" | "secondary" | "soft" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ComponentProps<typeof Ionicons>["name"];
  iconRight?: ComponentProps<typeof Ionicons>["name"];
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  haptic?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  label,
  onPress,
  variant = "primary",
  size = "md",
  icon,
  iconRight,
  loading = false,
  disabled = false,
  fullWidth = false,
  haptic = true,
  style,
}: ButtonProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const scale = useSharedValue(1);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const palette = {
    primary: { bg: c.accentPrimary, border: c.accentPrimary, text: c.textOnAccent },
    secondary: { bg: c.bgSurface, border: c.borderStrong, text: c.textPrimary },
    soft: { bg: c.accentSoft, border: c.accentBorder, text: c.accentText },
    ghost: { bg: "transparent", border: "transparent", text: c.accentText },
    danger: { bg: c.dangerSoft, border: c.dangerBorder, text: c.dangerText },
  }[variant];

  const metrics = {
    sm: { py: 7, px: 11, font: 12, icon: 14, radius: RADII.md },
    md: { py: 10, px: 14, font: 13, icon: 16, radius: RADII.md },
    lg: { py: 13, px: 18, font: 14, icon: 18, radius: RADII.lg },
  }[size];

  const isDisabled = disabled || loading;

  const handlePress = () => {
    if (isDisabled) return;
    if (haptic) {
      void Haptics.selectionAsync().catch(() => undefined);
    }
    onPress();
  };

  return (
    <Pressable
      disabled={isDisabled}
      onPress={handlePress}
      onPressIn={() => {
        if (!isDisabled) {
          scale.value = withSpring(0.96, { damping: 18, stiffness: 320 });
        }
      }}
      onPressOut={() => {
        scale.value = withSpring(1, { damping: 18, stiffness: 320 });
      }}
      style={[fullWidth && styles.fullWidth, style]}
    >
      <Animated.View
        style={[
          styles.inner,
          {
            backgroundColor: palette.bg,
            borderColor: palette.border,
            borderWidth: variant === "ghost" ? 0 : 1,
            paddingVertical: metrics.py,
            paddingHorizontal: metrics.px,
            borderRadius: metrics.radius,
            opacity: isDisabled ? 0.5 : 1,
          },
          animStyle,
        ]}
      >
        {loading ? (
          <ActivityIndicator size="small" color={palette.text} />
        ) : icon ? (
          <Ionicons name={icon} size={metrics.icon} color={palette.text} />
        ) : null}
        <Text
          style={[
            styles.label,
            {
              color: palette.text,
              fontSize: metrics.font,
            },
          ]}
          numberOfLines={1}
        >
          {label}
        </Text>
        {iconRight && !loading ? (
          <Ionicons name={iconRight} size={metrics.icon} color={palette.text} />
        ) : null}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fullWidth: {
    width: "100%",
  },
  inner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: SPACING.xs + 2,
  },
  label: {
    fontWeight: "700",
    textAlign: "center",
  },
});
