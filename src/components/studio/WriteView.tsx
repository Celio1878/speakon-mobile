import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import {
  SkiaHanziCanvas,
  type SkiaCanvasMode,
  type SkiaWritePracticeMode,
} from "@/components/SkiaHanziCanvas";
import { useStudioStyles } from "@/components/studio/studioStyles";
import { TonePinyinText } from "@/components/studio/TonePinyinText";
import { Badge, Button, Chip, Input, SegmentedControl } from "@/components/ui";
import { type StrokeMatchCandidate, type StrokePolyline, matchFreehandStrokes } from "@/lib/strokeMatcher";
import type { MandarinOfflineStore } from "@/storage/mandarinStore";
import { useTheme } from "@/theme/ThemeContext";
import { TABULAR_NUMS } from "@/theme/tokens";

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
  const { theme } = useTheme();
  const c = theme.colors;
  const s = useStudioStyles();

  const [charInput, setCharInput] = useState(initialChar?.trim().slice(0, 1) || "十");
  const [activeChar, setActiveChar] = useState(initialChar?.trim().slice(0, 1) || "十");
  const [canvasMode, setCanvasMode] = useState<SkiaCanvasMode>("quiz");
  const [practiceMode, setPracticeMode] = useState<SkiaWritePracticeMode>("guided");
  const [resetCounter, setResetCounter] = useState(0);
  const [undoCounter, setUndoCounter] = useState(0);
  const [animateCounter, setAnimateCounter] = useState(0);
  const [doneCount, setDoneCount] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [feedbackMsg, setFeedbackMsg] = useState("");
  const [feedbackIsError, setFeedbackIsError] = useState(false);
  const [freehandMatches, setFreehandMatches] = useState<StrokeMatchCandidate[]>([]);

  useEffect(() => {
    const ch = initialChar?.trim().slice(0, 1);
    if (ch) {
      setCharInput(ch);
      setActiveChar(ch);
      setDoneCount(0);
      setMistakes(0);
      setFeedbackMsg("");
      setFeedbackIsError(false);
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
    setFeedbackIsError(false);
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
      {/* Compact Character Picker */}
      <View style={s.card}>
        <View style={s.row}>
          <Input
            icon="search-outline"
            containerStyle={{ flex: 1 }}
            value={charInput}
            onChangeText={setCharInput}
            placeholder={t("studio.searchCharPlaceholder")}
            maxLength={4}
            onSubmitEditing={() => selectCharacter(charInput)}
          />
          <Button size="md" label={t("studio.loadCharBtn")} onPress={() => selectCharacter(charInput)} />
        </View>

        <View style={s.row}>
          {QUICK_CHARS.map((ch) => (
            <Chip
              key={ch}
              compact
              label={ch}
              active={activeChar === ch}
              onPress={() => selectCharacter(ch)}
            />
          ))}
        </View>
      </View>

      {/* Hero Calligraphy Workspace */}
      <View style={s.card}>
        <View style={s.rowBetween}>
          <View style={[s.row, { flex: 1, flexWrap: "nowrap" }]}>
            <Text style={s.hanziBig}>{displayedChar}</Text>
            {charRecord ? (
              <View style={{ flex: 1, gap: 3 }}>
                <View style={s.row}>
                  <TonePinyinText pinyin={charRecord.pinyin} />
                  <Badge tone="accent" label={`HSK ${charRecord.hsk_level}`} />
                </View>
                <Text style={s.muted} numberOfLines={2}>
                  {charRecord.definition}
                </Text>
                <Text style={[s.muted, { fontSize: 11 }]}>
                  {`${charRecord.radical} · ${charRecord.decomposition}`}
                </Text>
              </View>
            ) : (
              <Text style={[s.muted, { flex: 1 }]}>{t("studio.strokeIndexMissing")}</Text>
            )}
          </View>
        </View>

        <SegmentedControl
          compact
          value={canvasMode}
          onChange={(mode) => {
            setCanvasMode(mode);
            if (mode === "freehand") {
              setFreehandMatches([]);
            }
          }}
          options={[
            { value: "quiz", label: t("studio.drawModeOrder"), icon: "checkmark-done-outline" },
            { value: "freehand", label: t("studio.drawModeLookup"), icon: "pencil-outline" },
          ]}
        />

        {canvasMode === "quiz" ? (
          <View style={s.row}>
            {(["guided", "ghost", "blind"] as SkiaWritePracticeMode[]).map((mode) => (
              <Chip
                key={mode}
                compact
                label={
                  mode === "guided"
                    ? t("studio.strokeModeGuided")
                    : mode === "ghost"
                      ? t("studio.strokeModeGhost")
                      : t("studio.strokeModeBlind")
                }
                active={practiceMode === mode}
                onPress={() => {
                  setPracticeMode(mode);
                  setDoneCount(0);
                  setMistakes(0);
                  setFeedbackMsg("");
                  setFeedbackIsError(false);
                  setResetCounter((n) => n + 1);
                }}
              />
            ))}
          </View>
        ) : null}

        <SkiaHanziCanvas
          char={activeChar}
          targetMedians={targetMedians}
          canvasMode={canvasMode}
          practiceMode={practiceMode}
          size={280}
          resetSignal={resetCounter}
          undoSignal={undoCounter}
          animateSignal={animateCounter}
          onStrokeResult={(res) => {
            setDoneCount(res.done);
            if (!res.matched) {
              setMistakes((m) => m + 1);
              setFeedbackIsError(true);
              setFeedbackMsg(t("studio.strokeTryAgainToast", { reason: res.reason }));
            } else {
              setFeedbackIsError(false);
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
            setFeedbackIsError(false);
            setFeedbackMsg(t("studio.charCompletedToast", { char: activeChar, accuracy }));
          }}
          onFreehandChange={handleFreehand}
          onDrawStateChange={onDrawStateChange}
        />

        {canvasMode === "quiz" && targetMedians.length > 0 ? (
          <View style={s.rowBetween}>
            <Text style={[s.muted, TABULAR_NUMS]}>
              {t("studio.strokesProgress", {
                done: doneCount,
                total: targetMedians.length,
                mistakes,
              })}
            </Text>
          </View>
        ) : null}

        {feedbackMsg ? (
          <View
            style={[
              s.insetBox,
              {
                backgroundColor: feedbackIsError ? c.warmSoft : c.successSoft,
                borderColor: feedbackIsError ? c.warmBorder : c.successBorder,
              },
            ]}
          >
            <Text style={{ color: feedbackIsError ? c.warmText : c.successText, fontSize: 12, fontWeight: "700" }}>
              {feedbackMsg}
            </Text>
          </View>
        ) : null}

        {/* Icon Action Toolbar */}
        <View style={s.row}>
          {canvasMode === "quiz" && targetMedians.length > 0 ? (
            <Button
              size="sm"
              variant="soft"
              icon="play-outline"
              label={t("studio.animateStrokesBtn")}
              onPress={() => setAnimateCounter((n) => n + 1)}
            />
          ) : null}
          {canvasMode === "freehand" ? (
            <Button
              size="sm"
              variant="secondary"
              icon="arrow-undo-outline"
              label={t("studio.undoStrokeBtn")}
              onPress={() => setUndoCounter((n) => n + 1)}
            />
          ) : null}
          <Button
            size="sm"
            variant="secondary"
            icon="refresh-outline"
            label={t("studio.clearCanvasBtn")}
            onPress={() => {
              setDoneCount(0);
              setMistakes(0);
              setFeedbackMsg("");
              setFeedbackIsError(false);
              setFreehandMatches([]);
              setResetCounter((n) => n + 1);
            }}
          />
          <Button
            size="sm"
            variant="secondary"
            icon="volume-medium-outline"
            label={t("studio.playAudioBtn")}
            onPress={() => onSpeakText(activeChar)}
          />
          <Button
            size="sm"
            variant="secondary"
            icon="mic-outline"
            label={t("studio.practiceInTalkBtn")}
            onPress={() => onPracticeTalk(activeChar)}
          />
        </View>
      </View>

      {canvasMode === "freehand" ? (
        <View style={s.card}>
          <Text style={s.cardTitle}>{t("studio.drawModeLookup")}</Text>
          {freehandMatches.length === 0 ? (
            <Text style={s.muted}>{t("studio.noMatchesYet")}</Text>
          ) : (
            <View style={s.row}>
              {freehandMatches.map((m) => (
                <Chip
                  key={m.char}
                  label={`${m.char} (${m.pinyin})`}
                  onPress={() => {
                    setCanvasMode("quiz");
                    selectCharacter(m.char);
                  }}
                />
              ))}
            </View>
          )}
        </View>
      ) : null}
    </View>
  );
}
