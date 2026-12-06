import { normalizeStrokes, resampleStroke, type StrokePolyline } from "@/lib/strokeMatcher";

export interface OfflineCharEtymology {
  type?: string;
  hint?: string;
  semantic?: string;
  phonetic?: string;
}

export interface OfflineCharRecord {
  char: string;
  traditional: string;
  pinyin: string;
  definition: string;
  radical: string;
  stroke_count: number;
  hsk_level: number;
  decomposition: string;
  etymology?: OfflineCharEtymology;
  resampled_medians: StrokePolyline[];
}

export interface OfflineGrammarRecord {
  id: string;
  hsk_level: number;
  category: string;
  title_en: string;
  title_pt: string;
  pattern: string;
  explanation_en: string;
  explanation_pt: string;
  examples: { zh: string; pinyin: string; en: string; pt: string }[];
}

export interface OfflineNuanceRecord {
  id: string;
  hsk_level: number;
  words: string[];
  summary_en: string;
  summary_pt: string;
  register_notes_en: string;
  register_notes_pt: string;
  examples?: { zh: string; pinyin: string; en: string; pt: string }[];
}

export interface OfflineRadicalRecord {
  radical: string;
  kangxi_number: number;
  pinyin: string;
  meaning_en: string;
  meaning_pt: string;
  stroke_count: number;
  example_chars: string[];
}

export interface OfflinePhoneticContrast {
  id: string;
  pair: string;
  example_a: string;
  example_b: string;
  tip_en: string;
  tip_pt: string;
}

export interface OfflineWritingSystemData {
  basic_strokes: { name: string; glyph: string; tip_en: string; tip_pt: string }[];
  stroke_order_rules: { rule_en: string; rule_pt: string; example: string }[];
}

export interface OfflinePassageSentence {
  simplified: string;
  traditional: string;
  pinyin: string;
  en: string;
  pt: string;
}

export interface OfflinePassageRecord {
  id: string;
  hsk_level: number;
  topic: string;
  title_zh: string;
  title_en: string;
  title_pt: string;
  sentences: OfflinePassageSentence[];
}

export interface OfflineFoundationsData {
  tones: {
    tone: number;
    name_en: string;
    name_pt: string;
    contour: string;
    mark_example: string;
    tip_en: string;
    tip_pt: string;
  }[];
  sandhi_rules: {
    id: string;
    title_en: string;
    title_pt: string;
    example_hanzi: string;
    written_pinyin: string;
    spoken_pinyin: string;
    explanation_en: string;
    explanation_pt: string;
  }[];
  syntax_notes: {
    title_en: string;
    title_pt: string;
    example_zh: string;
    example_pinyin: string;
  }[];
  phonetic_contrasts?: OfflinePhoneticContrast[];
  writing_system?: OfflineWritingSystemData;
  syntax_architecture?: {
    principles?: {
      id: string;
      title_en: string;
      title_pt?: string;
      description_en: string;
      description_pt?: string;
      example_zh?: string;
      example_pinyin?: string;
      example_en?: string;
    }[];
  };
}

function makeMedians(raw: StrokePolyline[]): StrokePolyline[] {
  return normalizeStrokes(raw, false).map((s) => resampleStroke(s, 16));
}

