// Builds a case backwards: decide what really happened, write down everything
// true that could be said about it, and then give the player only as much as
// they need.
//
// Two things here are different from the obvious version, and both exist
// because of one rule — the killer lies at least once.
//
// That rule makes clues non-monotonic. Usually another clue can only narrow
// the answer. But a statement is also a thing its speaker might have lied in,
// so handing a new suspect a line can make them a possible killer again. A
// suspect who says nothing cannot be the killer at all. So every suspect is
// given one line before anything else happens, and that line never leaves:
// otherwise the "minimal" case would be one where the killer is simply the
// only person who spoke.
//
// And "still has one answer" is not a safe test for removing a clue. Take away
// the killer's lie and the true answer can vanish while a wrong one becomes
// the only survivor. Every check here is therefore "the answer is exactly the
// truth", never "there is exactly one answer".

import { rate, type Deduction } from './difficulty';
import {
  DEPTH,
  excused,
  holds,
  isExactly,
  isStatement,
  TIER_OF,
  type Clue,
  type Difficulty,
  type Evidence,
  type Statement,
  type Tier,
  type Truth,
  type World,
} from './model';
import { render, type Files, type Line } from './render';
import { int, mulberry32, pick, shuffle, type Rng } from './rng';
import { buildSetting, type Setting } from './setting';
import { solve } from './solver';

export type CaseClue = Clue & {
  /** True when the case would still have exactly its one answer without this. */
  flavour: boolean;
};

export interface Case {
  /** The seed asked for. */
  seed: number;
  /** The seed that produced the case: `seed` plus the retries it took. */
  usedSeed: number;
  attempts: number;
  difficulty: Difficulty;
  setting: Setting;
  clues: CaseClue[];
  truth: Truth;
  tier: Tier;
  /** The reasoning that closes the case, as typed steps. */
  deductions: Deduction[];
  /** The case as the player reads it. */
  files: Files;
  /** The same reasoning, as lines the player reads, each with its working. */
  explanation: Line[];
  /** Steps of reasoning in the explanation, counting the working. */
  depth: number;
}

// Impossible keeps about one hard case in eighty, so it needs the room.
export const MAX_ATTEMPTS = 4000;

/** How often a person stays put rather than walking through a door. */
const STAY = 0.4;

export type Rejection = 'ambiguous' | 'unreachable' | 'unrated' | 'tier' | 'depth';

export interface Attempt {
  case: Case | null;
  rejection: Rejection | null;
  /** The tier the case came out at, when it got as far as being rated. */
  tier: Tier | null;
}

export function generateCase(
  seed: number,
  difficulty: Difficulty,
  options: { settingSeed?: number; day?: number } = {},
): Case {
  const settingSeed = options.settingSeed ?? seed;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const result = attemptCase((seed + attempt) >>> 0, difficulty, settingSeed, options.day);
    if (result.case !== null) {
      return { ...result.case, seed: seed >>> 0, attempts: attempt + 1 };
    }
  }
  throw new Error(`no ${difficulty} case within ${MAX_ATTEMPTS} seeds of ${seed}`);
}

