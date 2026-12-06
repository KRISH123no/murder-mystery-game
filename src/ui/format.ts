import type { Difficulty } from '../engine/model';

/** 478 → "7:58" */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(s / 60);
  return `${minutes}:${String(s % 60).padStart(2, '0')}`;
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** "2026-11-14" → "Saturday, 14 November" */
export function longDate(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return `${DAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

export const LABEL: Record<Difficulty, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  impossible: 'Impossible',
};

export const ABOUT: Record<Difficulty, string> = {
  easy: '4 suspects · ~5 min',
  medium: '5 suspects · ~10 min',
  hard: '6 suspects · 25–45 steps',
  impossible: '6 suspects · 50+ steps',
};

export function days(count: number): string {
  return count === 1 ? '1 day' : `${count} days`;
}
