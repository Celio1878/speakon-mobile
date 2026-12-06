import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { KeyboardAwareScrollView, KeyboardController } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppKeyboardToolbar,
  Badge,
  Button,
  Card,
  Chip,
  Input,
  SegmentedControl,
  SheetHeader,
} from "@/components/ui";
import { useApp } from "@/context/AppContext";
import {
  CEFR_LEVELS,
  type CefrLevel,
  type SpeakOnLangCode,
  TIER1_LANGUAGES,
  TIER2_LANGUAGES,
} from "@/lib/languages";
import { useTheme } from "@/theme/ThemeContext";
import { SPACING, TYPOGRAPHY } from "@/theme/tokens";

export default function SessionSetupSheetScreen() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ lang?: string; topic?: string }>();
  const {
    db,
    settings,
    installedModels,
    orchestrator,
    tts,
    appLanguage,
    refreshSessions,
    setActiveSessionId,
  } = useApp();

  const [showTier2, setShowTier2] = useState(false);
  const [targetLang, setTargetLang] = useState<SpeakOnLangCode>(
    (params.lang as SpeakOnLangCode) || settings.target_lang || "en",
  );
  const [cefr, setCefr] = useState<CefrLevel>("A2");
  const [topic, setTopic] = useState(params.topic ?? "daily life");
  const [selectedRoleplayId, setSelectedRoleplayId] = useState("");

  const activeLlmLabel = useMemo(() => {
    const llm =
      installedModels.find((m) => m.id === settings.active_llm_id) ??
      installedModels.find((m) => m.kind === "llm");
    return llm?.filename ?? null;
  }, [installedModels, settings.active_llm_id]);

  const roleplays = useMemo(() => db.listRoleplays(targetLang), [db, targetLang]);

  const handleCreateSession = () => {
    const preset = roleplays.find((r) => r.id === selectedRoleplayId);
    const created = db.createSession({
      target_language: targetLang,
      native_language: settings.native_lang ?? (appLanguage === "pt" ? "pt-BR" : "en"),
      cefr_level: preset?.cefr_level ?? cefr,
      topic: preset?.topic ?? (topic.trim() || "daily life"),
      roleplay_preset_id: preset?.id ?? null,
      model_name: activeLlmLabel,
      title: preset?.title ?? null,
    });
    orchestrator.vad.stop();
    tts.stop();
    orchestrator.seedSessionStarter(created.id, true);
    refreshSessions();
    setActiveSessionId(created.id);
    router.back();
  };

  return (
    <View style={[styles.container, { backgroundColor: c.bgSurfaceElevated }]}>
      <KeyboardAwareScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
        bottomOffset={64}
        extraKeyboardSpace={44}
      >
        <SheetHeader
          title={t("talk.newSessionBtn")}
          rightSlot={
            activeLlmLabel ? (
              <Badge tone="neutral" icon="hardware-chip-outline" label={settings.active_tier.toUpperCase()} />
            ) : null
          }
        />

        <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary, fontWeight: "700" }]}>
          {t("talk.tier1Label")}
        </Text>
        <View style={styles.chipWrap}>
          {TIER1_LANGUAGES.map((l) => (
            <Chip
              key={l.code}
              active={targetLang === l.code}
              label={`${appLanguage === "pt" ? l.labelPt : l.labelEn} · ${l.nativeName}`}
              onPress={() => {
                setTargetLang(l.code);
                setSelectedRoleplayId("");
              }}
            />
          ))}
        </View>

        <Pressable
          onPress={() => setShowTier2((prev) => !prev)}
          style={styles.toggleRow}
        >
          <Ionicons
            name={showTier2 ? "chevron-up" : "chevron-down"}
            size={15}
            color={c.accentText}
          />
          <Text style={[TYPOGRAPHY.caption, { color: c.accentText, fontWeight: "700" }]}>
            {showTier2 ? t("talk.hideTier2") : t("talk.allLangsToggle")}
          </Text>
        </Pressable>

        {showTier2 ? (
          <View style={styles.chipWrap}>
            {TIER2_LANGUAGES.map((l) => (
              <Chip
                key={l.code}
                active={targetLang === l.code}
                label={`${appLanguage === "pt" ? l.labelPt : l.labelEn} · ${l.nativeName}`}
                onPress={() => {
                  setTargetLang(l.code);
                  setSelectedRoleplayId("");
                }}
              />
            ))}
          </View>
        ) : null}

        <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary, fontWeight: "700" }]}>
          {t("talk.cefrLabel")}
        </Text>
        <SegmentedControl
          compact
          value={cefr}
          onChange={setCefr}
          options={CEFR_LEVELS.map((lvl) => ({ value: lvl, label: lvl }))}
        />

        {activeLlmLabel ? (
          <View style={styles.modelRow}>
            <Ionicons name="sparkles-outline" size={14} color={c.textMuted} />
            <Text style={[TYPOGRAPHY.mono, { color: c.textSecondary, flex: 1 }]} numberOfLines={1}>
              {`${t("talk.modelLabel")}: ${activeLlmLabel}`}
            </Text>
          </View>
        ) : null}

        <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary, fontWeight: "700" }]}>
          {t("talk.roleplayLabel")}
        </Text>

        {/* Free Conversation Card */}
        <Card
          variant={selectedRoleplayId === "" ? "accent" : "default"}
          onPress={() => setSelectedRoleplayId("")}
          style={styles.scenarioCard}
        >
          <View style={styles.scenarioTop}>
            <Text
              style={[
                TYPOGRAPHY.bodyMedium,
                { color: selectedRoleplayId === "" ? c.accentText : c.textPrimary, flex: 1 },
              ]}
            >
              {t("talk.freeTopic")}
            </Text>
            <Ionicons
              name={selectedRoleplayId === "" ? "checkmark-circle" : "ellipse-outline"}
              size={18}
              color={selectedRoleplayId === "" ? c.accentText : c.textMuted}
            />
          </View>
          {selectedRoleplayId === "" ? (
            <Input
              icon="chatbubble-outline"
              value={topic}
              onChangeText={setTopic}
              placeholder={t("talk.topicPlaceholder")}
              returnKeyType="done"
              onSubmitEditing={() => void KeyboardController.dismiss()}
            />
          ) : null}
        </Card>

        {/* Rich Roleplay Scenario Cards */}
        {roleplays.map((rp) => {
          const isSelected = selectedRoleplayId === rp.id;
          return (
            <Card
              key={rp.id}
              variant={isSelected ? "accent" : "default"}
              onPress={() => setSelectedRoleplayId(rp.id)}
              style={styles.scenarioCard}
            >
              <View style={styles.scenarioTop}>
                <Badge tone={isSelected ? "accent" : "neutral"} label={rp.cefr_level} />
                <Text
                  style={[
                    TYPOGRAPHY.bodyMedium,
                    { color: isSelected ? c.accentText : c.textPrimary, flex: 1 },
                  ]}
                >
                  {rp.title}
                </Text>
                <Ionicons
                  name={isSelected ? "checkmark-circle" : "ellipse-outline"}
                  size={18}
                  color={isSelected ? c.accentText : c.textMuted}
                />
              </View>
              <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary }]}>
                {rp.description}
              </Text>
            </Card>
          );
        })}
      </KeyboardAwareScrollView>

      {/* Sticky Bottom CTA Footer */}
      <View
        style={[
          styles.stickyFooter,
          {
            backgroundColor: c.bgSurface,
            borderTopColor: c.borderSubtle,
            paddingBottom: Math.max(SPACING.lg, insets.bottom + SPACING.sm),
          },
        ]}
      >
        <Button
          size="lg"
          fullWidth
          icon="play-outline"
          label={t("talk.startSessionBtn")}
          onPress={handleCreateSession}
        />
      </View>
      <AppKeyboardToolbar showArrows={false} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { flex: 1 },
  content: {
    paddingHorizontal: SPACING.lg,
    paddingTop: Platform.OS === "ios" ? 18 : 16,
    paddingBottom: SPACING.xl,
    gap: SPACING.md,
  },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    alignSelf: "flex-start",
  },
  modelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  scenarioCard: {
    padding: SPACING.md + 2,
    gap: SPACING.xs + 2,
  },
  scenarioTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
  },
  stickyFooter: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    borderTopWidth: 1,
  },
});
