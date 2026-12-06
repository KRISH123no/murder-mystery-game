import { describe, expect, it } from 'vitest';
import { addDays, dailyCase } from '../src/engine/daily';
import type { Case } from '../src/engine/generator';
import { DIFFICULTIES } from '../src/engine/model';
import { measure, SHORTCUTS } from '../src/engine/shortcuts';

// Before the generator was fixed, "says the fewest things" found the killer
// 85% of the time on easy and 81% on medium, and "talks about the time of
// death" was right twice as often as a blind guess. These bounds are loose on
// purpose: they are there to catch that kind of giveaway coming back. In
// December 2026 four more were found and fixed: a player who never reasoned,
// only added up who was least on camera, least mentioned, claimed to be alone
// and talked about the time of death, was right 48% of the time on easy
// against 25% blind, and 35% on impossible against 17%.
const DAYS = 150;
// The daily table makes even impossible cases quick to load.
const DAYS_FOR = (_: string) => DAYS;

for (const difficulty of DIFFICULTIES) {
  describe(`${difficulty}: ${DAYS_FOR(difficulty)} real daily cases`, () => {
    const cases: Case[] = [];
    for (let i = 0, date = '2026-01-01'; i < DAYS_FOR(difficulty); i++, date = addDays(date, 1)) {
      cases.push(dailyCase(date, difficulty));
    }
    for (const shortcut of SHORTCUTS) {
      it(`gives no strong shortcut: ${shortcut.name}`, () => {
        const { rate, usable, blind } = measure(cases, shortcut);
        // A shortcut that is right often but almost never applies costs little.
        const advantage = (rate - blind) * (usable / cases.length);
        expect(advantage, `${Math.round(100 * rate)}% on ${usable} days`).toBeLessThan(0.08);
      });
    }
  });
}
