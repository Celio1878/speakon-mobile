import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import {
  Badge,
  Card,
  Chip,
  ScoreRing,
  ScreenHeader,
  SparklineChart,
} from "@/components/ui";
import { useApp } from "@/context/AppContext";
import { formatDurationHuman } from "@/lib/formatters";
import { SPEAKON_LANGUAGES } from "@/lib/languages";
import { useTheme } from "@/theme/ThemeContext";
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY } from "@/theme/tokens";

export default function StatsScreen() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const c = theme.colors;
  const { analytics, appLanguage } = useApp();

  const { streak, speakingTime: speaking, pronunciation: pron } = analytics;
  const flagged = pron.top_flagged_words ?? [];
  const daily = speaking.daily ?? [];
  const maxDailySec = Math.max(1, ...daily.map((d) => d.seconds));
  const langEntries = Object.entries(speaking.by_language ?? {}).sort((a, b) => b[1] - a[1]);
  const maxLangSec = Math.max(1, ...langEntries.map(([, sec]) => sec));
  const recentScores = pron.recent_scores ?? [];
  const chronologicalScores = [...recentScores].reverse();

  const resolveLanguageLabel = (code: string) => {
    const meta = SPEAKON_LANGUAGES.find((l) => l.code === code);
    if (!meta) return code.toUpperCase();
    return appLanguage === "pt" ? meta.labelPt : meta.labelEn;
  };

  return (
    <View style={[styles.container, { backgroundColor: c.bgCanvas }]}>
      <ScreenHeader title={t("stats.title")} subtitle={t("stats.subtitle")} />

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        {/* 2x2 KPI Grid */}
        <View style={styles.kpiRow}>
          <Card style={styles.kpiCard}>
            <View style={styles.kpiHeader}>
              <View style={[styles.kpiIconBox, { backgroundColor: c.warmSoft }]}>
                <Ionicons name="flame" size={16} color={c.warmAccent} />
              </View>
              <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary, flex: 1 }]}>
                {t("stats.currentStreak")}
              </Text>
            </View>
            <Text style={[TYPOGRAPHY.display, TABULAR_NUMS, { color: c.textPrimary }]}>
              {streak.current_streak_days}
              <Text style={[TYPOGRAPHY.caption, { color: c.textMuted }]}>
                {` ${t("stats.days")}`}
              </Text>
            </Text>
          </Card>

          <Card style={styles.kpiCard}>
            <View style={styles.kpiHeader}>
              <View style={[styles.kpiIconBox, { backgroundColor: c.accentSoft }]}>
                <Ionicons name="trophy-outline" size={16} color={c.accentText} />
              </View>
              <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary, flex: 1 }]}>
                {t("stats.longestStreak")}
              </Text>
            </View>
            <Text style={[TYPOGRAPHY.display, TABULAR_NUMS, { color: c.textPrimary }]}>
              {streak.longest_streak_days}
              <Text style={[TYPOGRAPHY.caption, { color: c.textMuted }]}>
                {` ${t("stats.days")}`}
              </Text>
            </Text>
          </Card>
        </View>

        <View style={styles.kpiRow}>
          <Card style={styles.kpiCard}>
            <View style={styles.kpiHeader}>
              <View style={[styles.kpiIconBox, { backgroundColor: c.infoSoft }]}>
                <Ionicons name="time-outline" size={16} color={c.infoText} />
              </View>
              <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary, flex: 1 }]}>
                {t("stats.speakingTime")}
              </Text>
            </View>
            <Text style={[TYPOGRAPHY.title, TABULAR_NUMS, { color: c.textPrimary }]}>
              {formatDurationHuman(speaking.total_speaking_seconds)}
            </Text>
            <Text style={[TYPOGRAPHY.caption, { color: c.textMuted }]}>
              {t("stats.totalTurnsSub", { count: speaking.total_turns ?? 0 })}
            </Text>
          </Card>

          <Card style={[styles.kpiCard, styles.scoreKpiCard]}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary }]}>
                {t("stats.meanScore")}
              </Text>
              <Text style={[TYPOGRAPHY.caption, { color: c.textMuted }]}>
                {t("stats.scoredTurnsSub", { count: pron.turns_scored ?? 0 })}
              </Text>
            </View>
            <ScoreRing score={pron.average_score} size={66} strokeWidth={6} />
          </Card>
        </View>

        {/* Daily Speaking Activity */}
        <Card>
          <View style={styles.rowBetween}>
            <Text style={[TYPOGRAPHY.section, { color: c.textPrimary }]}>
              {t("stats.dailyActivityTitle")}
            </Text>
            <Badge
              tone="accent"
              label={`${t("stats.last7dShort")}: ${formatDurationHuman(speaking.last_7_days_seconds)}`}
            />
          </View>
          {daily.length === 0 ? (
            <Text style={[TYPOGRAPHY.caption, { color: c.textMuted }]}>{t("stats.noneYet")}</Text>
          ) : (
            <View style={styles.barChartRow}>
              {daily.map((day) => {
                const barH = Math.max(8, Math.round((day.seconds / maxDailySec) * 96));
                return (
                  <View key={day.date} style={styles.barCol}>
                    <Text style={[styles.barVal, TABULAR_NUMS, { color: c.textMuted }]}>
                      {day.seconds > 0 ? formatDurationHuman(day.seconds) : ""}
                    </Text>
                    <View style={[styles.barTrack, { backgroundColor: c.bgSurfaceSubtle }]}>
                      <View
                        style={[
                          styles.barFill,
                          {
                            height: barH,
                            backgroundColor: day.seconds > 0 ? c.accentPrimary : c.borderSubtle,
                          },
                        ]}
                      />
                    </View>
                    <Text style={[styles.barLabel, { color: c.textSecondary }]}>{day.label}</Text>
                  </View>
                );
              })}
            </View>
          )}
        </Card>

        {/* Pronunciation Trend Sparkline */}
        <Card>
          <Text style={[TYPOGRAPHY.section, { color: c.textPrimary }]}>
            {t("stats.pronTrendTitle")}
          </Text>
          {chronologicalScores.length >= 2 ? (
            <SparklineChart values={chronologicalScores.slice(-12)} height={92} />
          ) : (
            <Text style={[TYPOGRAPHY.caption, { color: c.textMuted }]}>
              {chronologicalScores.length === 0 ? t("stats.noneYet") : t("stats.needMoreScores")}
            </Text>
          )}
          {recentScores.length > 0 ? (
            <View style={styles.wrap}>
              {recentScores.slice(0, 10).map((sc, idx) => {
                const rounded = Math.round(sc);
                const tone = rounded >= 85 ? "success" : rounded >= 65 ? "warning" : "danger";
                return <Badge key={`sc-${idx}`} tone={tone} label={`${rounded}%`} />;
              })}
            </View>
          ) : null}
        </Card>

        {/* Speaking by Language */}
        <Card>
          <Text style={[TYPOGRAPHY.section, { color: c.textPrimary }]}>
            {t("stats.byLanguageTitle")}
          </Text>
          {langEntries.length === 0 ? (
            <Text style={[TYPOGRAPHY.caption, { color: c.textMuted }]}>{t("stats.noneYet")}</Text>
          ) : (
            langEntries.map(([lang, sec]) => {
              const pct = Math.max(8, Math.round((sec / maxLangSec) * 100));
              return (
                <View key={lang} style={styles.langRow}>
                  <View style={styles.rowBetween}>
                    <Text style={[TYPOGRAPHY.bodyMedium, { color: c.textPrimary }]}>
                      {resolveLanguageLabel(lang)}
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: c.textSecondary }]}>
                      {formatDurationHuman(sec)}
                    </Text>
                  </View>
                  <View style={[styles.progressTrack, { backgroundColor: c.bgSurfaceSubtle }]}>
                    <View
                      style={[
                        styles.progressFill,
                        { width: `${pct}%`, backgroundColor: c.accentPrimary },
                      ]}
                    />
                  </View>
                </View>
              );
            })
          )}
        </Card>

        {/* Tappable Flagged Words */}
        <Card>
          <View style={styles.rowBetween}>
            <Text style={[TYPOGRAPHY.section, { color: c.textPrimary }]}>
              {t("stats.flaggedWords")}
            </Text>
            <Ionicons name="mic-outline" size={16} color={c.warmAccent} />
          </View>
          <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary }]}>
            {t("stats.tapPracticeHint")}
          </Text>
          {flagged.length === 0 ? (
            <Text style={[TYPOGRAPHY.caption, { color: c.textMuted }]}>{t("stats.noneYet")}</Text>
          ) : (
            <View style={styles.wrap}>
              {flagged.map((word) => (
                <Chip
                  key={word}
                  compact
                  tone="warm"
                  icon="mic-outline"
                  label={word}
                  onPress={() => router.push({ pathname: "/(tabs)", params: { practice: word } })}
                />
              ))}
            </View>
          )}
        </Card>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { flex: 1 },
  content: { padding: SPACING.lg, gap: SPACING.md + 2, paddingBottom: SPACING.xxxl },
  kpiRow: { flexDirection: "row", gap: SPACING.md },
  kpiCard: { flex: 1, justifyContent: "space-between", gap: SPACING.sm },
  scoreKpiCard: { flexDirection: "row", alignItems: "center" },
  kpiHeader: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  kpiIconBox: {
    width: 28,
    height: 28,
    borderRadius: RADII.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: SPACING.sm,
  },
  barChartRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    paddingTop: 6,
    gap: 6,
  },
  barCol: { flex: 1, alignItems: "center", gap: 4 },
  barVal: { fontSize: 9, minHeight: 12, fontWeight: "600" },
  barTrack: {
    height: 104,
    width: 20,
    borderRadius: RADII.sm,
    justifyContent: "flex-end",
    overflow: "hidden",
  },
  barFill: { width: "100%", borderRadius: RADII.sm },
  barLabel: { fontSize: 10, fontWeight: "700" },
  langRow: { gap: 5 },
  progressTrack: {
    height: 8,
    borderRadius: RADII.full,
    overflow: "hidden",
  },
  progressFill: { height: "100%", borderRadius: RADII.full },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
});
