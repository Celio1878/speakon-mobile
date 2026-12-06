import type { ReactNode } from "react";
import { StyleSheet, Text, View, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/theme/ThemeContext";
import { SPACING, TYPOGRAPHY } from "@/theme/tokens";

interface ScreenHeaderProps {
  title?: string;
  subtitle?: string;
  leftSlot?: ReactNode;
  rightSlot?: ReactNode;
  compact?: boolean;
  bordered?: boolean;
  style?: ViewStyle;
}

export function ScreenHeader({
  title,
  subtitle,
  leftSlot,
  rightSlot,
  compact = false,
  bordered = true,
  style,
}: ScreenHeaderProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.wrapper,
        {
          paddingTop: insets.top + (compact ? SPACING.sm : SPACING.md),
          paddingBottom: compact ? SPACING.sm + 2 : SPACING.md,
          backgroundColor: theme.colors.bgCanvas,
          borderBottomWidth: bordered ? 1 : 0,
          borderBottomColor: theme.colors.borderSubtle,
        },
        style,
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.leftArea}>
          {leftSlot}
          {title ? (
            <View style={{ flexShrink: 1 }}>
              <Text
                style={[
                  compact ? TYPOGRAPHY.section : TYPOGRAPHY.title,
                  { color: theme.colors.textPrimary },
                ]}
                numberOfLines={1}
              >
                {title}
              </Text>
              {subtitle ? (
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    { color: theme.colors.textSecondary, marginTop: 2 },
                  ]}
                  numberOfLines={2}
                >
                  {subtitle}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>
        {rightSlot ? <View style={styles.rightArea}>{rightSlot}</View> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: SPACING.lg,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.md,
  },
  leftArea: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
  },
  rightArea: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
  },
});
