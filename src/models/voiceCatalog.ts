import type { SpeakOnLangCode } from "@/lib/languages";
import type { NeuralVoicePackSpec, NeuralVoiceSpeakerSpec } from "@/types/domain";

export const KOKORO_VOICE_PACK_ID = "kokoro-int8-multi-lang-v1_0";

export const VOICE_PACKS: Record<string, NeuralVoicePackSpec> = {
  [KOKORO_VOICE_PACK_ID]: {
    id: KOKORO_VOICE_PACK_ID,
    engine: "kokoro",
    languages: ["en", "zh"],
    label: "Kokoro-82M Studio (EN & ZH)",
    description: "Expressive studio-grade multi-speaker neural voices for English and Mandarin.",
    filename: "kokoro-int8-multi-lang-v1_0.tar.bz2",
    extractedDirName: "kokoro-int8-multi-lang-v1_0",
    url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-int8-multi-lang-v1_0.tar.bz2",
    sha256: "72c347230107ef8a31098ec4d468a605244beef5f1ed00db97efa13518800653",
    sizeBytes: 132353410,
    license: "Apache-2.0",
    speakers: [
      { sid: 3, voiceId: "kokoro:af_heart", name: "Heart (US)", language: "en", gender: "female", style: "Warm & Natural" },
      { sid: 2, voiceId: "kokoro:af_bella", name: "Bella (US)", language: "en", gender: "female", style: "Friendly" },
      { sid: 16, voiceId: "kokoro:am_michael", name: "Michael (US)", language: "en", gender: "male", style: "Clear & Calm" },
      { sid: 21, voiceId: "kokoro:bf_emma", name: "Emma (UK)", language: "en", gender: "female", style: "Crisp British" },
      { sid: 45, voiceId: "kokoro:zf_xiaobei", name: "Xiaobei (小北)", language: "zh", gender: "female", style: "Warm Mandarin" },
      { sid: 46, voiceId: "kokoro:zf_xiaoni", name: "Xiaoni (小妮)", language: "zh", gender: "female", style: "Clear Standard" },
      { sid: 49, voiceId: "kokoro:zm_yunjian", name: "Yunjian (云健)", language: "zh", gender: "male", style: "Natural Mandarin" },
    ],
  },
  "piper-en-us-lessac": {
    id: "piper-en-us-lessac",
    engine: "piper",
    languages: ["en"],
    label: "Piper Neural — English (Lessac)",
    description: "Fast, natural American English neural voice.",
    filename: "vits-piper-en_US-lessac-medium.tar.bz2",
    extractedDirName: "vits-piper-en_US-lessac-medium",
    url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-en_US-lessac-medium.tar.bz2",
    sha256: "9e3febfacf0abf4270172d2958bcec246032b7e88efc2720840cc80c93de334e",
    sizeBytes: 67230653,
    license: "MIT",
    speakers: [
      { sid: 0, voiceId: "piper:en_US-lessac", name: "Lessac Neural (US)", language: "en", gender: "female", style: "Natural Fast" },
    ],
  },
  "piper-es-es-davefx": {
    id: "piper-es-es-davefx",
    engine: "piper",
    languages: ["es"],
    label: "Piper Neural — Español (DaveFX)",
    description: "Clear, warm Spanish neural voice.",
    filename: "vits-piper-es_ES-davefx-medium.tar.bz2",
    extractedDirName: "vits-piper-es_ES-davefx-medium",
    url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-es_ES-davefx-medium.tar.bz2",
    sha256: "a3f6beb54a9cb893279f72978a22f807a4d9fc9c7848157b524d5cc7b7f58b22",
    sizeBytes: 67184952,
    license: "MIT",
    speakers: [
      { sid: 0, voiceId: "piper:es_ES-davefx", name: "DaveFX Neural (ES)", language: "es", gender: "male", style: "Natural Warm" },
    ],
  },
  "piper-zh-cn-huayan": {
    id: "piper-zh-cn-huayan",
    engine: "piper",
    languages: ["zh"],
    label: "Piper Neural — Mandarin (Huayan)",
    description: "Fast, natural Mandarin Chinese VITS neural voice.",
    filename: "vits-piper-zh_CN-huayan-medium.tar.bz2",
    extractedDirName: "vits-piper-zh_CN-huayan-medium",
    url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-zh_CN-huayan-medium.tar.bz2",
    sha256: "dbdfec42b91d9cee31cce9ff4b3e9c305eb6fbf60546d071f7e46273554cce6b",
    sizeBytes: 67255926,
    license: "MIT",
    speakers: [
      { sid: 0, voiceId: "piper:zh_CN-huayan", name: "Huayan Neural (中文)", language: "zh", gender: "female", style: "Natural Fast" },
    ],
  },
  "piper-pt-br-faber": {
    id: "piper-pt-br-faber",
    engine: "piper",
    languages: ["pt"],
    label: "Piper Neural — Português BR (Faber)",
    description: "Natural Brazilian Portuguese neural voice.",
    filename: "vits-piper-pt_BR-faber-medium.tar.bz2",
    extractedDirName: "vits-piper-pt_BR-faber-medium",
    url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-pt_BR-faber-medium.tar.bz2",
    sha256: "7add3f923ad6bc25ca8a192805fd1a64d1b3893e4611c4a9719545a825039a83",
    sizeBytes: 67183065,
    license: "MIT",
    speakers: [
      { sid: 0, voiceId: "piper:pt_BR-faber", name: "Faber Neural (PT-BR)", language: "pt", gender: "male", style: "Natural Calm" },
    ],
  },
  "piper-de-de-thorsten": {
    id: "piper-de-de-thorsten",
    engine: "piper",
    languages: ["de"],
    label: "Piper Neural — Deutsch (Thorsten)",
    description: "Natural German neural voice.",
    filename: "vits-piper-de_DE-thorsten-medium.tar.bz2",
    extractedDirName: "vits-piper-de_DE-thorsten-medium",
    url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-de_DE-thorsten-medium.tar.bz2",
    sha256: "50487d9c95fdf2191f31d2588569381063ba1591dcd4c7d4bdd30f12b2191714",
    sizeBytes: 67214254,
    license: "MIT",
    speakers: [
      { sid: 0, voiceId: "piper:de_DE-thorsten", name: "Thorsten Neural (DE)", language: "de", gender: "male", style: "Natural Clear" },
    ],
  },
  "piper-it-it-paola": {
    id: "piper-it-it-paola",
    engine: "piper",
    languages: ["it"],
    label: "Piper Neural — Italiano (Paola)",
    description: "Expressive Italian neural voice.",
    filename: "vits-piper-it_IT-paola-medium.tar.bz2",
    extractedDirName: "vits-piper-it_IT-paola-medium",
    url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-it_IT-paola-medium.tar.bz2",
    sha256: "7541f75778afa164e44e34baaef63befad7698595df26a95ca944b63ef1a16b4",
    sizeBytes: 67221173,
    license: "MIT",
    speakers: [
      { sid: 0, voiceId: "piper:it_IT-paola", name: "Paola Neural (IT)", language: "it", gender: "female", style: "Warm Expressive" },
    ],
  },
  "piper-fr-fr-siwis": {
    id: "piper-fr-fr-siwis",
    engine: "piper",
    languages: ["fr"],
    label: "Piper Neural — Français (Siwis)",
    description: "Natural French neural voice.",
    filename: "vits-piper-fr_FR-siwis-medium.tar.bz2",
    extractedDirName: "vits-piper-fr_FR-siwis-medium",
    url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-fr_FR-siwis-medium.tar.bz2",
    sha256: "375909aa30842b3a4efa10b1beb1d761af792960ae6873b4d53889f96c66195b",
    sizeBytes: 67207459,
    license: "MIT",
    speakers: [
      { sid: 0, voiceId: "piper:fr_FR-siwis", name: "Siwis Neural (FR)", language: "fr", gender: "female", style: "Natural Parisian" },
    ],
  },
};

export const VOICE_PACK_ORDER: readonly string[] = [
  KOKORO_VOICE_PACK_ID,
  "piper-en-us-lessac",
  "piper-es-es-davefx",
  "piper-zh-cn-huayan",
  "piper-pt-br-faber",
  "piper-de-de-thorsten",
  "piper-it-it-paola",
  "piper-fr-fr-siwis",
];

/**
 * Returns voice pack specs matching the given language, preferring Kokoro studio first when supported.
 */
export function getVoicePacksForLanguage(lang: SpeakOnLangCode): NeuralVoicePackSpec[] {
  return VOICE_PACK_ORDER.map((id) => VOICE_PACKS[id]).filter((spec) =>
    spec.languages.includes(lang),
  );
}

/**
 * Returns the default speaker definition inside `packId` for `lang`, if any.
 */
export function findDefaultSpeakerForLanguage(
  packId: string,
  lang: SpeakOnLangCode,
): NeuralVoiceSpeakerSpec | null {
  const spec = VOICE_PACKS[packId];
  if (!spec) return null;
  return spec.speakers.find((sp) => sp.language === lang) ?? null;
}
