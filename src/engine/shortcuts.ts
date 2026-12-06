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

/** The suspects with the top (or bottom) score, or null when everyone ties. */
function extreme(scores: number[], way: 'most' | 'least'): number[] | null {
  const best = way === 'most' ? Math.max(...scores) : Math.min(...scores);
  const out = scores.flatMap((n, s) => (n === best ? [s] : []));
  return out.length < scores.length ? out : null;
}

/** Camera and door-log lines about each suspect. */
function logged(c: Case): number[] {
  return c.setting.suspects.map(
    (_, s) => c.clues.filter((x) => (x.kind === 'cctv' || x.kind === 'keycard') && x.suspect === s).length,
  );
}

/** How often each suspect is named in someone else's statement. */
function named(c: Case): number[] {
  return c.setting.suspects.map((_, s) => c.clues.filter((x) => x.kind === 'sawOther' && x.other === s).length);
}

/** Who says they had a room to themselves. */
function alone(c: Case): boolean[] {
  return c.setting.suspects.map((_, s) => c.clues.some((x) => x.kind === 'sawNobody' && x.speaker === s));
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
      const out = atDeath(c).flatMap((yes, s) => (yes ? [s] : []));
      return out.length > 0 && out.length < c.setting.suspects.length ? out : null;
    },
  },
  {
    // The talkative one is never the killer, said the old generator: the
    // killer's lines were levelled down to, never up to.
    name: 'is not the one who says the most',
    pick: (c) => {
      const most = extreme(said(c).map((slots) => slots.length), 'most');
      if (most === null) return null;
      return c.setting.suspects.flatMap((_, s) => (most.includes(s) ? [] : [s]));
    },
  },
  {
    name: 'is on camera or the door log least',
    pick: (c) => extreme(logged(c), 'least'),
  },
  {
    name: 'is on camera or the door log most',
    pick: (c) => extreme(logged(c), 'most'),
  },
  {
    name: 'is named least by the others',
    pick: (c) => extreme(named(c), 'least'),
  },
  {
    // Push the fix above too far and it turns round.
    name: 'is named most by the others',
    pick: (c) => extreme(named(c), 'most'),
  },
  {
    name: 'says they were alone',
    pick: (c) => {
      const out = alone(c).flatMap((yes, s) => (yes ? [s] : []));
      return out.length > 0 && out.length < c.setting.suspects.length ? out : null;
    },
  },
  {
    name: 'never says they were alone',
    pick: (c) => {
      const out = alone(c).flatMap((yes, s) => (yes ? [] : [s]));
      return out.length > 0 && out.length < c.setting.suspects.length ? out : null;
    },
  },
  {
    // A player who never reasons but knows every habit above, and adds them up.
    name: 'every habit above at once',
    pick: (c) => {
      const lines = said(c).map((slots) => slots.length);
      const most = Math.max(...lines);
      const logs = logged(c);
      const names = named(c);
      const lone = alone(c);
      const death = atDeath(c);
      const score = c.setting.suspects.map(
        (_, s) => -logs[s]! - names[s]! + Number(lone[s]) + Number(death[s]) - Number(lines[s] === most),
      );
      return extreme(score, 'most');
    },
  },
];

/** Who says something about the hours the time of death allows. */
function atDeath(c: Case): boolean[] {
  const window = c.clues.find((x) => x.kind === 'deathWindow');
  if (window?.kind !== 'deathWindow') return c.setting.suspects.map(() => false);
  return said(c).map((slots) => slots.some((t) => t >= window.from && t <= window.to));
}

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
