import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, TextInput, View } from "react-native";
import {
  SkiaHanziCanvas,
  type SkiaCanvasMode,
  type SkiaWritePracticeMode,
} from "@/components/SkiaHanziCanvas";
import { studioStyles as s } from "@/components/studio/studioStyles";
import { TonePinyinText } from "@/components/studio/TonePinyinText";
import { type StrokeMatchCandidate, type StrokePolyline, matchFreehandStrokes } from "@/lib/strokeMatcher";
import type { MandarinOfflineStore } from "@/storage/mandarinStore";

const QUICK_CHARS = ["十", "人", "大", "茶", "好", "学", "说"];

export function WriteView({
  store,
  initialChar,
  scriptMode,
  onAttemptRecorded,
  onSpeakText,
  onPracticeTalk,
  onDrawStateChange,
}: {
  store: MandarinOfflineStore;
  initialChar?: string;
  scriptMode: "simplified" | "traditional";
  onAttemptRecorded: () => void;
  onSpeakText: (zh: string) => void;
  onPracticeTalk: (zh: string) => void;
  onDrawStateChange?: (drawing: boolean) => void;
}) {
  const { t } = useTranslation();
  const [charInput, setCharInput] = useState(initialChar?.trim().slice(0, 1) || "十");
  const [activeChar, setActiveChar] = useState(initialChar?.trim().slice(0, 1) || "十");
  const [canvasMode, setCanvasMode] = useState<SkiaCanvasMode>("quiz");
  const [practiceMode, setPracticeMode] = useState<SkiaWritePracticeMode>("guided");
  const [resetCounter, setResetCounter] = useState(0);
  const [doneCount, setDoneCount] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [feedbackMsg, setFeedbackMsg] = useState("");
  const [freehandMatches, setFreehandMatches] = useState<StrokeMatchCandidate[]>([]);

  useEffect(() => {
    const ch = initialChar?.trim().slice(0, 1);
    if (ch) {
      setCharInput(ch);
      setActiveChar(ch);
      setDoneCount(0);
      setMistakes(0);
      setFeedbackMsg("");
    }
  }, [initialChar]);

  const charRecord = useMemo(() => store.getCharacter(activeChar), [activeChar, store]);
  const strokeIndex = useMemo(() => store.getStrokeIndex(6), [store]);

  const selectCharacter = (ch: string) => {
    const clean = ch.trim().slice(0, 1);
    if (!clean) return;
    setActiveChar(clean);
    setCharInput(clean);
    setDoneCount(0);
    setMistakes(0);
    setFeedbackMsg("");
    setResetCounter((n) => n + 1);
  };

  const handleFreehand = (strokes: StrokePolyline[]) => {
    if (!strokes.length) {
      setFreehandMatches([]);
      return;
    }
    setFreehandMatches(matchFreehandStrokes(strokes, strokeIndex, { topK: 8, strokeTolerance: 2 }));
  };

  const targetMedians = charRecord?.resampled_medians ?? [];
  const displayedChar =
    scriptMode === "traditional" && charRecord?.traditional ? charRecord.traditional : activeChar;

  return (
    <View style={s.section}>
      <View style={s.card}>
        <View style={s.row}>
          <TextInput
            style={[s.input, { flex: 1 }]}
            value={charInput}
            onChangeText={setCharInput}
            placeholder={t("studio.searchCharPlaceholder")}
            placeholderTextColor="#64748B"
            maxLength={4}
          />
          <Pressable style={s.primaryBtn} onPress={() => selectCharacter(charInput)}>
            <Text style={s.btnText}>{t("studio.loadCharBtn")}</Text>
          </Pressable>
        </View>

        <View style={s.row}>
          {QUICK_CHARS.map((ch) => (
            <Pressable
              key={ch}
              style={[s.chip, activeChar === ch && s.chipActive]}
              onPress={() => selectCharacter(ch)}
            >
              <Text style={s.chipText}>{ch}</Text>
            </Pressable>
          ))}
        </View>

        <View style={s.row}>
          <Pressable
            style={[s.chip, canvasMode === "quiz" && s.chipActive]}
            onPress={() => setCanvasMode("quiz")}
          >
            <Text style={s.chipText}>{t("studio.drawModeOrder")}</Text>
          </Pressable>
          <Pressable
            style={[s.chip, canvasMode === "freehand" && s.chipActive]}
            onPress={() => {
              setCanvasMode("freehand");
              setFreehandMatches([]);
            }}
          >
            <Text style={s.chipText}>{t("studio.drawModeLookup")}</Text>
          </Pressable>
          <Pressable
            style={s.secondaryBtn}
            onPress={() => {
              setDoneCount(0);
              setMistakes(0);
              setFeedbackMsg("");
              setFreehandMatches([]);
              setResetCounter((n) => n + 1);
            }}
          >
            <Text style={s.chipText}>{t("studio.clearCanvasBtn")}</Text>
          </Pressable>
        </View>

        {canvasMode === "quiz" && (
          <View style={s.row}>
            {(["guided", "ghost", "blind"] as SkiaWritePracticeMode[]).map((mode) => (
              <Pressable
                key={mode}
                style={[s.chip, practiceMode === mode && s.chipActive]}
                onPress={() => {
                  setPracticeMode(mode);
                  setDoneCount(0);
                  setMistakes(0);
                  setResetCounter((n) => n + 1);
                }}
              >
                <Text style={s.chipText}>
                  {mode === "guided"
                    ? t("studio.strokeModeGuided")
                    : mode === "ghost"
                      ? t("studio.strokeModeGhost")
                      : t("studio.strokeModeBlind")}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>

      <View style={s.card}>
        <View style={s.rowBetween}>
          <View style={s.row}>
            <Text style={s.hanziBig}>{displayedChar}</Text>
            {charRecord ? (
              <View style={{ gap: 2 }}>
                <TonePinyinText pinyin={charRecord.pinyin} />
                <Text style={s.muted}>{charRecord.definition}</Text>
                <Text style={s.badgeText}>
                  {`${charRecord.radical} · ${charRecord.decomposition} · HSK ${charRecord.hsk_level}`}
                </Text>
              </View>
            ) : (
              <Text style={s.muted}>{t("studio.strokeIndexMissing")}</Text>
            )}
          </View>
        </View>

        <SkiaHanziCanvas
          char={activeChar}
          targetMedians={targetMedians}
          canvasMode={canvasMode}
          practiceMode={practiceMode}
          size={280}
          resetSignal={resetCounter}
          onStrokeResult={(res) => {
            setDoneCount(res.done);
            if (!res.matched) {
              setMistakes((m) => m + 1);
              setFeedbackMsg(t("studio.strokeTryAgainToast", { reason: res.reason }));
            } else {
              setFeedbackMsg(t("studio.strokeMatchedToast", { num: res.done }));
            }
          }}
          onCharacterComplete={({ mistakes: totalMistakes, strokesCompleted, durationMs }) => {
            const accuracy = Math.max(40, Math.round(100 - totalMistakes * 12));
            store.recordOfflineWritingAttempt({
              char: activeChar,
              mode: practiceMode,
              accuracyScore: accuracy,
              mistakesCount: totalMistakes,
              strokesCompleted,
              durationMs,
            });
            store.recordOfflineReview({
              targetKey: activeChar,
              itemType: "writing",
              rating: accuracy >= 85 ? 3 : 2,
              hskLevel: charRecord?.hsk_level ?? 1,
              durationMs,
            });
            onAttemptRecorded();
            setFeedbackMsg(t("studio.charCompletedToast", { char: activeChar, accuracy }));
          }}
          onFreehandChange={handleFreehand}
          onDrawStateChange={onDrawStateChange}
        />

        {canvasMode === "quiz" && targetMedians.length > 0 && (
          <Text style={s.muted}>
            {t("studio.strokesProgress", {
              done: doneCount,
              total: targetMedians.length,
              mistakes,
            })}
          </Text>
        )}
        {feedbackMsg ? <Text style={s.accentText}>{feedbackMsg}</Text> : null}

        <View style={s.row}>
          <Pressable style={s.secondaryBtn} onPress={() => onSpeakText(activeChar)}>
            <Text style={s.chipText}>{t("studio.playAudioBtn")}</Text>
          </Pressable>
          <Pressable style={s.secondaryBtn} onPress={() => onPracticeTalk(activeChar)}>
            <Text style={s.chipText}>{t("studio.practiceInTalkBtn")}</Text>
          </Pressable>
        </View>
      </View>

      {canvasMode === "freehand" && (
        <View style={s.card}>
          <Text style={s.cardTitle}>{t("studio.drawModeLookup")}</Text>
          {freehandMatches.length === 0 ? (
            <Text style={s.muted}>{t("studio.noMatchesYet")}</Text>
          ) : (
            <View style={s.row}>
              {freehandMatches.map((m) => (
                <Pressable
                  key={m.char}
                  style={s.chip}
                  onPress={() => {
                    setCanvasMode("quiz");
                    selectCharacter(m.char);
                  }}
                >
                  <Text style={s.chipText}>{`${m.char} (${m.pinyin})`}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      )}
    </View>
  );
}
