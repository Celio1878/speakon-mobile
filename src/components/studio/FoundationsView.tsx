import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { studioStyles as s } from "@/components/studio/studioStyles";
import { TonePinyinText } from "@/components/studio/TonePinyinText";
import type { MandarinOfflineStore } from "@/storage/mandarinStore";

export function FoundationsView({
  store,
  isPt,
  onSpeakText,
  onPracticeTalk,
}: {
  store: MandarinOfflineStore;
  isPt: boolean;
  onSpeakText: (zh: string) => void;
  onPracticeTalk: (zh: string) => void;
}) {
  const { t } = useTranslation();
  const [selectedHsk, setSelectedHsk] = useState<number | undefined>(undefined);

  const foundations = useMemo(() => store.getFoundations(), [store]);
  const grammarRules = useMemo(() => store.getGrammarRules(selectedHsk), [selectedHsk, store]);

  const rawFound = foundations as unknown as Record<string, unknown>;
  const syntaxPrinciples =
    (rawFound.syntax_architecture as
      | {
          principles?: Array<{
            id?: string;
            title_en: string;
            title_pt: string;
            explanation_en?: string;
            explanation_pt?: string;
            example_zh: string;
            example_pinyin: string;
          }>;
        }
      | undefined)?.principles ?? foundations.syntax_notes ?? [];

  return (
    <View style={s.section}>
      <View style={s.card}>
        <Text style={s.cardTitle}>{t("studio.tonesTitle")}</Text>
        {(foundations.tones ?? []).map((tone) => (
          <View key={tone.tone} style={{ paddingVertical: 6, borderTopWidth: 1, borderTopColor: "#1E293B", gap: 2 }}>
            <View style={s.rowBetween}>
              <Text style={s.chipText}>{isPt ? tone.name_pt : tone.name_en}</Text>
              <Text style={s.badgeText}>{tone.contour}</Text>
            </View>
            <TonePinyinText pinyin={tone.mark_example} />
            <Text style={s.muted}>{isPt ? tone.tip_pt : tone.tip_en}</Text>
          </View>
        ))}
      </View>

      <View style={s.card}>
        <Text style={s.cardTitle}>{t("studio.sandhiTitle")}</Text>
        {(foundations.sandhi_rules ?? []).map((rule) => (
          <View key={rule.id} style={{ paddingVertical: 6, borderTopWidth: 1, borderTopColor: "#1E293B", gap: 4 }}>
            <Text style={s.chipText}>{isPt ? rule.title_pt : rule.title_en}</Text>
            <Text style={s.hanziBody}>{rule.example_hanzi}</Text>
            <TonePinyinText pinyin={`${rule.written_pinyin} -> ${rule.spoken_pinyin}`} />
            <Text style={s.muted}>{isPt ? rule.explanation_pt : rule.explanation_en}</Text>
            <View style={s.row}>
              <Pressable style={s.secondaryBtn} onPress={() => onSpeakText(rule.example_hanzi)}>
                <Text style={s.chipText}>{t("studio.listenBtn")}</Text>
              </Pressable>
              <Pressable style={s.secondaryBtn} onPress={() => onPracticeTalk(rule.example_hanzi)}>
                <Text style={s.chipText}>{t("studio.practiceInTalkBtn")}</Text>
              </Pressable>
            </View>
          </View>
        ))}
      </View>

      <View style={s.card}>
        <Text style={s.cardTitle}>{t("studio.syntaxTitle")}</Text>
        {syntaxPrinciples.map((note, idx) => (
          <View key={note.title_en + idx} style={{ paddingVertical: 6, borderTopWidth: 1, borderTopColor: "#1E293B", gap: 4 }}>
            <Text style={s.chipText}>{isPt ? note.title_pt : note.title_en}</Text>
            <Text style={s.hanziBody}>{note.example_zh}</Text>
            <TonePinyinText pinyin={note.example_pinyin} />
            <View style={s.row}>
              <Pressable style={s.secondaryBtn} onPress={() => onPracticeTalk(note.example_zh)}>
                <Text style={s.chipText}>{t("studio.practiceInTalkBtn")}</Text>
              </Pressable>
            </View>
          </View>
        ))}
      </View>

      <View style={s.card}>
        <View style={s.rowBetween}>
          <Text style={s.cardTitle}>{t("studio.grammarTitle")}</Text>
          <View style={s.row}>
            {[undefined, 1, 2, 3].map((lvl) => (
              <Pressable
                key={String(lvl ?? "all")}
                style={[s.chip, selectedHsk === lvl && s.chipActive]}
                onPress={() => setSelectedHsk(lvl)}
              >
                <Text style={s.chipText}>{lvl ? `HSK ${lvl}` : "All"}</Text>
              </Pressable>
            ))}
          </View>
        </View>
        {grammarRules.map((rule) => (
          <View key={rule.id} style={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: "#1E293B", gap: 4 }}>
            <View style={s.rowBetween}>
              <Text style={s.chipText}>{isPt ? rule.title_pt : rule.title_en}</Text>
              <Text style={s.badgeText}>HSK {rule.hsk_level}</Text>
            </View>
            <Text style={{ color: "#A5B4FC", fontSize: 12, fontWeight: "700" }}>{rule.pattern}</Text>
            <Text style={s.muted}>{isPt ? rule.explanation_pt : rule.explanation_en}</Text>
            {rule.examples.slice(0, 2).map((ex, idx) => (
              <View key={ex.zh + idx} style={{ backgroundColor: "#050814", padding: 8, borderRadius: 8, gap: 2 }}>
                <Text style={s.hanziBody}>{ex.zh}</Text>
                <TonePinyinText pinyin={ex.pinyin} />
                <Text style={s.muted}>{isPt ? ex.pt : ex.en}</Text>
              </View>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}
