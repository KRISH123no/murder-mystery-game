// One date, one case, for everybody. Nothing is stored anywhere: the case for
// a date is whatever the generator makes of that date's seed, which is why the
// archive costs nothing to keep and cannot drift.

import { generateCase, type Case } from './generator';
import type { Difficulty } from './model';
import { hashString } from './rng';

/** The date of Case No. 1. */
export const EPOCH = '2026-01-01';

const DAY = 86_400_000;

function toDays(date: string): number {
  return Math.round(Date.parse(`${date}T00:00:00Z`) / DAY);
}

export function isDate(text: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(`${text}T00:00:00Z`));
}

/** Today in UTC, so the case turns over at the same instant everywhere. */
export function todayUTC(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function caseNumber(date: string): number {
  return toDays(date) - toDays(EPOCH) + 1;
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

export function dailyCase(date: string, difficulty: Difficulty): Case {
  return generateCase(dailySeed(date, difficulty), difficulty, { settingSeed: houseSeed(date) });
}
