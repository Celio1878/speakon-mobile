import { pinyin } from "pinyin-pro";
import type { TutorReply } from "@/types/domain";

const CJK_RE = /[\u4e00-\u9fff]/;
const CJK_GLOBAL_RE = /[\u4e00-\u9fff]/g;
const TONE_MARK_RE = /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/;
const NUMERIC_TONE_RE = /[a-zA-Züv]+[1-5]\b/;

export function containsCjk(text: string): boolean {
  return CJK_RE.test(text);
}

export function countCjk(text: string): number {
  return (text.match(CJK_GLOBAL_RE) ?? []).length;
}

export function toToneMarkedPinyin(hanzi: string): string {
  const clean = hanzi.trim();
  if (!clean) return "";
  const out = pinyin(clean, { toneType: "symbol", type: "string", nonZh: "consecutive" });
  return out.replace(/\s+([，。！？；：,.!?;:])/g, "$1").trim();
}

export function isValidTonePinyin(pinyinStr: string | null | undefined, hanzi: string): boolean {
  if (!pinyinStr || !pinyinStr.trim()) return false;
  if (NUMERIC_TONE_RE.test(pinyinStr)) return false;
  const cjkLen = countCjk(hanzi);
  if (cjkLen === 0) return true;
  const hasToneOrAlpha = TONE_MARK_RE.test(pinyinStr) || /[a-zA-Z]+/.test(pinyinStr);
  if (!hasToneOrAlpha) return false;
  const alphaTokens = pinyinStr.match(/[a-zA-Zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü]+/g) ?? [];
  return alphaTokens.length >= Math.max(1, Math.floor(cjkLen * 0.4));
}

export function enrichMandarinReply(reply: TutorReply): TutorReply {
  let hanzi = (reply.hanzi || reply.reply).trim();
  if (!containsCjk(hanzi) && containsCjk(reply.reply)) {
    hanzi = reply.reply.trim();
  }
  let pinyinVal = reply.pinyin?.trim() || null;
  if (containsCjk(hanzi) && !isValidTonePinyin(pinyinVal, hanzi)) {
    pinyinVal = toToneMarkedPinyin(hanzi);
  }
  return {
    ...reply,
    hanzi,
    pinyin: pinyinVal,
  };
}
