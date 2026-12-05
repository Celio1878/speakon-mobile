/**
 * Shared deterministic DTW stroke matcher and stroke-order validator.
 * Matches Web & Python DTW + direction cosine checks over top-down [0, 1] medians.
 */

export type StrokePoint = [number, number];
export type StrokePolyline = StrokePoint[];

export interface StrokeIndexCandidate {
  char: string;
  pinyin?: string;
  definition?: string;
  stroke_count: number;
  hsk_level?: number | null;
  medians: StrokePolyline[];
}

export interface StrokeMatchCandidate {
  char: string;
  pinyin: string;
  definition: string;
  stroke_count: number;
  hsk_level: number | null;
  score: number;
}

export interface StrokeValidationResult {
  matched: boolean;
  distance: number;
  direction_cosine: number;
  reason: "ok" | "wrong_direction" | "off_path" | "stroke_too_short";
}

function round4(val: number): number {
  return Math.round(val * 10000) / 10000;
}

export function resampleStroke(points: StrokePolyline, n = 16): StrokePolyline {
  if (!points.length) return [];
  if (points.length === 1) {
    return Array.from({ length: n }, () => points[0]);
  }

  const deduped: StrokePolyline = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const prev = deduped[deduped.length - 1];
    const cur = points[i];
    if (Math.hypot(cur[0] - prev[0], cur[1] - prev[1]) > 1e-6) {
      deduped.push(cur);
    }
  }
  if (deduped.length === 1) {
    return Array.from({ length: n }, () => deduped[0]);
  }

  const cumLengths: number[] = [0];
  for (let i = 1; i < deduped.length; i++) {
    const seg = Math.hypot(deduped[i][0] - deduped[i - 1][0], deduped[i][1] - deduped[i - 1][1]);
    cumLengths.push(cumLengths[cumLengths.length - 1] + seg);
  }

  const totalLen = cumLengths[cumLengths.length - 1];
  if (totalLen <= 1e-6) {
    return Array.from({ length: n }, () => deduped[0]);
  }

  const result: StrokePolyline = [];
  let segIdx = 0;
  for (let step = 0; step < n; step++) {
    const target = (totalLen * step) / Math.max(1, n - 1);
    while (segIdx < cumLengths.length - 2 && cumLengths[segIdx + 1] < target) {
      segIdx += 1;
    }
    const d0 = cumLengths[segIdx];
    const d1 = cumLengths[segIdx + 1];
    const ratio = d1 - d0 <= 1e-9 ? 0 : (target - d0) / (d1 - d0);
    const p0 = deduped[segIdx];
    const p1 = deduped[segIdx + 1];
    result.push([round4(p0[0] + ratio * (p1[0] - p0[0])), round4(p0[1] + ratio * (p1[1] - p0[1]))]);
  }
  return result;
}

export function normalizeStrokes(strokes: StrokePolyline[], flipYFromFontSpace = false): StrokePolyline[] {
  const transformed: StrokePolyline[] = [];
  const xs: number[] = [];
  const ys: number[] = [];

  for (const stroke of strokes) {
    const pts: StrokePolyline = [];
    for (const pt of stroke) {
      const xx = Number(pt[0]);
      const yy = flipYFromFontSpace ? 900 - Number(pt[1]) : Number(pt[1]);
      pts.push([xx, yy]);
      xs.push(xx);
      ys.push(yy);
    }
    if (pts.length) transformed.push(pts);
  }

  if (!xs.length || !ys.length) return [];

  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const span = Math.max(maxX - minX, maxY - minY, 1);
  const padX = (span - (maxX - minX)) / 2;
  const padY = (span - (maxY - minY)) / 2;

  return transformed.map((pts) =>
    pts.map(([px, py]) => [round4((px - minX + padX) / span), round4((py - minY + padY) / span)]),
  );
}

