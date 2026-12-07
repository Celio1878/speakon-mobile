import { Ionicons } from "@expo/vector-icons";
import { useAudioRecorder as useStudioRecorder } from "@siteed/audio-studio";
import {
  createAudioPlayer,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  type AudioPlayer,
} from "expo-audio";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import {
  KeyboardAvoidingView,
  KeyboardController,
  useKeyboardState,
} from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Badge,
  Button,
  Card,
  ScreenHeader,
  SegmentedControl,
  VoiceOrbButton,
} from "@/components/ui";
import { useApp } from "@/context/AppContext";
import type { ConversationStyle } from "@/engine/prompts";
import { type VadPatiencePreset, getPostTtsCooldownMs } from "@/engine/vadPure";
import { computePcmRms } from "@/engine/vadSession";
import { formatDurationHuman, formatLatencyMs } from "@/lib/formatters";
import { type PinyinDisplayMode } from "@/lib/languages";
import { parsePinyinSyllables } from "@/lib/pinyin";
import { resolveTalkDockVisibility } from "@/lib/uiLayout";
import { useTheme } from "@/theme/ThemeContext";
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, getCardShadowStyle } from "@/theme/tokens";
import type { MessageTurn, RoleplayPreset } from "@/types/domain";

const WAVE_BAR_FACTORS = [0.42, 0.7, 0.94, 1.0, 0.88, 0.64, 0.4];