/** One seed, one try. Exposed so verify.ts can count why seeds are rejected. */
export function attemptCase(usedSeed: number, difficulty: Difficulty, settingSeed: number, day?: number): Attempt {
  const setting = buildSetting(settingSeed, difficulty, day);
  const { world } = setting;
  const rng = mulberry32(usedSeed);

  const truth = buildTruth(rng, setting);
  // Impossible cases carry a secret: someone innocent who lies to hide it.
  const pool = buildPool(rng, setting, truth, difficulty === 'impossible' ? 1 : 0);
  if (pool === null) return { case: null, rejection: 'unreachable', tier: null };

  // If even every true clue at once leaves a doubt, no subset will do better.
  if (!isExactly(solve(world, [...pool.forced, ...pool.anchors, ...pool.statements, ...pool.evidence]), truth)) {
    return { case: null, rejection: 'ambiguous', tier: null };
  }

  const wanted = TIER_OF[difficulty];
  const ordered = order(rng, pool, wanted, truth.killer);

  // Add until the answer is exactly the truth.
  const chosen: Clue[] = [...pool.forced, ...pool.anchors];
  const anchored = chosen.length;
  let closed = isExactly(solve(world, chosen), truth);
  for (const clue of ordered) {
    if (closed) break;
    if (isStatement(clue) && spokenFor(chosen, clue)) continue;
    chosen.push(clue);
    closed = isExactly(solve(world, chosen), truth);
  }
  if (!closed) return { case: null, rejection: 'unreachable', tier: null };

  // Take away whatever is not holding the answer up. One pass is not enough:
  // dropping a statement can make an earlier clue removable, so repeat until a
  // whole pass removes nothing. The last clue added is tried last.
  for (let removed = true; removed; ) {
    removed = false;
    for (const clue of removalOrder(chosen.slice(anchored), wanted)) {
      const without = chosen.filter((c) => c !== clue);
      if (isExactly(solve(world, without), truth)) {
        chosen.splice(chosen.indexOf(clue), 1);
        removed = true;
      }
    }
  }

  const bare = rate(world, chosen);
  if (bare === null) return { case: null, rejection: 'unrated', tier: null };
  if (bare.tier !== wanted) return { case: null, rejection: 'tier', tier: bare.tier };

  fillOut(rng, setting, truth, pool, chosen, wanted);
  // The explanation comes from the thorough pass, which looks for the
  // shortest chain. It reaches the same answer by construction; the fast
  // rating stands in only if it somehow does not close.
  const quick = rate(world, chosen)!;
  const careful = rate(world, chosen, { thorough: true });
  const rating = careful !== null && careful.tier === quick.tier ? careful : quick;

  const clues: CaseClue[] = chosen.map((clue) => ({
    ...clue,
    flavour: isExactly(
      solve(
        world,
        chosen.filter((c) => c !== clue),
      ),
      truth,
    ),
  }));

  const text = render(setting, clues, truth, rating.steps, usedSeed);
  const [least, most] = DEPTH[difficulty];
  if (text.depth < least || text.depth > most) return { case: null, rejection: 'depth', tier: rating.tier };
  return {
    case: {
      seed: usedSeed,
      usedSeed,
      attempts: 1,
      difficulty,
      setting,
      clues,
      truth,
      tier: rating.tier,
      deductions: rating.steps,
      files: text.files,
      explanation: text.explanation,
      depth: text.depth,
    },
    rejection: null,
    tier: rating.tier,
  };
}

// ---------------------------------------------------------------- the truth

function buildTruth(rng: Rng, setting: Setting): Truth {
  const { world } = setting;
  const killer = int(rng, world.suspects);
  // The murder happens somewhere with no camera and no door log. A killer who
  // is filmed at the scene is not a puzzle.
  const quiet: number[] = [];
  setting.rooms.forEach((room, index) => {
    if (!room.camera && !room.keycard) quiet.push(index);
  });
  const murderRoom = pick(rng, quiet);
  const murderSlot = 1 + int(rng, world.slots - 1);
  const weapon = int(rng, world.weapons);

  const loc: number[][] = [];
  for (let s = 0; s < world.suspects; s++) {
    if (s === killer) {
      loc.push(walkThrough(rng, world, murderSlot, murderRoom));
      continue;
    }
    let path = walkThrough(rng, world, 0, int(rng, world.rooms));
    while (path[murderSlot] === murderRoom) path = walkThrough(rng, world, 0, int(rng, world.rooms));
    loc.push(path);
  }

  // The red herring. Motives are dealt with the house, before the killer is
  // chosen, so they say nothing about who did it. To make that bite, the
  // innocent person with the strongest reason is put in the next room at the
  // hour of the murder: close enough to look guilty, and not.
  const herring = redHerring(setting, killer);
  const doors: number[] = [];
  for (let r = 0; r < world.rooms; r++) if (world.adjacent[murderRoom]! & (1 << r)) doors.push(r);
  if (herring !== -1 && doors.length > 0) loc[herring] = walkThrough(rng, world, murderSlot, pick(rng, doors));
  return { killer, murderRoom, murderSlot, weapon, loc };
}

