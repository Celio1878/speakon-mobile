import type { ConversationStyle } from "@/engine/prompts";
import type { VadPatiencePreset } from "@/engine/vadPure";
import type { CefrLevel, SpeakOnLangCode } from "@/lib/languages";

export type ModelTierId = "lite" | "balanced" | "pro";
export type ModelArtifactKind = "llm" | "stt" | "vad";
export type RuntimeMemoryMode = "resident" | "sequential";
export type NeuralVoiceEngineType = "piper" | "kokoro";

export interface VoicePreference {
  engine: "neural" | "os";
  packId?: string;
  voiceId: string;
  speakerId?: number;
  label?: string;
}

export interface NeuralVoiceSpeakerSpec {
  sid: number;
  voiceId: string;
  name: string;
  language: SpeakOnLangCode;
  gender: "female" | "male";
  style: string;
}

export interface NeuralVoicePackSpec {
  id: string;
  engine: NeuralVoiceEngineType;
  languages: readonly SpeakOnLangCode[];
  label: string;
  description: string;
  filename: string;
  extractedDirName: string;
  url: string;
  sha256: string;
  sizeBytes: number;
  license: string;
  speakers: readonly NeuralVoiceSpeakerSpec[];
}

export interface InstalledVoicePackState {
  id: string;
  engine: NeuralVoiceEngineType;
  dirUri: string;
  sha256: string;
  sizeBytes: number;
  installedAt: string;
}

export interface VoiceDownloadProgressState {
  activePackId: string | null;
  phase: "idle" | "downloading" | "verifying" | "extracting" | "error";
  bytesWritten: number;
  bytesTotal: number;
  extractPercent: number;
  errorMessage: string | null;
}

export interface LocalProfile {
  display_name: string;
  created_at: string;
  onboarding_completed: boolean;
}

export interface UserSettings {
  native_lang: "en" | "pt-BR";
  target_lang: SpeakOnLangCode;
  script: "simplified" | "traditional";
  hands_free: boolean;
  vad_patience: VadPatiencePreset;
  conversation_style: ConversationStyle;
  tts_speed: number;
  active_tier: ModelTierId;
  active_llm_id: string | null;
  active_stt_id: string | null;
  memory_mode: RuntimeMemoryMode;
  voice_preferences: Partial<Record<SpeakOnLangCode, VoicePreference>>;
  updated_at: string;
}

export interface RoleplayPreset {
  id: string;
  slug: string;
  language: SpeakOnLangCode;
  tier: 1 | 2;
  cefr_level: CefrLevel;
  topic: string;
  title: string;
  description: string;
  system_directive: string;
  starter_prompt: string;
}

