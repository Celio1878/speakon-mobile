import { Ionicons } from "@expo/vector-icons";
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { router } from "expo-router";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { TonePinyinText } from "@/components/studio/TonePinyinText";
import { Badge, Button, Card, Chip, ScreenHeader } from "@/components/ui";
import { useApp } from "@/context/AppContext";
import { formatLatencyMs, formatSessionDate } from "@/lib/formatters";
import { useTheme } from "@/theme/ThemeContext";
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY } from "@/theme/tokens";
import type { MessageTurn } from "@/types/domain";

export default function HistoryScreen() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const c = theme.colors;
  const { db, sessions, tts, appLanguage, refreshSessions, refreshAnalytics } = useApp();
  const [langFilter, setLangFilter] = useState<string>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [turns, setTurns] = useState<MessageTurn[]>([]);
  const playerRef = useRef<AudioPlayer | null>(null);

  const availableLanguages = useMemo(() => {
    const langs = Array.from(new Set(sessions.map((s) => s.target_language)));
    return ["all", ...langs];
  }, [sessions]);

  const filteredSessions = useMemo(
    () =>
      langFilter === "all"
        ? sessions
        : sessions.filter((s) => s.target_language === langFilter),
    [langFilter, sessions],
  );

  const handleInspect = (sessionId: string) => {
    if (selectedId === sessionId) {
      setSelectedId(null);
      setTurns([]);
      return;
    }
    setSelectedId(sessionId);
    setTurns(db.listTurns(sessionId));
  };

  const handlePlayAudio = (audioUri: string) => {
    try {
      tts.stop();
      playerRef.current?.remove();
      const player = createAudioPlayer(audioUri, { updateInterval: 150 });
      playerRef.current = player;
      player.play();
    } catch {
      Alert.alert(t("history.title"), t("history.audioUnavailable"));
    }
  };

  const confirmDelete = (sessionId: string) => {
    Alert.alert(t("history.deleteConfirmTitle"), t("history.deleteConfirmBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: () => {
          db.deleteSession(sessionId);
          if (selectedId === sessionId) {
            setSelectedId(null);
            setTurns([]);
          }
          refreshSessions();
          refreshAnalytics();
        },
      },
    ]);
  };

  return (
    <View style={[styles.container, { backgroundColor: c.bgCanvas }]}>
      <ScreenHeader
        title={t("history.title")}
        subtitle={t("history.subtitle")}
        rightSlot={
          <Badge
            tone="accent"
            label={t("history.sessionsCount", { count: sessions.length })}
          />
        }
      />

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        {availableLanguages.length > 2 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            {availableLanguages.map((lang) => (
              <Chip
                key={lang}
                compact
                active={langFilter === lang}
                label={lang === "all" ? t("history.filterAll") : lang.toUpperCase()}
                onPress={() => setLangFilter(lang)}
              />
            ))}
          </ScrollView>
        ) : null}

        {filteredSessions.length === 0 ? (
          <Card style={styles.emptyCard}>
            <View style={[styles.emptyIcon, { backgroundColor: c.accentSoft, borderColor: c.accentBorder }]}>
              <Ionicons name="time-outline" size={24} color={c.accentText} />
            </View>
            <Text style={[TYPOGRAPHY.body, { color: c.textSecondary, textAlign: "center" }]}>
              {t("history.empty")}
            </Text>
            <Button
              icon="add-circle-outline"
              label={t("history.startFirstBtn")}
              onPress={() => router.push("/modals/session-setup")}
            />
          </Card>
        ) : (
          filteredSessions.map((sess) => {
            const isOpen = selectedId === sess.id;
            const dateLabel = formatSessionDate(sess.updated_at, appLanguage);
            return (
              <Card key={sess.id}>
                <View style={styles.rowBetween}>
                  <Badge
                    tone="accent"
                    label={`${sess.target_language.toUpperCase()} · ${sess.cefr_level}`}
                  />
                  {dateLabel ? (
                    <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: c.textMuted }]}>
                      {dateLabel}
                    </Text>
                  ) : null}
                </View>

                <View style={{ gap: 2 }}>
                  <Text style={[TYPOGRAPHY.section, { color: c.textPrimary }]}>{sess.title}</Text>
                  <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary }]} numberOfLines={2}>
                    {sess.topic}
                  </Text>
                </View>

                <View style={styles.btnRow}>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={isOpen ? "chevron-up" : "chevron-down"}
                    label={t("history.inspectBtn")}
                    onPress={() => handleInspect(sess.id)}
                  />
                  <Button
                    size="sm"
                    icon="play-outline"
                    label={t("history.resumeBtn")}
                    onPress={() =>
                      router.push({ pathname: "/(tabs)", params: { session: sess.id } })
                    }
                  />
                  <View style={{ flex: 1 }} />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("common.delete")}
                    hitSlop={8}
                    onPress={() => confirmDelete(sess.id)}
                    style={({ pressed }) => [
                      styles.trashBtn,
                      {
                        backgroundColor: pressed ? c.dangerSoft : c.bgSurfaceSubtle,
                        borderColor: c.borderSubtle,
                      },
                    ]}
                  >
                    <Ionicons name="trash-outline" size={16} color={c.dangerText} />
                  </Pressable>
                </View>

                {isOpen ? (
                  <View style={[styles.turnList, { borderTopColor: c.borderSubtle }]}>
                    <Text style={[TYPOGRAPHY.caption, { color: c.textMuted }]}>
                      {t("history.turnsCount", { count: turns.length })}
                    </Text>
                    {turns.map((turn) => {
                      const hasUser = turn.user_text.trim().length > 0;
                      const latencyLabel = formatLatencyMs(
                        turn.latency_ms?.total_ms ?? turn.latency_ms?.llm_ms,
                      );
                      return (
                        <View
                          key={turn.id}
                          style={[
                            styles.turnBox,
                            { backgroundColor: c.bgSurfaceSubtle, borderColor: c.borderSubtle },
                          ]}
                        >
                          {hasUser ? (
                            <View style={styles.turnMetaRow}>
                              <Text style={[styles.userLine, { color: c.accentText, flex: 1 }]}>
                                {turn.user_text}
                              </Text>
                              {turn.pronunciation ? (
                                <Badge
                                  tone="success"
                                  label={`${Math.round(turn.pronunciation.overall_score)}%`}
                                />
                              ) : null}
                            </View>
                          ) : null}
                          <Text style={[TYPOGRAPHY.bodyMedium, { color: c.textPrimary, fontWeight: "500" }]}>
                            {turn.assistant_reply}
                          </Text>
                          {turn.pinyin ? <TonePinyinText pinyin={turn.pinyin} /> : null}
                          <View style={styles.turnActionsRow}>
                            {turn.corrections.length > 0 ? (
                              <Badge
                                tone="warning"
                                label={t("talk.correctionsCount", { count: turn.corrections.length })}
                              />
                            ) : null}
                            {latencyLabel ? (
                              <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: c.textMuted }]}>
                                {latencyLabel}
                              </Text>
                            ) : null}
                            {turn.user_audio_uri ? (
                              <Button
                                size="sm"
                                variant="secondary"
                                icon="play-outline"
                                label={t("talk.replayUserBtn")}
                                onPress={() => handlePlayAudio(turn.user_audio_uri!)}
                              />
                            ) : null}
                            {hasUser ? (
                              <Button
                                size="sm"
                                variant="soft"
                                icon="analytics-outline"
                                label={t("talk.inspectSheetBtn")}
                                onPress={() =>
                                  router.push({
                                    pathname: "/modals/turn-feedback",
                                    params: { sessionId: sess.id, turnId: turn.id },
                                  })
                                }
                              />
                            ) : null}
                          </View>
                        </View>
                      );
                    })}
                  </View>
                ) : null}
              </Card>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { flex: 1 },
  content: { padding: SPACING.lg, gap: SPACING.md + 2, paddingBottom: SPACING.xxxl },
  filterRow: { flexDirection: "row", gap: SPACING.sm },
  emptyCard: {
    alignItems: "center",
    paddingVertical: SPACING.xxl,
    gap: SPACING.md,
  },
  emptyIcon: {
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  btnRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: SPACING.sm,
    marginTop: 2,
  },
  trashBtn: {
    width: 34,
    height: 34,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  turnList: {
    borderTopWidth: 1,
    paddingTop: SPACING.md,
    gap: SPACING.sm,
  },
  turnBox: {
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 6,
  },
  turnMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
  },
  userLine: { fontSize: 13, fontWeight: "700" },
  turnActionsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: SPACING.sm,
    marginTop: 2,
  },
});
