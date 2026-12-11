// Everything the game remembers, in one localStorage key. Storage can be
// missing, full or blocked — a private window, a strict browser — so every
// read and write is guarded and the game falls back to remembering for as long
// as the tab is open.

import { useSyncExternalStore } from 'react';
import { addDays, EPOCH, isDate, today as todayIST } from '../engine/daily';
import { DIFFICULTIES, SIZES, type Answer, type Difficulty } from '../engine/model';

const KEY = 'casefile:v1';

export interface Notebook {
  /** "suspect:slot" → room index. Absent means unknown. */
  rooms: Record<string, number>;
  /** "suspect:slot" cells the player has marked as a lie. */
  lies: Record<string, boolean>;
  /** Suspects the player has crossed out. */
  crossed: number[];
}

export interface Progress {
  date: string;
  difficulty: Difficulty;
  status: 'open' | 'solved' | 'failed';
  /** Seconds spent on the case so far. */
  elapsed: number;
  accused?: Answer;
  /** The India date the accusation was made on. Only same-day solves feed the streak. */
  playedOn?: string;
  notebook: Notebook;
}

type Saved = Record<string, Progress>;

let saved: Saved | null = null;
let version = 0;
const listeners = new Set<() => void>();

const isIndex = (n: unknown, below: number): boolean =>
  Number.isInteger(n) && (n as number) >= 0 && (n as number) < below;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

/** Whether a saved record is one the game could have written, for that case. */
function isProgress(p: unknown): p is Progress {
  if (!isRecord(p) || !DIFFICULTIES.includes(p.difficulty as Difficulty)) return false;
  const { suspects, rooms, weapons } = SIZES[p.difficulty as Difficulty];
  const { accused, notebook: book } = p;
  if (!isRecord(book) || !isRecord(book.rooms) || !isRecord(book.lies)) return false;
  return (
    typeof p.date === 'string' &&
    isDate(p.date) &&
    p.date >= EPOCH &&
    (p.status === 'open' || p.status === 'solved' || p.status === 'failed') &&
    Number.isFinite(p.elapsed) &&
    (p.elapsed as number) >= 0 &&
    (p.playedOn === undefined || (typeof p.playedOn === 'string' && isDate(p.playedOn))) &&
    (accused === undefined ||
      (isRecord(accused) &&
        isIndex(accused.killer, suspects) &&
        isIndex(accused.room, rooms) &&
        isIndex(accused.weapon, weapons))) &&
    Object.values(book.rooms).every((room) => isIndex(room, rooms)) &&
    Array.isArray(book.crossed) &&
    book.crossed.every((suspect) => isIndex(suspect, suspects))
  );
}

/** Forget everything. The fallback page offers this when saved data breaks a page. */
export function clearSaved(): void {
  saved = {};
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing stored, or nothing reachable; either way there is nothing to clear.
  }
  version++;
  for (const listener of listeners) listener();
}

/** What storage holds now, keeping only well-formed records. Null if it cannot be read. */
function read(): Saved | null {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed: unknown = raw === null ? {} : JSON.parse(raw);
    const fresh: Saved = {};
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      // Storage is the player's to edit, by hand or by a browser extension, so
      // a record is only kept if it has the shape the game relies on. Anything
      // else is dropped rather than allowed to crash a page later.
      for (const [key, value] of Object.entries(parsed)) {
        if (isProgress(value) && key === keyOf(value.date, value.difficulty)) fresh[key] = value;
      }
    }
    return fresh;
  } catch {
    return null;
  }
}

function load(): Saved {
  if (saved === null) saved = read() ?? {};
  return saved;
}

function notify(): void {
  version++;
  for (const listener of listeners) listener();
}

// Another tab saved or cleared. Take its copy, so the pages here show it and
// the next save here builds on it instead of writing an old copy over it.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== KEY && event.key !== null) return;
    saved = read() ?? saved;
    notify();
  });
}

function persist(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    // Nothing to do. The in-memory copy still works for this visit.
  }
  notify();
}

const keyOf = (date: string, difficulty: Difficulty) => `${date}:${difficulty}`;

export function getProgress(date: string, difficulty: Difficulty): Progress | undefined {
  return load()[keyOf(date, difficulty)];
}

export function putProgress(progress: Progress): void {
  // Read storage again first: another tab may have saved since this one
  // loaded, and writing the whole map from an old copy would undo that.
  // Records only this tab holds (storage full or blocked) are kept.
  const all = { ...load(), ...(read() ?? {}) };
  const key = keyOf(progress.date, progress.difficulty);
  const before = all[key];
  // A case closed in another tab stays closed; a timer still running here
  // must not reopen it.
  if (before !== undefined && before.status !== 'open' && progress.status === 'open') {
    saved = all;
    notify();
    return;
  }
  all[key] = progress;
  saved = all;
  persist();
}

export function emptyNotebook(): Notebook {
  return { rooms: {}, lies: {}, crossed: [] };
}

/**
 * Every case so far. One dated in the future is left out but not deleted: it may
 * be made up, or it may be a real one saved before a wrong clock was put right.
 */
export function allProgress(): Progress[] {
  const now = todayIST();
  return Object.values(load()).filter((p) => p.date <= now);
}

/** Re-render whenever anything is saved. */
export function useSaved(): number {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => version,
  );
}

/** Hard cases a player must solve before Impossible opens. */
export const IMPOSSIBLE_AFTER = 3;

/** How many hard cases this player has solved, on any date. */
export function hardSolved(): number {
  return allProgress().filter((p) => p.difficulty === 'hard' && p.status === 'solved').length;
}

/** Impossible opens after a few hard cases, so nobody's first case is a 60-step one. */
export function impossibleOpen(): boolean {
  return hardSolved() >= IMPOSSIBLE_AFTER;
}

/** A day counts when at least one of its cases was solved on the day itself. */
function solvedOnTheDay(date: string): boolean {
  return DIFFICULTIES.some((difficulty) => {
    const p = getProgress(date, difficulty);
    return p?.status === 'solved' && p.playedOn === date;
  });
}

/** Consecutive days solved, ending today — or yesterday, if today is still open. */
export function streak(today: string): number {
  let day = solvedOnTheDay(today) ? today : addDays(today, -1);
  let count = 0;
  while (solvedOnTheDay(day)) {
    count++;
    day = addDays(day, -1);
  }
  return count;
}

export interface Totals {
  solved: number;
  failed: number;
  /** Percentage of accusations that were right, or null before the first one. */
  accuracy: number | null;
  byDifficulty: Record<Difficulty, { solved: number; played: number; best: number | null; mean: number | null }>;
}

export function totals(): Totals {
  const byDifficulty = {} as Totals['byDifficulty'];
  for (const difficulty of DIFFICULTIES) {
    const done = allProgress().filter((p) => p.difficulty === difficulty && p.status !== 'open');
    const times = done.filter((p) => p.status === 'solved').map((p) => p.elapsed);
    byDifficulty[difficulty] = {
      solved: times.length,
      played: done.length,
      best: times.length > 0 ? Math.min(...times) : null,
      mean: times.length > 0 ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null,
    };
  }
  const solved = DIFFICULTIES.reduce((n, d) => n + byDifficulty[d].solved, 0);
  const played = DIFFICULTIES.reduce((n, d) => n + byDifficulty[d].played, 0);
  return {
    solved,
    failed: played - solved,
    accuracy: played === 0 ? null : Math.round((100 * solved) / played),
    byDifficulty,
  };
}
