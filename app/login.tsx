import { GoogleSignin } from "@react-native-google-signin/google-signin";
import * as AppleAuthentication from "expo-apple-authentication";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { extractApiDetail } from "@/api/client";
import { useApp } from "@/context/AppContext";

export default function LoginScreen() {
  const { t } = useTranslation();
  const { api, isOnline, providers, applyAuthSession } = useApp();

  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [appleAvailable, setAppleAvailable] = useState(false);

  const googleClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() ?? "";

  useEffect(() => {
    if (Platform.OS === "ios") {
      void AppleAuthentication.isAvailableAsync().then(setAppleAvailable);
    }
    if (googleClientId) {
      GoogleSignin.configure({
        webClientId: googleClientId,
      });
    }
  }, [googleClientId]);

  const handleStartOtp = async () => {
    if (!email.trim()) return;
    setBusy(true);
    try {
      const { response, error } = await api.raw.POST("/api/auth/email/start", {
        body: { email: email.trim() },
      });
      if (!response.ok) {
        Alert.alert(t("login.title"), extractApiDetail(error, "Unable to send OTP"));
        return;
      }
      setCodeSent(true);
    } catch (err) {
      Alert.alert(t("login.title"), err instanceof Error ? err.message : t("login.needPairing"));
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!email.trim() || !code.trim()) return;
    setBusy(true);
    try {
      const { data, error, response } = await api.raw.POST("/api/auth/email/verify", {
        body: { email: email.trim(), code: code.trim() },
      });
      if (!response.ok || !data) {
        Alert.alert(t("login.title"), extractApiDetail(error, "Invalid code"));
        return;
      }
      await applyAuthSession(data);
      router.replace("/(tabs)");
    } catch (err) {
      Alert.alert(t("login.title"), err instanceof Error ? err.message : "Verification error");
    } finally {
      setBusy(false);
    }
  };

  const handleAppleSignIn = async () => {
    setBusy(true);
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });
      if (!credential.identityToken) {
        throw new Error("Missing Apple identity token");
      }
      const fullName = [credential.fullName?.givenName, credential.fullName?.familyName]
        .filter(Boolean)
        .join(" ");
      const { data, error, response } = await api.raw.POST("/api/auth/apple", {
        body: {
          id_token: credential.identityToken,
          display_name: fullName || null,
        },
      });
      if (!response.ok || !data) {
        throw new Error(extractApiDetail(error, "Apple login failed"));
      }
      await applyAuthSession(data);
      router.replace("/(tabs)");
    } catch (err) {
      Alert.alert(t("login.title"), err instanceof Error ? err.message : "Apple login failed");
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setBusy(true);
    try {
      await GoogleSignin.hasPlayServices();
      const result = await GoogleSignin.signIn();
      const idToken = result.data?.idToken;
      if (!idToken) {
        throw new Error("Missing Google ID token");
      }
      const { data, error, response } = await api.raw.POST("/api/auth/google", {
        body: { id_token: idToken },
      });
      if (!response.ok || !data) {
        throw new Error(extractApiDetail(error, "Google login failed"));
      }
      await applyAuthSession(data);
      router.replace("/(tabs)");
    } catch (err) {
      Alert.alert(t("login.title"), err instanceof Error ? err.message : "Google login failed");
    } finally {
      setBusy(false);
    }
  };

  const showApple = providers.apple && appleAvailable && Platform.OS === "ios";
  const showGoogle = providers.google && Boolean(googleClientId);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>{t("login.title")}</Text>
      <Text style={styles.subtitle}>{t("login.subtitle")}</Text>

      {!isOnline && (
        <Pressable style={styles.warnBox} onPress={() => router.push("/pair")}>
          <Text style={styles.warnText}>{t("login.needPairing")}</Text>
        </Pressable>
      )}

      <View style={styles.card}>
        {!codeSent ? (
          <>
            <Text style={styles.label}>{t("login.emailLabel")}</Text>
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              placeholder={t("login.emailPlaceholder")}
              placeholderTextColor="#64748B"
            />
            <Pressable
              style={styles.primaryBtn}
              disabled={busy || !isOnline || !email.trim()}
              onPress={() => void handleStartOtp()}
            >
              <Text style={styles.primaryBtnText}>{t("login.sendCodeBtn")}</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={styles.hint}>{t("login.otpHint")}</Text>
            <Text style={styles.label}>{t("login.codeLabel")}</Text>
            <TextInput
              style={styles.input}
              value={code}
              onChangeText={setCode}
              keyboardType="number-pad"
              maxLength={6}
              placeholder="123456"
              placeholderTextColor="#64748B"
            />
            <Pressable
              style={styles.primaryBtn}
              disabled={busy || code.trim().length < 6}
              onPress={() => void handleVerifyOtp()}
            >
              <Text style={styles.primaryBtnText}>{t("login.verifyBtn")}</Text>
            </Pressable>
            <Pressable
              style={styles.secondaryBtn}
              onPress={() => {
                setCodeSent(false);
                setCode("");
              }}
            >
              <Text style={styles.secondaryBtnText}>{t("login.changeEmailBtn")}</Text>
            </Pressable>
          </>
        )}
      </View>

      <View style={styles.card}>
        {showApple && (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
            buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
            cornerRadius={12}
            style={{ width: "100%", height: 46 }}
            onPress={() => void handleAppleSignIn()}
          />
        )}
        {showGoogle && (
          <Pressable style={styles.secondaryBtn} onPress={() => void handleGoogleSignIn()}>
            <Text style={styles.secondaryBtnText}>{t("login.googleBtn")}</Text>
          </Pressable>
        )}
        {!showApple && !showGoogle && <Text style={styles.hint}>{t("login.oauthNote")}</Text>}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#050814" },
  content: { padding: 16, gap: 16 },
  title: { color: "#FFFFFF", fontSize: 22, fontWeight: "800" },
  subtitle: { color: "#CBD5E1", fontSize: 13, lineHeight: 19 },
  warnBox: {
    backgroundColor: "#2B1B07",
    borderColor: "#F59E0B",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  warnText: { color: "#FDE68A", fontSize: 13, fontWeight: "600" },
  card: {
    backgroundColor: "#090F22",
    borderColor: "#1E293B",
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  label: { color: "#CBD5E1", fontSize: 12, fontWeight: "600" },
  input: {
    backgroundColor: "#050814",
    borderColor: "#334155",
    borderWidth: 1,
    borderRadius: 10,
    color: "#FFFFFF",
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  hint: { color: "#94A3B8", fontSize: 12, lineHeight: 17 },
  primaryBtn: {
    backgroundColor: "#6366F1",
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  primaryBtnText: { color: "#FFFFFF", fontWeight: "700", fontSize: 14 },
  secondaryBtn: {
    backgroundColor: "#0F172A",
    borderColor: "#334155",
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  secondaryBtnText: { color: "#E2E8F0", fontWeight: "600", fontSize: 14 },
});
