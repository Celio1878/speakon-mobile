import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useApp } from "@/context/AppContext";

export default function StatsScreen() {
  const { t } = useTranslation();
  const { cachedAnalytics } = useApp();

  const streak = cachedAnalytics?.streak;
  const speaking = cachedAnalytics?.speakingTime;
  const pron = cachedAnalytics?.pronunciation;
  const flagged = pron?.top_flagged_words ?? [];

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>{t("stats.title")}</Text>
      <Text style={styles.subtitle}>{t("stats.subtitle")}</Text>

      <View style={styles.grid}>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>{t("stats.currentStreak")}</Text>
          <Text style={styles.kpiValue}>
            {`${streak?.current_streak_days ?? 0} ${t("stats.days")}`}
          </Text>
        </View>

        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>{t("stats.longestStreak")}</Text>
          <Text style={styles.kpiValue}>
            {`${streak?.longest_streak_days ?? 0} ${t("stats.days")}`}
          </Text>
        </View>

        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>{t("stats.speakingTime")}</Text>
          <Text style={styles.kpiValue}>
            {`${Math.round(speaking?.total_speaking_seconds ?? 0)} ${t("stats.seconds")}`}
          </Text>
        </View>

        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>{t("stats.meanScore")}</Text>
          <Text style={styles.kpiScore}>{`${Math.round(pron?.average_score ?? 0)}%`}</Text>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{t("stats.flaggedWords")}</Text>
        {flagged.length === 0 ? (
          <Text style={styles.muted}>{t("stats.noneYet")}</Text>
        ) : (
          <View style={styles.wrap}>
            {flagged.map((word) => (
              <View key={word} style={styles.chip}>
                <Text style={styles.chipText}>{word}</Text>
              </View>
            ))}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#050814" },
  content: { padding: 16, gap: 14 },
  title: { color: "#FFFFFF", fontSize: 22, fontWeight: "800" },
  subtitle: { color: "#94A3B8", fontSize: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  kpiCard: {
    width: "48%",
    backgroundColor: "#090F22",
    borderColor: "#1E293B",
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 6,
  },
  kpiLabel: { color: "#94A3B8", fontSize: 12 },
  kpiValue: { color: "#FFFFFF", fontSize: 20, fontWeight: "800" },
  kpiScore: { color: "#34D399", fontSize: 20, fontWeight: "800" },
  card: {
    backgroundColor: "#090F22",
    borderColor: "#1E293B",
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  sectionTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  muted: { color: "#94A3B8", fontSize: 13 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    backgroundColor: "#2B1B07",
    borderColor: "#F59E0B",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  chipText: { color: "#FDE68A", fontSize: 12, fontWeight: "600" },
});
