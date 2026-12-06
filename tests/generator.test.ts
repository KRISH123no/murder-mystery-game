import { describe, expect, it } from 'vitest';
import { rate } from '../src/engine/difficulty';
import { generateCase, type Case } from '../src/engine/generator';
import {
  DEPTH,
  DIFFICULTIES,
  excused,
  holds,
  isExactly,
  isStatement,
  obeysWorld,
  thiefOf,
  SIZES,
  TIER_OF,
  type Difficulty,
} from '../src/engine/model';
import { buildSetting } from '../src/engine/setting';
import { solve } from '../src/engine/solver';

// The properties from the spec, over a thousand seeds per difficulty. Each
// case is generated once and every property is checked against that one
// object, so the suite is a few seconds rather than a few minutes.
// Deep cases take longer to find, so fewer of them are generated here. Every
// one is still checked against every property.
const SEEDS: Record<Difficulty, number> = { easy: 1000, medium: 1000, hard: 150, impossible: 25 };

for (const difficulty of DIFFICULTIES) {
  describe(`${SEEDS[difficulty]} ${difficulty} cases`, () => {
    const cases: Case[] = [];
    for (let seed = 0; seed < SEEDS[difficulty]; seed++) cases.push(generateCase(seed, difficulty));

    it('have exactly one answer, and it is the truth', () => {
      for (const c of cases) {
        expect(isExactly(solve(c.setting.world, c.clues), c.truth), `seed ${c.seed}`).toBe(true);
      }
    });

    it('need every clue that is not marked flavour, and none that is', () => {
      for (const c of cases) {
        for (const clue of c.clues) {
          const without = c.clues.filter((other) => other !== clue);
          const stillExact = isExactly(solve(c.setting.world, without), c.truth);
          expect(stillExact, `seed ${c.seed}, a ${clue.kind} clue`).toBe(clue.flavour);
        }
      }
    });

    it('come out the same every time', () => {
      for (const c of cases.slice(0, 200)) {
        expect(generateCase(c.seed, difficulty)).toEqual(c);
      }
    });

    it('are rated at the tier that was asked for', () => {
      for (const c of cases) {
        expect(c.tier, `seed ${c.seed}`).toBe(TIER_OF[difficulty]);
        const rating = rate(c.setting.world, c.clues);
        expect(rating?.tier, `seed ${c.seed}`).toBe(TIER_OF[difficulty]);
        expect(rating?.answer).toEqual({
          killer: c.truth.killer,
          room: c.truth.murderRoom,
          weapon: c.truth.weapon,
        });
      }
    });

    it('let an innocent lie only about their own secret, never the evidence, and always catch the killer lying', () => {
      for (const c of cases) {
        expect(obeysWorld(c.truth, c.setting.world), `seed ${c.seed}`).toBe(true);
        let killerLied = false;
        for (const clue of c.clues) {
          const ok = holds(clue, c.truth, c.setting.world);
          if (isStatement(clue) && clue.speaker === c.truth.killer) killerLied = killerLied || !ok;
          else if (isStatement(clue) && excused(clue, c.clues, c.truth, c.setting.world)) continue;
          else expect(ok, `seed ${c.seed}, a ${clue.kind} clue`).toBe(true);
        }
        expect(killerLied, `seed ${c.seed}`).toBe(true);
      }
    });

    it(difficulty === 'impossible' ? 'all carry a secret, and its holder lies about it' : 'carry no secrets', () => {
      for (const c of cases) {
        const secrets = c.clues.filter((clue) => clue.kind === 'secret');
        expect(secrets.length, `seed ${c.seed}`).toBe(difficulty === 'impossible' ? 1 : 0);
        for (const secret of secrets) {
          if (secret.kind !== 'secret') continue;
          const thief = thiefOf(secret, c.truth, c.setting.world);
          expect(thief, `seed ${c.seed}`).not.toBe(-1);
          expect(thief).not.toBe(c.truth.killer);
          const lie = c.clues.find(
            (clue) => isStatement(clue) && clue.speaker === thief && clue.slot === secret.slot,
          );
          expect(lie && !holds(lie, c.truth, c.setting.world), `seed ${c.seed}`).toBe(true);
        }
      }
    });

    it('give every suspect something to say, and only one line about any hour', () => {
      for (const c of cases) {
        for (let s = 0; s < c.setting.world.suspects; s++) {
          const said = c.clues.filter((clue) => isStatement(clue) && clue.speaker === s);
          expect(said.length, `seed ${c.seed}, suspect ${s}`).toBeGreaterThan(0);
          const hours = said.map((clue) => (isStatement(clue) ? clue.slot : -1));
          expect(new Set(hours).size).toBe(hours.length);
        }
      }
    });

    it('need as many steps of reasoning as the level promises', () => {
      const [least, most] = DEPTH[difficulty];
      for (const c of cases) {
        expect(c.depth, `seed ${c.seed}`).toBeGreaterThanOrEqual(least);
        expect(c.depth, `seed ${c.seed}`).toBeLessThanOrEqual(most);
        // The last two lines, the motive and the verdict, close the case and are not steps.
        const counted = c.explanation.slice(0, -2).reduce((n, l) => n + 1 + l.working.length, 0);
        expect(counted).toBe(c.depth);
      }
    });

    it('are the size the tier says', () => {
      const size = SIZES[difficulty];
      for (const c of cases.slice(0, 50)) {
        expect(c.setting.suspects.length).toBe(size.suspects);
        expect(c.setting.rooms.length).toBe(size.rooms);
        expect(c.setting.weapons.length).toBe(size.weapons);
        expect(c.setting.hours.length).toBe(size.slots);
        expect(c.files.statements.every((s) => s.text.length > 0)).toBe(true);
      }
    });
  });
}

describe('the house', () => {
  it('is the same house at every tier, with more of it open', () => {
    for (let seed = 0; seed < 200; seed++) {
      const easy = buildSetting(seed, 'easy');
      const hard = buildSetting(seed, 'hard');
      expect(hard.victim).toBe(easy.victim);
      expect(hard.suspects.slice(0, easy.suspects.length)).toEqual(easy.suspects);
      expect(hard.rooms.slice(0, easy.rooms.length)).toEqual(easy.rooms);
    }
  });

  it('is in one piece, with somewhere quiet to commit a murder', () => {
    for (let seed = 0; seed < 200; seed++) {
      for (const difficulty of DIFFICULTIES) {
        const { world, rooms } = buildSetting(seed, difficulty);
        let seen = 1;
        for (let grew = true; grew; ) {
          grew = false;
          for (let r = 0; r < world.rooms; r++) {
            if (seen & (1 << r) && (world.adjacent[r]! & ~seen) !== 0) {
              seen |= world.adjacent[r]!;
              grew = true;
            }
          }
        }
        expect(seen).toBe((1 << world.rooms) - 1);
        expect(rooms.some((room) => !room.camera && !room.keycard)).toBe(true);
      }
    }
  });
});
