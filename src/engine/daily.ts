// One date, one case, for everybody. Nothing is stored anywhere: the case for
// a date is whatever the generator makes of that date's seed, which is why the
// archive costs nothing to keep and cannot drift.

import found from '../data/daily-cases.json';
import { attemptCase, generateCase, type Case } from './generator';
import type { Difficulty } from './model';
import { hashString } from './rng';

/** The date of Case No. 1. */
export const EPOCH = '2026-01-01';

const DAY = 86_400_000;

function toDays(date: string): number {
  return Math.round(Date.parse(`${date}T00:00:00Z`) / DAY);
}

export function isDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  // Read back, because some browsers take 31 February to mean 3 March.
  const time = Date.parse(`${text}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === text;
}

/** India is five and a half hours ahead of UTC, all year. */
const IST_OFFSET = 330 * 60_000;

/**
 * Today's date in India. The case turns over at midnight there — the same
 * instant for everyone, wherever they are — rather than at 5:30 in the
 * morning, which is when a UTC midnight falls in India.
 */
export function today(now: Date = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET).toISOString().slice(0, 10);
}

export function caseNumber(date: string): number {
  return toDays(date) - toDays(EPOCH) + 1;
}

/**
 * Whether a case number has come round yet. Compared as a number, before any
 * date is made from it: a huge one has no date, and asking for it throws.
 */
export function hasHappened(number: number, now: string = today()): boolean {
  return Number.isInteger(number) && number >= 1 && number <= caseNumber(now);
}

export function dateOfCase(number: number): string {
  return new Date((toDays(EPOCH) + number - 1) * DAY).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return new Date((toDays(date) + days) * DAY).toISOString().slice(0, 10);
}

export function dailySeed(date: string, difficulty: Difficulty): number {
  return hashString(`${date}:${difficulty}`);
}

/** The house is seeded by the date alone, so all three tiers share it. */
export function houseSeed(date: string): number {
  return hashString(`${date}:house`);
}

/**
 * Where the search for each date's deep case succeeded, worked out ahead of
 * time by `npm run precompute`. Hard and Impossible cases are found by trying
 * seeds until one is deep enough — hundreds of tries for Impossible, seconds on
 * a phone. With the answer written down, the phone builds the one case that
 * works and nothing else. It is the same case the search would find: the test
 * suite checks that on a sample of dates.
 */
const PRECOMPUTED = found as Record<string, Partial<Record<Difficulty, number>>>;

export function dailyCase(date: string, difficulty: Difficulty): Case {
  const seed = dailySeed(date, difficulty);
  const settingSeed = houseSeed(date);
  const skip = PRECOMPUTED[date]?.[difficulty];
  if (skip !== undefined) {
    const attempt = attemptCase((seed + skip) >>> 0, difficulty, settingSeed, caseNumber(date));
    if (attempt.case !== null) return { ...attempt.case, seed: seed >>> 0, attempts: skip + 1 };
  }
  return generateCase(seed, difficulty, { settingSeed, day: caseNumber(date) });
}

/** The search, with the precomputed table ignored. For the precompute script. */
export function searchDailyCase(date: string, difficulty: Difficulty): Case {
  return generateCase(dailySeed(date, difficulty), difficulty, { settingSeed: houseSeed(date), day: caseNumber(date) });
}
