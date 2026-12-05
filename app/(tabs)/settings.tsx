import { router } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { useApp } from "@/context/AppContext";
import { SPEAKON_LANGUAGES, type SpeakOnLangCode } from "@/lib/languages";

const SPEED_OPTIONS = [0.8, 1.0, 1.2] as const;

export default function SettingsScreen() {
  const { t } = useTranslation();
  const {
    settings,
    updateSettings,
    installedModels,
    appLanguage,
    setAppLanguage,
    exportBackup,
    importBackup,
    resetAllProgress,
  } = useApp();

  const [targetLang, setTargetLang] = useState<SpeakOnLangCode>(settings.target_lang);
  const [nativeLang, setNativeLang] = useState<"en" | "pt-BR">(settings.native_lang);
  const [script, setScript] = useState<"simplified" | "traditional">(settings.script);
  const [ttsSpeed, setTtsSpeed] = useState<number>(settings.tts_speed || 1.0);
  const [handsFree, setHandsFree] = useState<boolean>(settings.hands_free);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setTargetLang(settings.target_lang);
    setNativeLang(settings.native_lang);
    setScript(settings.script);
    setTtsSpeed(settings.tts_speed || 1.0);
    setHandsFree(settings.hands_free);
  }, [settings]);

  const handleSavePrefs = () => {
    updateSettings({
      native_lang: nativeLang,
      target_lang: targetLang,
      script,
      tts_speed: ttsSpeed,
      hands_free: handsFree,
    });
    Alert.alert(t("settings.title"), t("settings.prefsSaved"));
  };

  const handleExport = async () => {
    setBusy(true);
    try {
      await exportBackup();
    } catch (err) {
      Alert.alert(t("settings.title"), err instanceof Error ? err.message : "Export failed");
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async () => {
    setBusy(true);
    try {
      const summary = await importBackup();
      if (summary) {
        Alert.alert(
          t("settings.title"),
          t("settings.importSuccess", { sessions: summary.sessions, turns: summary.turns }),
        );
      }
    } catch (err) {
      Alert.alert(t("settings.title"), err instanceof Error ? err.message : "Import failed");
    } finally {
      setBusy(false);
    }
  };

  const handleResetData = () => {
    Alert.alert(t("settings.resetConfirmTitle"), t("settings.resetConfirmBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: () => {
          void resetAllProgress();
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

      {/* On-Device AI Models */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{t("settings.modelsSection")}</Text>
        <Text style={styles.mono}>
          {t("settings.modelsStatus", {
            tier: settings.active_tier.toUpperCase(),
            count: installedModels.length,
          })}
        </Text>
        <Pressable style={styles.secondaryBtn} onPress={() => router.push("/models")}>
          <Text style={styles.btnText}>{t("settings.manageModelsBtn")}</Text>
        </Pressable>
      </View>

      {/* Study Preferences */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{t("settings.prefsSection")}</Text>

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

        <Text style={styles.label}>{t("settings.ttsSpeed")}</Text>
        <View style={styles.row}>
          {SPEED_OPTIONS.map((spd) => (
            <Pressable
              key={spd}
              style={[styles.chip, Math.abs(ttsSpeed - spd) < 0.05 && styles.chipActive]}
              onPress={() => setTtsSpeed(spd)}
            >
              <Text style={styles.chipText}>{`${spd.toFixed(1)}x`}</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.switchRow}>
          <Text style={styles.label}>{t("settings.handsFreeDefault")}</Text>
          <Switch value={handsFree} onValueChange={setHandsFree} />
        </View>

        <Pressable style={styles.primaryBtn} onPress={handleSavePrefs}>
          <Text style={styles.btnText}>{t("settings.savePrefsBtn")}</Text>
        </Pressable>
      </View>

      {/* Local Backup & Data */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{t("settings.backupSection")}</Text>
        <Text style={styles.label}>{t("settings.backupDesc")}</Text>
        <Pressable style={styles.secondaryBtn} disabled={busy} onPress={() => void handleExport()}>
          <Text style={styles.btnText}>{t("settings.exportBackupBtn")}</Text>
        </Pressable>
        <Pressable style={styles.secondaryBtn} disabled={busy} onPress={() => void handleImport()}>
          <Text style={styles.btnText}>{t("settings.importBackupBtn")}</Text>
        </Pressable>
        <Pressable style={styles.dangerBtn} onPress={handleResetData}>
          <Text style={styles.dangerText}>{t("settings.resetDataBtn")}</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#050814" },
  content: { padding: 16, gap: 14, paddingBottom: 32 },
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
  mono: { color: "#A5B4FC", fontSize: 12, fontFamily: "monospace" },
  label: { color: "#94A3B8", fontSize: 12, fontWeight: "600" },
  row: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  rowWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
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
  switchRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  primaryBtn: { backgroundColor: "#6366F1", padding: 12, borderRadius: 12, alignItems: "center" },
  secondaryBtn: {
    backgroundColor: "#0F172A",
    borderColor: "#334155",
    borderWidth: 1,
    padding: 12,
    borderRadius: 12,
    alignItems: "center",
  },
  dangerBtn: { backgroundColor: "#2D0F16", padding: 12, borderRadius: 12, alignItems: "center" },
  btnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  dangerText: { color: "#FDA4AF", fontSize: 13, fontWeight: "700" },
});
