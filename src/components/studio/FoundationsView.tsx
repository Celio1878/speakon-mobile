import { Ionicons } from "@expo/vector-icons";
import { Canvas, Path, Skia } from "@shopify/react-native-skia";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { useStudioStyles } from "@/components/studio/studioStyles";
import { TonePinyinText } from "@/components/studio/TonePinyinText";
import { Badge, Button, Chip, Input, SegmentedControl } from "@/components/ui";
import { applyToneSandhi } from "@/lib/mandarinLinguistics";
import type { MandarinOfflineStore, RadicalTreeNode } from "@/storage/mandarinStore";
import { useTheme } from "@/theme/ThemeContext";
import { RADII, SPACING } from "@/theme/tokens";

type FoundationsSection = "tones" | "builder" | "radicals" | "grammar";

const WORD_ORDER_OPTIONS = {
  subject: ["我", "她", "我们"],
  time: ["今天", "昨天", "晚上"],
  place: ["在家", "在学校", "在咖啡店"],
  verb: ["喝", "学", "看"],
  obj: ["热茶", "汉语", "一本书"],
};

function buildToneCurvePath(tone: number) {
  const b = Skia.PathBuilder.Make();
  if (tone === 1) {
    b.moveTo(6, 10).lineTo(82, 10);
  } else if (tone === 2) {
    b.moveTo(6, 34).lineTo(82, 8);
  } else if (tone === 3) {
    b.moveTo(6, 22).quadTo(40, 42, 82, 14);
  } else if (tone === 4) {
    b.moveTo(6, 8).lineTo(82, 34);
  } else {
    b.moveTo(20, 22).quadTo(44, 20, 68, 24);
  }
  return b.detach();
}

function extractHanziExample(raw: string): string {
  const m = raw.match(/[\u4e00-\u9fff]+/);
  return m ? m[0] : raw;
}

function TreeBranch({
  node,
  isPt,
  onSelectChar,
}: {
  node: RadicalTreeNode;
  isPt: boolean;
  onSelectChar: (ch: string) => void;
}) {
  const { theme } = useTheme();
  const s = useStudioStyles();

  return (
    <View
      style={{
        paddingLeft: 10,
        borderLeftWidth: 1.5,
        borderLeftColor: theme.colors.borderStrong,
        gap: 6,
      }}
    >
      <View style={s.row}>
        <Chip compact label={node.symbol} onPress={() => onSelectChar(node.symbol)} />
        {node.label ? <Text style={s.badgeText}>{node.label}</Text> : null}
        {node.pinyin ? <TonePinyinText pinyin={node.pinyin} /> : null}
        {(isPt ? node.meaning_pt : node.meaning_en) ? (
          <Text style={s.muted}>{isPt ? node.meaning_pt : node.meaning_en}</Text>
        ) : null}
      </View>
      {node.children.map((child, idx) => (
        <TreeBranch
          key={`${child.symbol}-${idx}`}
          node={child}
          isPt={isPt}
          onSelectChar={onSelectChar}
        />
      ))}
    </View>
  );
}