/** The innocent suspect with the strongest motive; the first of them on a tie. */
export function redHerring(setting: Setting, killer: number): number {
  let best = -1;
  setting.suspects.forEach((suspect, s) => {
    if (s === killer) return;
    if (best === -1 || suspect.strength > setting.suspects[best]!.strength) best = s;
  });
  return best;
}

/** A walk through the house that is in `room` at `slot`, grown both ways. */
function walkThrough(rng: Rng, world: World, slot: number, room: number): number[] {
  const path = new Array<number>(world.slots).fill(room);
  const step = (from: number): number => {
    if (rng() < STAY) return from;
    const doors: number[] = [];
    for (let r = 0; r < world.rooms; r++) if (world.adjacent[from]! & (1 << r)) doors.push(r);
    return doors.length === 0 ? from : pick(rng, doors);
  };
  for (let t = slot + 1; t < world.slots; t++) path[t] = step(path[t - 1]!);
  for (let t = slot - 1; t >= 0; t--) path[t] = step(path[t + 1]!);
  return path;
}

// ----------------------------------------------------------------- the pool

interface Pool {
  /** Evidence every case of this kind must carry: the secrets. */
  forced: Evidence[];
  /** One line per suspect, always in the case. The killer's is the alibi. */
  anchors: Statement[];
  statements: Statement[];
  evidence: Evidence[];
}

/** Everything a person could truthfully say about one hour of their evening. */
function truthful(world: World, truth: Truth, speaker: number, slot: number): Statement[] {
  const room = truth.loc[speaker]![slot]!;
  const out: Statement[] = [{ kind: 'selfLoc', speaker, room, slot }];
  let company = false;
  for (let other = 0; other < world.suspects; other++) {
    if (other === speaker || truth.loc[other]![slot] !== room) continue;
    out.push({ kind: 'sawOther', speaker, other, room, slot });
    company = true;
  }
  if (!company) out.push({ kind: 'sawNobody', speaker, room, slot });
  return out;
}

