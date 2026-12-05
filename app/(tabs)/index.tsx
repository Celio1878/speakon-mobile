import { useAudioRecorder as useStudioRecorder } from "@siteed/audio-studio";
import { createAudioPlayer, requestRecordingPermissionsAsync, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useApp } from "@/context/AppContext";
import {
  CEFR_LEVELS,
  type CefrLevel,
  type PinyinDisplayMode,
  type SpeakOnLangCode,
  TIER1_LANGUAGES,
  TIER2_LANGUAGES,
} from "@/lib/languages";
import { TONE_HEX_COLORS, parsePinyinSyllables } from "@/lib/pinyin";
import type { MessageTurn } from "@/types/domain";

export default function TalkWorkspaceScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ session?: string; practice?: string }>();
  const {
    db,
    settings,
    hasActiveLlm,
    hasActiveStt,
    installedModels,
    orchestrator,
    tts,
    appLanguage,
    useEarpiece,
    setUseEarpiece,
    refreshSessions,
    refreshAnalytics,
  } = useApp();

  const [sessionId, setSessionId] = useState<string>(params.session ?? "");
  const [turns, setTurns] = useState<MessageTurn[]>([]);
  const [textDraft, setTextDraft] = useState("");
  const [practiceBanner, setPracticeBanner] = useState("");
  const [pinyinMode, setPinyinMode] = useState<PinyinDisplayMode>("full");
  const [translatedIds, setTranslatedIds] = useState<Record<string, boolean>>({});
  const [inspectTurn, setInspectTurn] = useState<MessageTurn | null>(null);

  // New session modal state
  const [setupOpen, setSetupOpen] = useState(false);
  const [showTier2, setShowTier2] = useState(false);
  const [targetLang, setTargetLang] = useState<SpeakOnLangCode>(settings.target_lang ?? "en");
  const [cefr, setCefr] = useState<CefrLevel>("A2");
  const [topic, setTopic] = useState("daily life");
  const [selectedRoleplayId, setSelectedRoleplayId] = useState("");

  // Audio & inference state
  const [isPttRecording, setIsPttRecording] = useState(false);
  const [isHandsFree, setIsHandsFree] = useState(false);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [liveStatus, setLiveStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const studioRecorder = useStudioRecorder();
  const userPlayerRef = useRef<AudioPlayer | null>(null);

  const activeLlmLabel = useMemo(() => {
    const llm =
      installedModels.find((m) => m.id === settings.active_llm_id) ??
      installedModels.find((m) => m.kind === "llm");
    return llm?.filename ?? null;
  }, [installedModels, settings.active_llm_id]);

  const roleplays = useMemo(() => db.listRoleplays(targetLang), [db, targetLang]);

  const activeSession = useMemo(
    () => (sessionId ? db.getSession(sessionId) : null),
    [db, sessionId],
  );

  useEffect(() => {
    const unsub = tts.subscribeSpeaking((speaking) => setIsAudioPlaying(speaking));
    return unsub;
  }, [tts]);

  useEffect(() => {
    if (params.session) {
      setSessionId(params.session);
    }
  }, [params.session]);

  useEffect(() => {
    if (params.practice) {
      setTextDraft(params.practice);
      setPracticeBanner(params.practice);
      setTargetLang("zh");
    }
  }, [params.practice]);

  useEffect(() => {
    void setAudioModeAsync({
      playsInSilentMode: true,
      allowsRecording: isPttRecording || isHandsFree,
      interruptionMode: "doNotMix",
      shouldPlayInBackground: false,
      shouldRouteThroughEarpiece: useEarpiece,
    }).catch(() => undefined);
  }, [isPttRecording, isHandsFree, useEarpiece]);

  useEffect(() => {
    if (!sessionId) {
      setTurns([]);
      return;
    }
    setTurns(db.listTurns(sessionId));
  }, [db, sessionId]);

  useEffect(() => {
    return () => {
      orchestrator.vad.stop();
      tts.stop();
      userPlayerRef.current?.remove();
    };
  }, [orchestrator, tts]);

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
    setIsHandsFree(false);
    setLiveStatus("");
    refreshSessions();
    setSessionId(created.id);
    setTurns([]);
    setSetupOpen(false);
  };

  const runTurn = useCallback(
    async (payload: { audioUri?: string; durationHintSec?: number; text?: string }) => {
      if (!sessionId) return;
      if (!hasActiveLlm) {
        Alert.alert(t("talk.title"), t("talk.setupPrompt"), [
          { text: t("common.cancel"), style: "cancel" },
          { text: t("talk.openModelsBtn"), onPress: () => router.push("/models") },
        ]);
        return;
      }
      setBusy(true);
      setLiveStatus(payload.audioUri ? t("talk.transcribingStatus") : t("talk.thinkingStatus"));
      try {
        await orchestrator.executeTurn({
          sessionId,
          audioUri: payload.audioUri,
          durationHintSec: payload.durationHintSec,
          text: payload.text,
          speakReply: true,
        });
        setTurns(db.listTurns(sessionId));
        if (payload.text) {
          setTextDraft("");
        }
        refreshSessions();
        refreshAnalytics();
        setLiveStatus("");
      } catch (err) {
        setLiveStatus("");
        Alert.alert(t("talk.title"), err instanceof Error ? err.message : "On-device turn failed");
      } finally {
        setBusy(false);
      }
    },
    [db, hasActiveLlm, orchestrator, refreshAnalytics, refreshSessions, sessionId, t],
  );

  const handleTogglePtt = async () => {
    if (!sessionId || busy || isHandsFree) return;
    if (!hasActiveLlm || !hasActiveStt) {
      Alert.alert(t("talk.title"), t("talk.setupPrompt"), [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("talk.openModelsBtn"), onPress: () => router.push("/models") },
      ]);
      return;
    }

    if (!isPttRecording) {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(t("talk.title"), "Microphone permission is required.");
        return;
      }
      tts.stop();
      await studioRecorder.startRecording({
        sampleRate: 16000,
        channels: 1,
        encoding: "pcm_16bit",
        output: { primary: { enabled: true } },
      });
      setIsPttRecording(true);
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } else {
      const recorded = await studioRecorder.stopRecording();
      setIsPttRecording(false);
      if (recorded?.fileUri) {
        const sec = recorded.durationMs ? Math.round((recorded.durationMs / 1000) * 100) / 100 : 0;
        await runTurn({ audioUri: recorded.fileUri, durationHintSec: sec });
      }
    }
  };

  const handleToggleHandsFree = async () => {
    if (!sessionId) return;
    if (isHandsFree) {
      await studioRecorder.stopRecording().catch(() => undefined);
      orchestrator.vad.stop();
      setIsHandsFree(false);
      setLiveStatus("");
      return;
    }
    if (!hasActiveLlm || !hasActiveStt) {
      Alert.alert(t("talk.title"), t("talk.setupPrompt"), [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("talk.openModelsBtn"), onPress: () => router.push("/models") },
      ]);
      return;
    }

    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(t("talk.title"), "Microphone permission is required.");
      return;
    }

    await orchestrator.ensureVadLoaded();
    orchestrator.vad.start({
      onSpeechStart: () => {
        tts.stop();
      },
      onStateLabel: (st) => {
        setLiveStatus(st === "speaking" ? t("talk.vadSpeaking") : t("talk.vadListening"));
      },
      onUtteranceReady: (wavUri, durationSec) => {
        void runTurn({ audioUri: wavUri, durationHintSec: durationSec });
      },
      onError: (msg) => {
        Alert.alert(t("talk.title"), msg);
      },
    });

    await studioRecorder.startRecording({
      sampleRate: 16000,
      channels: 1,
      encoding: "pcm_16bit",
      interval: 32,
      output: { primary: { enabled: false } },
      onAudioStream: async (ev) => {
        if (typeof ev.data === "string" || ev.data instanceof Float32Array || ev.data instanceof Int16Array) {
          orchestrator.vad.feedPcmChunk(ev.data);
        }
      },
    });
    setIsHandsFree(true);
    setLiveStatus(t("talk.vadListening"));
  };

  const handleReplayTurn = (turn: MessageTurn) => {
    const lang = activeSession?.target_language ?? targetLang;
    tts.speak(turn.assistant_reply, {
      language: lang,
      rate: settings.tts_speed,
      interrupt: true,
    });
  };

  const handleReplayUserAudio = (audioUri: string) => {
    try {
      tts.stop();
      userPlayerRef.current?.remove();
      const player = createAudioPlayer(audioUri, { updateInterval: 150 });
      userPlayerRef.current = player;
      player.play();
    } catch {
      Alert.alert(t("talk.title"), "Local recording unavailable");
    }
  };

  const isMandarinSession = useMemo(
    () => (activeSession?.target_language ?? targetLang) === "zh",
    [activeSession, targetLang],
  );

  return (
    <View style={styles.container}>
      {/* Top status bar */}
      <View style={styles.topBar}>
        <Pressable
          style={[styles.pill, hasActiveLlm ? styles.pillOk : styles.pillWarn]}
          onPress={() => router.push("/models")}
        >
          <Text style={styles.pillText}>
            {hasActiveLlm ? t("common.readyBadge") : t("common.setupNeededBadge")}
          </Text>
        </Pressable>

        <View style={styles.rowGap}>
          <Pressable style={styles.pillNeutral} onPress={() => setUseEarpiece(!useEarpiece)}>
            <Text style={styles.pillText}>
              {useEarpiece ? t("talk.earpieceMode") : t("talk.speakerMode")}
            </Text>
          </Pressable>
          <Pressable style={styles.newBtn} onPress={() => setSetupOpen(true)}>
            <Text style={styles.newBtnText}>{t("talk.newSessionBtn")}</Text>
          </Pressable>
        </View>
      </View>

      {!hasActiveLlm && (
        <Pressable style={styles.setupBanner} onPress={() => router.push("/models")}>
          <Text style={styles.setupBannerText}>{t("talk.setupPrompt")}</Text>
          <Text style={styles.setupBannerLink}>{t("talk.openModelsBtn")}</Text>
        </Pressable>
      )}

      {isMandarinSession && (
        <View style={styles.pinyinRow}>
          {(["full", "hanzi", "pinyin"] as const).map((mode) => (
            <Pressable
              key={mode}
              onPress={() => setPinyinMode(mode)}
              style={[styles.modeChip, pinyinMode === mode && styles.modeChipActive]}
            >
              <Text style={styles.modeChipText}>{mode.toUpperCase()}</Text>
            </Pressable>
          ))}
        </View>
      )}

      {practiceBanner ? (
        <View style={styles.practiceBannerRow}>
          <Text style={styles.practiceBannerText} numberOfLines={1}>
            {t("talk.practiceBanner", { phrase: practiceBanner })}
          </Text>
          <Pressable onPress={() => setPracticeBanner("")}>
            <Text style={styles.closeLink}>{t("common.close")}</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Transcript scroll */}
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        {turns.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>{t("talk.noSessionTitle")}</Text>
            <Text style={styles.emptyDesc}>{t("talk.noSessionDesc")}</Text>
          </View>
        ) : (
          turns.map((turn) => {
            const pinyinTokens = turn.pinyin ? parsePinyinSyllables(turn.pinyin) : [];
            const showTrans = Boolean(translatedIds[turn.id]);
            const cjkSource = turn.hanzi || turn.assistant_reply;
            const cjkMatch = cjkSource.match(/[\u4e00-\u9fff]/);
            return (
              <View key={turn.id} style={styles.turnGroup}>
                <View style={styles.userBubble}>
                  <Text style={styles.userText}>{turn.user_text}</Text>
                </View>

                <View style={styles.tutorBubble}>
                  {turn.hanzi || turn.pinyin ? (
                    <View style={{ gap: 4 }}>
                      {pinyinMode !== "pinyin" && (
                        <Text style={styles.tutorText}>{turn.hanzi || turn.assistant_reply}</Text>
                      )}
                      {pinyinMode !== "hanzi" && pinyinTokens.length > 0 && (
                        <Text style={styles.pinyinLine}>
                          {pinyinTokens.map((tok, i) => (
                            <Text key={`${tok.text}-${i}`} style={{ color: TONE_HEX_COLORS[tok.tone] }}>
                              {tok.text}
                            </Text>
                          ))}
                        </Text>
                      )}
                    </View>
                  ) : (
                    <Text style={styles.tutorText}>{turn.assistant_reply}</Text>
                  )}

                  {showTrans && turn.translation ? (
                    <Text style={styles.translationBox}>{turn.translation}</Text>
                  ) : null}

                  <View style={styles.turnActions}>
                    <Pressable style={styles.actionChip} onPress={() => handleReplayTurn(turn)}>
                      <Text style={styles.actionChipText}>{t("talk.replayBtn")}</Text>
                    </Pressable>
                    {turn.user_audio_uri ? (
                      <Pressable
                        style={styles.actionChip}
                        onPress={() => handleReplayUserAudio(turn.user_audio_uri!)}
                      >
                        <Text style={styles.actionChipText}>{t("talk.replayUserBtn")}</Text>
                      </Pressable>
                    ) : null}
                    {turn.translation ? (
                      <Pressable
                        style={styles.actionChip}
                        onPress={() =>
                          setTranslatedIds((prev) => ({ ...prev, [turn.id]: !prev[turn.id] }))
                        }
                      >
                        <Text style={styles.actionChipText}>{t("talk.translationBtn")}</Text>
                      </Pressable>
                    ) : null}
                    <Pressable style={styles.actionChip} onPress={() => setInspectTurn(turn)}>
                      <Text style={styles.actionChipText}>{t("talk.inspectSheetBtn")}</Text>
                    </Pressable>
                    {cjkMatch ? (
                      <>
                        <Pressable
                          style={styles.actionChip}
                          onPress={() =>
                            router.push({ pathname: "/studio", params: { tab: "lab", text: cjkSource } })
                          }
                        >
                          <Text style={styles.actionChipText}>{t("talk.openStudioBtn")}</Text>
                        </Pressable>
                        <Pressable
                          style={styles.actionChip}
                          onPress={() =>
                            router.push({ pathname: "/studio", params: { tab: "write", char: cjkMatch[0] } })
                          }
                        >
                          <Text style={styles.actionChipText}>{t("talk.writeCharBtn")}</Text>
                        </Pressable>
                      </>
                    ) : null}
                  </View>
                </View>
              </View>
            );
          })
        )}

        {liveStatus ? <Text style={styles.liveChip}>{liveStatus}</Text> : null}
      </ScrollView>

      {/* Bottom Voice Dock */}
      {sessionId ? (
        <View style={styles.voiceDock}>
          <View style={styles.voiceBtnRow}>
            <Pressable
              style={[styles.pttBtn, isPttRecording && styles.pttActive]}
              disabled={busy || isHandsFree}
              onPress={() => void handleTogglePtt()}
            >
              <Text style={styles.btnTextWhite}>
                {isPttRecording ? t("talk.stopSendPtt") : t("talk.holdOrTapPtt")}
              </Text>
            </Pressable>

            <Pressable
              style={[styles.wsBtn, isHandsFree && styles.wsActive]}
              disabled={busy || isPttRecording}
              onPress={() => void handleToggleHandsFree()}
            >
              <Text style={styles.btnTextWhite}>
                {isHandsFree ? t("talk.handsFreeStop") : t("talk.handsFreeStart")}
              </Text>
            </Pressable>

            {isAudioPlaying && (
              <Pressable style={styles.bargeBtn} onPress={() => tts.stop()}>
                <Text style={styles.btnTextWhite}>{t("talk.bargeInStop")}</Text>
              </Pressable>
            )}
          </View>

          <View style={styles.textRow}>
            <TextInput
              style={styles.textInput}
              value={textDraft}
              onChangeText={setTextDraft}
              placeholder={t("talk.textPlaceholder")}
              placeholderTextColor="#64748B"
            />
            <Pressable
              style={styles.sendBtn}
              disabled={busy || !textDraft.trim()}
              onPress={() => void runTurn({ text: textDraft })}
            >
              <Text style={styles.btnTextWhite}>{t("talk.sendBtn")}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* Corrections & Pronunciation Bottom Sheet Modal */}
      <Modal
        visible={Boolean(inspectTurn)}
        animationType="slide"
        transparent
        onRequestClose={() => setInspectTurn(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.sheetCard}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{t("talk.correctionsHeading")}</Text>
              <Pressable onPress={() => setInspectTurn(null)}>
                <Text style={styles.closeLink}>{t("common.close")}</Text>
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={{ gap: 10 }}>
              {inspectTurn?.corrections.length ? (
                inspectTurn.corrections.map((c, idx) => (
                  <View key={`${c.original}-${idx}`} style={styles.corrBox}>
                    <Text style={styles.corrOriginal}>{c.original}</Text>
                    <Text style={styles.corrCorrected}>{c.corrected}</Text>
                    <Text style={styles.corrExpl}>{c.explanation}</Text>
                  </View>
                ))
              ) : (
                <Text style={styles.mutedText}>{t("talk.noCorrections")}</Text>
              )}

              {inspectTurn?.pronunciation && (
                <View style={styles.pronBox}>
                  <Text style={styles.sheetTitle}>{t("talk.pronunciationHeading")}</Text>
                  <Text style={styles.pronMean}>
                    {t("talk.pronunciationMean", {
                      score: Math.round(inspectTurn.pronunciation.overall_score),
                    })}
                  </Text>
                  <View style={styles.wordWrap}>
                    {(inspectTurn.pronunciation.words ?? []).map((w, i) => (
                      <View
                        key={`${w.text}-${i}`}
                        style={[styles.wordChip, w.flagged && styles.wordChipFlagged]}
                      >
                        <Text style={styles.wordChipText}>
                          {`${w.text} (${Math.round(w.probability * 100)}%)`}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* New Session Picker Modal */}
      <Modal visible={setupOpen} animationType="slide" transparent onRequestClose={() => setSetupOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.sheetCard}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{t("talk.newSessionBtn")}</Text>
              <Pressable onPress={() => setSetupOpen(false)}>
                <Text style={styles.closeLink}>{t("common.close")}</Text>
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={{ gap: 12 }}>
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

              <Pressable style={styles.pttBtn} disabled={busy} onPress={handleCreateSession}>
                <Text style={styles.btnTextWhite}>{t("talk.startSessionBtn")}</Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#050814" },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  rowGap: { flexDirection: "row", alignItems: "center", gap: 8 },
  pill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  pillOk: { backgroundColor: "#062B22", borderColor: "#10B981" },
  pillWarn: { backgroundColor: "#2B1B07", borderColor: "#F59E0B" },
  pillNeutral: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#334155",
    backgroundColor: "#0F172A",
  },
  pillText: { color: "#F8FAFC", fontSize: 11, fontWeight: "700" },
  newBtn: { backgroundColor: "#6366F1", paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10 },
  newBtnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  setupBanner: {
    backgroundColor: "#1E1B4B",
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  setupBannerText: { color: "#E0E7FF", fontSize: 12, fontWeight: "600", flex: 1 },
  setupBannerLink: { color: "#A5B4FC", fontSize: 12, fontWeight: "800" },
  pinyinRow: { flexDirection: "row", gap: 8, paddingHorizontal: 14, paddingTop: 8 },
  modeChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#334155",
  },
  modeChipActive: { borderColor: "#818CF8", backgroundColor: "#312E81" },
  modeChipText: { color: "#E2E8F0", fontSize: 11, fontWeight: "700" },
  scroll: { flex: 1 },
  scrollContent: { padding: 14, gap: 14 },
  emptyBox: { paddingVertical: 60, alignItems: "center", gap: 8 },
  emptyTitle: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
  emptyDesc: { color: "#94A3B8", fontSize: 13, textAlign: "center" },
  turnGroup: { gap: 8 },
  userBubble: {
    alignSelf: "flex-end",
    maxWidth: "85%",
    backgroundColor: "#312E81",
    borderColor: "#4F46E5",
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
  },
  userText: { color: "#FFFFFF", fontSize: 14 },
  tutorBubble: {
    alignSelf: "flex-start",
    maxWidth: "92%",
    backgroundColor: "#0B1124",
    borderColor: "#1E293B",
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    gap: 8,
  },
  tutorText: { color: "#F1F5F9", fontSize: 15, lineHeight: 21 },
  pinyinLine: { fontSize: 14, lineHeight: 20 },
  translationBox: { color: "#CBD5E1", fontSize: 13, backgroundColor: "#050814", padding: 8, borderRadius: 8 },
  turnActions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  actionChip: {
    backgroundColor: "#111827",
    borderColor: "#334155",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  actionChipText: { color: "#A5B4FC", fontSize: 11, fontWeight: "600" },
  liveChip: { color: "#A5B4FC", fontSize: 12, fontStyle: "italic" },
  voiceDock: {
    borderTopWidth: 1,
    borderTopColor: "#1E293B",
    backgroundColor: "#070B18",
    padding: 12,
    gap: 10,
  },
  voiceBtnRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  pttBtn: { backgroundColor: "#6366F1", paddingHorizontal: 14, paddingVertical: 11, borderRadius: 12 },
  pttActive: { backgroundColor: "#E11D48" },
  wsBtn: { backgroundColor: "#0F172A", borderWidth: 1, borderColor: "#334155", paddingHorizontal: 14, paddingVertical: 11, borderRadius: 12 },
  wsActive: { backgroundColor: "#065F46", borderColor: "#10B981" },
  bargeBtn: { backgroundColor: "#B45309", paddingHorizontal: 12, paddingVertical: 11, borderRadius: 12 },
  btnTextWhite: { color: "#FFFFFF", fontSize: 12, fontWeight: "700", textAlign: "center" },
  textRow: { flexDirection: "row", gap: 8 },
  textInput: {
    flex: 1,
    backgroundColor: "#050814",
    borderColor: "#334155",
    borderWidth: 1,
    borderRadius: 10,
    color: "#FFFFFF",
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
  },
  sendBtn: { backgroundColor: "#1E293B", paddingHorizontal: 14, borderRadius: 10, justifyContent: "center" },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" },
  sheetCard: {
    maxHeight: "82%",
    backgroundColor: "#090F22",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 18,
    gap: 12,
  },
  sheetHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sheetTitle: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
  closeLink: { color: "#818CF8", fontSize: 13, fontWeight: "700" },
  corrBox: { backgroundColor: "#1E1B10", borderColor: "#78350F", borderWidth: 1, borderRadius: 12, padding: 10, gap: 4 },
  corrOriginal: { color: "#FDA4AF", fontSize: 13, textDecorationLine: "line-through" },
  corrCorrected: { color: "#6EE7B7", fontSize: 13, fontWeight: "700" },
  corrExpl: { color: "#E2E8F0", fontSize: 12 },
  mutedText: { color: "#94A3B8", fontSize: 13 },
  pronBox: { gap: 8, paddingTop: 6 },
  pronMean: { color: "#34D399", fontSize: 13, fontWeight: "700" },
  wordWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  wordChip: { backgroundColor: "#0F172A", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  wordChipFlagged: { backgroundColor: "#451A03", borderColor: "#F59E0B", borderWidth: 1 },
  wordChipText: { color: "#E2E8F0", fontSize: 12 },
  label: { color: "#94A3B8", fontSize: 12, fontWeight: "700" },
  toggleLink: { color: "#818CF8", fontSize: 12, fontWeight: "600" },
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
  practiceBannerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#1E1B4B",
    borderBottomWidth: 1,
    borderBottomColor: "#4F46E5",
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 8,
  },
  practiceBannerText: { color: "#E0E7FF", fontSize: 12, fontWeight: "600", flex: 1 },
});
