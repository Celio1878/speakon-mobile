import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, Text, View } from "react-native";
import { useStudioStyles } from "@/components/studio/studioStyles";
import { TonePinyinText } from "@/components/studio/TonePinyinText";
import { Badge, Button, Card, Chip, Input, ScoreRing, SegmentedControl } from "@/components/ui";
import type { OnDeviceTurnOrchestrator } from "@/engine/turnOrchestrator";
import type { MandarinOfflineStore } from "@/storage/mandarinStore";
import { useTheme } from "@/theme/ThemeContext";
import type { ComposeResult, DissectResult, NuanceResult } from "@/types/domain";

type LabTab = "dissect" | "nuance" | "coach";

export function LabView({
  store,
  orchestrator,
  hasActiveLlm,
  isPt,
  nativeLang,
  initialText,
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
  initialText?: string;
  onOpenModels: () => void;
  onOpenCharWrite: (ch: string) => void;
  onSpeakText: (zh: string) => void;
  onPracticeTalk: (zh: string) => void;
}) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const c = theme.colors;
  const s = useStudioStyles();

  const [labTab, setLabTab] = useState<LabTab>("dissect");
  const [dissectInput, setDissectInput] = useState(initialText?.trim() || "我把咖啡喝完了。");
  const [nuanceInput, setNuanceInput] = useState("认识, 知道");
  const [composeInput, setComposeInput] = useState("我昨天去超市买了一些水果。");

  const [dissectResult, setDissectResult] = useState<DissectResult | null>(null);
  const [nuanceResult, setNuanceResult] = useState<NuanceResult | null>(null);
  const [composeResult, setComposeResult] = useState<ComposeResult | null>(null);
  const [busyKind, setBusyKind] = useState<"dissect" | "nuance" | "compose" | null>(null);
  const [cacheTick, setCacheTick] = useState(0);

  useEffect(() => {
    if (initialText?.trim()) {
      setDissectInput(initialText.trim());
      setLabTab("dissect");
    }
  }, [initialText]);

  const offlineNuances = useMemo(() => store.getNuancePairs(), [store]);
  const cachedResults = useMemo(() => store.listCachedAiResults().slice(0, 6), [store, cacheTick]);

  const promptForModels = () => {
    Alert.alert(t("studio.title"), t("studio.needModelPrompt"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("talk.openModelsBtn"), onPress: onOpenModels },
    ]);
  };

  const runDissect = async (forceRefresh = false) => {
    const clean = dissectInput.trim();
    if (!clean) return;
    if (!forceRefresh) {
      const cached = store.getCachedAiResult<DissectResult>(`dissect:${clean}`, "dissect");
      if (cached) {
        setDissectResult({ ...cached, cached: true });
        return;
      }
    }
    if (!hasActiveLlm) {
      promptForModels();
      return;
    }
    setBusyKind("dissect");
    try {
      const res = await orchestrator.dissectSentence({ text: clean, nativeLang, hskLevel: 2 });
      store.saveCachedAiResult(`dissect:${clean}`, "dissect", res);
      setDissectResult(res);
      setCacheTick((x) => x + 1);
    } catch (err) {
      Alert.alert(t("studio.title"), err instanceof Error ? err.message : "Failed to dissect");
    } finally {
      setBusyKind(null);
    }
  };

  const runNuance = async (forceAi = false) => {
    const words = nuanceInput
      .split(/[,，、\s]+/)
      .map((w) => w.trim())
      .filter(Boolean);
    if (words.length < 2) return;

    if (!forceAi) {
      const cached = store.getCachedAiResult<NuanceResult>(`nuance:${words.join(",")}`, "nuance");
      if (cached) {
        setNuanceResult({ ...cached, cached: true });
        return;
      }
      const curated = store.findCuratedNuancePair(words);
      if (curated) {
        setNuanceResult({
          words: curated.words,
          summary: isPt ? curated.summary_pt : curated.summary_en,
          register_notes: isPt ? curated.register_notes_pt : curated.register_notes_en,
          examples: (curated.examples ?? []).map((ex) => ({
            zh: ex.zh,
            pinyin: ex.pinyin,
            translation: isPt ? ex.pt : ex.en,
          })),
          source: "curated-offline",
          cached: true,
        });
        return;
      }
    }

    if (!hasActiveLlm) {
      promptForModels();
      return;
    }
    setBusyKind("nuance");
    try {
      const res = await orchestrator.compareNuance({ words, nativeLang });
      store.saveCachedAiResult(`nuance:${words.join(",")}`, "nuance", res);
      setNuanceResult(res);
      setCacheTick((x) => x + 1);
    } catch (err) {
      Alert.alert(t("studio.title"), err instanceof Error ? err.message : "Failed to compare");
    } finally {
      setBusyKind(null);
    }
  };

  const runCompose = async (forceRefresh = false) => {
    const clean = composeInput.trim();
    if (!clean) return;
    if (!forceRefresh) {
      const cached = store.getCachedAiResult<ComposeResult>(`compose:${clean}`, "compose");
      if (cached) {
        setComposeResult({ ...cached, cached: true });
        return;
      }
    }
    if (!hasActiveLlm) {
      promptForModels();
      return;
    }
    setBusyKind("compose");
    try {
      const res = await orchestrator.coachComposition({ text: clean, nativeLang, hskLevel: 2 });
      store.saveCachedAiResult(`compose:${clean}`, "compose", res);
      setComposeResult(res);
      setCacheTick((x) => x + 1);
    } catch (err) {
      Alert.alert(t("studio.title"), err instanceof Error ? err.message : "Failed to coach");
    } finally {
      setBusyKind(null);
    }
  };

  return (
    <View style={s.section}>
      {!hasActiveLlm ? (
        <Card variant="warm" onPress={onOpenModels}>
          <View style={s.rowBetween}>
            <View style={[s.row, { flex: 1, flexWrap: "nowrap" }]}>
              <Ionicons name="sparkles-outline" size={16} color={c.warmText} />
              <Text style={[s.warnText, { flex: 1 }]}>{t("studio.needModelPrompt")}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={c.warmText} />
          </View>
        </Card>
      ) : null}

      <SegmentedControl
        compact
        value={labTab}
        onChange={setLabTab}
        options={[
          { value: "dissect", label: t("studio.labTabs.dissect"), icon: "cut-outline" },
          { value: "nuance", label: t("studio.labTabs.nuance"), icon: "git-compare-outline" },
          { value: "coach", label: t("studio.labTabs.coach"), icon: "ribbon-outline" },
        ]}
      />

      {labTab === "dissect" ? (
        <View style={s.card}>
          <Text style={s.cardTitle}>{t("studio.dissectTitle")}</Text>
          <Input
            value={dissectInput}
            onChangeText={setDissectInput}
            placeholder={t("studio.dissectPlaceholder")}
          />
          <View style={s.row}>
            <Button
              size="sm"
              loading={busyKind === "dissect"}
              icon="cut-outline"
              label={t("studio.dissectBtn")}
              onPress={() => void runDissect(false)}
            />
            <Button
              size="sm"
              variant="secondary"
              icon="volume-medium-outline"
              label={t("studio.listenBtn")}
              onPress={() => onSpeakText(dissectInput)}
            />
            <Button
              size="sm"
              variant="secondary"
              icon="mic-outline"
              label={t("studio.practiceInTalkBtn")}
              onPress={() => onPracticeTalk(dissectInput)}
            />
          </View>
          {dissectResult ? (
            <View style={s.insetBox}>
              <View style={s.rowBetween}>
                <TonePinyinText pinyin={dissectResult.spoken_pinyin || dissectResult.pinyin} />
                {dissectResult.cached ? <Badge tone="neutral" label={t("studio.cachedBadge")} /> : null}
              </View>
              {dissectResult.has_sandhi && dissectResult.spoken_pinyin ? (
                <Text style={s.muted}>
                  {t("studio.citationVsSpoken", {
                    citation: dissectResult.pinyin,
                    spoken: dissectResult.spoken_pinyin,
                  })}
                </Text>
              ) : null}
              <Text style={[s.accentText, { fontSize: 13 }]}>{dissectResult.natural_translation}</Text>
              {dissectResult.literal_gloss ? (
                <Text style={s.muted}>{`${t("studio.literalGloss")}: ${dissectResult.literal_gloss}`}</Text>
              ) : null}
              {dissectResult.syntax_summary ? (
                <Text style={s.muted}>{dissectResult.syntax_summary}</Text>
              ) : null}
              {dissectResult.particle_rationale ? (
                <Text style={s.muted}>{dissectResult.particle_rationale}</Text>
              ) : null}
              <View style={s.row}>
                {dissectResult.segments.map((seg, i) => (
                  <Chip
                    key={seg.word + i}
                    compact
                    label={`${seg.word} · ${seg.pinyin} (${seg.role})`}
                    onPress={() => onOpenCharWrite(seg.word.slice(0, 1))}
                  />
                ))}
              </View>
            </View>
          ) : null}
        </View>
      ) : null}

      {labTab === "nuance" ? (
        <>
          <View style={s.card}>
            <Text style={s.cardTitle}>{t("studio.nuanceCompareTitle")}</Text>
            <Input
              value={nuanceInput}
              onChangeText={setNuanceInput}
              placeholder={t("studio.nuanceComparePlaceholder")}
            />
            <View style={s.row}>
              <Button
                size="sm"
                loading={busyKind === "nuance"}
                icon="git-compare-outline"
                label={t("studio.compareBtn")}
                onPress={() => void runNuance(false)}
              />
              {hasActiveLlm ? (
                <Button
                  size="sm"
                  variant="soft"
                  disabled={busyKind === "nuance"}
                  icon="sparkles-outline"
                  label={t("studio.deepAiCompareBtn")}
                  onPress={() => void runNuance(true)}
                />
              ) : null}
            </View>
            {nuanceResult ? (
              <View style={s.insetBox}>
                <View style={s.rowBetween}>
                  <Text style={s.cardTitle}>{nuanceResult.words.join(" vs ")}</Text>
                  <Badge tone="accent" label={nuanceResult.source} />
                </View>
                <Text style={[s.accentText, { fontSize: 13 }]}>{nuanceResult.summary}</Text>
                {nuanceResult.register_notes ? (
                  <Text style={s.muted}>{nuanceResult.register_notes}</Text>
                ) : null}
                {nuanceResult.cultural_pragmatics ? (
                  <Text style={s.muted}>{nuanceResult.cultural_pragmatics}</Text>
                ) : null}
                {(nuanceResult.profiles ?? []).map((p) => (
                  <View key={p.word} style={s.dividerTop}>
                    <Text style={s.chipText}>{`${p.word} (${p.pinyin}) — ${p.core_meaning}`}</Text>
                    <Text style={s.muted}>{`${p.grammar_pattern} · ${p.when_to_use}`}</Text>
                  </View>
                ))}
                {nuanceResult.examples.map((ex, idx) => (
                  <View key={ex.zh + idx} style={s.dividerTop}>
                    <View style={s.rowBetween}>
                      <Text style={[s.hanziBody, { flex: 1 }]}>{ex.zh}</Text>
                      <Button
                        size="sm"
                        variant="secondary"
                        icon="volume-medium-outline"
                        label={t("studio.listenBtn")}
                        onPress={() => onSpeakText(ex.zh)}
                      />
                    </View>
                    <TonePinyinText pinyin={ex.pinyin} />
                    {(ex.translation ?? (isPt ? ex.pt : ex.en)) ? (
                      <Text style={s.muted}>{ex.translation ?? (isPt ? ex.pt : ex.en)}</Text>
                    ) : null}
                  </View>
                ))}
              </View>
            ) : null}
          </View>

          <View style={s.card}>
            <Text style={s.cardTitle}>{t("studio.nuanceLibraryTitle")}</Text>
            {offlineNuances.map((pair) => (
              <Pressable
                key={pair.id}
                style={s.dividerTop}
                onPress={() => {
                  setNuanceInput(pair.words.join(", "));
                  setNuanceResult({
                    words: pair.words,
                    summary: isPt ? pair.summary_pt : pair.summary_en,
                    register_notes: isPt ? pair.register_notes_pt : pair.register_notes_en,
                    examples: (pair.examples ?? []).map((ex) => ({
                      zh: ex.zh,
                      pinyin: ex.pinyin,
                      translation: isPt ? ex.pt : ex.en,
                    })),
                    source: "curated-offline",
                  });
                }}
              >
                <Text style={s.chipText}>{pair.words.join(" vs ")}</Text>
                <Text style={s.muted}>{isPt ? pair.summary_pt : pair.summary_en}</Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}

      {labTab === "coach" ? (
        <View style={s.card}>
          <Text style={s.cardTitle}>{t("studio.composeTitle")}</Text>
          <Input
            multiline
            value={composeInput}
            onChangeText={setComposeInput}
            placeholder={t("studio.composePlaceholder")}
          />
          <Button
            fullWidth
            loading={busyKind === "compose"}
            icon="ribbon-outline"
            label={t("studio.composeBtn")}
            onPress={() => void runCompose(false)}
          />
          {composeResult ? (
            <View style={s.insetBox}>
              <View style={s.rowBetween}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={s.accentText}>{t("studio.composeScoreLabel")}</Text>
                  <Text style={s.hanziBody}>
                    {composeResult.natural_native || composeResult.corrected}
                  </Text>
                  <TonePinyinText
                    pinyin={composeResult.natural_pinyin || composeResult.corrected_pinyin}
                  />
                </View>
                <ScoreRing score={composeResult.score} size={68} strokeWidth={6} />
              </View>
              <View style={s.row}>
                <Button
                  size="sm"
                  variant="secondary"
                  icon="volume-medium-outline"
                  label={t("studio.listenBtn")}
                  onPress={() =>
                    onSpeakText(composeResult.natural_native || composeResult.corrected)
                  }
                />
              </View>
              {composeResult.grammar_feedback ? (
                <Text style={s.muted}>{composeResult.grammar_feedback}</Text>
              ) : null}
              {composeResult.register_feedback ? (
                <Text style={s.muted}>{composeResult.register_feedback}</Text>
              ) : null}
              {composeResult.rewrites.map((rw, idx) => (
                <View key={`${rw.style}-${idx}`} style={s.dividerTop}>
                  <View style={s.rowBetween}>
                    <Badge tone="accent" label={rw.style} />
                    <Button
                      size="sm"
                      variant="secondary"
                      icon="volume-medium-outline"
                      label={t("studio.listenBtn")}
                      onPress={() => onSpeakText(rw.zh)}
                    />
                  </View>
                  <Text style={s.hanziBody}>{rw.zh}</Text>
                  <TonePinyinText pinyin={rw.pinyin} />
                  {rw.explanation ? <Text style={s.muted}>{rw.explanation}</Text> : null}
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {cachedResults.length > 0 ? (
        <View style={s.card}>
          <Text style={s.cardTitle}>{t("studio.recentCachedTitle")}</Text>
          {cachedResults.map((entry) => {
            const summary = String(
              entry.result.natural_translation ??
                entry.result.summary ??
                entry.result.natural_native ??
                entry.result.corrected ??
                entry.result.title_zh ??
                "",
            );
            return (
              <Pressable
                key={entry.cache_key}
                style={s.dividerTop}
                onPress={() => {
                  if (entry.kind === "dissect") {
                    const res = entry.result as unknown as DissectResult;
                    setDissectInput(res.sentence || entry.cache_key.replace("dissect:", ""));
                    setDissectResult({ ...res, cached: true });
                    setLabTab("dissect");
                  } else if (entry.kind === "nuance") {
                    const res = entry.result as unknown as NuanceResult;
                    setNuanceInput((res.words ?? []).join(", "));
                    setNuanceResult({ ...res, cached: true });
                    setLabTab("nuance");
                  } else if (entry.kind === "compose") {
                    const res = entry.result as unknown as ComposeResult;
                    setComposeInput(res.original || entry.cache_key.replace("compose:", ""));
                    setComposeResult({ ...res, cached: true });
                    setLabTab("coach");
                  }
                }}
              >
                <Badge tone="neutral" label={`${entry.kind.toUpperCase()} · ${entry.cache_key}`} />
                {summary ? <Text style={s.muted}>{summary}</Text> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}
