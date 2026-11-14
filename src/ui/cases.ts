import { dailyCase } from '../engine/daily';
import type { Case } from '../engine/generator';
import type { Difficulty } from '../engine/model';

// Generating a case takes a few milliseconds, but a page asks for the same
// one on every render, so keep the ones already made.
const made = new Map<string, Case>();

export function getCase(date: string, difficulty: Difficulty): Case {
  const key = `${date}:${difficulty}`;
  let found = made.get(key);
  if (found === undefined) {
    found = dailyCase(date, difficulty);
    made.set(key, found);
  }
  return found;
}