export const STARTER_FALLBACK_FOUNDATIONS: OfflineFoundationsData = {
  tones: [
    {
      tone: 1,
      name_en: "1st Tone (High Level 55)",
      name_pt: "1º Tom (Alto Plano 55)",
      contour: "55",
      mark_example: "mā (妈)",
      tip_en: "Hold steady high pitch cleanly without dipping.",
      tip_pt: "Mantenha a voz alta e plana sem oscilar.",
    },
    {
      tone: 2,
      name_en: "2nd Tone (Rising 35)",
      name_pt: "2º Tom (Ascendente 35)",
      contour: "35",
      mark_example: "má (麻)",
      tip_en: "Rise cleanly from mid pitch like an inquisitive 'What?'.",
      tip_pt: "Suba rápido do médio para o agudo, como em dúvida.",
    },
    {
      tone: 3,
      name_en: "3rd Tone (Low Dipping 214)",
      name_pt: "3º Tom (Baixo 214)",
      contour: "214",
      mark_example: "mǎ (马)",
      tip_en: "Stay low (21) in everyday speech.",
      tip_pt: "Pronuncie grave e curto na fala contínua.",
    },
    {
      tone: 4,
      name_en: "4th Tone (Falling 51)",
      name_pt: "4º Tom (Descendente 51)",
      contour: "51",
      mark_example: "mà (骂)",
      tip_en: "Drop briskly like a firm command.",
      tip_pt: "Queda firme e seca do agudo ao grave.",
    },
    {
      tone: 0,
      name_en: "Neutral Tone (Light)",
      name_pt: "Tom Neutro (Leve)",
      contour: "0",
      mark_example: "ma (吗)",
      tip_en: "Brief unstressed syllable.",
      tip_pt: "Sílaba leve sem ênfase.",
    },
  ],
  sandhi_rules: [
    {
      id: "third-tone",
      title_en: "3 + 3 -> 2 + 3",
      title_pt: "3 + 3 -> 2 + 3",
      example_hanzi: "你好",
      written_pinyin: "nǐ hǎo",
      spoken_pinyin: "ní hǎo",
      explanation_en: "First 3rd tone turns 2nd before another 3rd tone.",
      explanation_pt: "O primeiro 3º tom sobe para 2º tom antes de outro 3º.",
    },
    {
      id: "bu-sandhi",
      title_en: "bù + Tone 4 -> bú",
      title_pt: "bù + Tom 4 -> bú",
      example_hanzi: "不是",
      written_pinyin: "bù shì",
      spoken_pinyin: "bú shì",
      explanation_en: "不 rises to bú before 4th tone syllables.",
      explanation_pt: "不 sobe para bú antes de sílabas no 4º tom.",
    },
    {
      id: "yi-sandhi",
      title_en: "yī before Tones 1-3 -> yì / before Tone 4 -> yí",
      title_pt: "yī antes de Tons 1-3 -> yì / antes de Tom 4 -> yí",
      example_hanzi: "一杯 / 一个",
      written_pinyin: "yī bēi / yī gè",
      spoken_pinyin: "yì bēi / yí gè",
      explanation_en: "一 changes tone before measure words unless used as ordinal 第.",
      explanation_pt: "一 muda de tom antes de classificadores, exceto como ordinal 第.",
    },
  ],
  syntax_notes: [
    {
      title_en: "Subject + Time + Place + Manner + Verb + Object",
      title_pt: "Sujeito + Tempo + Lugar + Modo + Verbo + Objeto",
      example_zh: "我今天在家喝热茶。",
      example_pinyin: "Wǒ jīntiān zài jiā hē rè chá.",
    },
  ],
  phonetic_contrasts: [
    {
      id: "zh-z",
      pair: "zh vs z",
      example_a: "zhīdào (知道)",
      example_b: "zàijiàn (再见)",
      tip_en: "Curl the tongue tip slightly back for zh; keep it flat behind upper teeth for z.",
      tip_pt: "Curvar levemente a ponta da língua em zh; manter plana atrás dos dentes em z.",
    },
    {
      id: "ch-c",
      pair: "ch vs c",
      example_a: "chīfàn (吃饭)",
      example_b: "cài (菜)",
      tip_en: "Both are aspirated; ch curls back while c bursts crisp 'ts'.",
      tip_pt: "Ambos têm sopro de ar; ch é retroflexo e c soa como 'ts' forte.",
    },
    {
      id: "j-q-x",
      pair: "j / q / x vs zh / ch / sh",
      example_a: "jiā (家) / qù (去)",
      example_b: "chá (茶) / shū (书)",
      tip_en: "Keep tongue blade pressed near hard palate for j/q/x with spread lips.",
      tip_pt: "Pressione a lâmina da língua no palato em j/q/x com lábios estendidos.",
    },
    {
      id: "u-umlaut",
      pair: "u vs ü",
      example_a: "lù (路 road)",
      example_b: "lǜ (绿 green)",
      tip_en: "Say 'ee' while rounding lips tight for ü.",
      tip_pt: "Diga 'i' com os lábios bem arredondados como 'u' para ü.",
    },
  ],
  writing_system: {
    basic_strokes: [
      { name: "Héng 横", glyph: "一", tip_en: "Left to right horizontal", tip_pt: "Horizontal da esquerda para a direita" },
      { name: "Shù 竖", glyph: "丨", tip_en: "Top to bottom vertical", tip_pt: "Vertical de cima para baixo" },
      { name: "Piě 撇", glyph: "丿", tip_en: "Sweeping down-left curve", tip_pt: "Curva descendente para a esquerda" },
      { name: "Nà 捺", glyph: "㇏", tip_en: "Sweeping down-right foot", tip_pt: "Traço descendente para a direita" },
      { name: "Diǎn 点", glyph: "丶", tip_en: "Short decisive dot", tip_pt: "Ponto curto e firme" },
      { name: "Zhé 折", glyph: "乛", tip_en: "Continuous bend/hook", tip_pt: "Dobra contínua no mesmo traço" },
    ],
    stroke_order_rules: [
      { rule_en: "Top before bottom", rule_pt: "Cima antes de baixo", example: "茶 (艹 then 余)" },
      { rule_en: "Left before right", rule_pt: "Esquerda antes da direita", example: "好 (女 then 子)" },
      { rule_en: "Horizontal before vertical", rule_pt: "Horizontal antes do vertical", example: "十 (一 then 丨)" },
      { rule_en: "Outside before inside, close last", rule_pt: "Fora antes de dentro, fechar por último", example: "国" },
    ],
  },
};

