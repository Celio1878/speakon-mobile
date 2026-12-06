import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { Badge, Button, Card, ScoreRing, SheetHeader } from "@/components/ui";
import { useApp } from "@/context/AppContext";
import { formatLatencyMs } from "@/lib/formatters";
import { useTheme } from "@/theme/ThemeContext";
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY } from "@/theme/tokens";
import type { MessageTurn } from "@/types/domain";

export default function TurnFeedbackSheetScreen() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const c = theme.colors;
  const params = useLocalSearchParams<{ sessionId?: string; turnId?: string }>();
  const { db, orchestrator, hasActiveLlm } = useApp();

  const initialTurn = useMemo(() => {
    if (!params.turnId) return null;
    const byId = db.getTurn(params.turnId);
    if (byId) return byId;
    if (!params.sessionId) return null;
    return db.listTurns(params.sessionId).find((item) => item.id === params.turnId) ?? null;
  }, [db, params.sessionId, params.turnId]);

  const [turn, setTurn] = useState<MessageTurn | null>(initialTurn);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState("");

  useEffect(() => {
    setTurn(initialTurn);
  }, [initialTurn]);

  const runCorrectionsAnalysis = useCallback(async () => {
    if (!params.sessionId || !params.turnId || !hasActiveLlm) return;
    setAnalyzing(true);
    setAnalysisError("");
    try {
      const updated = await orchestrator.analyzeTurnCorrections(params.sessionId, params.turnId);
      setTurn(updated);
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : "Grammar analysis failed");
    } finally {
      setAnalyzing(false);
    }
  }, [hasActiveLlm, orchestrator, params.sessionId, params.turnId]);

  useEffect(() => {
    if (
      turn &&
      turn.user_text.trim().length > 0 &&
      !turn.corrections_checked &&
      hasActiveLlm &&
      !analyzing &&
      !analysisError
    ) {
      void runCorrectionsAnalysis();
    }
  }, [analysisError, analyzing, hasActiveLlm, runCorrectionsAnalysis, turn]);

  const latencyRows = useMemo(() => {
    const lm = turn?.latency_ms;
    if (!lm) return [];
    return [
      { label: t("talk.latencyStt"), val: formatLatencyMs(lm.stt_ms) },
      { label: t("talk.latencyTtft"), val: formatLatencyMs(lm.ttft_ms) },
      { label: t("talk.latencyTtfa"), val: formatLatencyMs(lm.ttfa_ms) },
      { label: t("talk.latencyLlm"), val: formatLatencyMs(lm.llm_ms) },
      { label: t("talk.latencyTotal"), val: formatLatencyMs(lm.total_ms) },
    ].filter((row): row is { label: string; val: string } => Boolean(row.val));
  }, [t, turn?.latency_ms]);

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: c.bgSurfaceElevated }]}
      contentContainerStyle={styles.content}
    >
      <SheetHeader title={t("talk.correctionsHeading")} />

      {/* Pronunciation Hero Card */}
      {turn?.pronunciation ? (
        <Card>
          <View style={styles.pronHeroRow}>
            <ScoreRing score={turn.pronunciation.overall_score} size={82} strokeWidth={7} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[TYPOGRAPHY.section, { color: c.textPrimary }]}>
                {t("talk.pronunciationHeading")}
              </Text>
              <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary }]}>
                {t("talk.pronunciationMean", {
                  score: Math.round(turn.pronunciation.overall_score),
                })}
              </Text>
            </View>
          </View>
          <View style={styles.wordWrap}>
            {(turn.pronunciation.words ?? []).map((w, i) => (
              <View
                key={`${w.text}-${i}`}
                style={[
                  styles.wordChip,
                  w.flagged
                    ? { backgroundColor: c.warmSoft, borderColor: c.warmBorder }
                    : { backgroundColor: c.bgSurfaceSubtle, borderColor: c.borderSubtle },
                ]}
              >
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    TABULAR_NUMS,
                    { color: w.flagged ? c.warmText : c.textPrimary, fontWeight: "600" },
                  ]}
                >
                  {`${w.text} (${Math.round(w.probability * 100)}%)`}
                </Text>
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      {/* Grammar Corrections */}
      {analyzing ? (
        <Card variant="accent">
          <View style={styles.loadingRow}>
            <ActivityIndicator size="small" color={c.accentPrimary} />
            <Text style={[TYPOGRAPHY.bodyMedium, { color: c.accentText }]}>
              {t("talk.analyzingCorrections")}
            </Text>
          </View>
        </Card>
      ) : analysisError ? (
        <Card variant="danger">
          <Text style={[TYPOGRAPHY.caption, { color: c.dangerText }]}>{analysisError}</Text>
          <Button
            size="sm"
            variant="danger"
            icon="refresh-outline"
            label={t("common.retry")}
            onPress={() => void runCorrectionsAnalysis()}
          />
        </Card>
      ) : turn?.corrections.length ? (
        turn.corrections.map((corr, idx) => (
          <Card key={`${corr.original}-${idx}`}>
            {corr.category ? <Badge tone="neutral" label={corr.category} /> : null}
            <View style={[styles.diffBox, { backgroundColor: c.dangerSoft, borderColor: c.dangerBorder }]}>
              <Ionicons name="close-circle-outline" size={16} color={c.dangerText} />
              <Text style={[styles.corrOriginal, { color: c.dangerText }]}>{corr.original}</Text>
            </View>
            <View style={[styles.diffBox, { backgroundColor: c.successSoft, borderColor: c.successBorder }]}>
              <Ionicons name="checkmark-circle-outline" size={16} color={c.successText} />
              <Text style={[styles.corrCorrected, { color: c.successText }]}>{corr.corrected}</Text>
            </View>
            <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary, lineHeight: 19 }]}>
              {corr.explanation}
            </Text>
          </Card>
        ))
      ) : (
        <Card variant="accent">
          <View style={styles.loadingRow}>
            <Ionicons name="checkmark-circle" size={18} color={c.accentText} />
            <Text style={[TYPOGRAPHY.bodyMedium, { color: c.accentText }]}>
              {t("talk.noCorrections")}
            </Text>
          </View>
        </Card>
      )}

      {/* Latency Breakdown */}
      {latencyRows.length > 0 ? (
        <Card>
          <Text style={[TYPOGRAPHY.section, { color: c.textPrimary }]}>
            {t("talk.latencyHeading")}
          </Text>
          <View style={styles.latencyGrid}>
            {latencyRows.map((item) => (
              <View
                key={item.label}
                style={[
                  styles.latencyCard,
                  { backgroundColor: c.bgSurfaceSubtle, borderColor: c.borderSubtle },
                ]}
              >
                <Text style={[TYPOGRAPHY.micro, { color: c.textMuted }]}>{item.label}</Text>
                <Text
                  style={[
                    TYPOGRAPHY.mono,
                    TABULAR_NUMS,
                    { color: c.accentText, fontSize: 14, fontWeight: "700" },
                  ]}
                >
                  {item.val}
                </Text>
              </View>
            ))}
          </View>
        </Card>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    paddingHorizontal: SPACING.lg,
    paddingTop: Platform.OS === "ios" ? 18 : 16,
    paddingBottom: SPACING.xxxl + 8,
    gap: SPACING.md + 2,
  },
  pronHeroRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.lg,
  },
  loadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
  },
  diffBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  corrOriginal: {
    flex: 1,
    fontSize: 13,
    textDecorationLine: "line-through",
  },
  corrCorrected: {
    flex: 1,
    fontSize: 14,
    fontWeight: "700",
  },
  wordWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  wordChip: {
    borderWidth: 1,
    borderRadius: RADII.sm,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  latencyGrid: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  latencyCard: {
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    minWidth: 96,
    gap: 2,
  },
});