export function FoundationsView({
  store,
  isPt,
  onOpenCharWrite,
  onSpeakText,
  onPracticeTalk,
}: {
  store: MandarinOfflineStore;
  isPt: boolean;
  onOpenCharWrite?: (ch: string) => void;
  onSpeakText: (zh: string) => void;
  onPracticeTalk: (zh: string) => void;
}) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const c = theme.colors;
  const s = useStudioStyles();

  const [section, setSection] = useState<FoundationsSection>("tones");
  const [selectedHsk, setSelectedHsk] = useState<number | undefined>(undefined);
  const [builderSlots, setBuilderSlots] = useState({
    subject: "我",
    time: "今天",
    place: "在家",
    verb: "喝",
    obj: "热茶",
  });
  const [radicalQuery, setRadicalQuery] = useState("");
  const [selectedRadical, setSelectedRadical] = useState<string>("艹");
  const [inspectedChar, setInspectedChar] = useState<string>("茶");

  const foundations = useMemo(() => store.getFoundations(), [store]);
  const grammarRules = useMemo(() => store.getGrammarRules(selectedHsk), [selectedHsk, store]);
  const radicals = useMemo(() => store.getRadicals(48), [store]);

  const tonePaths = useMemo(() => {
    const out: Record<number, ReturnType<typeof buildToneCurvePath>> = {};
    for (const num of [0, 1, 2, 3, 4]) {
      out[num] = buildToneCurvePath(num);
    }
    return out;
  }, []);

  const assembledSentence = `${builderSlots.subject}${builderSlots.time}${builderSlots.place}${builderSlots.verb}${builderSlots.obj}。`;
  const assembledSandhi = useMemo(() => applyToneSandhi(assembledSentence), [assembledSentence]);

  const filteredRadicals = useMemo(() => {
    const q = radicalQuery.trim().toLowerCase();
    if (!q) return radicals.slice(0, 18);
    return radicals
      .filter(
        (r) =>
          r.radical.includes(q) ||
          r.pinyin.toLowerCase().includes(q) ||
          r.meaning_en.toLowerCase().includes(q) ||
          r.meaning_pt.toLowerCase().includes(q),
      )
      .slice(0, 18);
  }, [radicalQuery, radicals]);

  const activeRadical = useMemo(
    () => radicals.find((r) => r.radical === selectedRadical) ?? filteredRadicals[0] ?? null,
    [filteredRadicals, radicals, selectedRadical],
  );

  const radicalTree = useMemo(() => store.buildRadicalTree(inspectedChar), [inspectedChar, store]);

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

  const writingSystem = foundations.writing_system;
  const phoneticContrasts = foundations.phonetic_contrasts ?? [];

  return (
    <View style={s.section}>
      <SegmentedControl
        compact
        value={section}
        onChange={setSection}
        options={[
          { value: "tones", label: t("studio.foundationsTabs.tones"), icon: "pulse-outline" },
          { value: "builder", label: t("studio.foundationsTabs.builder"), icon: "construct-outline" },
          { value: "radicals", label: t("studio.foundationsTabs.radicals"), icon: "git-branch-outline" },
          { value: "grammar", label: t("studio.foundationsTabs.grammar"), icon: "library-outline" },
        ]}
      />

      {section === "tones" ? (
        <>
          <View style={s.card}>
            <Text style={s.cardTitle}>{t("studio.tonesTitle")}</Text>
            {(foundations.tones ?? []).map((tone) => {
              const toneKey = (tone.tone in c.tones ? tone.tone : 0) as keyof typeof c.tones;
              const strokeColor = c.tones[toneKey];
              const path = tonePaths[tone.tone] ?? tonePaths[0];
              const sampleHanzi = extractHanziExample(tone.mark_example);
              return (
                <View key={tone.tone} style={s.dividerTop}>
                  <View style={s.rowBetween}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={s.chipText}>{isPt ? tone.name_pt : tone.name_en}</Text>
                      <TonePinyinText pinyin={tone.mark_example} />
                    </View>
                    <Canvas style={{ width: 88, height: 42 }}>
                      <Path
                        path={path}
                        color={strokeColor}
                        style="stroke"
                        strokeWidth={3.5}
                        strokeCap="round"
                      />
                    </Canvas>
                    <Button
                      size="sm"
                      variant="secondary"
                      icon="volume-medium-outline"
                      label={t("studio.listenBtn")}
                      onPress={() => onSpeakText(sampleHanzi)}
                    />
                  </View>
                  <Text style={s.muted}>{isPt ? tone.tip_pt : tone.tip_en}</Text>
                </View>
              );
            })}
          </View>

          <View style={s.card}>
            <Text style={s.cardTitle}>{t("studio.sandhiTitle")}</Text>
            {(foundations.sandhi_rules ?? []).map((rule) => (
              <View key={rule.id} style={s.dividerTop}>
                <Text style={s.chipText}>{isPt ? rule.title_pt : rule.title_en}</Text>
                <Text style={s.hanziBody}>{rule.example_hanzi}</Text>
                <TonePinyinText pinyin={`${rule.written_pinyin} -> ${rule.spoken_pinyin}`} />
                <Text style={s.muted}>{isPt ? rule.explanation_pt : rule.explanation_en}</Text>
                <View style={s.row}>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="volume-medium-outline"
                    label={t("studio.listenBtn")}
                    onPress={() => onSpeakText(rule.example_hanzi)}
                  />
                  <Button
                    size="sm"
                    variant="soft"
                    icon="mic-outline"
                    label={t("studio.practiceInTalkBtn")}
                    onPress={() => onPracticeTalk(rule.example_hanzi)}
                  />
                </View>
              </View>
            ))}
          </View>

          {phoneticContrasts.length > 0 ? (
            <View style={s.card}>
              <Text style={s.cardTitle}>{t("studio.phoneticContrastsTitle")}</Text>
              {phoneticContrasts.map((pc) => (
                <View key={pc.id} style={s.dividerTop}>
                  <Text style={s.chipText}>{pc.pair}</Text>
                  <View style={s.row}>
                    <Button
                      size="sm"
                      variant="secondary"
                      icon="volume-medium-outline"
                      label={pc.example_a}
                      onPress={() => onSpeakText(extractHanziExample(pc.example_a))}
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      icon="volume-medium-outline"
                      label={pc.example_b}
                      onPress={() => onSpeakText(extractHanziExample(pc.example_b))}
                    />
                  </View>
                  <Text style={s.muted}>{isPt ? pc.tip_pt : pc.tip_en}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </>
      ) : null}

      {section === "builder" ? (
        <View style={s.card}>
          <Text style={s.cardTitle}>{t("studio.wordOrderBuilderTitle")}</Text>
          {(Object.keys(WORD_ORDER_OPTIONS) as Array<keyof typeof WORD_ORDER_OPTIONS>).map((slot) => (
            <View key={slot} style={s.row}>
              <Badge label={slot.toUpperCase()} tone="neutral" style={{ minWidth: 64 }} />
              {WORD_ORDER_OPTIONS[slot].map((opt) => (
                <Chip
                  key={opt}
                  compact
                  label={opt}
                  active={builderSlots[slot] === opt}
                  onPress={() => setBuilderSlots((prev) => ({ ...prev, [slot]: opt }))}
                />
              ))}
            </View>
          ))}
          <View style={s.insetBox}>
            <Text style={s.hanziBody}>{assembledSentence}</Text>
            <TonePinyinText pinyin={assembledSandhi.spokenPinyin} />
            {assembledSandhi.hasSandhi ? (
              <Text style={[s.warnText, { color: c.warmText }]}>
                {t("studio.sandhiActiveNote", { spoken: assembledSandhi.spokenPinyin })}
              </Text>
            ) : null}
            <View style={[s.row, { marginTop: 4 }]}>
              <Button
                size="sm"
                variant="secondary"
                icon="volume-medium-outline"
                label={t("studio.listenBtn")}
                onPress={() => onSpeakText(assembledSentence)}
              />
              <Button
                size="sm"
                variant="soft"
                icon="mic-outline"
                label={t("studio.practiceInTalkBtn")}
                onPress={() => onPracticeTalk(assembledSentence)}
              />
            </View>
          </View>
        </View>
      ) : null}

      {section === "radicals" ? (
        <>
          <View style={s.card}>
            <Text style={s.cardTitle}>{t("studio.radicalExplorerTitle")}</Text>
            <Input
              icon="search-outline"
              value={radicalQuery}
              onChangeText={setRadicalQuery}
              placeholder={t("studio.radicalSearchPlaceholder")}
            />
            <View style={s.row}>
              {filteredRadicals.map((rad) => (
                <Chip
                  key={rad.radical}
                  compact
                  label={`${rad.radical} · ${rad.pinyin}`}
                  active={activeRadical?.radical === rad.radical}
                  onPress={() => {
                    setSelectedRadical(rad.radical);
                    if (rad.example_chars[0]) setInspectedChar(rad.example_chars[0]);
                  }}
                />
              ))}
            </View>
            {activeRadical ? (
              <View style={s.insetBox}>
                <View style={s.rowBetween}>
                  <Text style={s.hanziBody}>{activeRadical.radical}</Text>
                  <Badge
                    tone="accent"
                    label={`Kangxi #${activeRadical.kangxi_number} · ${activeRadical.stroke_count} strokes`}
                  />
                </View>
                <Text style={s.muted}>{isPt ? activeRadical.meaning_pt : activeRadical.meaning_en}</Text>
                <View style={s.row}>
                  {activeRadical.example_chars.map((ch) => (
                    <Chip
                      key={ch}
                      compact
                      label={ch}
                      active={inspectedChar === ch}
                      onPress={() => setInspectedChar(ch)}
                    />
                  ))}
                </View>
              </View>
            ) : null}

            {radicalTree.root ? (
              <View style={s.insetBox}>
                <View style={s.rowBetween}>
                  <Text style={[s.chipText, { flex: 1 }]}>
                    {t("studio.idsTreeHeader", {
                      char: radicalTree.char,
                      ids: radicalTree.decomposition,
                    })}
                  </Text>
                  <View style={s.row}>
                    <Pressable hitSlop={8} onPress={() => onSpeakText(radicalTree.char)}>
                      <Ionicons name="volume-medium-outline" size={18} color={c.accentText} />
                    </Pressable>
                    {onOpenCharWrite ? (
                      <Button
                        size="sm"
                        variant="soft"
                        icon="brush-outline"
                        label={t("talk.writeCharBtn")}
                        onPress={() => onOpenCharWrite(radicalTree.char)}
                      />
                    ) : null}
                  </View>
                </View>
                <TreeBranch
                  node={radicalTree.root}
                  isPt={isPt}
                  onSelectChar={(ch) => setInspectedChar(ch)}
                />
              </View>
            ) : null}
          </View>

          {writingSystem ? (
            <View style={s.card}>
              <Text style={s.cardTitle}>{t("studio.writingSystemTitle")}</Text>
              <View style={s.row}>
                {writingSystem.basic_strokes.map((st) => (
                  <View
                    key={st.name}
                    style={[
                      s.insetBox,
                      {
                        minWidth: "46%",
                        flex: 1,
                        borderRadius: RADII.md,
                        padding: SPACING.sm + 2,
                      },
                    ]}
                  >
                    <Text style={s.chipText}>{`${st.glyph}  ${st.name}`}</Text>
                    <Text style={s.muted}>{isPt ? st.tip_pt : st.tip_en}</Text>
                  </View>
                ))}
              </View>
              {writingSystem.stroke_order_rules.map((rule, idx) => (
                <Text key={idx} style={s.muted}>
                  • {isPt ? rule.rule_pt : rule.rule_en} ({rule.example})
                </Text>
              ))}
            </View>
          ) : null}
        </>
      ) : null}

      {section === "grammar" ? (
        <>
          <View style={s.card}>
            <Text style={s.cardTitle}>{t("studio.syntaxTitle")}</Text>
            {syntaxPrinciples.map((note, idx) => (
              <View key={note.title_en + idx} style={s.dividerTop}>
                <Text style={s.chipText}>{isPt ? note.title_pt : note.title_en}</Text>
                <Text style={s.hanziBody}>{note.example_zh}</Text>
                <TonePinyinText pinyin={note.example_pinyin} />
                <View style={s.row}>
                  <Button
                    size="sm"
                    variant="soft"
                    icon="mic-outline"
                    label={t("studio.practiceInTalkBtn")}
                    onPress={() => onPracticeTalk(note.example_zh)}
                  />
                </View>
              </View>
            ))}
          </View>

          <View style={s.card}>
            <View style={s.rowBetween}>
              <Text style={s.cardTitle}>{t("studio.grammarTitle")}</Text>
              <View style={s.row}>
                {[undefined, 1, 2, 3].map((lvl) => (
                  <Chip
                    key={String(lvl ?? "all")}
                    compact
                    label={lvl ? `HSK ${lvl}` : t("history.filterAll")}
                    active={selectedHsk === lvl}
                    onPress={() => setSelectedHsk(lvl)}
                  />
                ))}
              </View>
            </View>
            {grammarRules.map((rule) => (
              <View key={rule.id} style={s.dividerTop}>
                <View style={s.rowBetween}>
                  <Text style={[s.chipText, { flex: 1 }]}>
                    {isPt ? rule.title_pt : rule.title_en}
                  </Text>
                  <Badge tone="accent" label={`HSK ${rule.hsk_level}`} />
                </View>
                <Text style={[s.accentText, { fontSize: 13 }]}>{rule.pattern}</Text>
                <Text style={s.muted}>{isPt ? rule.explanation_pt : rule.explanation_en}</Text>
                {rule.examples.slice(0, 2).map((ex, idx) => (
                  <View key={ex.zh + idx} style={s.insetBox}>
                    <Text style={s.hanziBody}>{ex.zh}</Text>
                    <TonePinyinText pinyin={ex.pinyin} />
                    <Text style={s.muted}>{isPt ? ex.pt : ex.en}</Text>
                  </View>
                ))}
              </View>
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}
