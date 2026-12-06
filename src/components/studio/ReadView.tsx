import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, Text, View } from "react-native";
import { useStudioStyles } from "@/components/studio/studioStyles";
import { TonePinyinText } from "@/components/studio/TonePinyinText";
import { Badge, Button, Chip, Input, SegmentedControl } from "@/components/ui";
import type { OnDeviceTurnOrchestrator } from "@/engine/turnOrchestrator";
import { applyToneSandhi, segmentMandarinOffline } from "@/lib/mandarinLinguistics";
import { shouldRevealPinyin, type StudioPinyinFadeMode } from "@/lib/pinyinFade";
import type { MandarinOfflineStore } from "@/storage/mandarinStore";
import { useTheme } from "@/theme/ThemeContext";

type ReadTab = "passages" | "dictionary";

interface DisplayPassage {
  id: string;
  hsk_level: number;
  topic: string;
  title_zh: string;
  title_en: string;
  title_pt: string;
  vocab_coverage_pct?: number;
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
  initialText,
  onOpenModels,
  onOpenCharWrite,
  onOpenDissect,
  onReviewAdded,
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
  initialText?: string;
  onOpenModels: () => void;
  onOpenCharWrite: (ch: string) => void;
  onOpenDissect?: (text: string) => void;
  onReviewAdded?: () => void;
  onSpeakText: (zh: string) => void;
  onPracticeTalk: (zh: string) => void;
}) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const c = theme.colors;
  const s = useStudioStyles();

  const [readTab, setReadTab] = useState<ReadTab>("passages");
  const [dictQuery, setDictQuery] = useState("");
  const [customText, setCustomText] = useState(
    initialText?.trim() || "我今天想在家喝一杯热茶，然后学汉语。",
  );
  const [hskFilter, setHskFilter] = useState<number | undefined>(undefined);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [storyTopic, setStoryTopic] = useState("");
  const [savedTick, setSavedTick] = useState(0);
  const [generating, setGenerating] = useState(false);
  const [inspectedWord, setInspectedWord] = useState<string>("");
  const [fsrsToast, setFsrsToast] = useState<string>("");

  useEffect(() => {
    if (initialText?.trim()) {
      setCustomText(initialText.trim());
      setReadTab("passages");
    }
  }, [initialText]);

  const targetCoverageHsk = hskFilter ?? 2;
  const knownVocab = useMemo(
    () => store.getKnownVocabSet(targetCoverageHsk),
    [savedTick, store, targetCoverageHsk],
  );

  const dictHits = useMemo(() => store.searchDictionary(dictQuery, 15), [dictQuery, store]);
  const offlinePassages = useMemo(() => store.getPassages(hskFilter), [hskFilter, store]);
  const savedStories = useMemo(() => {
    const all = store.listSavedStories();
    return hskFilter !== undefined ? all.filter((st) => st.hsk_level === hskFilter) : all;
  }, [hskFilter, savedTick, store]);

  const passages: DisplayPassage[] = [...savedStories, ...offlinePassages];

  const customSegments = useMemo(
    () => segmentMandarinOffline(customText, knownVocab),
    [customText, knownVocab],
  );
  const customSandhi = useMemo(() => applyToneSandhi(customText), [customText]);

  const inspectDetails = useMemo(() => {
    const clean = inspectedWord.trim();
    if (!clean) return null;
    const hits = store.searchDictionary(clean, 3);
    const firstCjk = clean.match(/[\u4e00-\u9fff]/)?.[0] ?? clean.slice(0, 1);
    const charInfo = store.getCharacter(firstCjk);
    const tree = store.buildRadicalTree(firstCjk);
    return {
      word: clean,
      pinyin: applyToneSandhi(clean).spokenPinyin,
      hits,
      charInfo,
      tree,
    };
  }, [inspectedWord, store]);

  const addWordToFsrs = (word: string, hskLevel = 1) => {
    const clean = word.trim();
    if (!clean) return;
    store.recordOfflineReview({
      targetKey: clean,
      itemType: clean.length === 1 ? "hanzi" : "vocab",
      rating: 3,
      hskLevel,
    });
    setFsrsToast(t("studio.addedFsrsToast", { item: clean }));
    onReviewAdded?.();
  };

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
      const targetHsk = hskFilter ?? 2;
      const story = await orchestrator.generateStory({
        topic: storyTopic.trim() || "daily life",
        nativeLang,
        hskLevel: targetHsk,
        lengthSentences: 5,
      });
      const combinedZh = story.sentences.map((sent) => sent.simplified).join("");
      const cov = store.computeHskCoverage(combinedZh, targetHsk);
      const enrichedStory: DisplayPassage = {
        ...story,
        vocab_coverage_pct: cov.vocab_coverage_pct,
      };
      store.saveCachedAiResult(`story:${story.id}`, "story", enrichedStory);
      setSavedTick((x) => x + 1);
      setStoryTopic("");
    } catch (err) {
      Alert.alert(t("studio.title"), err instanceof Error ? err.message : "Story generation failed");
    } finally {
      setGenerating(false);
    }
  };

  return (
    <View style={s.section}>
      <SegmentedControl
        compact
        value={readTab}
        onChange={setReadTab}
        options={[
          { value: "passages", label: t("studio.readTabs.passages"), icon: "book-outline" },
          { value: "dictionary", label: t("studio.readTabs.dictionary"), icon: "search-outline" },
        ]}
      />

      {inspectDetails ? (
        <View style={[s.card, { borderColor: c.accentBorder }]}>
          <View style={s.rowBetween}>
            <Text style={s.hanziBig}>{inspectDetails.word}</Text>
            <Pressable hitSlop={8} onPress={() => setInspectedWord("")}>
              <Ionicons name="close-circle-outline" size={22} color={c.textMuted} />
            </Pressable>
          </View>
          <TonePinyinText pinyin={inspectDetails.pinyin} />
          {inspectDetails.hits.slice(0, 2).map((h) => (
            <Text key={h.id} style={s.muted}>
              {h.pinyin_marked}: {h.definitions.slice(0, 3).join("; ")}
            </Text>
          ))}
          {inspectDetails.charInfo ? (
            <Badge
              tone="accent"
              label={`${inspectDetails.charInfo.radical} · ${inspectDetails.charInfo.decomposition} · HSK ${inspectDetails.charInfo.hsk_level}`}
            />
          ) : null}
          <View style={s.row}>
            <Button
              size="sm"
              icon="add-circle-outline"
              label={t("studio.addFsrsBtn")}
              onPress={() =>
                addWordToFsrs(inspectDetails.word, inspectDetails.charInfo?.hsk_level ?? 1)
              }
            />
            <Button
              size="sm"
              variant="secondary"
              icon="volume-medium-outline"
              label={t("studio.listenBtn")}
              onPress={() => onSpeakText(inspectDetails.word)}
            />
            <Button
              size="sm"
              variant="secondary"
              icon="brush-outline"
              label={t("talk.writeCharBtn")}
              onPress={() => onOpenCharWrite(inspectDetails.word.slice(0, 1))}
            />
            {onOpenDissect ? (
              <Button
                size="sm"
                variant="soft"
                icon="flask-outline"
                label={t("talk.openStudioBtn")}
                onPress={() => onOpenDissect(inspectDetails.word)}
              />
            ) : null}
          </View>
        </View>
      ) : null}

      {fsrsToast ? <Text style={s.accentText}>{fsrsToast}</Text> : null}

      {readTab === "dictionary" ? (
        <View style={s.card}>
          <Text style={s.cardTitle}>{t("studio.dictTitle")}</Text>
          <Input
            icon="search-outline"
            value={dictQuery}
            onChangeText={setDictQuery}
            placeholder={t("studio.dictPlaceholder")}
          />
          {dictHits.map((hit) => {
            const text = scriptMode === "traditional" ? hit.traditional : hit.simplified;
            return (
              <View key={hit.id} style={s.dividerTop}>
                <View style={s.rowBetween}>
                  <Text style={s.hanziBody}>{text}</Text>
                  <Badge
                    tone={hit.hsk_level ? "accent" : "neutral"}
                    label={hit.hsk_level ? `HSK ${hit.hsk_level}` : "CEDICT"}
                  />
                </View>
                <TonePinyinText pinyin={hit.pinyin_marked} />
                <Text style={s.muted}>{hit.definitions.slice(0, 3).join("; ")}</Text>
                <View style={s.row}>
                  <Button
                    size="sm"
                    variant="soft"
                    icon="add-circle-outline"
                    label={t("studio.addFsrsBtn")}
                    onPress={() => addWordToFsrs(hit.simplified, hit.hsk_level ?? 1)}
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="brush-outline"
                    label={t("talk.writeCharBtn")}
                    onPress={() => onOpenCharWrite(text.slice(0, 1))}
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="volume-medium-outline"
                    label={t("studio.listenBtn")}
                    onPress={() => onSpeakText(text)}
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="mic-outline"
                    label={t("studio.practiceInTalkBtn")}
                    onPress={() => onPracticeTalk(text)}
                  />
                </View>
              </View>
            );
          })}
        </View>
      ) : (
        <>
          {/* Custom Text Reader */}
          <View style={s.card}>
            <View style={s.rowBetween}>
              <Text style={s.cardTitle}>{t("studio.customReaderTitle")}</Text>
              {customSandhi.hasSandhi ? (
                <Badge tone="warning" label={t("studio.sandhiBadge")} />
              ) : null}
            </View>
            <Input
              multiline
              value={customText}
              onChangeText={setCustomText}
              placeholder={t("studio.customReaderPlaceholder")}
            />
            {customSandhi.spokenPinyin ? <TonePinyinText pinyin={customSandhi.spokenPinyin} /> : null}
            <View style={s.row}>
              {customSegments.map((tok, i) =>
                tok.isCjk ? (
                  <Chip
                    key={`${tok.text}-${i}`}
                    compact
                    active={inspectedWord === tok.text}
                    tone={!tok.isKnown ? "warm" : "default"}
                    label={
                      !shouldRevealPinyin(fadeMode, inspectedWord === tok.text) || !tok.pinyin
                        ? tok.text
                        : `${tok.text} (${tok.pinyin})`
                    }
                    onPress={() => setInspectedWord(tok.text)}
                  />
                ) : (
                  <Text key={`sep-${i}`} style={s.muted}>
                    {tok.text}
                  </Text>
                ),
              )}
            </View>
            <View style={s.row}>
              <Button
                size="sm"
                variant="secondary"
                icon="volume-medium-outline"
                label={t("studio.listenBtn")}
                onPress={() => onSpeakText(customText)}
              />
              {onOpenDissect && customText.trim() ? (
                <Button
                  size="sm"
                  variant="soft"
                  icon="flask-outline"
                  label={t("talk.openStudioBtn")}
                  onPress={() => onOpenDissect(customText.trim())}
                />
              ) : null}
            </View>
          </View>

          {/* Story Generator */}
          <View style={s.card}>
            <Text style={s.cardTitle}>{t("studio.genStoryTitle")}</Text>
            <View style={s.row}>
              <Input
                icon="sparkles-outline"
                containerStyle={{ flex: 1 }}
                value={storyTopic}
                onChangeText={setStoryTopic}
                placeholder={t("studio.genStoryPlaceholder")}
              />
              <Button
                size="md"
                loading={generating}
                label={t("studio.genStoryBtn")}
                onPress={() => void handleGenerateStory()}
              />
            </View>
          </View>

          {/* Graded Passages */}
          <View style={s.card}>
            <Text style={s.cardTitle}>{t("studio.passagesTitle")}</Text>
            <View style={s.row}>
              {[undefined, 1, 2, 3, 4, 5, 6].map((lvl) => (
                <Chip
                  key={String(lvl ?? "all")}
                  compact
                  label={lvl ? `HSK ${lvl}` : t("history.filterAll")}
                  active={hskFilter === lvl}
                  onPress={() => setHskFilter(lvl)}
                />
              ))}
            </View>
            {fadeMode === "hover" ? <Text style={s.muted}>{t("studio.revealPinyinHint")}</Text> : null}

            {passages.map((p) => {
              const cov =
                p.vocab_coverage_pct ??
                store.computeHskCoverage(
                  p.sentences.map((x) => x.simplified).join(""),
                  p.hsk_level || 1,
                ).vocab_coverage_pct;
              return (
                <View key={p.id} style={s.dividerTop}>
                  <View style={s.rowBetween}>
                    <Text style={[s.cardTitle, { flex: 1 }]}>{p.title_zh}</Text>
                    <Badge
                      tone="accent"
                      label={`HSK ${p.hsk_level} · ${Math.round(cov)}% ${t("studio.knownVocabShort")}`}
                    />
                  </View>
                  <Text style={s.muted}>{isPt ? p.title_pt : p.title_en}</Text>

                  {p.sentences.map((sent, idx) => {
                    const key = `${p.id}-${idx}`;
                    const revealed = Boolean(revealedIds[key]);
                    const showPy = shouldRevealPinyin(fadeMode, revealed);
                    const lineText = scriptMode === "traditional" ? sent.traditional : sent.simplified;
                    const trans = sent.translation ?? (isPt ? sent.pt : sent.en) ?? "";
                    const tokens = segmentMandarinOffline(lineText, knownVocab);
                    return (
                      <Pressable
                        key={key}
                        style={s.insetBox}
                        onPress={() => setRevealedIds((prev) => ({ ...prev, [key]: !prev[key] }))}
                      >
                        <View style={s.row}>
                          {tokens.map((tok, ti) =>
                            tok.isCjk ? (
                              <Pressable key={`${key}-${ti}`} onPress={() => setInspectedWord(tok.text)}>
                                <Text
                                  style={[
                                    s.hanziBody,
                                    !tok.isKnown && {
                                      color: c.warmText,
                                      textDecorationLine: "underline",
                                    },
                                  ]}
                                >
                                  {tok.text}
                                </Text>
                              </Pressable>
                            ) : (
                              <Text key={`${key}-p-${ti}`} style={s.hanziBody}>
                                {tok.text}
                              </Text>
                            ),
                          )}
                        </View>
                        {showPy ? <TonePinyinText pinyin={sent.pinyin} /> : null}
                        {(showPy || revealed) && trans ? <Text style={s.muted}>{trans}</Text> : null}
                        <View style={[s.row, { marginTop: 2 }]}>
                          <Button
                            size="sm"
                            variant="secondary"
                            icon="volume-medium-outline"
                            label={t("studio.listenBtn")}
                            onPress={() => onSpeakText(lineText)}
                          />
                          {onOpenDissect ? (
                            <Button
                              size="sm"
                              variant="soft"
                              icon="flask-outline"
                              label={t("talk.openStudioBtn")}
                              onPress={() => onOpenDissect(lineText)}
                            />
                          ) : null}
                          <Button
                            size="sm"
                            variant="secondary"
                            icon="mic-outline"
                            label={t("studio.practiceInTalkBtn")}
                            onPress={() => onPracticeTalk(lineText)}
                          />
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              );
            })}
          </View>
        </>
      )}
    </View>
  );
}
