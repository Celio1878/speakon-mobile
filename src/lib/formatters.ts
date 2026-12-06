export function formatDurationHuman(totalSec: number): string {
  if (!Number.isFinite(totalSec) || totalSec <= 0) return "0s";
  const rounded = Math.round(totalSec);
  if (rounded < 60) {
    return `${rounded}s`;
  }
  const totalMins = Math.floor(rounded / 60);
  const remSec = rounded % 60;
  if (totalMins < 60) {
    return remSec === 0 ? `${totalMins}m` : `${totalMins}m ${remSec}s`;
  }
  const hrs = Math.floor(totalMins / 60);
  const remMins = totalMins % 60;
  return `${hrs}h ${String(remMins).padStart(2, "0")}m`;
}

const MONTHS_EN = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const MONTHS_PT = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
] as const;

export function formatSessionDate(iso: string, lang: "en" | "pt", now: Date = new Date()): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "";

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfParsed = new Date(
    parsed.getFullYear(),
    parsed.getMonth(),
    parsed.getDate(),
  ).getTime();
  const diffDays = Math.round((startOfToday - startOfParsed) / 86_400_000);

  const hh = String(parsed.getHours()).padStart(2, "0");
  const mm = String(parsed.getMinutes()).padStart(2, "0");

  if (diffDays === 0) {
    return `${lang === "pt" ? "Hoje" : "Today"} · ${hh}:${mm}`;
  }
  if (diffDays === 1) {
    return lang === "pt" ? "Ontem" : "Yesterday";
  }

  const day = parsed.getDate();
  const monthIdx = parsed.getMonth();
  if (lang === "pt") {
    return `${day} ${MONTHS_PT[monthIdx] ?? ""}`.trim();
  }
  return `${MONTHS_EN[monthIdx] ?? ""} ${day}`.trim();
}

export function formatLatencyMs(ms?: number): string | null {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) return null;
  if (ms >= 1000) {
    return `${(ms / 1000).toFixed(2)}s`;
  }
  return `${Math.round(ms)}ms`;
}
