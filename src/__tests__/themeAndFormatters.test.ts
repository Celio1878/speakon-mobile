import { describe, expect, it } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import { formatDurationHuman, formatLatencyMs, formatSessionDate } from "@/lib/formatters";
import { DARK_THEME, LIGHT_THEME, resolveTheme } from "@/theme/tokens";

const MOBILE_ROOT = path.resolve(import.meta.dir, "../..");

const LEGACY_NAVY_HEXES = [
  "#050814",
  "#070B18",
  "#090F22",
  "#0B1124",
  "#6366F1",
  "#818CF8",
  "#312E81",
];

function collectColorKeys(obj: unknown, prefix = ""): string[] {
  if (!obj || typeof obj !== "object") return [];
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const next = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object") {
      keys.push(...collectColorKeys(v, next));
    } else {
      keys.push(next);
    }
  }
  return keys;
}

describe("Warm Ink & Jade Theme Tokens, Formatters & Redesign Guardrails", () => {
  it("keeps LIGHT_THEME and DARK_THEME in 100% key parity with all tone & canvas tokens", () => {
    const lightKeys = collectColorKeys(LIGHT_THEME.colors).sort();
    const darkKeys = collectColorKeys(DARK_THEME.colors).sort();
    expect(lightKeys).toEqual(darkKeys);

    for (const tone of [0, 1, 2, 3, 4] as const) {
      expect(LIGHT_THEME.colors.tones[tone]).toMatch(/^#/);
      expect(DARK_THEME.colors.tones[tone]).toMatch(/^#/);
    }

    expect(resolveTheme("light", "dark").mode).toBe("light");
    expect(resolveTheme("dark", "light").mode).toBe("dark");
    expect(resolveTheme("system", "light").mode).toBe("light");
    expect(resolveTheme("system", "dark").mode).toBe("dark");
    expect(resolveTheme("system", null).mode).toBe("dark");
  });

  it("formats durations, session dates, and latencies deterministically", () => {
    expect(formatDurationHuman(0)).toBe("0s");
    expect(formatDurationHuman(-4)).toBe("0s");
    expect(formatDurationHuman(42)).toBe("42s");
    expect(formatDurationHuman(120)).toBe("2m");
    expect(formatDurationHuman(125)).toBe("2m 5s");
    expect(formatDurationHuman(3665)).toBe("1h 01m");

    const now = new Date(2026, 11, 6, 15, 30, 0);
    const todayIso = new Date(2026, 11, 6, 9, 5, 0).toISOString();
    const yesterdayIso = new Date(2026, 11, 5, 18, 0, 0).toISOString();
    const olderIso = new Date(2026, 10, 14, 10, 0, 0).toISOString();

    expect(formatSessionDate(todayIso, "en", now)).toBe("Today · 09:05");
    expect(formatSessionDate(todayIso, "pt", now)).toBe("Hoje · 09:05");
    expect(formatSessionDate(yesterdayIso, "en", now)).toBe("Yesterday");
    expect(formatSessionDate(yesterdayIso, "pt", now)).toBe("Ontem");
    expect(formatSessionDate(olderIso, "en", now)).toBe("Nov 14");
    expect(formatSessionDate(olderIso, "pt", now)).toBe("14 nov");
    expect(formatSessionDate("invalid-date", "en", now)).toBe("");

    expect(formatLatencyMs(undefined)).toBeNull();
    expect(formatLatencyMs(0)).toBeNull();
    expect(formatLatencyMs(428.4)).toBe("428ms");
    expect(formatLatencyMs(1425)).toBe("1.43s");
  });

  it("removes all legacy hardcoded navy/indigo hexes from app/ and src/components/", () => {
    for (const folder of ["app", "src/components"]) {
      const dir = path.join(MOBILE_ROOT, folder);
      for (const rel of fs.readdirSync(dir, { recursive: true }) as string[]) {
        if (!/\.(ts|tsx)$/.test(rel)) continue;
        const src = fs.readFileSync(path.join(dir, rel), "utf8").toUpperCase();
        for (const hex of LEGACY_NAVY_HEXES) {
          expect(src).not.toContain(hex);
        }
      }
    }
  });
});
