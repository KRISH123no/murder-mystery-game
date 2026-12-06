// The shapes everything else agrees on. Suspects, rooms, slots and weapons are
// plain indices here; names belong to the setting and only matter when a clue
// is turned into a sentence.

export type Difficulty = 'easy' | 'medium' | 'hard' | 'impossible';
export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium', 'hard', 'impossible'];

export type Tier = 1 | 2 | 3;
export const TIER_OF: Record<Difficulty, Tier> = { easy: 1, medium: 2, hard: 3, impossible: 3 };

/**
 * How many steps of reasoning the explanation of a case may take, counting the
 * working inside every supposition. Hard and Impossible need the same kind of
 * reasoning (supposing someone innocent or guilty and following it until it
 * breaks); what separates them is how far it has to be followed. Long chains
 * are rare — about one hard case in eighty needs fifty steps — so the
 * generator searches for them.
 */
export const DEPTH: Record<Difficulty, readonly [number, number]> = {
  easy: [0, 99],
  medium: [0, 99],
  hard: [25, 45],
  impossible: [50, 90],
};

export interface Size {
  suspects: number;
  rooms: number;
  weapons: number;
  slots: number;
}

export const SIZES: Record<Difficulty, Size> = {
  easy: { suspects: 4, rooms: 4, weapons: 3, slots: 4 },
  medium: { suspects: 5, rooms: 5, weapons: 4, slots: 5 },
  hard: { suspects: 6, rooms: 6, weapons: 5, slots: 6 },
  impossible: { suspects: 6, rooms: 6, weapons: 5, slots: 6 },
};

/** What a player knows about the house before reading a single clue. */
export interface World {
  suspects: number;
  rooms: number;
  slots: number;
  weapons: number;
  /** Per room, a bitmask of the rooms it has a door to. Never includes itself. */
  adjacent: number[];
  /** Per weapon, which class of wound it leaves. */
  weaponClass: number[];
}

// Hard evidence. Always true.
export interface Cctv {
  kind: 'cctv';
  suspect: number;
  room: number;
  slot: number;
}
/** The suspect was in `room` at `slot` and was not there the slot before. */
export interface Keycard {
  kind: 'keycard';
  suspect: number;
  room: number;
  slot: number;
}
/** Nobody walked into `room` at any slot from `from` to `to`. */
export interface NoEntry {
  kind: 'noEntry';
  room: number;
  from: number;
  to: number;
}
export interface DeathWindow {
  kind: 'deathWindow';
  from: number;
  to: number;
}
export interface Scene {
  kind: 'scene';
  room: number;
}
export interface Wound {
  kind: 'wound';
  weaponClass: number;
}
export interface Trace {
  kind: 'trace';
  weapon: number;
}
/**
 * Something else that happened that night: a theft, say. One person did it,
 * alone, in this room at this hour, and that person is not the killer. They
 * are innocent of the murder but have something to hide, so what they say
 * about this hour may be a lie. The idea is from Mohr, Eger and Martens,
 * "Eliminating the Impossible" (EXAG 2018), where witnesses with a secret of
 * their own will not help the detective until it is uncovered.
 */
export interface Secret {
  kind: 'secret';
  room: number;
  slot: number;
  /** Index into the setting's list of secrets: what was taken or done. */
  item: number;
}

// Statements. True unless the speaker is the killer.
export interface SelfLoc {
  kind: 'selfLoc';
  speaker: number;
  room: number;
  slot: number;
}
export interface SawOther {
  kind: 'sawOther';
  speaker: number;
  other: number;
  room: number;
  slot: number;
}
export interface SawNobody {
  kind: 'sawNobody';
  speaker: number;
  room: number;
  slot: number;
}

export type Evidence = Cctv | Keycard | NoEntry | DeathWindow | Scene | Wound | Trace | Secret;
export type Statement = SelfLoc | SawOther | SawNobody;
export type Clue = Evidence | Statement;

export function isStatement(clue: Clue): clue is Statement {
  return clue.kind === 'selfLoc' || clue.kind === 'sawOther' || clue.kind === 'sawNobody';
}

