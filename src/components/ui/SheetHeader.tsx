import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

interface SheetHeaderProps {
  title: string;
  subtitle?: string;
  closeLabel: string;
  onClose?: () => void;
}

/**
 * Shared top header for native `formSheet` BottomSheet screens across SpeakOn mobile.
 */
export function SheetHeader({ title, subtitle, closeLabel, onClose }: SheetHeaderProps) {
  return (
    <View style={styles.wrapper}>
      <View style={styles.row}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Pressable
          accessibilityRole="button"
          hitSlop={10}
          style={styles.closeBtn}
          onPress={onClose ?? (() => router.back())}
        >
          <Text style={styles.closeText}>{closeLabel}</Text>
        </Pressable>
      </View>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 6,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  title: {
    flex: 1,
    color: "#FFFFFF",
    fontSize: 19,
    fontWeight: "800",
  },
  closeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#111827",
    borderWidth: 1,
    borderColor: "#334155",
  },
  closeText: {
    color: "#A5B4FC",
    fontSize: 12,
    fontWeight: "700",
  },
  subtitle: {
    color: "#94A3B8",
    fontSize: 13,
    lineHeight: 18,
  },
});
