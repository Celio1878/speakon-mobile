import { normalizeStrokes, resampleStroke, type StrokePolyline } from "@/lib/strokeMatcher";

export interface OfflineCharRecord {
  char: string;
  traditional: string;
  pinyin: string;
  definition: string;
  radical: string;
  stroke_count: number;
  hsk_level: number;
  decomposition: string;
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
  ],
  syntax_notes: [
    {
      title_en: "Subject + Time + Place + Manner + Verb + Object",
      title_pt: "Sujeito + Tempo + Lugar + Modo + Verbo + Objeto",
      example_zh: "我今天在家喝热茶。",
      example_pinyin: "Wǒ jīntiān zài jiā hē rè chá.",
    },
  ],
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
    summary_en: "认识 (know person), 知道 (know fact), 了解 (understand deeply).",
    summary_pt: "认识 (conhecer pessoa), 知道 (saber fato), 了解 (compreender a fundo).",
    register_notes_en: "Use 认识 for people and 知道 for factual answers.",
    register_notes_pt: "Use 认识 para pessoas e 知道 para fatos.",
  },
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
