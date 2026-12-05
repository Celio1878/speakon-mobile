import type { CefrLevel, SpeakOnLangCode } from "@/lib/languages";
import type { RoleplayPreset } from "@/types/domain";

const TIER1_TOPICS: Array<{
  topic: string;
  cefr: CefrLevel;
  title: string;
  description: string;
}> = [
  {
    topic: "daily-life",
    cefr: "A2",
    title: "Morning Routine & Errands",
    description: "Practice everyday plans, errands, and casual schedules.",
  },
  {
    topic: "travel",
    cefr: "A2",
    title: "Airport Check-In & Hotel",
    description: "Navigate check-in desks, directions, and travel requests.",
  },
  {
    topic: "ordering-food",
    cefr: "A1",
    title: "Ordering at a Local Cafe",
    description: "Order drinks, customize meals, and ask about ingredients.",
  },
  {
    topic: "small-talk",
    cefr: "B1",
    title: "Meeting New Colleagues",
    description: "Keep friendly small talk flowing with follow-up questions.",
  },
  {
    topic: "job-tech-interview",
    cefr: "B2",
    title: "Engineering & Product Interview",
    description: "Explain architecture tradeoffs and past projects clearly.",
  },
  {
    topic: "business",
    cefr: "B2",
    title: "Client Status Sync",
    description: "Align on milestones, blockers, and next steps professionally.",
  },
];

const TIER1_STARTERS: Record<"en" | "es" | "zh", Record<string, string>> = {
  en: {
    "daily-life": "What does your typical morning look like?",
    travel: "Good afternoon! Do you have your passport ready for check-in?",
    "ordering-food": "Welcome in! What can I get started for you today?",
    "small-talk": "Hi! Great to meet you—how has your week been going?",
    "job-tech-interview": "Tell me about a system you built and a tough tradeoff you made.",
    business: "Thanks for joining. What are the top priorities for this sprint?",
  },
  es: {
    "daily-life": "¡Hola! ¿Cómo es tu rutina normal por la mañana?",
    travel: "¡Buenas tardes! ¿Tiene su pasaporte para el registro?",
    "ordering-food": "¡Bienvenido! ¿Qué le gustaría pedir hoy?",
    "small-talk": "¡Hola! Mucho gusto. ¿Cómo ha estado tu semana?",
    "job-tech-interview": "Cuéntame sobre un proyecto técnico reciente y los retos que resolviste.",
    business: "Gracias por conectarte. ¿Cuáles son las prioridades de esta semana?",
  },
  zh: {
    "daily-life": "你好！你每天早上通常几点起床，做什么？",
    travel: "你好！请出示你的护照，你想办理入住吗？",
    "ordering-food": "欢迎光临！请问今天想喝点什么？",
    "small-talk": "你好！很高兴认识你，你最近怎么样？",
    "job-tech-interview": "请介绍一下你最近做过的一个技术项目。",
    business: "谢谢参加今天的会议，这周最重要的任务是什么？",
  },
};

const TIER2_STARTERS: Array<{
  language: SpeakOnLangCode;
  cefr: CefrLevel;
  topic: string;
  title: string;
  starter: string;
}> = [
  {
    language: "pt",
    cefr: "A2",
    topic: "daily-life",
    title: "Café e Rotina Diária",
    starter: "Olá! Como está sendo o seu dia hoje?",
  },
  {
    language: "de",
    cefr: "A2",
    topic: "ordering-food",
    title: "Im Café bestellen",
    starter: "Guten Tag! Was möchten Sie heute bestellen?",
  },
  {
    language: "it",
    cefr: "A2",
    topic: "travel",
    title: "In giro per la città",
    starter: "Buongiorno! Dove desidera andare oggi?",
  },
  {
    language: "fr",
    cefr: "A2",
    topic: "small-talk",
    title: "Conversation quotidienne",
    starter: "Bonjour ! Comment s'est passée votre journée ?",
  },
];

export function buildSeedRoleplays(): RoleplayPreset[] {
  const presets: RoleplayPreset[] = [];
  for (const lang of ["en", "es", "zh"] as const) {
    const starters = TIER1_STARTERS[lang];
    for (const item of TIER1_TOPICS) {
      const slug = `${lang}-${item.topic}`;
      presets.push({
        id: slug,
        slug,
        language: lang,
        tier: 1,
        cefr_level: item.cefr,
        topic: item.topic,
        title: item.title,
        description: item.description,
        system_directive: `Play the counterpart in '${item.title}' (${item.topic}). ${item.description}`,
        starter_prompt: starters[item.topic],
      });
    }
  }
  for (const t2 of TIER2_STARTERS) {
    const slug = `${t2.language}-${t2.topic}`;
    presets.push({
      id: slug,
      slug,
      language: t2.language,
      tier: 2,
      cefr_level: t2.cefr,
      topic: t2.topic,
      title: t2.title,
      description: `Standard guided conversation practice in ${t2.language.toUpperCase()}.`,
      system_directive: `Guide a friendly ${t2.cefr} conversation around ${t2.title}.`,
      starter_prompt: t2.starter,
    });
  }
  return presets;
}
