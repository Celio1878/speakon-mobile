import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View, type ColorValue } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/theme/ThemeContext";
import { RADII } from "@/theme/tokens";

type IconName = ComponentProps<typeof Ionicons>["name"];

function TabIcon({
  focused,
  activeName,
  inactiveName,
  activeColor,
  inactiveColor,
  pillBg,
}: {
  focused: boolean;
  activeName: IconName;
  inactiveName: IconName;
  activeColor: string;
  inactiveColor: string;
  pillBg: string;
}) {
  return (
    <View style={[styles.iconPill, focused && { backgroundColor: pillBg }]}>
      <Ionicons
        name={focused ? activeName : inactiveName}
        size={20}
        color={focused ? activeColor : inactiveColor}
      />
    </View>
  );
}

export default function TabsLayout() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const c = theme.colors;

  const renderIcon =
    (activeName: IconName, inactiveName: IconName) =>
    ({ focused }: { focused: boolean; color: ColorValue; size: number }) => (
      <TabIcon
        focused={focused}
        activeName={activeName}
        inactiveName={inactiveName}
        activeColor={c.accentText}
        inactiveColor={c.textMuted}
        pillBg={c.accentSoft}
      />
    );

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: c.bgSurface,
          borderTopColor: c.borderSubtle,
          borderTopWidth: 1,
          height: 60 + Math.max(insets.bottom, 6),
          paddingTop: 6,
          paddingBottom: Math.max(insets.bottom, 8),
        },
        tabBarActiveTintColor: c.accentText,
        tabBarInactiveTintColor: c.textMuted,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "700",
          marginTop: 2,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t("tabs.talk"),
          tabBarIcon: renderIcon("mic", "mic-outline"),
        }}
      />
      <Tabs.Screen
        name="studio"
        options={{
          title: t("tabs.studio"),
          tabBarIcon: renderIcon("book", "book-outline"),
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: t("tabs.history"),
          tabBarIcon: renderIcon("time", "time-outline"),
        }}
      />
      <Tabs.Screen
        name="stats"
        options={{
          title: t("tabs.stats"),
          tabBarIcon: renderIcon("stats-chart", "stats-chart-outline"),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: t("tabs.settings"),
          tabBarIcon: renderIcon("settings", "settings-outline"),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  iconPill: {
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: RADII.full,
    alignItems: "center",
    justifyContent: "center",
  },
});
