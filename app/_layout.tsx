import "@/i18n";
import { Ionicons } from "@expo/vector-icons";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AppProvider } from "@/context/AppContext";
import { ThemeProvider, useTheme } from "@/theme/ThemeContext";

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

function RootNavigator() {
  const { theme, isDark } = useTheme();
  const c = theme.colors;

  const formSheetBase = {
    headerShown: false,
    animation: "slide_from_bottom" as const,
    sheetGrabberVisible: true,
    presentation: "formSheet" as const,
    animationDuration: 420,
    fullScreenGestureEnabled: true,
    animationMatchesGesture: true,
    gestureDirection: "vertical" as const,
    sheetCornerRadius: 28,
    sheetExpandsWhenScrolledToEdge: true,
    sheetElevation: 24,
    contentStyle: {
      flex: 1,
      backgroundColor: c.bgSurfaceElevated,
    },
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bgCanvas }}>
      <StatusBar style={isDark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: c.bgSurface },
          headerTintColor: c.textPrimary,
          contentStyle: { backgroundColor: c.bgCanvas },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="models"
          options={{
            ...formSheetBase,
            sheetAllowedDetents: [0.7, 1],
          }}
        />
        {["modals/session-setup", "modals/turn-feedback"].map((screenName) => (
          <Stack.Screen
            key={screenName}
            name={screenName}
            options={{
              ...formSheetBase,
              sheetAllowedDetents: [0.65, 0.95],
            }}
          />
        ))}
      </Stack>
    </View>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(Ionicons.font);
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

  useEffect(() => {
    if (fontsLoaded || fontError) {
      void SplashScreen.hideAsync().catch(() => undefined);
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <KeyboardProvider>
          <QueryClientProvider client={queryClient}>
            <ThemeProvider>
              <AppProvider>
                <RootNavigator />
              </AppProvider>
            </ThemeProvider>
          </QueryClientProvider>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