export interface SessionSummary {
  id: string;
  target_language: SpeakOnLangCode;
  native_language: string;
  cefr_level: CefrLevel;
  topic: string;
  title: string;
  roleplay_preset_id: string | null;
  model_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface GrammarCorrection {
  original: string;
  corrected: string;
  explanation: string;
  category: string;
}

export interface PronunciationWord {
  text: string;
  start: number;
  end: number;
  probability: number;
  flagged: boolean;
}

export interface PronunciationResult {
  overall_score: number;
  flagged_words: string[];
  words: PronunciationWord[];
}

export interface TutorReply {
  reply: string;
  translation: string;
  pinyin: string | null;
  hanzi: string | null;
  corrections: GrammarCorrection[];
  suggested_followups: string[];
}

export interface TurnLatencyMs {
  stt_ms?: number;
  ttft_ms?: number;
  ttfa_ms?: number;
  llm_ms?: number;
  tts_ms?: number;
  total_ms?: number;
}

export interface MessageTurn {
  id: string;
  session_id: string;
  turn_index: number;
  user_text: string;
  assistant_reply: string;
  translation: string;
  pinyin: string | null;
  hanzi: string | null;
  user_audio_uri: string | null;
  corrections: GrammarCorrection[];
  corrections_checked?: boolean;
  pronunciation: PronunciationResult | null;
  suggested_followups: string[];
  latency_ms: TurnLatencyMs;
  duration_sec: number;
  created_at: string;
}

export interface StreakStats {
  current_streak_days: number;
  longest_streak_days: number;
  active_days: string[];
}

export interface DailySpeakingItem {
  date: string;
  label: string;
  seconds: number;
}

export interface SpeakingTimeStats {
  total_speaking_seconds: number;
  last_7_days_seconds: number;
  total_turns: number;
  by_language: Record<string, number>;
  daily: DailySpeakingItem[];
}

export interface PronunciationAnalytics {
  average_score: number;
  turns_scored: number;
  recent_scores: number[];
  top_flagged_words: string[];
}

export interface LocalAnalyticsSnapshot {
  streak: StreakStats;
  speakingTime: SpeakingTimeStats;
  pronunciation: PronunciationAnalytics;
  updatedAt: string;
}

export interface DissectSegment {
  word: string;
  pinyin: string;
  role: string;
  gloss: string;
  grammar_note?: string;
}

export interface DissectResult {
  sentence: string;
  traditional: string;
  pinyin: string;
  spoken_pinyin?: string;
  has_sandhi?: boolean;
  literal_gloss: string;
  natural_translation: string;
  syntax_summary: string;
  particle_rationale: string;
  segments: DissectSegment[];
  grammar_rule_ids: string[];
  cached?: boolean;
}

export interface NuanceResult {
  words: string[];
  summary: string;
  register_notes: string;
  cultural_pragmatics?: string;
  profiles?: Array<{
    word: string;
    pinyin: string;
    core_meaning: string;
    usage_register: string;
    grammar_pattern: string;
    when_to_use: string;
  }>;
  examples: Array<{
    zh: string;
    pinyin: string;
    translation?: string;
    en?: string;
    pt?: string;
  }>;
  source: string;
  cached?: boolean;
}

export interface ComposeResult {
  original: string;
  corrected: string;
  corrected_pinyin: string;
  natural_native: string;
  natural_pinyin: string;
  score: number;
  grammar_feedback: string;
  register_feedback: string;
  rewrites: Array<{
    style: string;
    zh: string;
    pinyin: string;
    explanation: string;
  }>;
  cached?: boolean;
}

export interface GeneratedStory {
  id: string;
  hsk_level: number;
  topic: string;
  title_zh: string;
  title_en: string;
  title_pt: string;
  vocab_coverage_pct?: number;
  out_of_level_ratio?: number;
  sentences: Array<{
    simplified: string;
    traditional: string;
    pinyin: string;
    en?: string;
    pt?: string;
    translation?: string;
  }>;
}

export interface ModelArtifactSpec {
  id: string;
  kind: ModelArtifactKind;
  tier: ModelTierId;
  label: string;
  filename: string;
  repoId: string;
  revision: string;
  url: string;
  sha256: string;
  sizeBytes: number;
  license: string;
}

export interface InstalledModelState {
  id: string;
  kind: ModelArtifactKind;
  tier: ModelTierId;
  filename: string;
  fileUri: string;
  sha256: string;
  sizeBytes: number;
  installedAt: string;
}

export interface DownloadProgressState {
  activeTier: ModelTierId | null;
  currentArtifactId: string | null;
  currentFilename: string | null;
  phase: "idle" | "downloading" | "paused" | "verifying" | "error";
  artifactBytesWritten: number;
  artifactBytesTotal: number;
  overallBytesWritten: number;
  overallBytesTotal: number;
  errorMessage: string | null;
}

export interface SpeakOnBackupPayload {
  schema_version: 1;
  exported_at: string;
  profile: LocalProfile;
  settings: UserSettings;
  sessions: SessionSummary[];
  turns: MessageTurn[];
  mandarin?: {
    study_items: Array<{
      target_key: string;
      item_type: string;
      hsk_level: number;
      card_state_json: string;
      due_at: string;
      reps: number;
      lapses: number;
      state: string;
      updated_at: string;
    }>;
    review_logs: Array<{
      id: string;
      item_type: string;
      target_key: string;
      rating: number;
      review_duration_ms: number;
      reviewed_at: string;
      hsk_level: number;
    }>;
    writing_attempts: Array<{
      id: string;
      char: string;
      mode: string;
      accuracy_score: number;
      mistakes_count: number;
      strokes_completed: number;
      duration_ms: number;
      created_at: string;
    }>;
  };
}
