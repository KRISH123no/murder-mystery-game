import { caseNumber, EPOCH, today } from '../engine/daily';
import { DIFFICULTIES, type Difficulty } from '../engine/model';

export type Route =
  | { page: 'home' }
  | { page: 'case'; number: number; difficulty: Difficulty }
  | { page: 'archive'; month: string | null }
  | { page: 'how' }
  | { page: 'stats' };

/**
 * Which page a hash asks for. Anyone can send anyone a link, so anything that
 * is not a real page is the home page: a made-up case number or month must
 * never reach code that would fail on it.
 */
export function parse(hash: string, now: string = today()): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts[0] === 'case') {
    const number = /^\d{1,6}$/.test(parts[1] ?? '') ? Number(parts[1]) : 0;
    const difficulty = parts[2] as Difficulty;
    // A case that has not happened yet still goes through: its page says so.
    if (number >= 1 && number <= caseNumber(now) + 10_000 && DIFFICULTIES.includes(difficulty)) {
      return { page: 'case', number, difficulty };
    }
  }
  if (parts[0] === 'archive') {
    const month = parts[1] ?? '';
    const real = /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month >= EPOCH.slice(0, 7) && month <= now.slice(0, 7);
    return { page: 'archive', month: real ? month : null };
  }
  if (parts[0] === 'how') return { page: 'how' };
  if (parts[0] === 'stats') return { page: 'stats' };
  return { page: 'home' };
}
