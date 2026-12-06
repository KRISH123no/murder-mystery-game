// Work out, for every date, which seed the search for its Hard and Impossible
// cases lands on, and write it to src/data/daily-cases.json. Run it again
// whenever the generator changes; the tests fail until you do.
//   npm run precompute -- 2027-12-31

import { writeFileSync } from 'node:fs';
import { addDays, EPOCH, searchDailyCase } from '../src/engine/daily';
import type { Difficulty } from '../src/engine/model';

const LAST = process.argv[2] ?? '2027-12-31';
const SLOW: Difficulty[] = ['hard', 'impossible'];
const out: Record<string, Partial<Record<Difficulty, number>>> = {};
const started = performance.now();
let n = 0;
for (let date = EPOCH; date <= LAST; date = addDays(date, 1)) {
  out[date] = {};
  for (const difficulty of SLOW) out[date]![difficulty] = searchDailyCase(date, difficulty).attempts - 1;
  if (++n % 60 === 0) console.log(`${date}  ${((performance.now() - started) / 1000).toFixed(0)}s`);
}
writeFileSync(new URL('../src/data/daily-cases.json', import.meta.url), JSON.stringify(out) + '\n');
console.log(`${n} dates written in ${((performance.now() - started) / 1000).toFixed(0)}s`);
