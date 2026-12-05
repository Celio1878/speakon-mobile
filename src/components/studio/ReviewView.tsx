import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { studioStyles as s } from "@/components/studio/studioStyles";
import { TonePinyinText } from "@/components/studio/TonePinyinText";
import type { MandarinOfflineStore } from "@/storage/mandarinStore";

export function ReviewView({
  store,
  pendingCount,
  isOnline,
  onSyncNow,
  onReviewRecorded,
  onOpenCharWrite,
  onSpeakText,
}: {
  store: MandarinOfflineStore;
  pendingCount: number;
  isOnline: boolean;
  onSyncNow: () => Promise<number>;
  onReviewRecorded: () => void;
  onOpenCharWrite: (ch: string) => void;
  onSpeakText: (zh: string) => void;
}) {
  const { t } = useTranslation();
  const [revealed, setRevealed] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const dueCards = store.getDueReviewCards(25);
  const current = dueCards[0] ?? null;
  const charMeta = current ? store.getCharacter(current.target_key) : null;
  const dictMeta = current && !charMeta ? store.searchDictionary(current.target_key, 1)[0] ?? null : null;

  const rateCard = (rating: 1 | 2 | 3 | 4) => {
    if (!current) return;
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

  const handleManualSync = async () => {
    setSyncing(true);
    try {
      await onSyncNow();
    } finally {
      setSyncing(false);
    }
  };

  return (
    <View style={s.section}>
      <View style={s.card}>
        <View style={s.rowBetween}>
          <Text style={s.cardTitle}>{t("studio.syncPending", { count: pendingCount })}</Text>
          <Pressable
            style={[s.primaryBtn, (!isOnline || syncing) && { opacity: 0.6 }]}
            disabled={!isOnline || syncing}
            onPress={() => void handleManualSync()}
          >
            <Text style={s.btnText}>{t("studio.syncNowBtn")}</Text>
          </Pressable>
        </View>
      </View>

      <View style={s.card}>
        {!current ? (
          <Text style={s.muted}>{t("studio.reviewEmpty")}</Text>
        ) : (
          <View style={{ gap: 12, alignItems: "center", paddingVertical: 8 }}>
            <Text style={s.badgeText}>{`${current.item_type} · HSK ${current.hsk_level} · reps ${current.reps}`}</Text>
            <Text style={[s.hanziBig, { fontSize: 44 }]}>{current.target_key}</Text>

            {revealed ? (
              <View style={{ alignItems: "center", gap: 6 }}>
                {(charMeta?.pinyin || dictMeta?.pinyin_marked) ? (
                  <TonePinyinText pinyin={charMeta?.pinyin ?? dictMeta?.pinyin_marked ?? ""} />
                ) : null}
                {(charMeta?.definition || dictMeta?.definitions.length) ? (
                  <Text style={[s.muted, { textAlign: "center" }]}>
                    {charMeta?.definition ?? dictMeta?.definitions.join("; ")}
                  </Text>
                ) : null}
                <View style={s.row}>
                  <Pressable style={s.secondaryBtn} onPress={() => onSpeakText(current.target_key)}>
                    <Text style={s.chipText}>{t("studio.listenBtn")}</Text>
                  </Pressable>
                  <Pressable
                    style={s.secondaryBtn}
                    onPress={() => onOpenCharWrite(current.target_key.slice(0, 1))}
                  >
                    <Text style={s.chipText}>{t("talk.writeCharBtn")}</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <Pressable style={s.secondaryBtn} onPress={() => setRevealed(true)}>
                <Text style={s.chipText}>{t("studio.revealBackBtn")}</Text>
              </Pressable>
            )}

            <Text style={s.muted}>
              {t("studio.reviewPrompt", { target: current.target_key, type: current.item_type })}
            </Text>

            <View style={s.row}>
              <Pressable style={[s.chip, { borderColor: "#E11D48" }]} onPress={() => rateCard(1)}>
                <Text style={s.chipText}>{t("studio.rateAgain")}</Text>
              </Pressable>
              <Pressable style={[s.chip, { borderColor: "#F59E0B" }]} onPress={() => rateCard(2)}>
                <Text style={s.chipText}>{t("studio.rateHard")}</Text>
              </Pressable>
              <Pressable style={[s.chip, { borderColor: "#10B981" }]} onPress={() => rateCard(3)}>
                <Text style={s.chipText}>{t("studio.rateGood")}</Text>
              </Pressable>
              <Pressable style={[s.chip, { borderColor: "#38BDF8" }]} onPress={() => rateCard(4)}>
                <Text style={s.chipText}>{t("studio.rateEasy")}</Text>
              </Pressable>
            </View>
          </View>
        )}
      </View>
    </View>
  );
}
