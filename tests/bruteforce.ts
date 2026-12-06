// The slow solver. It builds every night that could possibly have happened in
// a small house and asks, of each one, whether the clues allow it — using
// nothing but the meaning of each clue. It shares no code with solver.ts
// beyond that definition, which is what makes agreeing with it worth something.

import {
  excused,
  holds,
  isStatement,
  type Answer,
  type Clue,
  type Truth,
  type World,
} from '../src/engine/model';

function walks(world: World): number[][] {
  let paths: number[][] = [];
  for (let r = 0; r < world.rooms; r++) paths.push([r]);
  for (let t = 1; t < world.slots; t++) {
    const next: number[][] = [];
    for (const path of paths) {
      const from = path[path.length - 1]!;
      for (let r = 0; r < world.rooms; r++) {
        if (r === from || world.adjacent[from]! & (1 << r)) next.push([...path, r]);
      }
    }
    paths = next;
  }
  return paths;
}

export function bruteForce(world: World, clues: readonly Clue[]): Answer[] {
  const paths = walks(world);
  const evidence = clues.filter((clue) => !isStatement(clue));
  const statements = clues.filter(isStatement);
  const found = new Set<string>();

  const loc: number[][] = [];
  const visit = (suspect: number): void => {
    if (suspect < world.suspects) {
      for (const path of paths) {
        loc[suspect] = path;
        visit(suspect + 1);
      }
      return;
    }
    for (let killer = 0; killer < world.suspects; killer++) {
      for (let murderSlot = 0; murderSlot < world.slots; murderSlot++) {
        const murderRoom = loc[killer]![murderSlot]!;
        let alone = true;
        for (let s = 0; s < world.suspects; s++) {
          if (s !== killer && loc[s]![murderSlot] === murderRoom) alone = false;
        }
        if (!alone) continue;
        for (let weapon = 0; weapon < world.weapons; weapon++) {
          const truth: Truth = { killer, murderRoom, murderSlot, weapon, loc };
          if (!evidence.every((clue) => holds(clue, truth, world))) continue;
          let lied = false;
          let honest = true;
          for (const clue of statements) {
            const ok = holds(clue, truth, world);
            if (clue.speaker === killer) lied = lied || !ok;
            else if (!excused(clue, clues, truth, world)) honest = honest && ok;
          }
          if (honest && lied) found.add(`${killer},${murderRoom},${weapon}`);
        }
      }
    }
  };
  visit(0);

  return [...found]
    .map((key) => {
      const [killer, room, weapon] = key.split(',').map(Number);
      return { killer: killer!, room: room!, weapon: weapon! };
    })
    .sort(byAnswer);
}

export function byAnswer(a: Answer, b: Answer): number {
  return a.killer - b.killer || a.room - b.room || a.weapon - b.weapon;
}
