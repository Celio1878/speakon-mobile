import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import type { ComponentProps } from "react";
import { Pressable, type StyleProp, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { useTheme } from "@/theme/ThemeContext";
import { RADII, SPACING, getCardShadowStyle } from "@/theme/tokens";

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: ComponentProps<typeof Ionicons>["name"];
}

interface SegmentedControlProps<T extends string> {
  options: ReadonlyArray<SegmentOption<T>>;
  value: T;
  onChange: (value: T) => void;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  compact = false,
  style,
}: SegmentedControlProps<T>) {
  const { theme } = useTheme();
  const c = theme.colors;

  return (
    <View
      style={[
        styles.track,
        {
          backgroundColor: c.bgSurfaceSubtle,
          borderColor: c.borderSubtle,
          padding: compact ? 3 : 4,
        },
        style,
      ]}
    >
      {options.map((opt) => {
        const isActive = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            onPress={() => {
              if (!isActive) {
                void Haptics.selectionAsync().catch(() => undefined);
                onChange(opt.value);
              }
            }}
            style={[
              styles.item,
              {
                paddingVertical: compact ? 5 : 8,
                paddingHorizontal: compact ? 8 : 10,
                backgroundColor: isActive ? c.bgSurface : "transparent",
                borderColor: isActive ? c.borderSubtle : "transparent",
                borderWidth: isActive ? 1 : 0,
              },
              isActive && theme.mode === "light" ? getCardShadowStyle(theme) : null,
            ]}
          >
            {opt.icon ? (
              <Ionicons
                name={opt.icon}
                size={compact ? 13 : 14}
                color={isActive ? c.accentText : c.textSecondary}
              />
            ) : null}
            <Text
              style={[
                styles.label,
                {
                  color: isActive ? c.accentText : c.textSecondary,
                  fontSize: compact ? 11 : 12,
                  fontWeight: isActive ? "700" : "600",
                },
              ]}
              numberOfLines={1}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: RADII.md,
    borderWidth: 1,
    gap: 3,
  },
  item: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: SPACING.xs,
    borderRadius: RADII.sm + 1,
  },
  label: {
    textAlign: "center",
  },
});