export const STARTER_FALLBACK_CHARS: OfflineCharRecord[] = [
  {
    char: "十",
    traditional: "十",
    pinyin: "shí",
    definition: "ten",
    radical: "十",
    stroke_count: 2,
    hsk_level: 1,
    decomposition: "十",
    resampled_medians: makeMedians([
      [
        [0.12, 0.5],
        [0.88, 0.5],
      ],
      [
        [0.5, 0.12],
        [0.5, 0.88],
      ],
    ]),
  },
  {
    char: "人",
    traditional: "人",
    pinyin: "rén",
    definition: "person, human",
    radical: "人",
    stroke_count: 2,
    hsk_level: 1,
    decomposition: "人",
    resampled_medians: makeMedians([
      [
        [0.52, 0.14],
        [0.38, 0.54],
        [0.18, 0.86],
      ],
      [
        [0.44, 0.45],
        [0.64, 0.68],
        [0.84, 0.86],
      ],
    ]),
  },
  {
    char: "茶",
    traditional: "茶",
    pinyin: "chá",
    definition: "tea, tea plant",
    radical: "艹",
    stroke_count: 9,
    hsk_level: 1,
    decomposition: "⿱艹余",
    etymology: {
      type: "ideophonetic",
      semantic: "艹 (grass/plant)",
      phonetic: "余 (yú)",
      hint: "Plant leaves (艹) atop 余 indicating tea bush.",
    },
    resampled_medians: makeMedians([
      [
        [0.18, 0.22],
        [0.82, 0.22],
      ],
      [
        [0.36, 0.12],
        [0.38, 0.3],
      ],
      [
        [0.64, 0.12],
        [0.62, 0.3],
      ],
      [
        [0.5, 0.34],
        [0.18, 0.62],
      ],
      [
        [0.5, 0.36],
        [0.82, 0.6],
      ],
      [
        [0.34, 0.58],
        [0.66, 0.58],
      ],
      [
        [0.24, 0.72],
        [0.76, 0.72],
      ],
      [
        [0.5, 0.6],
        [0.5, 0.9],
      ],
      [
        [0.62, 0.76],
        [0.78, 0.88],
      ],
    ]),
  },
];

export const STARTER_FALLBACK_GRAMMAR: OfflineGrammarRecord[] = [
  {
    id: "hsk1-zai-location",
    hsk_level: 1,
    category: "location",
    title_en: "Action Location with 在",
    title_pt: "Localização de ação com 在",
    pattern: "Subject + 在 + Place + Verb + Object",
    explanation_en: "Place location phrases before the main verb.",
    explanation_pt: "Posicione o lugar antes do verbo principal.",
    examples: [{ zh: "我在家看书。", pinyin: "Wǒ zài jiā kànshū.", en: "I read at home.", pt: "Eu leio em casa." }],
  },
];