export interface Truth {
  killer: number;
  murderRoom: number;
  murderSlot: number;
  weapon: number;
  /** loc[suspect][slot] is the room that suspect was really in. */
  loc: number[][];
}

export interface Answer {
  killer: number;
  room: number;
  weapon: number;
}

export function sameAnswer(a: Answer, b: Answer): boolean {
  return a.killer === b.killer && a.room === b.room && a.weapon === b.weapon;
}

/** True when the answers are exactly the one answer the truth gives. */
export function isExactly(answers: readonly Answer[], truth: Truth): boolean {
  return (
    answers.length === 1 &&
    answers[0]!.killer === truth.killer &&
    answers[0]!.room === truth.murderRoom &&
    answers[0]!.weapon === truth.weapon
  );
}

/**
 * Is this clue true in this fully known world? Written straight from the
 * meaning of each clue and nothing cleverer, because the solver, the generator
 * and the tests all lean on it as the definition.
 */
export function holds(clue: Clue, truth: Truth, world: World): boolean {
  const at = (suspect: number, slot: number) => truth.loc[suspect]![slot]!;
  switch (clue.kind) {
    case 'cctv':
      return at(clue.suspect, clue.slot) === clue.room;
    case 'keycard':
      return (
        at(clue.suspect, clue.slot) === clue.room &&
        (clue.slot === 0 || at(clue.suspect, clue.slot - 1) !== clue.room)
      );
    case 'noEntry':
      for (let s = 0; s < world.suspects; s++) {
        for (let t = Math.max(1, clue.from); t <= clue.to; t++) {
          if (at(s, t) === clue.room && at(s, t - 1) !== clue.room) return false;
        }
      }
      return true;
    case 'deathWindow':
      return truth.murderSlot >= clue.from && truth.murderSlot <= clue.to;
    case 'scene':
      return truth.murderRoom === clue.room;
    case 'wound':
      return world.weaponClass[truth.weapon] === clue.weaponClass;
    case 'trace':
      return truth.weapon !== clue.weapon;
    case 'secret': {
      const thief = thiefOf(clue, truth, world);
      return thief !== -1 && thief !== truth.killer;
    }
    case 'selfLoc':
      return at(clue.speaker, clue.slot) === clue.room;
    case 'sawOther':
      return at(clue.speaker, clue.slot) === clue.room && at(clue.other, clue.slot) === clue.room;
    case 'sawNobody':
      if (at(clue.speaker, clue.slot) !== clue.room) return false;
      for (let s = 0; s < world.suspects; s++) {
        if (s !== clue.speaker && at(s, clue.slot) === clue.room) return false;
      }
      return true;
  }
}

/** The one person in the room at the secret's hour, or -1 if it was not exactly one. */
export function thiefOf(secret: Secret, truth: Truth, world: World): number {
  let found = -1;
  for (let s = 0; s < world.suspects; s++) {
    if (truth.loc[s]![secret.slot] !== secret.room) continue;
    if (found !== -1) return -1;
    found = s;
  }
  return found;
}

/**
 * May this statement be false without its speaker being the killer? Only if
 * the speaker did one of the night's secrets and the statement is about that
 * hour.
 */
export function excused(statement: Statement, clues: readonly Clue[], truth: Truth, world: World): boolean {
  if (statement.speaker === truth.killer) return false;
  return clues.some(
    (clue) =>
      clue.kind === 'secret' &&
      clue.slot === statement.slot &&
      thiefOf(clue, truth, world) === statement.speaker,
  );
}

/** Does this timeline obey the house: one room per slot, doors only? */
export function obeysWorld(truth: Truth, world: World): boolean {
  for (let s = 0; s < world.suspects; s++) {
    for (let t = 1; t < world.slots; t++) {
      const from = truth.loc[s]![t - 1]!;
      const to = truth.loc[s]![t]!;
      if (from !== to && (world.adjacent[from]! & (1 << to)) === 0) return false;
    }
  }
  for (let s = 0; s < world.suspects; s++) {
    const there = truth.loc[s]![truth.murderSlot] === truth.murderRoom;
    if (s === truth.killer ? !there : there) return false;
  }
  return true;
}
