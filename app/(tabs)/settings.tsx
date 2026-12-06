import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import {
  Badge,
  Button,
  Card,
  Chip,
  ScreenHeader,
  SegmentedControl,
} from "@/components/ui";
import { useApp } from "@/context/AppContext";
import { SPEAKON_LANGUAGES, type SpeakOnLangCode } from "@/lib/languages";
import { useTheme } from "@/theme/ThemeContext";
import { SPACING, TYPOGRAPHY } from "@/theme/tokens";
import type { UserSettings } from "@/types/domain";

const SPEED_OPTIONS = ["0.8", "1.0", "1.2"] as const;

export default function SettingsScreen() {
  const { t } = useTranslation();
  const { theme, preference, setPreference } = useTheme();
  const c = theme.colors;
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

  const [busy, setBusy] = useState(false);
  const [savedVisible, setSavedVisible] = useState(false);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    };
  }, []);

  const flashSaved = () => {
    void Haptics.selectionAsync().catch(() => undefined);
    setSavedVisible(true);
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    savedTimerRef.current = setTimeout(() => {
      setSavedVisible(false);
    }, 1600);
  };

  const applySetting = (patch: Partial<UserSettings>) => {
    updateSettings(patch);
    flashSaved();
  };

  const speedKey =
    Math.abs((settings.tts_speed || 1.0) - 0.8) < 0.05
      ? "0.8"
      : Math.abs((settings.tts_speed || 1.0) - 1.2) < 0.05
        ? "1.2"
        : "1.0";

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
    <View style={[styles.container, { backgroundColor: c.bgCanvas }]}>
      <ScreenHeader
        title={t("settings.title")}
        rightSlot={
          savedVisible ? (
            <Badge tone="success" icon="checkmark" label={t("settings.savedIndicator")} />
          ) : null
        }
      />

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        {/* Appearance & Language */}
        <Card>
          <View style={styles.sectionHeader}>
            <Ionicons name="color-palette-outline" size={18} color={c.accentText} />
            <Text style={[TYPOGRAPHY.section, { color: c.textPrimary }]}>
              {t("settings.appearanceSection")}
            </Text>
          </View>

          <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary }]}>
            {t("settings.themeLabel")}
          </Text>
          <SegmentedControl
            value={preference}
            onChange={(next) => {
              void setPreference(next);
              flashSaved();
            }}
            options={[
              { value: "system", label: t("settings.themeSystem"), icon: "phone-portrait-outline" },
              { value: "light", label: t("settings.themeLight"), icon: "sunny-outline" },
              { value: "dark", label: t("settings.themeDark"), icon: "moon-outline" },
            ]}
          />

          <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary, marginTop: 4 }]}>
            {t("settings.appLang")}
          </Text>
          <SegmentedControl
            value={appLanguage}
            onChange={(lang) => {
              void setAppLanguage(lang);
              flashSaved();
            }}
            options={[
              { value: "en", label: "English" },
              { value: "pt", label: "Português (BR)" },
            ]}
          />
        </Card>

        {/* On-Device AI Models */}
        <Card onPress={() => router.push("/models")}>
          <View style={styles.rowBetween}>
            <View style={styles.sectionHeader}>
              <Ionicons name="hardware-chip-outline" size={18} color={c.accentText} />
              <Text style={[TYPOGRAPHY.section, { color: c.textPrimary }]}>
                {t("settings.modelsSection")}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
          </View>
          <View style={styles.rowBetween}>
            <Text style={[TYPOGRAPHY.mono, { color: c.textSecondary, flex: 1 }]}>
              {t("settings.modelsStatus", {
                tier: settings.active_tier.toUpperCase(),
                count: installedModels.length,
              })}
            </Text>
            <Badge tone="accent" label={settings.active_tier.toUpperCase()} />
          </View>
          <Pressable onPress={() => router.push("/models")}>
            <Text style={[TYPOGRAPHY.bodyMedium, { color: c.accentText }]}>
              {t("settings.manageModelsBtn")} →
            </Text>
          </Pressable>
        </Card>

        {/* Study Preferences (Instant Save) */}
        <Card>
          <View style={styles.sectionHeader}>
            <Ionicons name="options-outline" size={18} color={c.accentText} />
            <Text style={[TYPOGRAPHY.section, { color: c.textPrimary }]}>
              {t("settings.prefsSection")}
            </Text>
          </View>

          <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary }]}>
            {t("settings.nativeLang")}
          </Text>
          <View style={styles.rowWrap}>
            {(["pt-BR", "en"] as const).map((n) => (
              <Chip
                key={n}
                label={n === "pt-BR" ? "Português (BR)" : "English"}
                active={settings.native_lang === n}
                onPress={() => applySetting({ native_lang: n })}
              />
            ))}
          </View>

          <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary, marginTop: 4 }]}>
            {t("settings.targetLang")}
          </Text>
          <View style={styles.rowWrap}>
            {SPEAKON_LANGUAGES.map((l) => (
              <Chip
                key={l.code}
                label={`${appLanguage === "pt" ? l.labelPt : l.labelEn} · ${l.nativeName}`}
                active={settings.target_lang === l.code}
                onPress={() => applySetting({ target_lang: l.code as SpeakOnLangCode })}
              />
            ))}
          </View>

          <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary, marginTop: 4 }]}>
            {t("settings.scriptLabel")}
          </Text>
          <SegmentedControl
            value={settings.script}
            onChange={(script) => applySetting({ script })}
            options={[
              { value: "simplified", label: t("settings.simplified") },
              { value: "traditional", label: t("settings.traditional") },
            ]}
          />

          <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary, marginTop: 4 }]}>
            {t("settings.ttsSpeed")}
          </Text>
          <SegmentedControl
            value={speedKey}
            onChange={(val) => applySetting({ tts_speed: Number(val) })}
            options={SPEED_OPTIONS.map((spd) => ({ value: spd, label: `${spd}x` }))}
          />

          <View style={[styles.switchRow, { borderTopColor: c.borderSubtle }]}>
            <Text style={[TYPOGRAPHY.bodyMedium, { color: c.textPrimary, flex: 1 }]}>
              {t("settings.handsFreeDefault")}
            </Text>
            <Switch
              value={settings.hands_free}
              onValueChange={(hands_free) => applySetting({ hands_free })}
              trackColor={{ false: c.borderStrong, true: c.accentPrimary }}
              thumbColor="#FFFFFF"
            />
          </View>
        </Card>

        {/* Local Backup & Data */}
        <Card>
          <View style={styles.sectionHeader}>
            <Ionicons name="shield-checkmark-outline" size={18} color={c.accentText} />
            <Text style={[TYPOGRAPHY.section, { color: c.textPrimary }]}>
              {t("settings.backupSection")}
            </Text>
          </View>
          <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary }]}>
            {t("settings.backupDesc")}
          </Text>
          <View style={styles.btnStack}>
            <Button
              variant="secondary"
              fullWidth
              icon="download-outline"
              disabled={busy}
              label={t("settings.exportBackupBtn")}
              onPress={() => void handleExport()}
            />
            <Button
              variant="secondary"
              fullWidth
              icon="push-outline"
              disabled={busy}
              label={t("settings.importBackupBtn")}
              onPress={() => void handleImport()}
            />
            <Button
              variant="danger"
              fullWidth
              icon="trash-outline"
              label={t("settings.resetDataBtn")}
              onPress={handleResetData}
            />
          </View>
        </Card>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { flex: 1 },
  content: { padding: SPACING.lg, gap: SPACING.md + 2, paddingBottom: SPACING.xxxl },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: SPACING.sm,
  },
  rowWrap: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  switchRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: SPACING.md,
    marginTop: 4,
    borderTopWidth: 1,
    gap: SPACING.md,
  },
  btnStack: { gap: SPACING.sm },
});
