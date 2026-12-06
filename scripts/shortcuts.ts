// Run every shortcut against a year of real daily cases.
//   npm run shortcuts

import { addDays, dailyCase } from '../src/engine/daily';
import type { Case } from '../src/engine/generator';
import { DIFFICULTIES } from '../src/engine/model';
import { measure, SHORTCUTS } from '../src/engine/shortcuts';

for (const difficulty of DIFFICULTIES) {
  const cases: Case[] = [];
  for (let date = '2026-01-01'; date <= '2026-12-31'; date = addDays(date, 1)) {
    cases.push(dailyCase(date, difficulty));
  }
  console.log(`\n${difficulty} (${cases.length} days)`);
  for (const shortcut of SHORTCUTS) {
    const { rate, usable, blind } = measure(cases, shortcut);
    const pct = (v: number) => `${Math.round(100 * v)}%`;
    console.log(`  ${shortcut.name.padEnd(32)} ${pct(rate).padStart(4)} against ${pct(blind)} blind, on ${usable} days`);
  }
}
