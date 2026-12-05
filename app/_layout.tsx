import "@/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { AppProvider } from "@/context/AppContext";

const FORM_SHEET_BASE = {
  headerShown: false,
  animation: "slide_from_bottom" as const,
  sheetGrabberVisible: true,
  presentation: "formSheet" as const,
  animationDuration: 500,
  fullScreenGestureEnabled: true,
  animationMatchesGesture: true,
  gestureDirection: "vertical" as const,
  sheetCornerRadius: 28,
  sheetExpandsWhenScrolledToEdge: true,
  sheetElevation: 24,
  contentStyle: {
    flex: 1,
    backgroundColor: "#0B1124",
  },
};

export default function RootLayout() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: 1,
            staleTime: 15_000,
          },
        },
      }),
  );

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: "#050814" }}>
      <QueryClientProvider client={queryClient}>
        <AppProvider>
          <StatusBar style="light" />
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: "#070B18" },
              headerTintColor: "#F8FAFC",
              contentStyle: { backgroundColor: "#050814" },
            }}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen
              name="models"
              options={{
                ...FORM_SHEET_BASE,
                sheetAllowedDetents: [0.7, 1],
              }}
            />
            {["modals/session-setup", "modals/turn-feedback"].map((screenName) => (
              <Stack.Screen
                key={screenName}
                name={screenName}
                options={{
                  ...FORM_SHEET_BASE,
                  sheetAllowedDetents: [0.65, 0.95],
                }}
              />
            ))}
          </Stack>
        </AppProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
