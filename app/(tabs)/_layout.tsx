import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import type { ColorValue } from "react-native";

const renderTabIcon =
  (name: ComponentProps<typeof Ionicons>["name"]) =>
  ({ color, size }: { focused: boolean; color: ColorValue; size: number }) => (
    <Ionicons name={name} color={typeof color === "string" ? color : "#818CF8"} size={size} />
  );

export default function TabsLayout() {
  const { t } = useTranslation();

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: "#070B18" },
        headerTintColor: "#F8FAFC",
        tabBarStyle: {
          backgroundColor: "#070B18",
          borderTopColor: "#1E293B",
        },
        tabBarActiveTintColor: "#818CF8",
        tabBarInactiveTintColor: "#64748B",
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t("tabs.talk"),
          tabBarIcon: renderTabIcon("mic"),
        }}
      />
      <Tabs.Screen
        name="studio"
        options={{
          title: t("tabs.studio"),
          tabBarIcon: renderTabIcon("book"),
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: t("tabs.history"),
          tabBarIcon: renderTabIcon("time"),
        }}
      />
      <Tabs.Screen
        name="stats"
        options={{
          title: t("tabs.stats"),
          tabBarIcon: renderTabIcon("bar-chart"),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: t("tabs.settings"),
          tabBarIcon: renderTabIcon("settings"),
        }}
      />
    </Tabs>
  );
}
