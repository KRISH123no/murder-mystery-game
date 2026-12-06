// The story repeats from day to day: the same names, jobs, motives and
// sentence patterns come round again. Check that none of them keeps landing
// on the killer. Habits of the clues themselves (who is on camera, who says
// they were alone) are in src/engine/shortcuts.ts and its test.
//   npm run leaks [-- days]

import { addDays, dailyCase } from '../src/engine/daily';
import type { Case } from '../src/engine/generator';
import { DIFFICULTIES } from '../src/engine/model';

const DAYS = Number(process.argv[2] ?? 365);
const cases: Case[] = [];
for (const d of DIFFICULTIES) {
  let date = '2026-01-01';
  for (let i = 0; i < DAYS; i++, date = addDays(date, 1)) cases.push(dailyCase(date, d));
}

type Feature = (c: Case, s: number) => string | number;

// Categorical details: does any one value turn up on the killer too often?
const CATEGORIES: Record<string, Feature> = {
  name: (c, s) => c.setting.suspects[s]!.name,
  job: (c, s) => c.setting.suspects[s]!.role,
  motive: (c, s) => c.setting.suspects[s]!.motive,
  'motive strength': (c, s) => c.setting.suspects[s]!.strength,
  pronoun: (c, s) => c.setting.suspects[s]!.pronoun,
  'place in the suspect list': (_, s) => s,
};

const pct = (v: number) => `${Math.round(100 * v)}%`;
const flagged: string[] = [];

for (const [label, f] of Object.entries(CATEGORIES)) {
  const seen = new Map<string, { n: number; kills: number; expect: number }>();
  for (const c of cases) {
    const N = c.setting.suspects.length;
    for (let s = 0; s < N; s++) {
      const key = String(f(c, s));
      const e = seen.get(key) ?? { n: 0, kills: 0, expect: 0 };
      e.n++;
      e.expect += 1 / N;
      if (s === c.truth.killer) e.kills++;
      seen.set(key, e);
    }
  }
  let worst = { key: '', z: 0, rate: 0, blind: 0, n: 0 };
  for (const [key, e] of seen) {
    if (e.n < 30) continue;
    const p = e.expect / e.n;
    const z = (e.kills - e.expect) / Math.sqrt(e.n * p * (1 - p));
    if (Math.abs(z) > Math.abs(worst.z)) worst = { key, z, rate: e.kills / e.n, blind: p, n: e.n };
  }
  const line = `${label.padEnd(30)} worst value "${worst.key}": killer ${pct(worst.rate)} of ${worst.n} times, blind ${pct(worst.blind)}  (z ${worst.z.toFixed(1)}, ${seen.size} values)`;
  console.log(line);
  if (Math.abs(worst.z) > 4) flagged.push(line);
}


// Wording: does any sentence pattern come from the killer more than its share?
{
  const templ = new Map<string, { n: number; killer: number }>();
  let all = 0, byKiller = 0;
  for (const c of cases) {
    const rooms = c.setting.rooms.map((r) => r.name);
    const names = c.setting.suspects.map((x) => x.name);
    for (const st of c.files.statements as any[]) {
      for (const sentence of String(st.text).split(/(?<=[.?!])\s+/)) {
        let t = sentence.replace(/\d+(:\d+)?\s?(am|pm)|midnight/gi, 'TIME');
        for (const r of rooms) t = t.split(r).join('ROOM');
        for (const n of names) t = t.split(n).join('NAME');
        const e = templ.get(t) ?? { n: 0, killer: 0 };
        e.n++; all++;
        if (st.suspect === c.truth.killer) { e.killer++; byKiller++; }
        templ.set(t, e);
      }
    }
  }
  const p = byKiller / all;
  const rows = [...templ].filter(([, e]) => e.n >= 30).map(([t, e]) => ({ t, ...e, z: (e.killer - e.n * p) / Math.sqrt(e.n * p * (1 - p)) }));
  rows.sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
  console.log(`\nwording: ${templ.size} sentence patterns; killer says ${pct(p)} of all sentences`);
  for (const r of rows.slice(0, 5)) {
    const line = `  "${r.t}"  killer ${pct(r.killer / r.n)} of ${r.n}  (z ${r.z.toFixed(1)})`;
    console.log(line);
    if (Math.abs(r.z) > 4) flagged.push(line);
  }
}

console.log(`\n${cases.length} cases. ${flagged.length ? 'LEAKS:\n' + flagged.join('\n') : 'Nothing beats a blind guess by a wide margin.'}`);
