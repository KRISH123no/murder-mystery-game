// Print one case the way a player would read it, then the answer.
//   npm run case -- 42 medium

import { generateCase } from '../src/engine/generator';
import { DIFFICULTIES, type Difficulty } from '../src/engine/model';

const seed = Number(process.argv[2] ?? 1);
const difficulty = (process.argv[3] ?? 'medium') as Difficulty;
if (!DIFFICULTIES.includes(difficulty)) throw new Error(`unknown difficulty: ${difficulty}`);

const c = generateCase(seed, difficulty);
const { files } = c;
console.log(`${files.title} — ${difficulty} (seed ${c.usedSeed}, ${c.attempts} attempt(s), tier ${c.tier})\n`);
console.log(files.story, '\n');
console.log(files.brief, '\n');
console.log('STATEMENTS');
for (const s of files.statements) console.log(`  ${s.name} (${s.about})\n    "${s.text}"`);
console.log('\nLOGS');
for (const line of files.logs) console.log(`  ${line.time.padEnd(14)} ${line.text}`);
console.log('\nFORENSICS');
for (const line of files.forensics) console.log(`  ${line}`);
console.log('\nHOUSE');
for (const [a, b] of c.setting.doors) {
  console.log(`  ${c.setting.rooms[a]!.name} — ${c.setting.rooms[b]!.name}`);
}
console.log('\nHOW IT UNRAVELS');
c.explanation.forEach((line, i) => {
  console.log(`  ${i + 1}. ${line.text}`);
  for (const step of line.working) console.log(`       · ${step}`);
});
console.log(`\n${c.depth} steps of reasoning.`);
console.log(`\n${c.clues.filter((x) => x.flavour).length} of ${c.clues.length} clues are flavour.`);
