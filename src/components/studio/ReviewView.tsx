import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useStudioStyles } from "@/components/studio/studioStyles";
import { TonePinyinText } from "@/components/studio/TonePinyinText";
import { Badge, Button } from "@/components/ui";
import type { MandarinOfflineStore } from "@/storage/mandarinStore";
import { useTheme } from "@/theme/ThemeContext";
import { RADII, SPACING } from "@/theme/tokens";

export function ReviewView({
  store,
  onReviewRecorded,
  onOpenCharWrite,
  onSpeakText,
}: {
  store: MandarinOfflineStore;
  onReviewRecorded: () => void;
  onOpenCharWrite: (ch: string) => void;
  onSpeakText: (zh: string) => void;
}) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const c = theme.colors;
  const s = useStudioStyles();
  const [revealed, setRevealed] = useState(false);

  const dueCards = store.getDueReviewCards(25);
  const current = dueCards[0] ?? null;
  const charMeta = current ? store.getCharacter(current.target_key) : null;
  const dictMeta =
    current && !charMeta ? store.searchDictionary(current.target_key, 1)[0] ?? null : null;

  const rateCard = (rating: 1 | 2 | 3 | 4) => {
    if (!current) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    store.recordOfflineReview({
      targetKey: current.target_key,
      itemType: current.item_type,
      rating,
      hskLevel: current.hsk_level,
      durationMs: 2500,
    });
    setRevealed(false);
    onReviewRecorded();
  };

  const ratingButtons: Array<{
    rating: 1 | 2 | 3 | 4;
    label: string;
    bg: string;
    border: string;
    text: string;
  }> = [
    {
      rating: 1,
      label: t("studio.rateAgain"),
      bg: c.dangerSoft,
      border: c.dangerBorder,
      text: c.dangerText,
    },
    {
      rating: 2,
      label: t("studio.rateHard"),
      bg: c.warmSoft,
      border: c.warmBorder,
      text: c.warmText,
    },
    {
      rating: 3,
      label: t("studio.rateGood"),
      bg: c.accentSoft,
      border: c.accentBorder,
      text: c.accentText,
    },
    {
      rating: 4,
      label: t("studio.rateEasy"),
      bg: c.infoSoft,
      border: c.infoBorder,
      text: c.infoText,
    },
  ];

  return (
    <View style={s.section}>
      <View style={s.rowBetween}>
        <Badge tone="accent" icon="albums-outline" label={t("studio.fsrsLocalBadge")} />
        <Badge
          tone={dueCards.length > 0 ? "warning" : "success"}
          label={t("studio.reviewDueCount", { count: dueCards.length })}
        />
      </View>

      {!current ? (
        <View style={[s.card, styles.emptyCard]}>
          <View style={[styles.emptyIcon, { backgroundColor: c.successSoft, borderColor: c.successBorder }]}>
            <Ionicons name="checkmark-done" size={26} color={c.successText} />
          </View>
          <Text style={[s.muted, { textAlign: "center", fontSize: 13 }]}>
            {t("studio.reviewEmpty")}
          </Text>
        </View>
      ) : (
        <View style={s.section}>
          <Pressable
            onPress={() => setRevealed((prev) => !prev)}
            style={[s.card, styles.flashcard]}
          >
            <Badge
              tone="neutral"
              label={`${current.item_type} · HSK ${current.hsk_level} · reps ${current.reps}`}
            />
            <Text style={s.hanziHero}>{current.target_key}</Text>

            {revealed ? (
              <Animated.View entering={FadeIn.duration(180)} style={styles.revealedFace}>
                {charMeta?.pinyin || dictMeta?.pinyin_marked ? (
                  <TonePinyinText
                    pinyin={charMeta?.pinyin ?? dictMeta?.pinyin_marked ?? ""}
                    style={{ fontSize: 17, lineHeight: 24 }}
                  />
                ) : null}
                {charMeta?.definition || dictMeta?.definitions.length ? (
                  <Text style={[s.muted, { textAlign: "center", fontSize: 14, lineHeight: 20 }]}>
                    {charMeta?.definition ?? dictMeta?.definitions.join("; ")}
                  </Text>
                ) : null}
                <View style={[s.row, { justifyContent: "center", marginTop: 4 }]}>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="volume-medium-outline"
                    label={t("studio.listenBtn")}
                    onPress={() => onSpeakText(current.target_key)}
                  />
                  <Button
                    size="sm"
                    variant="soft"
                    icon="brush-outline"
                    label={t("talk.writeCharBtn")}
                    onPress={() => onOpenCharWrite(current.target_key.slice(0, 1))}
                  />
                </View>
              </Animated.View>
            ) : (
              <View style={[s.insetBox, styles.revealPromptBox]}>
                <Ionicons name="eye-outline" size={16} color={c.accentText} />
                <Text style={[s.accentText, { textAlign: "center" }]}>
                  {t("studio.tapToReveal")}
                </Text>
              </View>
            )}
          </Pressable>

          <Text style={[s.muted, { textAlign: "center" }]}>
            {t("studio.reviewPrompt", { target: current.target_key, type: current.item_type })}
          </Text>

          <View style={styles.ratingGrid}>
            {ratingButtons.map((btn) => (
              <Pressable
                key={btn.rating}
                onPress={() => rateCard(btn.rating)}
                style={({ pressed }) => [
                  styles.ratingBtn,
                  {
                    backgroundColor: btn.bg,
                    borderColor: btn.border,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <Text style={[styles.ratingBtnText, { color: btn.text }]} numberOfLines={1}>
                  {btn.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  emptyCard: {
    alignItems: "center",
    paddingVertical: SPACING.xxl,
    gap: SPACING.md,
  },
  emptyIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  flashcard: {
    alignItems: "center",
    paddingVertical: SPACING.xxl,
    gap: SPACING.md + 2,
    minHeight: 230,
    justifyContent: "center",
  },
  revealedFace: {
    width: "100%",
    alignItems: "center",
    gap: SPACING.sm,
  },
  revealPromptBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: SPACING.lg,
  },
  ratingGrid: {
    flexDirection: "row",
    gap: SPACING.sm,
  },
  ratingBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingVertical: 12,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  ratingBtnText: {
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
  },
});