function buildPool(rng: Rng, setting: Setting, truth: Truth, secrets: number): Pool | null {
  const { world } = setting;
  const { killer, murderRoom, murderSlot } = truth;
  const anchors: Statement[] = [];
  const statements: Statement[] = [];

  // The alibi. Always false, because it puts the killer anywhere but the
  // murder room. It comes bare, with company, or with an empty room attached:
  // the last two give hard evidence something more to catch.
  const elsewhere: number[] = [];
  for (let r = 0; r < world.rooms; r++) if (r !== murderRoom) elsewhere.push(r);
  const claimed = pick(rng, elsewhere);
  const form = rng();
  let alibi: Statement = { kind: 'selfLoc', speaker: killer, room: claimed, slot: murderSlot };
  if (form < 0.4) {
    const others: number[] = [];
    for (let s = 0; s < world.suspects; s++) if (s !== killer) others.push(s);
    alibi = { kind: 'sawOther', speaker: killer, other: pick(rng, others), room: claimed, slot: murderSlot };
  } else if (form < 0.65) {
    alibi = { kind: 'sawNobody', speaker: killer, room: claimed, slot: murderSlot };
  }

  // Sometimes the killer covers the hour next to it as well.
  let secondLie = -1;
  if (rng() < 0.3) {
    const beside = [murderSlot - 1, murderSlot + 1].filter((t) => t >= 0 && t < world.slots);
    secondLie = pick(rng, beside);
  }

  // The secrets. Each is something an innocent person did alone in one room
  // at one hour, away from the murder. They lie about that hour, and only that
  // hour; everything else they say is true.
  const forced: Evidence[] = [];
  const thiefLie = new Map<number, Statement>();
  for (let n = 0; n < secrets; n++) {
    const options: { thief: number; slot: number }[] = [];
    for (let s = 0; s < world.suspects; s++) {
      if (s === killer || thiefLie.has(s)) continue;
      for (let slot = 0; slot < world.slots; slot++) {
        if (slot === murderSlot) continue;
        const room = truth.loc[s]![slot]!;
        const alone = truth.loc.every((path, o) => o === s || path[slot] !== room);
        if (alone) options.push({ thief: s, slot });
      }
    }
    if (options.length === 0) return null;
    const { thief, slot } = pick(rng, options);
    const room = truth.loc[thief]![slot]!;
    forced.push({ kind: 'secret', room, slot, item: n });
    const wrong: number[] = [];
    for (let r = 0; r < world.rooms; r++) if (r !== room) wrong.push(r);
    thiefLie.set(thief, { kind: 'selfLoc', speaker: thief, room: pick(rng, wrong), slot });
  }

  for (let speaker = 0; speaker < world.suspects; speaker++) {
    const said: Statement[] = [];
    const lie = thiefLie.get(speaker);
    for (let slot = 0; slot < world.slots; slot++) {
      if (speaker === killer && slot === murderSlot) continue;
      if (lie !== undefined && slot === lie.slot) continue;
      if (speaker === killer && slot === secondLie) {
        const wrong: number[] = [];
        for (let r = 0; r < world.rooms; r++) if (r !== truth.loc[killer]![slot]) wrong.push(r);
        said.push({ kind: 'selfLoc', speaker, room: pick(rng, wrong), slot });
        continue;
      }
      said.push(...truthful(world, truth, speaker, slot));
    }
    if (speaker === killer) {
      anchors.push(alibi);
      statements.push(...said);
    } else if (lie !== undefined) {
      // Their lie is their line that always stays.
      anchors.push(lie);
      statements.push(...said);
    } else {
      const anchor = pick(rng, said);
      anchors.push(anchor);
      statements.push(...said.filter((s) => s !== anchor));
    }
  }

  const evidence: Evidence[] = [];
  for (let s = 0; s < world.suspects; s++) {
    for (let t = 0; t < world.slots; t++) {
      const room = truth.loc[s]![t]!;
      if (setting.rooms[room]!.camera) evidence.push({ kind: 'cctv', suspect: s, room, slot: t });
      if (t > 0 && setting.rooms[room]!.keycard && truth.loc[s]![t - 1] !== room) {
        evidence.push({ kind: 'keycard', suspect: s, room, slot: t });
      }
    }
  }
  // Stretches of the evening when a locked door was never opened.
  setting.rooms.forEach((room, index) => {
    if (!room.keycard) return;
    let from = -1;
    for (let t = 1; t <= world.slots; t++) {
      let entered = t === world.slots;
      for (let s = 0; s < world.suspects && !entered; s++) {
        entered = truth.loc[s]![t] === index && truth.loc[s]![t - 1] !== index;
      }
      if (!entered && from < 0) from = t;
      if (entered && from >= 0) {
        evidence.push({ kind: 'noEntry', room: index, from, to: t - 1 });
        from = -1;
      }
    }
  });
  evidence.push({ kind: 'scene', room: murderRoom });
  evidence.push({ kind: 'deathWindow', from: murderSlot, to: murderSlot });
  if (murderSlot > 0) evidence.push({ kind: 'deathWindow', from: murderSlot - 1, to: murderSlot });
  if (murderSlot + 1 < world.slots) {
    evidence.push({ kind: 'deathWindow', from: murderSlot, to: murderSlot + 1 });
  }
  evidence.push({ kind: 'wound', weaponClass: world.weaponClass[truth.weapon]! });
  for (let w = 0; w < world.weapons; w++) {
    if (w !== truth.weapon) evidence.push({ kind: 'trace', weapon: w });
  }

  // A pool that contains a false piece of hard evidence, or an innocent lie,
  // would poison every case built from it. Cheap to check, so check.
  for (const clue of evidence) {
    if (!holds(clue, truth, world)) throw new Error(`false evidence in the pool: ${clue.kind}`);
  }
  for (const clue of forced) {
    if (!holds(clue, truth, world)) throw new Error('a secret in the pool is false');
  }
  for (const clue of [...anchors, ...statements]) {
    const allowed = clue.speaker === killer || excused(clue, forced, truth, world);
    if (!allowed && !holds(clue, truth, world)) {
      throw new Error('an innocent statement in the pool is false');
    }
  }
  return { forced, anchors, statements, evidence };
}

