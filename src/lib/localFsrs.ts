import { createEmptyCard, fsrs, Rating, type Card, type Grade } from "ts-fsrs";

export const FSRS_SCHEDULER = fsrs({ enable_fuzz: false });

export function mapNumericRating(rating: number): Grade {
  switch (Math.round(rating)) {
    case 1:
      return Rating.Again;
    case 2:
      return Rating.Hard;
    case 4:
      return Rating.Easy;
    default:
      return Rating.Good;
  }
}

export function parseCardJson(rawJson: string | null | undefined, now = new Date()): Card {
  if (!rawJson || rawJson === "{}") {
    return createEmptyCard(now);
  }
  try {
    const parsed = JSON.parse(rawJson) as Card & { due?: string; last_review?: string };
    return {
      ...createEmptyCard(now),
      ...parsed,
      due: parsed.due ? new Date(parsed.due) : now,
      last_review: parsed.last_review ? new Date(parsed.last_review) : undefined,
    };
  } catch {
    return createEmptyCard(now);
  }
}

export function scheduleNextFsrsCard(
  currentCard: Card,
  ratingNum: number,
  reviewedAt = new Date(),
): Card {
  const grade = mapNumericRating(ratingNum);
  const outcome = FSRS_SCHEDULER.next(currentCard, reviewedAt, grade);
  return outcome.card;
}
