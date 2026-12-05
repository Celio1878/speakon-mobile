import { useLocalSearchParams } from "expo-router";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { SheetHeader } from "@/components/ui/SheetHeader";
import { useApp } from "@/context/AppContext";

export default function TurnFeedbackSheetScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ sessionId?: string; turnId?: string }>();
  const { db } = useApp();

  const turn = useMemo(() => {
    if (!params.sessionId || !params.turnId) return null;
    return db.listTurns(params.sessionId).find((item) => item.id === params.turnId) ?? null;
  }, [db, params.sessionId, params.turnId]);

  return (
    <View style={styles.container}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <SheetHeader title={t("talk.correctionsHeading")} closeLabel={t("common.close")} />

        {turn?.corrections.length ? (
          turn.corrections.map((c, idx) => (
            <View key={`${c.original}-${idx}`} style={styles.corrBox}>
              <Text style={styles.corrOriginal}>{c.original}</Text>
              <Text style={styles.corrCorrected}>{c.corrected}</Text>
              <Text style={styles.corrExpl}>{c.explanation}</Text>
            </View>
          ))
        ) : (
          <Text style={styles.mutedText}>{t("talk.noCorrections")}</Text>
        )}

        {turn?.pronunciation && (
          <View style={styles.pronBox}>
            <Text style={styles.subHeading}>{t("talk.pronunciationHeading")}</Text>
            <Text style={styles.pronMean}>
              {t("talk.pronunciationMean", {
                score: Math.round(turn.pronunciation.overall_score),
              })}
            </Text>
            <View style={styles.wordWrap}>
              {(turn.pronunciation.words ?? []).map((w, i) => (
                <View key={`${w.text}-${i}`} style={[styles.wordChip, w.flagged && styles.wordChipFlagged]}>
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
  subHeading: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
  corrBox: {
    backgroundColor: "#1E1B10",
    borderColor: "#78350F",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  corrOriginal: { color: "#FDA4AF", fontSize: 13, textDecorationLine: "line-through" },
  corrCorrected: { color: "#6EE7B7", fontSize: 14, fontWeight: "700" },
  corrExpl: { color: "#E2E8F0", fontSize: 12, lineHeight: 17 },
  mutedText: { color: "#94A3B8", fontSize: 13 },
  pronBox: { gap: 8, paddingTop: 6 },
  pronMean: { color: "#34D399", fontSize: 13, fontWeight: "700" },
  wordWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  wordChip: { backgroundColor: "#0F172A", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5 },
  wordChipFlagged: { backgroundColor: "#451A03", borderColor: "#F59E0B", borderWidth: 1 },
  wordChipText: { color: "#E2E8F0", fontSize: 12 },
});
