// Ways a player could name the killer without solving the case, and how often
// each one works. A shortcut that beats a blind guess by a wide margin is a
// flaw in the generator, not cleverness on the player's part.

import type { Case } from './generator';
import { isStatement } from './model';

export interface Shortcut {
  name: string;
  /** The suspects this shortcut points at, or null when it says nothing. */
  pick: (c: Case) => number[] | null;
}

function said(c: Case): number[][] {
  return c.setting.suspects.map((_, s) =>
    c.clues.flatMap((x) => (isStatement(x) && x.speaker === s ? [x.slot] : [])),
  );
}

export const SHORTCUTS: Shortcut[] = [
  {
    // Motives are dealt before the killer is chosen, and the strongest
    // innocent one is put next door at the murder hour. This must stay level
    // with a blind guess, or the motive is a giveaway.
    name: 'has the strongest motive',
    pick: (c) => {
      const strengths = c.setting.suspects.map((suspect) => suspect.strength);
      const top = Math.max(...strengths);
      const out = strengths.flatMap((n, s) => (n === top ? [s] : []));
      return out.length < strengths.length ? out : null;
    },
  },
  {
    name: 'says the fewest things',
    pick: (c) => {
      const counts = said(c).map((slots) => slots.length);
      const least = Math.min(...counts);
      const out = counts.flatMap((n, s) => (n === least ? [s] : []));
      return out.length < counts.length ? out : null;
    },
  },
  {
    name: 'talks about the time of death',
    pick: (c) => {
      const window = c.clues.find((x) => x.kind === 'deathWindow');
      if (window?.kind !== 'deathWindow') return null;
      const lines = said(c);
      const out = lines.flatMap((slots, s) =>
        slots.some((t) => t >= window.from && t <= window.to) ? [s] : [],
      );
      return out.length > 0 && out.length < lines.length ? out : null;
    },
  },
];

/** How often guessing among a shortcut's picks finds the killer, and on how many cases it applies. */
export function measure(cases: readonly Case[], shortcut: Shortcut): { rate: number; usable: number; blind: number } {
  let hit = 0;
  let usable = 0;
  let blind = 0;
  for (const c of cases) {
    blind += 1 / c.setting.suspects.length;
    const picks = shortcut.pick(c);
    if (picks === null) continue;
    usable++;
    hit += picks.includes(c.truth.killer) ? 1 / picks.length : 0;
  }
  return { rate: usable ? hit / usable : 0, usable, blind: blind / cases.length };
}
