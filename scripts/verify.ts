// Generate ten thousand cases per difficulty and check each one from scratch.
//   npm run verify            # 10,000 per difficulty
//   npm run verify -- 500     # a quicker look
//
// The numbers this prints are the ones the README quotes. If they stop being
// true, this is where it shows.

import { rate } from '../src/engine/difficulty';
import { attemptCase, MAX_ATTEMPTS, type Case, type Rejection } from '../src/engine/generator';
import { DIFFICULTIES, isExactly, TIER_OF, type Difficulty } from '../src/engine/model';
import { solve } from '../src/engine/solver';

const base = Number(process.argv[2] ?? 10_000);
let failed = false;

for (const difficulty of DIFFICULTIES) {
  const report = run(difficulty);
  const pct = (n: number, of: number) => `${((100 * n) / of).toFixed(1).replace(/\.0$/, '')}%`;
  console.log(`\n${difficulty}`);
  const count = report.cases;
  console.log(`  cases             ${count}`);
  console.log(`  valid             ${report.valid} (${pct(report.valid, count)})`);
  console.log(`  never found       ${report.gaveUp}`);
  console.log(
    `  seeds tried       ${report.attempts} — ${(report.attempts / count).toFixed(2)} per case, worst ${report.worstAttempts}`,
  );
  console.log(
    `  rejected          wrong tier ${report.rejected.tier}, too shallow or deep ${report.rejected.depth}, ambiguous ${report.rejected.ambiguous}, ` +
      `unreachable ${report.rejected.unreachable}, unrated ${report.rejected.unrated}`,
  );
  console.log(
    `  tier of each try  1: ${report.tiers[1]}, 2: ${report.tiers[2]}, 3: ${report.tiers[3]}`,
  );
  console.log(
    `  time per case     ${report.meanMs.toFixed(2)} ms average, ${report.worstMs.toFixed(1)} ms worst`,
  );
  console.log(
    `  clues per case    ${(report.clues / count).toFixed(1)}, of which ${(report.core / count).toFixed(1)} are load-bearing`,
  );
  // Unrated means the exact solver found one answer and the step-by-step
  // reasoner could not reach it. Without secrets the two must agree, so any is
  // a bug. With a secret (Impossible) the reasoner never guesses who the thief
  // is, so some unique cases are beyond it; those seeds are thrown away and
  // the player never sees one.
  const unratedIsBug = difficulty !== 'impossible';
  if (report.valid !== report.cases || report.gaveUp > 0 || (unratedIsBug && report.rejected.unrated > 0)) failed = true;
}

if (failed) {
  console.error('\nFAILED: not every case is valid.');
  process.exit(1);
}
console.log('\nEvery case has exactly one answer, the right one, at the tier asked for.');

interface Report {
  cases: number;
  valid: number;
  gaveUp: number;
  attempts: number;
  worstAttempts: number;
  rejected: Record<Rejection, number>;
  tiers: Record<1 | 2 | 3, number>;
  meanMs: number;
  worstMs: number;
  clues: number;
  core: number;
}

function run(difficulty: Difficulty): Report {
  const count = difficulty === 'impossible' ? Math.max(1, Math.floor(base / 20)) : base;
  const report: Report = {
    cases: count,
    valid: 0,
    gaveUp: 0,
    attempts: 0,
    worstAttempts: 0,
    rejected: { tier: 0, ambiguous: 0, unreachable: 0, unrated: 0, depth: 0 },
    tiers: { 1: 0, 2: 0, 3: 0 },
    meanMs: 0,
    worstMs: 0,
    clues: 0,
    core: 0,
  };
  let total = 0;
  for (let seed = 0; seed < count; seed++) {
    const started = performance.now();
    // The same loop generateCase runs, opened up so each rejection can be counted.
    let made: Case | null = null;
    let tries = 0;
    while (made === null && tries < MAX_ATTEMPTS) {
      const attempt = attemptCase((seed + tries) >>> 0, difficulty, seed);
      tries++;
      if (attempt.tier !== null) report.tiers[attempt.tier]++;
      if (attempt.rejection !== null) report.rejected[attempt.rejection]++;
      made = attempt.case;
    }
    const took = performance.now() - started;
    total += took;
    report.worstMs = Math.max(report.worstMs, took);
    report.attempts += tries;
    report.worstAttempts = Math.max(report.worstAttempts, tries);
    if (made === null) {
      report.gaveUp++;
      continue;
    }
    // Checked again here, by this script, rather than taken on trust.
    const exact = isExactly(solve(made.setting.world, made.clues), made.truth);
    const rating = rate(made.setting.world, made.clues);
    if (exact && rating?.tier === TIER_OF[difficulty]) report.valid++;
    report.clues += made.clues.length;
    report.core += made.clues.filter((clue) => !clue.flavour).length;
  }
  report.meanMs = total / count;
  return report;
}
