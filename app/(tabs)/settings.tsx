import { router } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { useApp } from "@/context/AppContext";
import { SPEAKON_LANGUAGES } from "@/lib/languages";

export default function SettingsScreen() {
  const { t } = useTranslation();
  const {
    serverUrl,
    isOnline,
    user,
    settings,
    appLanguage,
    setAppLanguage,
    api,
    syncAll,
    logout,
    deleteAccount,
  } = useApp();

  const [targetLang, setTargetLang] = useState("en");
  const [nativeLang, setNativeLang] = useState("pt-BR");
  const [script, setScript] = useState("simplified");
  const [handsFree, setHandsFree] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (settings) {
      setTargetLang(settings.target_lang);
      setNativeLang(settings.native_lang);
      setScript(settings.script);
      setHandsFree(settings.hands_free);
    }
  }, [settings]);

  const handleSavePrefs = async () => {
    if (!isOnline || !user) return;
    setBusy(true);
    try {
      const { response } = await api.raw.PATCH("/api/me/settings", {
        body: {
          native_lang: nativeLang,
          target_lang: targetLang,
          script,
          hands_free: handsFree,
        },
      });
      if (!response.ok) {
        Alert.alert(t("settings.title"), "Failed to save settings");
        return;
      }
      await syncAll();
      Alert.alert(t("settings.title"), t("settings.prefsSaved"));
    } finally {
      setBusy(false);
    }
  };

  const handleSync = async () => {
    setBusy(true);
    try {
      await syncAll();
      Alert.alert(t("settings.title"), t("settings.syncDone"));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = () => {
    Alert.alert(t("settings.deleteConfirmTitle"), t("settings.deleteConfirmBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: () => {
          void deleteAccount().then(() => router.replace("/pair"));
        },
      },
    ]);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>{t("settings.title")}</Text>

      {/* Interface Language */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{t("settings.appLang")}</Text>
        <View style={styles.row}>
          {(["en", "pt"] as const).map((lang) => (
            <Pressable
              key={lang}
              style={[styles.chip, appLanguage === lang && styles.chipActive]}
              onPress={() => void setAppLanguage(lang)}
            >
              <Text style={styles.chipText}>{lang === "pt" ? "Português (BR)" : "English"}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* Desktop Pairing */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{t("settings.serverSection")}</Text>
        <Text style={styles.mono}>{`${serverUrl} · ${isOnline ? t("common.online") : t("common.offline")}`}</Text>
        <Pressable style={styles.secondaryBtn} onPress={() => router.push("/pair")}>
          <Text style={styles.btnText}>{t("settings.rePairBtn")}</Text>
        </Pressable>
      </View>

      {/* Preferences */}
      {user && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t("settings.prefsSection")}</Text>
          <Text style={styles.mono}>{user.email}</Text>

          <Text style={styles.label}>{t("settings.nativeLang")}</Text>
          <View style={styles.row}>
            {(["pt-BR", "en"] as const).map((n) => (
              <Pressable
                key={n}
                style={[styles.chip, nativeLang === n && styles.chipActive]}
                onPress={() => setNativeLang(n)}
              >
                <Text style={styles.chipText}>{n}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.label}>{t("settings.targetLang")}</Text>
          <View style={styles.rowWrap}>
            {SPEAKON_LANGUAGES.map((l) => (
              <Pressable
                key={l.code}
                style={[styles.chip, targetLang === l.code && styles.chipActive]}
                onPress={() => setTargetLang(l.code)}
              >
                <Text style={styles.chipText}>
                  {appLanguage === "pt" ? l.labelPt : l.labelEn}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.label}>{t("settings.scriptLabel")}</Text>
          <View style={styles.row}>
            <Pressable
              style={[styles.chip, script === "simplified" && styles.chipActive]}
              onPress={() => setScript("simplified")}
            >
              <Text style={styles.chipText}>{t("settings.simplified")}</Text>
            </Pressable>
            <Pressable
              style={[styles.chip, script === "traditional" && styles.chipActive]}
              onPress={() => setScript("traditional")}
            >
              <Text style={styles.chipText}>{t("settings.traditional")}</Text>
            </Pressable>
          </View>

          <View style={styles.switchRow}>
            <Text style={styles.label}>{t("settings.handsFreeDefault")}</Text>
            <Switch value={handsFree} onValueChange={setHandsFree} />
          </View>

          <Pressable
            style={styles.primaryBtn}
            disabled={busy || !isOnline}
            onPress={() => void handleSavePrefs()}
          >
            <Text style={styles.btnText}>{t("settings.savePrefsBtn")}</Text>
          </Pressable>

          <Pressable
            style={styles.secondaryBtn}
            disabled={busy || !isOnline}
            onPress={() => void handleSync()}
          >
            <Text style={styles.btnText}>{t("settings.syncAllBtn")}</Text>
          </Pressable>

          <Pressable style={styles.secondaryBtn} onPress={() => void logout()}>
            <Text style={styles.btnText}>{t("settings.signOutBtn")}</Text>
          </Pressable>

          <Pressable
            style={styles.dangerBtn}
            disabled={!isOnline}
            onPress={handleDeleteAccount}
          >
            <Text style={styles.dangerText}>{t("settings.deleteAccountBtn")}</Text>
          </Pressable>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#050814" },
  content: { padding: 16, gap: 14 },
  title: { color: "#FFFFFF", fontSize: 22, fontWeight: "800" },
  card: {
    backgroundColor: "#090F22",
    borderColor: "#1E293B",
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  sectionTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  label: { color: "#CBD5E1", fontSize: 12, fontWeight: "600" },
  mono: { color: "#94A3B8", fontSize: 12 },
  row: { flexDirection: "row", gap: 8 },
  rowWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  switchRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "#050814",
    borderColor: "#334155",
    borderWidth: 1,
  },
  chipActive: { borderColor: "#818CF8", backgroundColor: "#312E81" },
  chipText: { color: "#F8FAFC", fontSize: 12, fontWeight: "600" },
  primaryBtn: { backgroundColor: "#6366F1", paddingVertical: 12, borderRadius: 12, alignItems: "center" },
  secondaryBtn: {
    backgroundColor: "#0F172A",
    borderColor: "#334155",
    borderWidth: 1,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: "center",
  },
  dangerBtn: {
    backgroundColor: "#2D0F16",
    borderColor: "#E11D48",
    borderWidth: 1,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: "center",
  },
  btnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  dangerText: { color: "#FDA4AF", fontSize: 13, fontWeight: "700" },
});
