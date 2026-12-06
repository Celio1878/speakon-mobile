import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme } from "@/theme/ThemeContext";
import { RADII, SPACING, TYPOGRAPHY } from "@/theme/tokens";

interface SheetHeaderProps {
  title: string;
  subtitle?: string;
  rightSlot?: ReactNode;
  showClose?: boolean;
}

/**
 * Shared top header for native `formSheet` BottomSheet screens across SpeakOn mobile.
 */
export function SheetHeader({
  title,
  subtitle,
  rightSlot,
  showClose = true,
}: SheetHeaderProps) {
  const { theme } = useTheme();

  return (
    <View
      style={[
        styles.wrapper,
        {
          borderBottomColor: theme.colors.borderSubtle,
        },
      ]}
    >
      <View style={styles.row}>
        <Text style={[TYPOGRAPHY.title, styles.title, { color: theme.colors.textPrimary }]} numberOfLines={2}>
          {title}
        </Text>
        <View style={styles.actions}>
          {rightSlot}
          {showClose ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              hitSlop={8}
              onPress={() => router.back()}
              style={({ pressed }) => [
                styles.closeBtn,
                {
                  backgroundColor: pressed ? theme.colors.bgSurfaceHover : theme.colors.bgSurfaceSubtle,
                  borderColor: theme.colors.borderSubtle,
                },
              ]}
            >
              <Ionicons name="close" size={18} color={theme.colors.textSecondary} />
            </Pressable>
          ) : null}
        </View>
      </View>
      {subtitle ? (
        <Text style={[TYPOGRAPHY.caption, { color: theme.colors.textSecondary, lineHeight: 18 }]}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: SPACING.xs + 2,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.md,
  },
  title: {
    flex: 1,
    fontSize: 20,
    lineHeight: 26,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: RADII.full,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
