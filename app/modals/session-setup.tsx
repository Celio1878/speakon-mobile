import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SheetHeader } from "@/components/ui/SheetHeader";
import { useApp } from "@/context/AppContext";
import {
  CEFR_LEVELS,
  type CefrLevel,
  type SpeakOnLangCode,
  TIER1_LANGUAGES,
  TIER2_LANGUAGES,
} from "@/lib/languages";

export default function SessionSetupSheetScreen() {
  const { t } = useTranslation();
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
    refreshSessions();
    setActiveSessionId(created.id);
    router.back();
  };

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <SheetHeader title={t("talk.newSessionBtn")} closeLabel={t("common.close")} />

        <Text style={styles.label}>{t("talk.tier1Label")}</Text>
        <View style={styles.chipWrap}>
          {TIER1_LANGUAGES.map((l) => (
            <Pressable
              key={l.code}
              style={[styles.choiceChip, targetLang === l.code && styles.choiceChipActive]}
              onPress={() => {
                setTargetLang(l.code);
                setSelectedRoleplayId("");
              }}
            >
              <Text style={styles.choiceChipText}>
                {appLanguage === "pt" ? l.labelPt : l.labelEn}
              </Text>
            </Pressable>
          ))}
        </View>

        <Pressable onPress={() => setShowTier2((prev) => !prev)}>
          <Text style={styles.toggleLink}>
            {showTier2 ? t("talk.hideTier2") : t("talk.allLangsToggle")}
          </Text>
        </Pressable>

        {showTier2 && (
          <View style={styles.chipWrap}>
            {TIER2_LANGUAGES.map((l) => (
              <Pressable
                key={l.code}
                style={[styles.choiceChip, targetLang === l.code && styles.choiceChipActive]}
                onPress={() => {
                  setTargetLang(l.code);
                  setSelectedRoleplayId("");
                }}
              >
                <Text style={styles.choiceChipText}>
                  {appLanguage === "pt" ? l.labelPt : l.labelEn}
                </Text>
              </Pressable>
            ))}
          </View>
        )}

        <Text style={styles.label}>{t("talk.cefrLabel")}</Text>
        <View style={styles.chipWrap}>
          {CEFR_LEVELS.map((lvl) => (
            <Pressable
              key={lvl}
              style={[styles.choiceChip, cefr === lvl && styles.choiceChipActive]}
              onPress={() => setCefr(lvl)}
            >
              <Text style={styles.choiceChipText}>{lvl}</Text>
            </Pressable>
          ))}
        </View>

        {activeLlmLabel && (
          <View style={{ gap: 4 }}>
            <Text style={styles.label}>{t("talk.modelLabel")}</Text>
            <Text style={styles.mutedText}>{activeLlmLabel}</Text>
          </View>
        )}

        {roleplays.length > 0 && (
          <>
            <Text style={styles.label}>{t("talk.roleplayLabel")}</Text>
            <View style={styles.chipWrap}>
              <Pressable
                style={[styles.choiceChip, selectedRoleplayId === "" && styles.choiceChipActive]}
                onPress={() => setSelectedRoleplayId("")}
              >
                <Text style={styles.choiceChipText}>{t("talk.freeTopic")}</Text>
              </Pressable>
              {roleplays.map((rp) => (
                <Pressable
                  key={rp.id}
                  style={[
                    styles.choiceChip,
                    selectedRoleplayId === rp.id && styles.choiceChipActive,
                  ]}
                  onPress={() => setSelectedRoleplayId(rp.id)}
                >
                  <Text style={styles.choiceChipText}>{`${rp.cefr_level} · ${rp.title}`}</Text>
                </Pressable>
              ))}
            </View>
          </>
        )}

        {!selectedRoleplayId && (
          <TextInput
            style={styles.textInput}
            value={topic}
            onChangeText={setTopic}
            placeholder={t("talk.topicPlaceholder")}
            placeholderTextColor="#64748B"
          />
        )}

        <Pressable style={styles.startBtn} onPress={handleCreateSession}>
          <Text style={styles.btnTextWhite}>{t("talk.startSessionBtn")}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0B1124" },
  scroll: { flex: 1 },
  content: {
    paddingHorizontal: 18,
    paddingTop: Platform.OS === "ios" ? 18 : 16,
    paddingBottom: 36,
    gap: 12,
  },
  label: { color: "#94A3B8", fontSize: 12, fontWeight: "700" },
  toggleLink: { color: "#818CF8", fontSize: 12, fontWeight: "600" },
  mutedText: { color: "#94A3B8", fontSize: 13 },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choiceChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "#050814",
    borderColor: "#334155",
    borderWidth: 1,
  },
  choiceChipActive: { borderColor: "#818CF8", backgroundColor: "#312E81" },
  choiceChipText: { color: "#F8FAFC", fontSize: 12, fontWeight: "600" },
  textInput: {
    backgroundColor: "#050814",
    borderColor: "#334155",
    borderWidth: 1,
    borderRadius: 10,
    color: "#FFFFFF",
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
  },
  startBtn: {
    marginTop: 6,
    backgroundColor: "#6366F1",
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 12,
  },
  btnTextWhite: { color: "#FFFFFF", fontSize: 13, fontWeight: "700", textAlign: "center" },
});
