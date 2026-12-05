import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Alert, Pressable, Text, TextInput, View } from "react-native";
import { studioStyles as s } from "@/components/studio/studioStyles";
import { TonePinyinText } from "@/components/studio/TonePinyinText";
import type { OnDeviceTurnOrchestrator } from "@/engine/turnOrchestrator";
import { shouldRevealPinyin, type StudioPinyinFadeMode } from "@/lib/pinyinFade";
import type { MandarinOfflineStore } from "@/storage/mandarinStore";

interface DisplayPassage {
  id: string;
  hsk_level: number;
  topic: string;
  title_zh: string;
  title_en: string;
  title_pt: string;
  sentences: Array<{
    simplified: string;
    traditional: string;
    pinyin: string;
    en?: string;
    pt?: string;
    translation?: string;
  }>;
}

export function ReadView({
  store,
  orchestrator,
  hasActiveLlm,
  isPt,
  nativeLang,
  scriptMode,
  fadeMode,
  onOpenModels,
  onOpenCharWrite,
  onSpeakText,
  onPracticeTalk,
}: {
  store: MandarinOfflineStore;
  orchestrator: OnDeviceTurnOrchestrator;
  hasActiveLlm: boolean;
  isPt: boolean;
  nativeLang: string;
  scriptMode: "simplified" | "traditional";
  fadeMode: StudioPinyinFadeMode;
  onOpenModels: () => void;
  onOpenCharWrite: (ch: string) => void;
  onSpeakText: (zh: string) => void;
  onPracticeTalk: (zh: string) => void;
}) {
  const { t } = useTranslation();
  const [dictQuery, setDictQuery] = useState("");
  const [hskFilter, setHskFilter] = useState<number | undefined>(undefined);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [storyTopic, setStoryTopic] = useState("");
  const [generatedPassages, setGeneratedPassages] = useState<DisplayPassage[]>([]);
  const [generating, setGenerating] = useState(false);

  const dictHits = useMemo(() => store.searchDictionary(dictQuery, 15), [dictQuery, store]);
  const offlinePassages = useMemo(() => store.getPassages(hskFilter), [hskFilter, store]);
  const passages: DisplayPassage[] = [...generatedPassages, ...offlinePassages];

  const handleGenerateStory = async () => {
    if (!hasActiveLlm) {
      Alert.alert(t("studio.title"), t("studio.needModelPrompt"), [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("talk.openModelsBtn"), onPress: onOpenModels },
      ]);
      return;
    }
    setGenerating(true);
    try {
      const story = await orchestrator.generateStory({
        topic: storyTopic.trim() || "daily life",
        nativeLang,
        hskLevel: hskFilter ?? 2,
        lengthSentences: 5,
      });
      setGeneratedPassages((prev) => [story, ...prev]);
      setStoryTopic("");
    } catch (err) {
      Alert.alert(t("studio.title"), err instanceof Error ? err.message : "Story generation failed");
    } finally {
      setGenerating(false);
    }
  };

  return (
    <View style={s.section}>
      <View style={s.card}>
        <Text style={s.cardTitle}>{t("studio.dictTitle")}</Text>
        <TextInput
          style={s.input}
          value={dictQuery}
          onChangeText={setDictQuery}
          placeholder={t("studio.dictPlaceholder")}
          placeholderTextColor="#64748B"
        />
        {dictHits.map((hit) => {
          const text = scriptMode === "traditional" ? hit.traditional : hit.simplified;
          return (
            <View key={hit.id} style={{ paddingVertical: 6, borderTopWidth: 1, borderTopColor: "#1E293B", gap: 4 }}>
              <View style={s.rowBetween}>
                <Text style={s.hanziBody}>{text}</Text>
                <Text style={s.badgeText}>{hit.hsk_level ? `HSK ${hit.hsk_level}` : "CEDICT"}</Text>
              </View>
              <TonePinyinText pinyin={hit.pinyin_marked} />
              <Text style={s.muted}>{hit.definitions.slice(0, 3).join("; ")}</Text>
              <View style={s.row}>
                <Pressable style={s.secondaryBtn} onPress={() => onOpenCharWrite(text.slice(0, 1))}>
                  <Text style={s.chipText}>{t("talk.writeCharBtn")}</Text>
                </Pressable>
                <Pressable style={s.secondaryBtn} onPress={() => onSpeakText(text)}>
                  <Text style={s.chipText}>{t("studio.listenBtn")}</Text>
                </Pressable>
                <Pressable style={s.secondaryBtn} onPress={() => onPracticeTalk(text)}>
                  <Text style={s.chipText}>{t("studio.practiceInTalkBtn")}</Text>
                </Pressable>
              </View>
            </View>
          );
        })}
      </View>

      <View style={s.card}>
        <Text style={s.cardTitle}>{t("studio.genStoryTitle")}</Text>
        <View style={s.row}>
          <TextInput
            style={[s.input, { flex: 1 }]}
            value={storyTopic}
            onChangeText={setStoryTopic}
            placeholder={t("studio.genStoryPlaceholder")}
            placeholderTextColor="#64748B"
          />
          <Pressable style={s.primaryBtn} disabled={generating} onPress={() => void handleGenerateStory()}>
            {generating ? <ActivityIndicator color="#FFF" size="small" /> : <Text style={s.btnText}>{t("studio.genStoryBtn")}</Text>}
          </Pressable>
        </View>
      </View>

      <View style={s.card}>
        <View style={s.rowBetween}>
          <Text style={s.cardTitle}>{t("studio.passagesTitle")}</Text>
          <View style={s.row}>
            {[undefined, 1, 2, 3].map((lvl) => (
              <Pressable
                key={String(lvl ?? "all")}
                style={[s.chip, hskFilter === lvl && s.chipActive]}
                onPress={() => setHskFilter(lvl)}
              >
                <Text style={s.chipText}>{lvl ? `HSK ${lvl}` : "All"}</Text>
              </Pressable>
            ))}
          </View>
        </View>
        {fadeMode === "hover" && <Text style={s.muted}>{t("studio.revealPinyinHint")}</Text>}

        {passages.map((p) => (
          <View key={p.id} style={{ paddingTop: 10, borderTopWidth: 1, borderTopColor: "#1E293B", gap: 8 }}>
            <View style={s.rowBetween}>
              <Text style={s.cardTitle}>{p.title_zh}</Text>
              <Text style={s.badgeText}>{`HSK ${p.hsk_level} · ${isPt ? p.title_pt : p.title_en}`}</Text>
            </View>

            {p.sentences.map((sent, idx) => {
              const key = `${p.id}-${idx}`;
              const revealed = Boolean(revealedIds[key]);
              const showPy = shouldRevealPinyin(fadeMode, revealed);
              const lineText = scriptMode === "traditional" ? sent.traditional : sent.simplified;
              const trans = sent.translation ?? (isPt ? sent.pt : sent.en) ?? "";
              return (
                <Pressable
                  key={key}
                  style={{ backgroundColor: "#050814", padding: 10, borderRadius: 10, gap: 4 }}
                  onPress={() => setRevealedIds((prev) => ({ ...prev, [key]: !prev[key] }))}
                >
                  <Text style={s.hanziBody}>{lineText}</Text>
                  {showPy && <TonePinyinText pinyin={sent.pinyin} />}
                  {(showPy || revealed) && trans ? <Text style={s.muted}>{trans}</Text> : null}
                  <View style={s.row}>
                    <Pressable style={s.secondaryBtn} onPress={() => onSpeakText(lineText)}>
                      <Text style={s.chipText}>{t("studio.listenBtn")}</Text>
                    </Pressable>
                    <Pressable style={s.secondaryBtn} onPress={() => onPracticeTalk(lineText)}>
                      <Text style={s.chipText}>{t("studio.practiceInTalkBtn")}</Text>
                    </Pressable>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}
