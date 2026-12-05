export type StudioPinyinFadeMode = "full" | "hover" | "hanzi";

export const STUDIO_FADE_ORDER: StudioPinyinFadeMode[] = ["full", "hover", "hanzi"];

export function nextPinyinFadeMode(current: StudioPinyinFadeMode): StudioPinyinFadeMode {
  const idx = STUDIO_FADE_ORDER.indexOf(current);
  return STUDIO_FADE_ORDER[(idx + 1) % STUDIO_FADE_ORDER.length];
}

export function shouldRevealPinyin(mode: StudioPinyinFadeMode, isRevealed = false): boolean {
  if (mode === "full") return true;
  if (mode === "hover") return isRevealed;
  return false;
}