export function dtwDistance(a: StrokePolyline, b: StrokePolyline): number {
  const m = a.length;
  const n = b.length;
  if (!m || !n) return Number.POSITIVE_INFINITY;

  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(Number.POSITIVE_INFINITY));
  dp[0][0] = 0;

  for (let i = 1; i <= m; i++) {
    const [ax, ay] = a[i - 1];
    for (let j = 1; j <= n; j++) {
      const [bx, by] = b[j - 1];
      const cost = Math.hypot(ax - bx, ay - by);
      dp[i][j] = cost + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n] / Math.max(m, n);
}

function directionCosine(a: StrokePolyline, b: StrokePolyline): number {
  if (a.length < 2 || b.length < 2) return 1;
  const vax = a[a.length - 1][0] - a[0][0];
  const vay = a[a.length - 1][1] - a[0][1];
  const vbx = b[b.length - 1][0] - b[0][0];
  const vby = b[b.length - 1][1] - b[0][1];
  const ma = Math.hypot(vax, vay);
  const mb = Math.hypot(vbx, vby);
  if (ma < 1e-4 || mb < 1e-4) return 0.5;
  return (vax * vbx + vay * vby) / (ma * mb);
}

/**
 * Stroke-order geometric check inspired by hanzi-writer `strokeMatches` (MIT).
 */
export function validateStrokeOrder(
  drawnStroke: StrokePolyline,
  targetMedian: StrokePolyline,
  options: { maxDtw?: number; minDirCosine?: number } = {},
): StrokeValidationResult {
  const maxDtw = options.maxDtw ?? 0.36;
  const minDirCosine = options.minDirCosine ?? 0.25;
  if (drawnStroke.length < 2 || !targetMedian.length) {
    return { matched: false, distance: 1, direction_cosine: 0, reason: "stroke_too_short" };
  }

  const drawnRes = resampleStroke(drawnStroke, targetMedian.length);
  const dist = dtwDistance(drawnRes, targetMedian);
  const cosSim = directionCosine(drawnRes, targetMedian);
  const matched = dist <= maxDtw && cosSim >= minDirCosine;
  const reason = matched ? "ok" : cosSim < minDirCosine ? "wrong_direction" : "off_path";
  return {
    matched,
    distance: round4(dist),
    direction_cosine: round4(cosSim),
    reason,
  };
}

export function matchFreehandStrokes(
  drawnStrokes: StrokePolyline[],
  candidates: StrokeIndexCandidate[],
  options: { topK?: number; strokeTolerance?: number } = {},
): StrokeMatchCandidate[] {
  const topK = options.topK ?? 10;
  const strokeTolerance = options.strokeTolerance ?? 1;
  if (!drawnStrokes.length) return [];

  const normDrawn = normalizeStrokes(drawnStrokes, false)
    .map((s) => resampleStroke(s, 16))
    .filter((s) => s.length > 0);
  if (!normDrawn.length) return [];

  const drawnCount = normDrawn.length;
  const scored: StrokeMatchCandidate[] = [];

  for (const cand of candidates) {
    const candStrokes = cand.medians ?? [];
    if (!candStrokes.length) continue;
    const candCount = candStrokes.length;
    if (Math.abs(candCount - drawnCount) > strokeTolerance) continue;

    const pairCount = Math.min(candCount, drawnCount);
    let costSum = 0;
    for (let idx = 0; idx < pairCount; idx++) {
      const dtw = dtwDistance(normDrawn[idx], candStrokes[idx]);
      const dirCos = directionCosine(normDrawn[idx], candStrokes[idx]);
      const dirPenalty = Math.max(0, 1 - dirCos) * 0.25;
      costSum += dtw + dirPenalty;
    }
    const countPenalty = Math.abs(candCount - drawnCount) * 0.12;
    const score = costSum / Math.max(1, pairCount) + countPenalty;
    scored.push({
      char: cand.char,
      pinyin: cand.pinyin ?? "",
      definition: cand.definition ?? "",
      stroke_count: candCount,
      hsk_level: cand.hsk_level ?? null,
      score: round4(score),
    });
  }

  scored.sort(
    (a, b) => a.score - b.score || Math.abs(a.stroke_count - drawnCount) - Math.abs(b.stroke_count - drawnCount),
  );
  return scored.slice(0, topK);
}