export default function TalkWorkspaceScreen() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ session?: string; practice?: string }>();
  const {
    db,
    settings,
    sessions,
    installedModels,
    hasActiveLlm,
    hasActiveStt,
    orchestrator,
    tts,
    useEarpiece,
    setUseEarpiece,
    updateSettings,
    activeSessionId,
    setActiveSessionId,
    refreshSessions,
    refreshAnalytics,
  } = useApp();

  const [sessionId, setSessionId] = useState<string>(params.session || activeSessionId || "");
  const [turns, setTurns] = useState<MessageTurn[]>([]);
  const [textDraft, setTextDraft] = useState("");
  const [practiceBanner, setPracticeBanner] = useState("");
  const [pinyinMode, setPinyinMode] = useState<PinyinDisplayMode>("full");
  const [translatedIds, setTranslatedIds] = useState<Record<string, boolean>>({});
  const [translatingIds, setTranslatingIds] = useState<Record<string, boolean>>({});
  const [composerOpen, setComposerOpen] = useState(false);

  // Audio & streaming inference state
  const [isPttRecording, setIsPttRecording] = useState(false);
  const [isHandsFree, setIsHandsFree] = useState(false);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [liveStatus, setLiveStatus] = useState("");
  const [micLevel, setMicLevel] = useState(0);
  const [silenceProgress, setSilenceProgress] = useState(0);
  const [silenceRemainingMs, setSilenceRemainingMs] = useState(0);
  const [shadowTurnId, setShadowTurnId] = useState<string | null>(null);
  const [shadowBusyId, setShadowBusyId] = useState<string | null>(null);
  const [shadowResults, setShadowResults] = useState<
    Record<string, { score: number; transcript: string }>
  >({});
  const [pendingUserText, setPendingUserText] = useState("");
  const [streamingReply, setStreamingReply] = useState("");
  const [busy, setBusy] = useState(false);

  const studioRecorder = useStudioRecorder();
  const userPlayerRef = useRef<AudioPlayer | null>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const textInputRef = useRef<ComponentRef<typeof TextInput> | null>(null);
  const lastLevelUpdateRef = useRef(0);
  const isKeyboardVisible = useKeyboardState((state) => state.isVisible);
  const keyboardHeight = useKeyboardState((state) => state.height);

  const updateMicLevelThrottled = useCallback((lvl: number) => {
    const now = Date.now();
    if (now - lastLevelUpdateRef.current < 65) return;
    lastLevelUpdateRef.current = now;
    setMicLevel(Math.max(0.06, Math.min(1, lvl)));
  }, []);

  // Half-duplex VAD & echo-guard refs
  const turnInFlightRef = useRef(false);
  const ttsSpeakingRef = useRef(false);
  const isHandsFreeRef = useRef(false);
  const useEarpieceRef = useRef(useEarpiece);
  const patienceRef = useRef<VadPatiencePreset>(settings.vad_patience);
  const lastTutorReplyRef = useRef("");
  const lastTtsEndAtRef = useRef(0);

  useEffect(() => {
    useEarpieceRef.current = useEarpiece;
  }, [useEarpiece]);

  useEffect(() => {
    patienceRef.current = settings.vad_patience;
    orchestrator.vad.setPatience(settings.vad_patience);
  }, [orchestrator, settings.vad_patience]);

  useEffect(() => {
    isHandsFreeRef.current = isHandsFree;
  }, [isHandsFree]);

  const syncVadGate = useCallback(
    (customCooldownMs?: number) => {
      if (!isHandsFreeRef.current) return;
      if (turnInFlightRef.current || ttsSpeakingRef.current) {
        orchestrator.vad.setMuted(true);
      } else {
        const cooldown =
          customCooldownMs ?? getPostTtsCooldownMs(patienceRef.current, useEarpieceRef.current);
        orchestrator.vad.setMuted(false, cooldown);
      }
    },
    [orchestrator],
  );

  const activeSession = useMemo(
    () => (sessionId ? db.getSession(sessionId) : null),
    [db, sessionId],
  );

  const activeLlmLabel = useMemo(() => {
    const llm =
      installedModels.find((m) => m.id === settings.active_llm_id) ??
      installedModels.find((m) => m.kind === "llm");
    return llm?.filename ?? null;
  }, [installedModels, settings.active_llm_id]);

  const quickRoleplays = useMemo(
    () => db.listRoleplays(settings.target_lang).slice(0, 4),
    [db, settings.target_lang],
  );

  useEffect(() => {
    const unsub = tts.subscribeSpeaking((speaking) => {
      const wasSpeaking = ttsSpeakingRef.current;
      ttsSpeakingRef.current = speaking;
      if (wasSpeaking && !speaking) {
        lastTtsEndAtRef.current = Date.now();
        if (isHandsFreeRef.current && !turnInFlightRef.current) {
          void Haptics.selectionAsync().catch(() => undefined);
        }
      }
      setIsAudioPlaying(speaking);
      syncVadGate();
    });
    return unsub;
  }, [syncVadGate, tts]);

  useEffect(() => {
    if (params.session) {
      setSessionId(params.session);
      setActiveSessionId(params.session);
    }
  }, [params.session, setActiveSessionId]);

  useEffect(() => {
    if (activeSessionId && activeSessionId !== sessionId) {
      if (isHandsFreeRef.current) {
        void studioRecorder.stopRecording().catch(() => undefined);
      }
      orchestrator.vad.stop();
      isHandsFreeRef.current = false;
      setIsHandsFree(false);
      setLiveStatus("");
      setPendingUserText("");
      setStreamingReply("");
      setSessionId(activeSessionId);
    }
  }, [activeSessionId, orchestrator, sessionId, studioRecorder]);

  useEffect(() => {
    if (params.practice) {
      setTextDraft(params.practice);
      setPracticeBanner(params.practice);
      setComposerOpen(true);
    }
  }, [params.practice]);

  useEffect(() => {
    void setAudioModeAsync({
      playsInSilentMode: true,
      allowsRecording: isPttRecording || isHandsFree || shadowTurnId !== null,
      interruptionMode: "doNotMix",
      shouldPlayInBackground: false,
      shouldRouteThroughEarpiece: useEarpiece,
    }).catch(() => undefined);
  }, [isPttRecording, isHandsFree, shadowTurnId, useEarpiece]);

  useEffect(() => {
    if (!sessionId) {
      setTurns([]);
      lastTutorReplyRef.current = "";
      return;
    }
    const loaded = db.listTurns(sessionId);
    setTurns(loaded);
    lastTutorReplyRef.current = loaded[loaded.length - 1]?.assistant_reply ?? "";
  }, [db, sessionId]);

  useEffect(() => {
    if (turns.length > 0 || pendingUserText || streamingReply) {
      requestAnimationFrame(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      });
    }
  }, [turns.length, pendingUserText, streamingReply]);

  useEffect(() => {
    if (!isKeyboardVisible) return;
    if (turns.length > 0 || pendingUserText || streamingReply) {
      const timer = setTimeout(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      }, 120);
      return () => clearTimeout(timer);
    }
  }, [isKeyboardVisible, turns.length, pendingUserText, streamingReply]);

  useEffect(() => {
    return () => {
      orchestrator.vad.stop();
      tts.stop();
      userPlayerRef.current?.remove();
    };
  }, [orchestrator, tts]);

  const runTurn = useCallback(
    async (payload: {
      audioUri?: string;
      pcm16?: Int16Array;
      saveUserAudio?: () => string;
      durationHintSec?: number;
      text?: string;
      sessionIdOverride?: string;
    }) => {
      const targetSessionId = payload.sessionIdOverride ?? sessionId;
      if (!targetSessionId || turnInFlightRef.current) return;
      if (!hasActiveLlm) {
        Alert.alert(t("talk.title"), t("talk.setupPrompt"), [
          { text: t("common.cancel"), style: "cancel" },
          { text: t("talk.openModelsBtn"), onPress: () => router.push("/models") },
        ]);
        return;
      }

      turnInFlightRef.current = true;
      syncVadGate();
      setBusy(true);
      setPendingUserText(payload.text?.trim() ?? "");
      setStreamingReply("");
      setLiveStatus(
        payload.audioUri || payload.pcm16
          ? t("talk.transcribingStatus")
          : t("talk.thinkingStatus"),
      );

      try {
        const created = await orchestrator.executeTurn({
          sessionId: targetSessionId,
          audioUri: payload.audioUri,
          pcm16: payload.pcm16,
          saveUserAudio: payload.saveUserAudio,
          durationHintSec: payload.durationHintSec,
          text: payload.text,
          speakReply: true,
          lastTutorReply: lastTutorReplyRef.current,
          msSinceTtsEnded: Date.now() - lastTtsEndAtRef.current,
          onUserTranscript: (recognized) => {
            setPendingUserText(recognized);
            setLiveStatus(t("talk.thinkingStatus"));
          },
          onPartialReply: (partial) => {
            setStreamingReply(partial);
          },
        });

        if (created) {
          lastTutorReplyRef.current = created.assistant_reply;
          setTurns(db.listTurns(targetSessionId));
          if (payload.text) {
            setTextDraft("");
          }
          refreshSessions();
          refreshAnalytics();
        }
        setLiveStatus("");
      } catch (err) {
        setLiveStatus("");
        Alert.alert(t("talk.title"), err instanceof Error ? err.message : "On-device turn failed");
      } finally {
        setPendingUserText("");
        setStreamingReply("");
        setBusy(false);
        turnInFlightRef.current = false;
        syncVadGate();
      }
    },
    [
      db,
      hasActiveLlm,
      orchestrator,
      refreshAnalytics,
      refreshSessions,
      sessionId,
      syncVadGate,
      t,
    ],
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
        interval: 80,
        streamFormat: "float32",
        android: { audioSource: "voiceRecognition" },
        output: { primary: { enabled: true } },
        onAudioStream: async (ev) => {
          if (
            typeof ev.data === "string" ||
            ev.data instanceof Float32Array ||
            ev.data instanceof Int16Array
          ) {
            updateMicLevelThrottled(computePcmRms(ev.data) * 5.5);
          }
        },
      });
      setIsPttRecording(true);
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } else {
      const recorded = await studioRecorder.stopRecording();
      setIsPttRecording(false);
      setMicLevel(0);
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
      isHandsFreeRef.current = false;
      setIsHandsFree(false);
      setLiveStatus("");
      setMicLevel(0);
      setSilenceProgress(0);
      setSilenceRemainingMs(0);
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
    isHandsFreeRef.current = true;
    orchestrator.vad.start(
      {
        onStateLabel: (st) => {
          if (st === "paused") {
            setMicLevel(0);
            setSilenceProgress(0);
            setSilenceRemainingMs(0);
            setLiveStatus(t("talk.vadPaused"));
          } else if (st === "speaking") {
            setLiveStatus(t("talk.vadSpeaking"));
          } else {
            setSilenceProgress(0);
            setSilenceRemainingMs(0);
            setLiveStatus(t("talk.vadListening"));
          }
        },
        onSilenceProgress: (progress, remainingMs) => {
          setSilenceProgress(progress);
          setSilenceRemainingMs(remainingMs);
        },
        onLevel: (lvl) => {
          updateMicLevelThrottled(lvl);
        },
        onUtteranceReady: ({ pcm16, durationSec, saveWavFile }) => {
          if (turnInFlightRef.current || ttsSpeakingRef.current) return;
          setSilenceProgress(0);
          setSilenceRemainingMs(0);
          void runTurn({
            pcm16,
            durationHintSec: durationSec,
            saveUserAudio: saveWavFile,
          });
        },
        onError: (msg) => {
          Alert.alert(t("talk.title"), msg);
        },
      },
      settings.vad_patience,
    );
    syncVadGate();

    await studioRecorder.startRecording({
      sampleRate: 16000,
      channels: 1,
      encoding: "pcm_16bit",
      interval: 80,
      streamFormat: "float32",
      android: {
        audioFocusStrategy: "communication",
        audioSource: "voiceRecognition",
      },
      ios: {
        audioSession: {
          category: "PlayAndRecord",
          mode: "VoiceChat",
          categoryOptions: ["DefaultToSpeaker", "AllowBluetooth"],
        },
      },
      output: { primary: { enabled: false } },
      onAudioStream: async (ev) => {
        if (
          typeof ev.data === "string" ||
          ev.data instanceof Float32Array ||
          ev.data instanceof Int16Array
        ) {
          orchestrator.vad.feedPcmChunk(ev.data);
        }
      },
    });
    setIsHandsFree(true);
    setLiveStatus(
      turnInFlightRef.current || ttsSpeakingRef.current
        ? t("talk.vadPaused")
        : t("talk.vadListening"),
    );
  };

  const handleStopAudio = () => {
    tts.stop();
    syncVadGate(150);
  };

  const handleStartPracticeBanner = () => {
    const phrase = practiceBanner.trim();
    if (!phrase) return;
    setPracticeBanner("");
    const hasCjk = /[\u4e00-\u9fff]/.test(phrase);
    if (!sessionId || (hasCjk && activeSession?.target_language !== "zh")) {
      const created = db.createSession({
        target_language: hasCjk
          ? "zh"
          : (activeSession?.target_language ?? settings.target_lang ?? "en"),
        native_language: settings.native_lang ?? "en",
        cefr_level: activeSession?.cefr_level ?? "A2",
        topic: phrase.slice(0, 60),
      });
      setSessionId(created.id);
      setActiveSessionId(created.id);
      refreshSessions();
      void runTurn({ text: phrase, sessionIdOverride: created.id });
      return;
    }
    void runTurn({ text: phrase });
  };

  const handleQuickStartRoleplay = (rp: RoleplayPreset) => {
    const created = db.createSession({
      target_language: rp.language,
      native_language: settings.native_lang ?? "en",
      cefr_level: rp.cefr_level,
      topic: rp.topic,
      roleplay_preset_id: rp.id,
      model_name: activeLlmLabel,
      title: rp.title,
    });
    orchestrator.vad.stop();
    tts.stop();
    orchestrator.seedSessionStarter(created.id, true);
    refreshSessions();
    setActiveSessionId(created.id);
    setSessionId(created.id);
    void Haptics.selectionAsync().catch(() => undefined);
  };

  const cyclePatience = () => {
    const order: VadPatiencePreset[] = ["quick", "natural", "patient"];
    const next = order[(order.indexOf(settings.vad_patience) + 1) % order.length];
    updateSettings({ vad_patience: next });
    void Haptics.selectionAsync().catch(() => undefined);
  };

  const cycleConversationStyle = () => {
    const order: ConversationStyle[] = ["chat", "coach", "immersive"];
    const next = order[(order.indexOf(settings.conversation_style) + 1) % order.length];
    updateSettings({ conversation_style: next });
    void Haptics.selectionAsync().catch(() => undefined);
  };

  const patienceLabel =
    settings.vad_patience === "quick"
      ? t("talk.patienceQuickShort")
      : settings.vad_patience === "patient"
        ? t("talk.patiencePatientShort")
        : t("talk.patienceNaturalShort");

  const styleLabel =
    settings.conversation_style === "coach"
      ? t("talk.styleCoachShort")
      : settings.conversation_style === "immersive"
        ? t("talk.styleRoleplayShort")
        : t("talk.styleChatShort");

  const currentTargetLang =
    activeSession?.target_language ?? (params.practice ? "zh" : settings.target_lang ?? "en");

  const handleReplayTurn = (turn: MessageTurn) => {
    tts.speak(turn.assistant_reply, {
      language: currentTargetLang,
      rate: settings.tts_speed,
      interrupt: true,
    });
  };

  const handleToggleTranslation = async (turn: MessageTurn) => {
    const currentlyShown = Boolean(translatedIds[turn.id]);
    setTranslatedIds((prev) => ({ ...prev, [turn.id]: !currentlyShown }));

    if (currentlyShown || turn.translation.trim() || translatingIds[turn.id] || !sessionId) {
      return;
    }
    if (!hasActiveLlm) {
      return;
    }

    setTranslatingIds((prev) => ({ ...prev, [turn.id]: true }));
    try {
      await orchestrator.translateTurn(sessionId, turn.id);
      setTurns(db.listTurns(sessionId));
    } catch (err) {
      Alert.alert(
        t("talk.title"),
        err instanceof Error ? err.message : "Translation failed",
      );
    } finally {
      setTranslatingIds((prev) => ({ ...prev, [turn.id]: false }));
    }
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

  const handleShadowTurn = async (turn: MessageTurn) => {
    if (busy || isHandsFree || isPttRecording) return;
    if (!hasActiveStt) {
      Alert.alert(t("talk.title"), t("talk.setupPrompt"));
      return;
    }

    if (shadowTurnId === turn.id) {
      const recorded = await studioRecorder.stopRecording();
      setShadowTurnId(null);
      setMicLevel(0);
      if (!recorded?.fileUri) return;
      setShadowBusyId(turn.id);
      try {
        const sec = recorded.durationMs ? Math.round((recorded.durationMs / 1000) * 100) / 100 : 1.5;
        const result = await orchestrator.scoreShadowAttempt({
          referenceText: turn.assistant_reply,
          audioUri: recorded.fileUri,
          language: currentTargetLang,
          durationSec: sec,
        });
        setShadowResults((prev) => ({
          ...prev,
          [turn.id]: { score: result.score, transcript: result.transcript },
        }));
      } catch (err) {
        Alert.alert(t("talk.title"), err instanceof Error ? err.message : "Shadow scoring failed");
      } finally {
        setShadowBusyId(null);
      }
      return;
    }

    if (shadowTurnId) {
      await studioRecorder.stopRecording().catch(() => undefined);
      setShadowTurnId(null);
    }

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
      interval: 80,
      streamFormat: "float32",
      android: { audioSource: "voiceRecognition" },
      output: { primary: { enabled: true } },
      onAudioStream: async (ev) => {
        if (
          typeof ev.data === "string" ||
          ev.data instanceof Float32Array ||
          ev.data instanceof Int16Array
        ) {
          updateMicLevelThrottled(computePcmRms(ev.data) * 5.5);
        }
      },
    });
    setShadowTurnId(turn.id);
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const isMandarinSession = useMemo(() => currentTargetLang === "zh", [currentTargetLang]);
  const sessionStats = useMemo(() => {
    const userTurns = turns.filter((item) => item.user_text.trim().length > 0);
    const totalSec = userTurns.reduce((sum, item) => sum + (item.duration_sec || 0), 0);
    return { turnCount: userTurns.length, totalSec };
  }, [turns]);

  const { showComposer, showVoiceOrbRow } = resolveTalkDockVisibility({
    composerOpen,
    isKeyboardVisible,
  });
  const hasDraft = textDraft.trim().length > 0;
  const showWaveform = isPttRecording || isHandsFree || shadowTurnId !== null;
  const lastSession = sessions[0] ?? null;

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: c.bgCanvas }]}
      behavior="padding"
      automaticOffset
    >
      {/* Unified Compact Header */}
      <ScreenHeader
        compact
        leftSlot={
          <Badge
            dot
            tone={hasActiveLlm ? "success" : "warning"}
            label={
              hasActiveLlm
                ? t("common.readyTierBadge", { tier: settings.active_tier.toUpperCase() })
                : t("common.setupNeededBadge")
            }
            onPress={() => router.push("/models")}
          />
        }
        rightSlot={
          <View style={styles.rowGap}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={useEarpiece ? t("talk.earpieceMode") : t("talk.speakerMode")}
              onPress={() => setUseEarpiece(!useEarpiece)}
              style={({ pressed }) => [
                styles.audioRouteBtn,
                {
                  backgroundColor: pressed ? c.bgSurfaceHover : c.bgSurfaceSubtle,
                  borderColor: c.borderStrong,
                },
              ]}
            >
              <Ionicons
                name={useEarpiece ? "ear-outline" : "volume-high-outline"}
                size={15}
                color={c.textPrimary}
              />
              <Text style={[styles.audioRouteText, { color: c.textPrimary }]}>
                {useEarpiece ? t("talk.earpieceMode") : t("talk.speakerMode")}
              </Text>
            </Pressable>
            <Button
              size="sm"
              icon="add"
              label={t("talk.newSessionBtn")}
              onPress={() => router.push("/modals/session-setup")}
            />
          </View>
        }
      />

      {/* Unified Active Session & Mandarin Pinyin Strip */}
      {activeSession ? (
        <View
          style={[
            styles.sessionStrip,
            { backgroundColor: c.bgSurface, borderBottomColor: c.borderSubtle },
          ]}
        >
          <View style={styles.sessionMetaLeft}>
            <Badge
              tone="accent"
              label={`${activeSession.target_language.toUpperCase()} · ${activeSession.cefr_level}`}
            />
            <Text style={[styles.sessionTopic, { color: c.textPrimary }]} numberOfLines={1}>
              {activeSession.topic}
            </Text>
          </View>
          <View style={styles.sessionMetaRight}>
            <Text style={[styles.sessionStatText, TABULAR_NUMS, { color: c.textMuted }]}>
              {t("talk.sessionTurns", { count: sessionStats.turnCount })} ·{" "}
              {formatDurationHuman(sessionStats.totalSec)}
            </Text>
            {isMandarinSession ? (
              <View style={styles.pinyinInlineWrap}>
                <SegmentedControl
                  compact
                  value={pinyinMode}
                  onChange={setPinyinMode}
                  options={[
                    { value: "full", label: t("talk.pinyinShortFull") },
                    { value: "hanzi", label: t("talk.pinyinShortHanzi") },
                    { value: "pinyin", label: t("talk.pinyinShortPinyin") },
                  ]}
                />
              </View>
            ) : null}
          </View>
          <View style={styles.quickCtrlRow}>
            <Pressable
              onPress={cyclePatience}
              style={[
                styles.quickCtrlPill,
                { backgroundColor: c.bgSurfaceSubtle, borderColor: c.borderStrong },
              ]}
            >
              <Ionicons name="timer-outline" size={12} color={c.accentText} />
              <Text style={[styles.quickCtrlText, { color: c.textSecondary }]}>
                {patienceLabel}
              </Text>
            </Pressable>
            <Pressable
              onPress={cycleConversationStyle}
              style={[
                styles.quickCtrlPill,
                { backgroundColor: c.bgSurfaceSubtle, borderColor: c.borderStrong },
              ]}
            >
              <Ionicons name="chatbubbles-outline" size={12} color={c.accentText} />
              <Text style={[styles.quickCtrlText, { color: c.textSecondary }]}>
                {styleLabel}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* Setup Banner */}
      {!hasActiveLlm ? (
        <Pressable
          onPress={() => router.push("/models")}
          style={[
            styles.bannerStrip,
            { backgroundColor: c.warmSoft, borderBottomColor: c.warmBorder },
          ]}
        >
          <Ionicons name="sparkles-outline" size={16} color={c.warmText} />
          <Text style={[styles.bannerText, { color: c.warmText }]} numberOfLines={2}>
            {t("talk.setupPrompt")}
          </Text>
          <Ionicons name="chevron-forward" size={16} color={c.warmText} />
        </Pressable>
      ) : null}

      {/* Studio Practice Banner */}
      {practiceBanner ? (
        <View
          style={[
            styles.bannerStrip,
            { backgroundColor: c.accentSoft, borderBottomColor: c.accentBorder },
          ]}
        >
          <Ionicons name="book-outline" size={15} color={c.accentText} />
          <Text style={[styles.bannerText, { color: c.accentText }]} numberOfLines={1}>
            {t("talk.practiceBanner", { phrase: practiceBanner })}
          </Text>
          <Button
            size="sm"
            label={t("talk.startPracticeBtn")}
            disabled={busy || !hasActiveLlm}
            onPress={handleStartPracticeBanner}
          />
          <Pressable hitSlop={8} onPress={() => setPracticeBanner("")}>
            <Ionicons name="close" size={18} color={c.accentText} />
          </Pressable>
        </View>
      ) : null}

      {/* Transcript or Quick-Start Empty State */}
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
      >
        {turns.length === 0 && !pendingUserText && !streamingReply ? (
          <View style={styles.emptyWrap}>
            <Card style={styles.heroCard}>
              <View style={[styles.heroEmblem, { backgroundColor: c.accentSoft, borderColor: c.accentBorder }]}>
                <Ionicons name="mic" size={26} color={c.accentText} />
              </View>
              <Text style={[TYPOGRAPHY.title, { color: c.textPrimary, textAlign: "center" }]}>
                {t("talk.noSessionTitle")}
              </Text>
              <Text style={[TYPOGRAPHY.body, { color: c.textSecondary, textAlign: "center" }]}>
                {t("talk.noSessionDesc")}
              </Text>
              <View style={styles.heroBtnStack}>
                <Button
                  size="lg"
                  fullWidth
                  icon="add-circle-outline"
                  label={t("talk.newSessionBtn")}
                  onPress={() => router.push("/modals/session-setup")}
                />
                {lastSession ? (
                  <Button
                    size="md"
                    variant="soft"
                    fullWidth
                    icon="play-outline"
                    label={t("talk.resumeLastBtn", { title: lastSession.title })}
                    onPress={() => {
                      setSessionId(lastSession.id);
                      setActiveSessionId(lastSession.id);
                    }}
                  />
                ) : null}
              </View>
            </Card>

            {quickRoleplays.length > 0 ? (
              <View style={styles.quickSection}>
                <Text style={[TYPOGRAPHY.micro, { color: c.textMuted, textTransform: "uppercase" }]}>
                  {t("talk.quickScenariosTitle")}
                </Text>
                <View style={styles.quickGrid}>
                  {quickRoleplays.map((rp) => (
                    <Card
                      key={rp.id}
                      onPress={() => handleQuickStartRoleplay(rp)}
                      style={styles.quickCard}
                    >
                      <View style={styles.quickCardTop}>
                        <Badge tone="accent" label={`${rp.language.toUpperCase()} · ${rp.cefr_level}`} />
                        <Ionicons name="arrow-forward-circle-outline" size={18} color={c.accentText} />
                      </View>
                      <Text style={[TYPOGRAPHY.bodyMedium, { color: c.textPrimary }]} numberOfLines={1}>
                        {rp.title}
                      </Text>
                      <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary }]} numberOfLines={2}>
                        {rp.description}
                      </Text>
                    </Card>
                  ))}
                </View>
              </View>
            ) : null}
          </View>
        ) : (
          turns.map((turn) => {
            const hasUserSpeech = turn.user_text.trim().length > 0;
            const pinyinTokens = turn.pinyin ? parsePinyinSyllables(turn.pinyin) : [];
            const showTrans = Boolean(translatedIds[turn.id]);
            const isTranslating = Boolean(translatingIds[turn.id]);
            const cjkSource = turn.hanzi || turn.assistant_reply;
            const cjkMatch = cjkSource.match(/[\u4e00-\u9fff]/);
            const latencyText = formatLatencyMs(
              turn.latency_ms?.ttfa_ms ?? turn.latency_ms?.total_ms ?? turn.latency_ms?.llm_ms,
            );

            return (
              <View key={turn.id} style={styles.turnGroup}>
                {hasUserSpeech ? (
                  <View
                    style={[
                      styles.userBubble,
                      {
                        backgroundColor: c.userBubbleBg,
                        borderColor: c.userBubbleBorder,
                      },
                    ]}
                  >
                    <View style={styles.speakerHeaderRow}>
                      <Text style={[styles.speakerLabel, { color: c.userBubbleMeta }]}>
                        {t("talk.youLabel")}
                      </Text>
                      {turn.pronunciation ? (
                        <View
                          style={[
                            styles.scoreBadge,
                            {
                              backgroundColor: "rgba(255,255,255,0.16)",
                              borderColor: "rgba(255,255,255,0.28)",
                            },
                          ]}
                        >
                          <Text style={[styles.scoreBadgeText, TABULAR_NUMS, { color: c.userBubbleText }]}>
                            {Math.round(turn.pronunciation.overall_score)}%
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={[styles.userText, { color: c.userBubbleText }]}>{turn.user_text}</Text>
                    {turn.pronunciation?.flagged_words &&
                    turn.pronunciation.flagged_words.length > 0 ? (
                      <View style={styles.flaggedRow}>
                        {turn.pronunciation.flagged_words.slice(0, 4).map((fw, idx) => (
                          <View
                            key={`${fw}-${idx}`}
                            style={[
                              styles.flaggedChip,
                              { backgroundColor: c.warmSoft, borderColor: c.warmBorder },
                            ]}
                          >
                            <Text style={[styles.flaggedChipText, { color: c.warmText }]}>{fw}</Text>
                          </View>
                        ))}
                      </View>
                    ) : null}
                  </View>
                ) : null}

                <View
                  style={[
                    styles.tutorBubble,
                    {
                      backgroundColor: c.tutorBubbleBg,
                      borderColor: c.tutorBubbleBorder,
                    },
                    getCardShadowStyle(theme),
                  ]}
                >
                  <View style={styles.speakerHeaderRow}>
                    <View style={styles.tutorTitleRow}>
                      <View style={[styles.tutorDot, { backgroundColor: c.accentPrimary }]} />
                      <Text style={[styles.speakerLabel, { color: c.accentText }]}>
                        {t("talk.tutorLabel")}
                      </Text>
                    </View>
                    {latencyText ? (
                      <Text style={[styles.latencyPill, TABULAR_NUMS, { color: c.textMuted }]}>
                        {turn.latency_ms?.ttfa_ms
                          ? `${latencyText} ${t("talk.ttfaShort")}`
                          : latencyText}
                      </Text>
                    ) : null}
                  </View>

                  {turn.hanzi || turn.pinyin ? (
                    <View style={{ gap: 4 }}>
                      {pinyinMode !== "pinyin" ? (
                        <Text style={[TYPOGRAPHY.hanziBody, { color: c.textPrimary }]}>
                          {turn.hanzi || turn.assistant_reply}
                        </Text>
                      ) : null}
                      {pinyinMode !== "hanzi" && pinyinTokens.length > 0 ? (
                        <Text style={styles.pinyinLine}>
                          {pinyinTokens.map((tok, i) => (
                            <Text
                              key={`${tok.text}-${i}`}
                              style={{ color: c.tones[tok.tone], fontWeight: "600" }}
                            >
                              {tok.text}
                            </Text>
                          ))}
                        </Text>
                      ) : null}
                    </View>
                  ) : (
                    <Text style={[TYPOGRAPHY.body, { color: c.textPrimary }]}>
                      {turn.assistant_reply}
                    </Text>
                  )}

                  {turn.corrections.length > 0 ? (
                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: "/modals/turn-feedback",
                          params: { sessionId, turnId: turn.id },
                        })
                      }
                      style={[
                        styles.inlineCorrectionBox,
                        { backgroundColor: c.warmSoft, borderColor: c.warmBorder },
                      ]}
                    >
                      <View style={styles.correctionTop}>
                        <Ionicons name="create-outline" size={13} color={c.warmText} />
                        <Text style={[styles.inlineCorrectionLabel, { color: c.warmText }]}>
                          {t("talk.correctionsCount", { count: turn.corrections.length })}
                        </Text>
                        <Ionicons name="chevron-forward" size={13} color={c.warmText} />
                      </View>
                      <Text
                        style={[styles.inlineCorrectionPreview, { color: c.textPrimary }]}
                        numberOfLines={1}
                      >
                        {turn.corrections[0].original} → {turn.corrections[0].corrected}
                      </Text>
                    </Pressable>
                  ) : null}

                  {showTrans ? (
                    isTranslating && !turn.translation ? (
                      <View style={[styles.insetNoteBox, { backgroundColor: c.bgSurfaceSubtle }]}>
                        <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary }]}>
                          {t("talk.translatingStatus")}
                        </Text>
                      </View>
                    ) : turn.translation ? (
                      <View style={[styles.insetNoteBox, { backgroundColor: c.bgSurfaceSubtle }]}>
                        <Text style={[TYPOGRAPHY.caption, { color: c.textPrimary, fontSize: 13 }]}>
                          {turn.translation}
                        </Text>
                      </View>
                    ) : null
                  ) : null}

                  {shadowResults[turn.id] ? (
                    <View
                      style={[
                        styles.shadowResultBox,
                        { backgroundColor: c.successSoft, borderColor: c.successBorder },
                      ]}
                    >
                      <Text style={[styles.shadowResultScore, TABULAR_NUMS, { color: c.successText }]}>
                        {t("talk.shadowScoreLabel", {
                          score: Math.round(shadowResults[turn.id].score),
                        })}
                      </Text>
                      {shadowResults[turn.id].transcript ? (
                        <Text style={[TYPOGRAPHY.caption, { color: c.textPrimary }]}>
                          {shadowResults[turn.id].transcript}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}

                  {/* Primary Action Row */}
                  <View style={styles.turnActions}>
                    <Pressable
                      onPress={() => handleReplayTurn(turn)}
                      style={[
                        styles.actionPill,
                        { backgroundColor: c.bgSurfaceSubtle, borderColor: c.borderSubtle },
                      ]}
                    >
                      <Ionicons name="volume-medium-outline" size={14} color={c.accentText} />
                      <Text style={[styles.actionPillText, { color: c.textPrimary }]}>
                        {t("talk.replayBtn")}
                      </Text>
                    </Pressable>

                    <Pressable
                      disabled={busy || shadowBusyId === turn.id}
                      onPress={() => void handleShadowTurn(turn)}
                      style={[
                        styles.actionPill,
                        shadowTurnId === turn.id
                          ? { backgroundColor: c.dangerSoft, borderColor: c.dangerBorder }
                          : { backgroundColor: c.bgSurfaceSubtle, borderColor: c.borderSubtle },
                      ]}
                    >
                      <Ionicons
                        name={shadowTurnId === turn.id ? "stop-circle" : "mic-outline"}
                        size={14}
                        color={shadowTurnId === turn.id ? c.dangerText : c.accentText}
                      />
                      <Text
                        style={[
                          styles.actionPillText,
                          { color: shadowTurnId === turn.id ? c.dangerText : c.textPrimary },
                        ]}
                      >
                        {shadowBusyId === turn.id
                          ? t("talk.scoringShadow")
                          : shadowTurnId === turn.id
                            ? t("talk.shadowStopBtn")
                            : t("talk.shadowBtn")}
                      </Text>
                    </Pressable>

                    {turn.user_audio_uri ? (
                      <Pressable
                        onPress={() => handleReplayUserAudio(turn.user_audio_uri!)}
                        style={[
                          styles.actionPill,
                          { backgroundColor: c.bgSurfaceSubtle, borderColor: c.borderSubtle },
                        ]}
                      >
                        <Ionicons name="play-outline" size={14} color={c.accentText} />
                        <Text style={[styles.actionPillText, { color: c.textPrimary }]}>
                          {t("talk.replayUserBtn")}
                        </Text>
                      </Pressable>
                    ) : null}

                    <Pressable
                      onPress={() => void handleToggleTranslation(turn)}
                      style={[
                        styles.actionPill,
                        showTrans
                          ? { backgroundColor: c.accentSoft, borderColor: c.accentBorder }
                          : { backgroundColor: c.bgSurfaceSubtle, borderColor: c.borderSubtle },
                      ]}
                    >
                      <Ionicons name="language-outline" size={14} color={c.accentText} />
                      <Text
                        style={[
                          styles.actionPillText,
                          { color: showTrans ? c.accentText : c.textPrimary },
                        ]}
                      >
                        {isTranslating ? t("talk.translatingStatus") : t("talk.translationBtn")}
                      </Text>
                    </Pressable>

                    {hasUserSpeech ? (
                      <Pressable
                        onPress={() =>
                          router.push({
                            pathname: "/modals/turn-feedback",
                            params: { sessionId, turnId: turn.id },
                          })
                        }
                        style={[
                          styles.actionPill,
                          { backgroundColor: c.bgSurfaceSubtle, borderColor: c.borderSubtle },
                        ]}
                      >
                        <Ionicons name="analytics-outline" size={14} color={c.accentText} />
                        <Text style={[styles.actionPillText, { color: c.textPrimary }]}>
                          {t("talk.inspectSheetBtn")}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>

                  {/* Separated Slim Mandarin Studio Strip */}
                  {cjkMatch ? (
                    <View style={[styles.studioStrip, { borderTopColor: c.borderSubtle }]}>
                      <Text style={[styles.studioStripLabel, { color: c.textMuted }]}>
                        {t("talk.studioLinksLabel")}
                      </Text>
                      <Pressable
                        onPress={() =>
                          router.push({ pathname: "/studio", params: { tab: "read", text: cjkSource } })
                        }
                        style={[styles.studioLink, { backgroundColor: c.accentSoft }]}
                      >
                        <Ionicons name="reader-outline" size={12} color={c.accentText} />
                        <Text style={[styles.studioLinkText, { color: c.accentText }]}>
                          {t("talk.readInStudioBtn")}
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() =>
                          router.push({ pathname: "/studio", params: { tab: "lab", text: cjkSource } })
                        }
                        style={[styles.studioLink, { backgroundColor: c.accentSoft }]}
                      >
                        <Ionicons name="flask-outline" size={12} color={c.accentText} />
                        <Text style={[styles.studioLinkText, { color: c.accentText }]}>
                          {t("talk.openStudioBtn")}
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() =>
                          router.push({ pathname: "/studio", params: { tab: "write", char: cjkMatch[0] } })
                        }
                        style={[styles.studioLink, { backgroundColor: c.accentSoft }]}
                      >
                        <Ionicons name="brush-outline" size={12} color={c.accentText} />
                        <Text style={[styles.studioLinkText, { color: c.accentText }]}>
                          {t("talk.writeCharBtn")}
                        </Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              </View>
            );
          })
        )}

        {pendingUserText || streamingReply ? (
          <View style={styles.turnGroup}>
            {pendingUserText ? (
              <View
                style={[
                  styles.userBubble,
                  { backgroundColor: c.userBubbleBg, borderColor: c.userBubbleBorder },
                ]}
              >
                <Text style={[styles.userText, { color: c.userBubbleText }]}>{pendingUserText}</Text>
              </View>
            ) : null}
            {streamingReply ? (
              <View
                style={[
                  styles.tutorBubble,
                  { backgroundColor: c.tutorBubbleBg, borderColor: c.tutorBubbleBorder },
                  getCardShadowStyle(theme),
                ]}
              >
                <Text style={[TYPOGRAPHY.body, { color: c.textPrimary }]}>{streamingReply}</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {liveStatus ? (
          <View style={styles.liveStatusWrap}>
            <Badge dot tone="accent" label={liveStatus} />
          </View>
        ) : null}
      </ScrollView>

      {/* Voice-First Bottom Dock */}
      {sessionId ? (
        <View
          style={[
            styles.voiceDock,
            {
              backgroundColor: c.bgSurface,
              borderTopColor: c.borderSubtle,
              paddingBottom:
                isKeyboardVisible && keyboardHeight > 0
                  ? SPACING.sm
                  : Math.max(SPACING.sm, insets.bottom),
            },
          ]}
        >
          {showWaveform ? (
            <View style={styles.waveformWrap}>
              <View style={styles.waveformRow}>
                {WAVE_BAR_FACTORS.map((factor, idx) => {
                  const height = Math.max(5, Math.min(26, Math.round(5 + micLevel * factor * 22)));
                  return (
                    <View
                      key={idx}
                      style={[
                        styles.waveBar,
                        {
                          height,
                          backgroundColor: isPttRecording || shadowTurnId ? c.danger : c.accentPrimary,
                        },
                      ]}
                    />
                  );
                })}
              </View>
              {isHandsFree && silenceProgress > 0.05 && !busy ? (
                <View style={styles.silenceBarRow}>
                  <View style={[styles.silenceTrack, { backgroundColor: c.bgSurfaceSubtle }]}>
                    <View
                      style={[
                        styles.silenceFill,
                        {
                          width: `${Math.round(silenceProgress * 100)}%`,
                          backgroundColor: c.accentPrimary,
                        },
                      ]}
                    />
                  </View>
                  <Text style={[styles.silenceText, TABULAR_NUMS, { color: c.textMuted }]}>
                    {t("talk.finishingPause", { sec: (silenceRemainingMs / 1000).toFixed(1) })}
                  </Text>
                  <Pressable
                    onPress={() => {
                      orchestrator.vad.forceCommit();
                    }}
                    style={[
                      styles.sendNowBtn,
                      { backgroundColor: c.accentSoft, borderColor: c.accentBorder },
                    ]}
                  >
                    <Text style={[styles.sendNowText, { color: c.accentText }]}>
                      {t("talk.sendNowBtn")}
                    </Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          ) : null}

          {showVoiceOrbRow ? (
            <View style={styles.orbDockRow}>
              {/* Left: Hands-Free VAD toggle */}
              <Pressable
                disabled={busy || isPttRecording}
                onPress={() => void handleToggleHandsFree()}
                style={[
                  styles.sideDockBtn,
                  isHandsFree
                    ? { backgroundColor: c.accentSoft, borderColor: c.accentBorder }
                    : { backgroundColor: c.bgSurfaceSubtle, borderColor: c.borderStrong },
                  (busy || isPttRecording) && { opacity: 0.45 },
                ]}
              >
                <Ionicons
                  name={isHandsFree ? "radio" : "radio-outline"}
                  size={16}
                  color={isHandsFree ? c.accentText : c.textPrimary}
                />
                <Text
                  style={[
                    styles.sideDockText,
                    { color: isHandsFree ? c.accentText : c.textPrimary },
                  ]}
                  numberOfLines={1}
                >
                  {isHandsFree ? t("talk.handsFreeStop") : t("talk.handsFreeStart")}
                </Text>
              </Pressable>

              {/* Center: Focal Mic Orb */}
              <View style={styles.orbCenter}>
                <VoiceOrbButton
                  recording={isPttRecording}
                  disabled={busy || isHandsFree}
                  onPress={() => void handleTogglePtt()}
                  accessibilityLabel={isPttRecording ? t("talk.stopSendPtt") : t("talk.holdOrTapPtt")}
                />
                <Text style={[styles.orbHint, { color: isPttRecording ? c.dangerText : c.textMuted }]}>
                  {isPttRecording ? t("talk.stopSendPtt") : t("talk.holdOrTapPtt")}
                </Text>
              </View>

              {/* Right: Stop Audio (when speaking) OR Keyboard Composer toggle */}
              {isAudioPlaying ? (
                <Pressable
                  onPress={handleStopAudio}
                  style={[
                    styles.sideDockBtn,
                    { backgroundColor: c.warmSoft, borderColor: c.warmBorder },
                  ]}
                >
                  <Ionicons name="volume-mute-outline" size={16} color={c.warmText} />
                  <Text style={[styles.sideDockText, { color: c.warmText }]} numberOfLines={1}>
                    {t("talk.bargeInStop")}
                  </Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => {
                    if (composerOpen) {
                      void KeyboardController.dismiss();
                      setComposerOpen(false);
                    } else {
                      setComposerOpen(true);
                      requestAnimationFrame(() => {
                        textInputRef.current?.focus();
                      });
                    }
                  }}
                  style={[
                    styles.sideDockBtn,
                    showComposer || hasDraft
                      ? { backgroundColor: c.accentSoft, borderColor: c.accentBorder }
                      : { backgroundColor: c.bgSurfaceSubtle, borderColor: c.borderStrong },
                  ]}
                >
                  <Ionicons
                    name={showComposer ? "chevron-down" : "chatbubble-ellipses-outline"}
                    size={16}
                    color={showComposer || hasDraft ? c.accentText : c.textPrimary}
                  />
                  <Text
                    style={[
                      styles.sideDockText,
                      { color: showComposer || hasDraft ? c.accentText : c.textPrimary },
                    ]}
                    numberOfLines={1}
                  >
                    {showComposer ? t("talk.hideKeyboardBtn") : t("talk.typeBtn")}
                  </Text>
                </Pressable>
              )}
            </View>
          ) : null}

          {showComposer ? (
            <View style={styles.textRow}>
              {isKeyboardVisible ? (
                <Pressable
                  onPress={() => {
                    void KeyboardController.dismiss();
                    setComposerOpen(false);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={t("talk.hideKeyboardBtn")}
                  style={[
                    styles.inlineVoiceBtn,
                    { backgroundColor: c.accentSoft, borderColor: c.accentBorder },
                  ]}
                >
                  <Ionicons name="mic-outline" size={18} color={c.accentText} />
                </Pressable>
              ) : null}
              <TextInput
                ref={textInputRef}
                style={[
                  styles.textInput,
                  {
                    backgroundColor: c.bgSurfaceSubtle,
                    borderColor: c.borderStrong,
                    color: c.textPrimary,
                  },
                ]}
                value={textDraft}
                onChangeText={setTextDraft}
                placeholder={t("talk.textPlaceholder")}
                placeholderTextColor={c.textMuted}
                returnKeyType="send"
                onSubmitEditing={() => {
                  if (!busy && textDraft.trim()) {
                    void runTurn({ text: textDraft });
                  }
                }}
              />
              <Pressable
                disabled={busy || !textDraft.trim()}
                onPress={() => void runTurn({ text: textDraft })}
                accessibilityRole="button"
                accessibilityLabel={t("talk.sendBtn")}
                style={[
                  styles.sendOrbBtn,
                  {
                    backgroundColor:
                      busy || !textDraft.trim() ? c.bgSurfaceSubtle : c.accentPrimary,
                    borderColor: busy || !textDraft.trim() ? c.borderSubtle : c.accentPrimary,
                  },
                ]}
              >
                <Ionicons
                  name="arrow-up"
                  size={18}
                  color={busy || !textDraft.trim() ? c.textMuted : c.textOnAccent}
                />
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  rowGap: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  audioRouteBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  audioRouteText: { fontSize: 12, fontWeight: "600" },
  sessionStrip: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    gap: 6,
  },
  sessionMetaLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
  },
  sessionTopic: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
  },
  sessionMetaRight: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  sessionStatText: { fontSize: 11, fontWeight: "600" },
  pinyinInlineWrap: { width: 158 },
  quickCtrlRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 2,
  },
  quickCtrlPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    borderRadius: RADII.full,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  quickCtrlText: { fontSize: 11, fontWeight: "600" },
  bannerStrip: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm + 1,
    borderBottomWidth: 1,
    gap: SPACING.sm,
  },
  bannerText: { flex: 1, fontSize: 12, fontWeight: "600" },
  scroll: { flex: 1 },
  scrollContent: {
    padding: SPACING.lg,
    gap: SPACING.lg,
    paddingBottom: SPACING.xxl,
  },
  emptyWrap: {
    gap: SPACING.xl,
    paddingTop: SPACING.sm,
  },
  heroCard: {
    alignItems: "center",
    paddingVertical: SPACING.xl,
    gap: SPACING.md,
  },
  heroEmblem: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  heroBtnStack: {
    width: "100%",
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  quickSection: { gap: SPACING.sm },
  quickGrid: { gap: SPACING.sm },
  quickCard: { gap: 4, padding: SPACING.md + 2 },
  quickCardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  turnGroup: { gap: SPACING.sm },
  userBubble: {
    alignSelf: "flex-end",
    maxWidth: "85%",
    borderWidth: 1,
    borderRadius: RADII.xl,
    borderBottomRightRadius: 6,
    padding: SPACING.md + 2,
    gap: 5,
  },
  userText: { fontSize: 15, lineHeight: 21 },
  tutorBubble: {
    alignSelf: "flex-start",
    width: "94%",
    borderWidth: 1,
    borderRadius: RADII.xl,
    borderBottomLeftRadius: 6,
    padding: SPACING.md + 2,
    gap: SPACING.sm + 2,
  },
  speakerHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  tutorTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  tutorDot: { width: 7, height: 7, borderRadius: 4 },
  speakerLabel: {
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  scoreBadge: {
    borderWidth: 1,
    borderRadius: RADII.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  scoreBadgeText: { fontSize: 11, fontWeight: "800" },
  latencyPill: { fontSize: 11, fontWeight: "600" },
  pinyinLine: { fontSize: 14, lineHeight: 21 },
  flaggedRow: { flexDirection: "row", flexWrap: "wrap", gap: 5, marginTop: 3 },
  flaggedChip: {
    borderWidth: 1,
    borderRadius: RADII.sm,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  flaggedChipText: { fontSize: 11, fontWeight: "700" },
  inlineCorrectionBox: {
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
    gap: 3,
  },
  correctionTop: { flexDirection: "row", alignItems: "center", gap: 5 },
  inlineCorrectionLabel: { flex: 1, fontSize: 11, fontWeight: "800" },
  inlineCorrectionPreview: { fontSize: 13, fontWeight: "500" },
  insetNoteBox: {
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
  },
  shadowResultBox: {
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
    gap: 2,
  },
  shadowResultScore: { fontSize: 12, fontWeight: "800" },
  turnActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  actionPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    borderRadius: RADII.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  actionPillText: { fontSize: 11, fontWeight: "600" },
  studioStrip: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
  },
  studioStripLabel: { fontSize: 10, fontWeight: "700", textTransform: "uppercase", marginRight: 2 },
  studioLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: RADII.full,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  studioLinkText: { fontSize: 11, fontWeight: "700" },
  liveStatusWrap: { alignItems: "flex-start" },
  voiceDock: {
    borderTopWidth: 1,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    gap: SPACING.sm,
  },
  waveformWrap: { gap: 6 },
  waveformRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    height: 26,
    gap: 5,
  },
  waveBar: {
    width: 5,
    borderRadius: 3,
  },
  silenceBarRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
  },
  silenceTrack: {
    flex: 1,
    height: 5,
    borderRadius: RADII.full,
    overflow: "hidden",
  },
  silenceFill: { height: "100%", borderRadius: RADII.full },
  silenceText: { fontSize: 11, fontWeight: "600" },
  sendNowBtn: {
    borderWidth: 1,
    borderRadius: RADII.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  sendNowText: { fontSize: 11, fontWeight: "700" },
  orbDockRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  sideDockBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: RADII.lg,
    paddingHorizontal: 10,
    paddingVertical: 11,
  },
  sideDockText: { fontSize: 12, fontWeight: "700" },
  orbCenter: {
    alignItems: "center",
    gap: 2,
  },
  orbHint: {
    fontSize: 10,
    fontWeight: "700",
  },
  textRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    paddingTop: 2,
  },
  textInput: {
    flex: 1,
    minHeight: 40,
    borderWidth: 1,
    borderRadius: RADII.full,
    paddingHorizontal: 14,
    paddingVertical: 9,
    fontSize: 15,
  },
  inlineVoiceBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  sendOrbBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