// ------------------------------------------------------------- filling out

/** How many lines of log a case of each tier should have to read through. */
const LOG_LINES: Record<Tier, number> = { 1: 3, 2: 4, 3: 5 };
const LINES_EACH = 2;

/**
 * A minimal case is a thin thing to read: one log line, and the one that
 * matters. So once the answer is pinned down, true clues are added back until
 * the files look like files — a time of death, a second line from each
 * suspect, a few more sightings to sift.
 *
 * Each addition has to leave three things alone: the answer, the tier, and the
 * need for every clue that was already load-bearing. An extra camera line that
 * hands the player a shortcut, or makes a necessary clue redundant, is not
 * added.
 */
function fillOut(
  rng: Rng,
  setting: Setting,
  truth: Truth,
  pool: Pool,
  chosen: Clue[],
  wanted: Tier,
): void {
  const { world } = setting;
  const exact = (clues: readonly Clue[]) => isExactly(solve(world, clues), truth);
  const core = chosen.filter((clue) => !exact(chosen.filter((c) => c !== clue)));

  const add = (clue: Clue): boolean => {
    const next = [...chosen, clue];
    if (!exact(next)) return false;
    for (const needed of core) {
      if (exact(next.filter((c) => c !== needed))) return false;
    }
    if (rate(world, next)?.tier !== wanted) return false;
    chosen.push(clue);
    return true;
  };

  if (!chosen.some((clue) => clue.kind === 'deathWindow')) {
    for (const clue of shuffle(rng, pool.evidence)) {
      if (clue.kind === 'deathWindow' && add(clue)) break;
    }
  }

  // The statements are where a careless generator gives the answer away, so
  // they are filled in with two shortcuts in mind, both measured on a year of
  // real daily cases (`npm run shortcuts`):
  //
  //   The killer's false alibi is always about the hour of the murder. If the
  //   innocent suspects say nothing about that hour, "who mentions the time of
  //   death?" points at the killer twice as often as a blind guess.
  //
  //   A true extra line from the killer often lets the player catch the lie a
  //   different way, which changes the case's tier, so it gets refused and the
  //   killer ends up saying less than everyone else. "Who says the least?" was
  //   right four times in five.
  //
  // So: innocent suspects are asked about the murder hour first, and then the
  // number of lines is levelled to whatever the killer could be given.
  const lines = (speaker: number) =>
    chosen.filter((clue) => isStatement(clue) && clue.speaker === speaker).length;
  const offered = shuffle(rng, pool.statements);
  // Lower ranks are offered first; the shuffle above breaks ties. Ranks are
  // worked out again after every line, since each one can change them.
  const give = (speaker: number, upTo: number, rank: (clue: Statement) => number = () => 0) => {
    const tried = new Set<Statement>();
    while (lines(speaker) < upTo) {
      const next = offered
        .filter((clue) => clue.speaker === speaker && !tried.has(clue))
        .filter((clue) => !chosen.includes(clue) && !spokenFor(chosen, clue))
        .map((clue, i) => ({ clue, i, r: rank(clue) }))
        .sort((a, b) => a.r - b.r || a.i - b.i)[0];
      if (next === undefined) return;
      tried.add(next.clue);
      add(next.clue);
    }
  };
  const drop = (clue: Clue): boolean => {
    const next = chosen.filter((c) => c !== clue);
    if (!exact(next) || rate(world, next)?.tier !== wanted) return false;
    chosen.splice(chosen.indexOf(clue), 1);
    return true;
  };

  const window = chosen.find((clue) => clue.kind === 'deathWindow');
  const atDeath = (slot: number) =>
    window?.kind === 'deathWindow' ? slot >= window.from && slot <= window.to : slot === truth.murderSlot;

  const killer = truth.killer;
  const innocents: number[] = [];
  for (let speaker = 0; speaker < world.suspects; speaker++) if (speaker !== killer) innocents.push(speaker);

  // Three more habits a lazy player could read the killer from, measured the
  // same way (`npm run shortcuts`): the killer was the one nobody else
  // mentioned, the one who claimed a room to themselves, and the one least on
  // camera. Each came from extra lines landing on the innocent. So the extra
  // lines innocents are offered first are the ones that name the killer, and,
  // when the killer claims to have been alone, ones where they were alone too.
  // Only up to the middle, though: a killer everyone mentions is as easy to
  // spot as one nobody does.
  const killerAlone = () => chosen.some((c) => c.kind === 'sawNobody' && c.speaker === killer);
  const namedTimes = (s: number) => chosen.filter((c) => c.kind === 'sawOther' && c.other === s).length;
  const namedAverage = () => innocents.reduce((n, s) => n + namedTimes(s), 0) / innocents.length;
  const namesKiller = (clue: Statement) => {
    if (clue.kind !== 'sawOther' || clue.other !== killer) return 2;
    const gap = namedTimes(killer) - namedAverage();
    return gap < 0 ? 0 : gap > 0 ? 4 : 2;
  };
  const habits = (clue: Statement) => namesKiller(clue) + (killerAlone() && clue.kind === 'sawNobody' ? 0 : 1);

  // The murder hour first, for everyone who is not the killer.
  for (const speaker of innocents) {
    const said = chosen.some((c) => isStatement(c) && c.speaker === speaker && atDeath(c.slot));
    if (!said) give(speaker, lines(speaker) + 1, (c) => (atDeath(c.slot) ? 0 : 10) + habits(c));
  }
  // Then up to two lines each, the killer first, so the others can match.
  give(killer, LINES_EACH);
  for (const speaker of innocents) give(speaker, LINES_EACH, habits);

  // Level the count to the killer's. Lines about the murder hour go last.
  const target = lines(killer);
  for (const speaker of innocents) {
    const removable = chosen
      // The lie that hides a secret is what makes the secret matter; it stays.
      .filter((c): c is Statement => isStatement(c) && c.speaker === speaker)
      .filter((c) => !excused(c, chosen, truth, world))
      .sort((a, b) => Number(atDeath(a.slot)) - Number(atDeath(b.slot)));
    for (const clue of removable) {
      if (lines(speaker) <= Math.max(1, target)) break;
      drop(clue);
    }
    give(speaker, target, habits);
  }

  // On hard cases the killer is still named most: the lines that settle who to
  // believe are often a witness placing the killer, and those cannot go.
  // Extra lines cannot close that gap, since everyone has only two or three.
  // So a plain "I was in the library at 9" becomes "Meera and I were in the
  // library at 9" where that is true, naming someone else — never past the
  // killer's count, and only when the case keeps its one answer, its tier and
  // every clue it needs.
  const swap = (from: Statement, to: Statement): boolean => {
    const next = chosen.map((c) => (c === from ? to : c));
    if (!exact(next)) return false;
    for (const needed of core) {
      const kept = needed === from ? to : needed;
      if (exact(next.filter((c) => c !== kept))) return false;
    }
    if (rate(world, next)?.tier !== wanted) return false;
    chosen[chosen.indexOf(from)] = to;
    if (core.includes(from)) core[core.indexOf(from)] = to;
    return true;
  };
  const plain = shuffle(
    rng,
    chosen.filter((c): c is Statement => c.kind === 'selfLoc' && !excused(c, chosen, truth, world)),
  );
  const mostNamedInnocent = () => Math.max(...innocents.map(namedTimes));
  for (const line of plain) {
    // Only while the killer stands alone at the top, and only far enough to
    // bring one other person level: any further and the killer becomes the
    // one nobody mentions.
    if (namedTimes(killer) <= mostNamedInnocent()) break;
    const options = pool.statements
      .filter((c) => c.kind === 'sawOther' && c.speaker === line.speaker && c.slot === line.slot)
      .filter((c) => c.kind === 'sawOther' && c.other !== killer && namedTimes(c.other) + 1 <= namedTimes(killer))
      .sort((a, b) => (a.kind === 'sawOther' && b.kind === 'sawOther' ? namedTimes(b.other) - namedTimes(a.other) : 0));
    for (const option of options) if (swap(line, option)) break;
  }

  // Log lines go to whoever is on them least, so "the one the cameras never
  // saw" stops meaning anything. The killer's own lines are the ones most
  // often refused, so they are tried first, but only while the killer is on
  // the logs less than the average innocent; past that it tips the other way.
  const isLog = (clue: Clue) =>
    clue.kind === 'cctv' || clue.kind === 'keycard' || clue.kind === 'noEntry';
  const onLog = (s: number) =>
    chosen.filter((c) => (c.kind === 'cctv' || c.kind === 'keycard') && c.suspect === s).length;
  const tried = new Set<Clue>();
  const logs = shuffle(rng, pool.evidence.filter(isLog));
  while (chosen.filter(isLog).length < LOG_LINES[wanted]) {
    const weight = (clue: Clue) =>
      clue.kind === 'cctv' || clue.kind === 'keycard' ? clue.suspect === killer && onLog(killer) < innocents.reduce((n, s) => n + onLog(s), 0) / innocents.length
        ? -1
        : onLog(clue.suspect)
      : 99;
    const next = logs
      .filter((clue) => !tried.has(clue) && !chosen.includes(clue))
      .map((clue, i) => ({ clue, i, w: weight(clue) }))
      .sort((a, b) => a.w - b.w || a.i - b.i)[0];
    if (next === undefined) break;
    tried.add(next.clue);
    add(next.clue);
  }
}

