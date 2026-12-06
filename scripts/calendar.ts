// Generate the real daily case for every date from the first one to the end
// of next year, at every tier, exactly as a player's browser would.
//   npm run calendar
//
// verify.ts checks seeds 0 to 9,999. Players never see those: they see the
// hash of a date. This checks the seeds players will actually get, and how
// long the slowest one takes on the device generating it.

import { addDays, caseNumber, dailyCase, EPOCH } from '../src/engine/daily';
import { DIFFICULTIES, isExactly } from '../src/engine/model';
import { solve } from '../src/engine/solver';

const LAST = process.argv[2] ?? '2027-12-31';
let days = 0;
let worst = { ms: 0, date: '', difficulty: '' };
let attempts = 0;
let worstAttempts = 0;
const failures: string[] = [];

for (let date = EPOCH; date <= LAST; date = addDays(date, 1)) {
  days++;
  for (const difficulty of DIFFICULTIES) {
    const started = performance.now();
    try {
      const c = dailyCase(date, difficulty);
      const ms = performance.now() - started;
      if (ms > worst.ms) worst = { ms, date, difficulty };
      attempts += c.attempts;
      worstAttempts = Math.max(worstAttempts, c.attempts);
      if (!isExactly(solve(c.setting.world, c.clues), c.truth)) {
        failures.push(`${date} ${difficulty}: not exactly one answer`);
      }
    } catch (error) {
      failures.push(`${date} ${difficulty}: ${(error as Error).message}`);
    }
  }
}

console.log(`${days} dates, case No. 1 to No. ${caseNumber(LAST)}, three tiers each`);
console.log(`seeds tried per case: ${(attempts / (days * 3)).toFixed(2)} average, ${worstAttempts} worst`);
console.log(`slowest case: ${worst.ms.toFixed(0)} ms (${worst.date}, ${worst.difficulty})`);
if (failures.length > 0) {
  console.error(`\n${failures.length} FAILED:\n${failures.join('\n')}`);
  process.exit(1);
}
console.log('every date has a valid case at every tier');
