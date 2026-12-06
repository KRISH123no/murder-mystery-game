import { describe, expect, it } from 'vitest';
import { rate } from '../src/engine/difficulty';
import type { Clue, Statement, Truth, World } from '../src/engine/model';
import { holds } from '../src/engine/model';
import { int, mulberry32, pick } from '../src/engine/rng';
import { solve } from '../src/engine/solver';
import { bruteForce, byAnswer } from './bruteforce';

// Three rooms in a row: 0 — 1 — 2. Two weapons of different classes.
const row: World = {
  suspects: 3,
  rooms: 3,
  slots: 3,
  weapons: 2,
  adjacent: [0b010, 0b101, 0b010],
  weaponClass: [0, 1],
};

describe('the exact solver, on cases built by hand', () => {
  // Suspect 1 claims to have been in room 2 at slot 1. A camera has them in
  // room 0 at slot 0, and room 2 is two doors from room 0.
  const unique: Clue[] = [
    { kind: 'scene', room: 1 },
    { kind: 'deathWindow', from: 1, to: 1 },
    { kind: 'wound', weaponClass: 1 },
    { kind: 'cctv', suspect: 1, room: 0, slot: 0 },
    { kind: 'selfLoc', speaker: 1, room: 2, slot: 1 },
    { kind: 'selfLoc', speaker: 0, room: 0, slot: 1 },
    { kind: 'selfLoc', speaker: 2, room: 2, slot: 1 },
    { kind: 'cctv', suspect: 0, room: 0, slot: 1 },
    { kind: 'cctv', suspect: 2, room: 2, slot: 1 },
  ];

  it('finds the one answer', () => {
    expect(solve(row, unique)).toEqual([{ killer: 1, room: 1, weapon: 1 }]);
  });

  it('reports every answer when the clues leave a doubt', () => {
    // Without the wound, either weapon fits; without the cameras on the other
    // two, either of them could be lying instead.
    const ambiguous = unique.filter((clue) => clue.kind !== 'wound' && clue.kind !== 'cctv');
    const answers = solve(row, ambiguous);
    expect(answers.length).toBeGreaterThan(1);
    expect(answers).toEqual(bruteForce(row, ambiguous));
  });

  it('reports nothing when the clues contradict each other', () => {
    const contradictory: Clue[] = [
      ...unique,
      // Hard evidence cannot be false, and this says suspect 1 was in two places.
      { kind: 'cctv', suspect: 1, room: 2, slot: 0 },
    ];
    expect(solve(row, contradictory)).toEqual([]);
  });

  it('will not accuse someone who said nothing', () => {
    const silent = unique.filter((clue) => !(clue.kind === 'selfLoc' && clue.speaker === 1));
    expect(solve(row, silent).some((answer) => answer.killer === 1)).toBe(false);
  });

  it('agrees with the reasoning engine about who did it', () => {
    const rating = rate(row, unique);
    expect(rating?.answer).toEqual({ killer: 1, room: 1, weapon: 1 });
    expect(rating?.tier).toBe(2);
  });
});

describe('the exact solver against brute force', () => {
  // Random small houses, random nights, and clue sets with deliberate rubbish
  // in them: lies from people who are not the killer, evidence left out. The
  // solver has to give exactly the answers that enumerating every night does.
  it('gives the same answers on 600 random clue sets, some with secrets', () => {
    const rng = mulberry32(20261114);
    const shapes: World[] = [
      row,
      { ...row, adjacent: [0b110, 0b101, 0b011] },
      { suspects: 3, rooms: 4, slots: 3, weapons: 2, adjacent: [0b0010, 0b1101, 0b0010, 0b0010], weaponClass: [0, 0] },
      { suspects: 2, rooms: 3, slots: 4, weapons: 3, adjacent: [0b010, 0b101, 0b010], weaponClass: [0, 1, 1] },
    ];
    let withSecrets = 0;
    for (let round = 0; round < 600; round++) {
      const world = pick(rng, shapes);
      const truth = randomNight(rng, world);
      const clues = randomClues(rng, world, truth);
      if (clues.some((c) => c.kind === 'secret')) withSecrets++;
      expect(solve(world, clues).sort(byAnswer), `round ${round}`).toEqual(bruteForce(world, clues));
    }
    expect(withSecrets).toBeGreaterThan(100);
  });
});

function randomNight(rng: () => number, world: World): Truth {
  const loc: number[][] = [];
  for (let s = 0; s < world.suspects; s++) {
    const path = [int(rng, world.rooms)];
    for (let t = 1; t < world.slots; t++) {
      const from = path[t - 1]!;
      const options = [from];
      for (let r = 0; r < world.rooms; r++) if (world.adjacent[from]! & (1 << r)) options.push(r);
      path.push(pick(rng, options));
    }
    loc.push(path);
  }
  const killer = int(rng, world.suspects);
  const murderSlot = int(rng, world.slots);
  return { killer, murderRoom: loc[killer]![murderSlot]!, murderSlot, weapon: int(rng, world.weapons), loc };
}

function randomClues(rng: () => number, world: World, truth: Truth): Clue[] {
  const clues: Clue[] = [];
  const maybe = (clue: Clue, chance: number) => {
    if (rng() < chance) clues.push(clue);
  };
  for (let s = 0; s < world.suspects; s++) {
    for (let t = 0; t < world.slots; t++) {
      const room = truth.loc[s]![t]!;
      maybe({ kind: 'cctv', suspect: s, room, slot: t }, 0.2);
      if (t > 0 && truth.loc[s]![t - 1] !== room) maybe({ kind: 'keycard', suspect: s, room, slot: t }, 0.3);
      // Statements: sometimes true, sometimes not, whoever the speaker is.
      const said = rng() < 0.75 ? room : int(rng, world.rooms);
      const kind = int(rng, 3);
      let statement: Statement = { kind: 'selfLoc', speaker: s, room: said, slot: t };
      if (kind === 1 && world.suspects > 1) {
        const other = (s + 1 + int(rng, world.suspects - 1)) % world.suspects;
        statement = { kind: 'sawOther', speaker: s, other, room: said, slot: t };
      }
      if (kind === 2) statement = { kind: 'sawNobody', speaker: s, room: said, slot: t };
      maybe(statement, 0.35);
    }
  }
  for (let r = 0; r < world.rooms; r++) {
    const from = 1 + int(rng, world.slots - 1);
    const to = from + int(rng, world.slots - from);
    const clue: Clue = { kind: 'noEntry', room: r, from, to };
    if (holds(clue, truth, world)) maybe(clue, 0.5);
  }
  // Now and then a secret: whoever was alone in some room at some hour, if
  // that was not the killer. Their statements about that hour are excused.
  for (let tries = 0; tries < 2; tries++) {
    if (rng() < 0.5) continue;
    const slot = int(rng, world.slots);
    const room = int(rng, world.rooms);
    const secret: Clue = { kind: 'secret', room, slot, item: 0 };
    if (holds(secret, truth, world) && !clues.some((c) => c.kind === 'secret' && c.slot === slot)) {
      clues.push(secret);
    }
  }
  maybe({ kind: 'scene', room: truth.murderRoom }, 0.6);
  maybe({ kind: 'deathWindow', from: truth.murderSlot, to: Math.min(world.slots - 1, truth.murderSlot + 1) }, 0.6);
  maybe({ kind: 'wound', weaponClass: world.weaponClass[truth.weapon]! }, 0.5);
  for (let w = 0; w < world.weapons; w++) if (w !== truth.weapon) maybe({ kind: 'trace', weapon: w }, 0.4);
  return clues;
}