export const STARTER_FALLBACK_NUANCES: OfflineNuanceRecord[] = [
  {
    id: "renshi-zhidao-liaojie",
    hsk_level: 2,
    words: ["认识", "知道", "了解"],
    summary_en: "认识 (know person/familiarize), 知道 (know fact), 了解 (understand deeply).",
    summary_pt: "认识 (conhecer pessoa), 知道 (saber fato), 了解 (compreender a fundo).",
    register_notes_en: "Use 认识 for people/characters and 知道 for factual answers.",
    register_notes_pt: "Use 认识 para pessoas/caracteres e 知道 para fatos.",
    examples: [
      { zh: "我认识他的老师。", pinyin: "Wǒ rènshi tā de lǎoshī.", en: "I know his teacher.", pt: "Eu conheço o professor dele." },
      { zh: "我知道他今天很忙。", pinyin: "Wǒ zhīdào tā jīntiān hěn máng.", en: "I know he is busy today.", pt: "Eu sei que ele está ocupado hoje." },
    ],
  },
  {
    id: "xiang-yao-xiangyao",
    hsk_level: 1,
    words: ["想", "要", "想要"],
    summary_en: "想 (would like / miss / think), 要 (want / need / will), 想要 (desire something politely).",
    summary_pt: "想 (gostaria / pensar), 要 (querer / precisar), 想要 (desejar algo com polidez).",
    register_notes_en: "In restaurants, 我想要一杯茶 sounds softer than direct 我要一杯茶.",
    register_notes_pt: "Em restaurantes, 我想要一杯茶 soa mais polido do que 我要一杯茶.",
    examples: [
      { zh: "我想喝一杯热茶。", pinyin: "Wǒ xiǎng hē yì bēi rè chá.", en: "I would like a cup of hot tea.", pt: "Eu gostaria de tomar uma xícara de chá quente." },
      { zh: "我明天要去学校。", pinyin: "Wǒ míngtiān yào qù xuéxiào.", en: "I need/am going to school tomorrow.", pt: "Eu vou para a escola amanhã." },
    ],
  },
];

export const STARTER_FALLBACK_RADICALS: OfflineRadicalRecord[] = [
  { radical: "人", kangxi_number: 9, pinyin: "rén", meaning_en: "person", meaning_pt: "pessoa", stroke_count: 2, example_chars: ["人", "他", "们", "你"] },
  { radical: "十", kangxi_number: 24, pinyin: "shí", meaning_en: "ten / complete", meaning_pt: "dez / completo", stroke_count: 2, example_chars: ["十", "千", "午", "早"] },
  { radical: "口", kangxi_number: 30, pinyin: "kǒu", meaning_en: "mouth / speech", meaning_pt: "boca / fala", stroke_count: 3, example_chars: ["口", "喝", "吃", "吗"] },
  { radical: "艹", kangxi_number: 140, pinyin: "cǎo", meaning_en: "grass / plant", meaning_pt: "erva / planta", stroke_count: 3, example_chars: ["茶", "草", "花", "药"] },
  { radical: "氵", kangxi_number: 85, pinyin: "shuǐ", meaning_en: "water / liquid", meaning_pt: "água / líquido", stroke_count: 3, example_chars: ["水", "汉", "海", "洗"] },
  { radical: "木", kangxi_number: 75, pinyin: "mù", meaning_en: "wood / tree", meaning_pt: "madeira / árvore", stroke_count: 4, example_chars: ["木", "茶", "本", "机"] },
  { radical: "心", kangxi_number: 61, pinyin: "xīn", meaning_en: "heart / mind", meaning_pt: "coração / mente", stroke_count: 4, example_chars: ["心", "想", "忙", "快"] },
  { radical: "讠", kangxi_number: 149, pinyin: "yán", meaning_en: "speech / words", meaning_pt: "fala / palavra", stroke_count: 2, example_chars: ["说", "话", "请", "谢"] },
];

export const STARTER_FALLBACK_PASSAGES: OfflinePassageRecord[] = [
  {
    id: "starter-hsk1-tea",
    hsk_level: 1,
    topic: "daily life",
    title_zh: "早上的茶",
    title_en: "Morning Tea",
    title_pt: "Chá da Manhã",
    sentences: [
      {
        simplified: "我在家喝一杯热茶。",
        traditional: "我在家喝一杯熱茶。",
        pinyin: "Wǒ zài jiā hē yì bēi rè chá.",
        en: "I drink a cup of hot tea at home.",
        pt: "Eu bebo uma xícara de chá quente em casa.",
      },
    ],
  },
];
