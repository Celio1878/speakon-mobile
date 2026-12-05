import { describe, expect, it } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import { en } from "@/i18n/en";
import { pt } from "@/i18n/pt";
import { parsePinyinSyllables } from "@/lib/pinyin";

const MOBILE_ROOT = path.resolve(import.meta.dir, "../..");

function collectKeys(obj: unknown, prefix = ""): string[] {
  if (!obj || typeof obj !== "object") return [];
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const next = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      keys.push(...collectKeys(v, next));
    } else {
      keys.push(next);
    }
  }
  return keys;
}

describe("SpeakOn Mobile i18n, Pinyin & Public Repo Security", () => {
  it("EN and PT mobile dictionaries maintain 100% key parity", () => {
    const enKeys = new Set(collectKeys(en));
    const ptKeys = new Set(collectKeys(pt));
    expect([...enKeys].filter((k) => !ptKeys.has(k))).toEqual([]);
    expect([...ptKeys].filter((k) => !enKeys.has(k))).toEqual([]);
  });

  it("parsePinyinSyllables tags Mandarin tones accurately", () => {
    const tokens = parsePinyinSyllables("Nǐ hǎo lǜ chá ma");
    const nonSpace = tokens.filter((t) => !/^\s+$/.test(t.text)).map((t) => [t.text, t.tone]);
    expect(nonSpace).toEqual([
      ["Nǐ", 3],
      ["hǎo", 3],
      ["lǜ", 4],
      ["chá", 2],
      ["ma", 0],
    ]);
  });

  it("mobile source stays standalone and strictly free of server URLs, OAuth, camera, or PII/secrets", () => {
    for (const folder of ["app", "src"]) {
      const dir = path.join(MOBILE_ROOT, folder);
      if (!fs.existsSync(dir)) continue;
      for (const rel of fs.readdirSync(dir, { recursive: true }) as string[]) {
        if (!/\.(ts|tsx|js|cjs)$/.test(rel) || rel.includes("__tests__")) continue;
        const src = fs.readFileSync(path.join(dir, rel), "utf8");
        expect(src).not.toContain("secureTextEntry");
        expect(src).not.toMatch(/127\.0\.0\.1:8000|expo-camera|google-signin|apple-authentication/i);
        expect(src).not.toMatch(/\/home\/|\/run\/media|@gmail\.com|@hotmail\.com|\.p8/i);
      }
    }
  });
});