/** A suspect gives one line about any one hour, not two versions of it. */
function spokenFor(chosen: readonly Clue[], statement: Statement): boolean {
  return chosen.some(
    (clue) => isStatement(clue) && clue.speaker === statement.speaker && clue.slot === statement.slot,
  );
}

// ------------------------------------------------------------------- order

/**
 * The order clues are offered in. Random within each kind, but the kinds are
 * arranged to suit the tier being asked for: hard evidence first makes a case
 * that turns on a camera, statements first makes one that turns on who to
 * believe.
 */
function order(rng: Rng, pool: Pool, wanted: Tier, killer: number): Clue[] {
  // Half the lines in which someone places the killer are held back to the
  // end of the statements, so the case leans on other lines a little more:
  // otherwise the killer is the person everyone mentions (see fillOut). All
  // of them held back tipped it the other way, to the one nobody mentions.
  const all = shuffle(rng, pool.statements);
  const late = new Set(all.filter((c) => c.kind === 'sawOther' && c.other === killer && rng() < 0.5));
  const statements = [...all.filter((c) => !late.has(c)), ...late];
  const evidence = shuffle(rng, pool.evidence);
  if (wanted === 1) return [...evidence, ...statements];
  if (wanted === 3) return [...statements, ...evidence];
  return shuffle(rng, [...statements, ...evidence]);
}

/** Which clues to try removing first. The mirror image of `order`. */
function removalOrder(clues: readonly Clue[], wanted: Tier): Clue[] {
  const statements = clues.filter(isStatement).reverse();
  const evidence = clues.filter((clue) => !isStatement(clue)).reverse();
  if (wanted === 1) return [...statements, ...evidence];
  if (wanted === 3) return [...evidence, ...statements];
  return clues.slice().reverse();
}
