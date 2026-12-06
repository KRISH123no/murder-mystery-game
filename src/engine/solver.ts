// The exact solver. Given only the clues, it returns every (killer, room,
// weapon) that some possible night is consistent with.
//
// It does not search. Fix who the killer is and when and where the murder
// happened, and every remaining constraint turns out to be about one person:
// a truthful "I saw Tara in the kitchen at ten" pins the speaker and pins Tara,
// separately. Nothing ties two people's whole evenings together. So each
// suspect is checked alone, as a walk through the house hour by hour, and the
// only place two people meet is the killer's lie — handled as a short list of
// "which single person would have to have been somewhere else".
//
// That makes it polynomial and exact at once. tests/bruteforce.test.ts checks
// the claim the slow way: enumerate every possible night and compare.

import { isStatement, type Answer, type Clue, type Secret, type Statement, type World } from './model';

/** Can one person get through the night, staying inside `allowed` each slot? */
function walkExists(
  world: World,
  allowed: readonly number[],
  barred: readonly number[],
): boolean {
  let reach = allowed[0]!;
  for (let t = 1; t < world.slots && reach !== 0; t++) {
    let next = 0;
    for (let room = 0; room < world.rooms; room++) {
      if ((reach & (1 << room)) === 0) continue;
      // Stay, or go through a door — but not into a room nobody entered now.
      const stay = 1 << room;
      next |= (stay | (world.adjacent[room]! & ~barred[t]!)) & allowed[t]!;
    }
    reach = next;
  }
  return reach !== 0;
}

function withSlot(allowed: readonly number[], slot: number, mask: number): number[] {
  const copy = allowed.slice();
  copy[slot] = copy[slot]! & mask;
  return copy;
}

export function solve(world: World, clues: readonly Clue[]): Answer[] {
  const everywhere = (1 << world.rooms) - 1;

  // What the hard evidence says about each person, before anyone is trusted.
  const base: number[][] = [];
  for (let s = 0; s < world.suspects; s++) base.push(new Array<number>(world.slots).fill(everywhere));
  const barred = new Array<number>(world.slots).fill(0);
  let roomMask = everywhere;
  let slotMask = (1 << world.slots) - 1;
  let weaponMask = (1 << world.weapons) - 1;
  const statements: Statement[][] = [];
  for (let s = 0; s < world.suspects; s++) statements.push([]);
  const secrets: Secret[] = [];

  for (const clue of clues) {
    switch (clue.kind) {
      case 'cctv':
        base[clue.suspect]![clue.slot]! &= 1 << clue.room;
        break;
      case 'keycard':
        base[clue.suspect]![clue.slot]! &= 1 << clue.room;
        if (clue.slot > 0) base[clue.suspect]![clue.slot - 1]! &= ~(1 << clue.room);
        break;
      case 'noEntry':
        for (let t = Math.max(1, clue.from); t <= clue.to; t++) barred[t]! |= 1 << clue.room;
        break;
      case 'deathWindow': {
        let window = 0;
        for (let t = clue.from; t <= clue.to; t++) window |= 1 << t;
        slotMask &= window;
        break;
      }
      case 'scene':
        roomMask &= 1 << clue.room;
        break;
      case 'wound':
        for (let w = 0; w < world.weapons; w++) {
          if (world.weaponClass[w] !== clue.weaponClass) weaponMask &= ~(1 << w);
        }
        break;
      case 'trace':
        weaponMask &= ~(1 << clue.weapon);
        break;
      case 'secret':
        secrets.push(clue);
        break;
      default:
        statements[clue.speaker]!.push(clue);
    }
  }

  const answers: Answer[] = [];
  if (weaponMask === 0) return answers;

  for (let killer = 0; killer < world.suspects; killer++) {
    const lies = statements[killer]!;
    // The killer lies at least once, so someone who said nothing cannot be it.
    if (lies.length === 0) continue;

    // Each secret was done by one innocent person, alone. Who is not known,
    // so every way of handing the secrets out is tried. That fixes one more
    // person per secret, and excuses what they say about that hour; it still
    // ties no two people's evenings together, so the rest is as before.
    const nights: number[][][] = [];
    for (const thieves of handOut(secrets.length, world.suspects, killer)) {
      const allowed = base.map((row) => row.slice());
      secrets.forEach((secret, i) => {
        for (let s = 0; s < world.suspects; s++) {
          allowed[s]![secret.slot]! &= s === thieves[i] ? 1 << secret.room : ~(1 << secret.room);
        }
      });
      const excused = (clue: Statement) =>
        secrets.some((secret, i) => thieves[i] === clue.speaker && secret.slot === clue.slot);
      // Everyone else is telling the truth.
      for (const clue of clues) {
        if (!isStatement(clue) || clue.speaker === killer || excused(clue)) continue;
        const here = 1 << clue.room;
        allowed[clue.speaker]![clue.slot]! &= here;
        if (clue.kind === 'sawOther') allowed[clue.other]![clue.slot]! &= here;
        if (clue.kind === 'sawNobody') {
          for (let s = 0; s < world.suspects; s++) {
            if (s !== clue.speaker) allowed[s]![clue.slot]! &= ~here;
          }
        }
      }
      nights.push(allowed);
    }

    for (let room = 0; room < world.rooms; room++) {
      if ((roomMask & (1 << room)) === 0) continue;
      let possible = false;
      for (const allowed of nights) {
        for (let slot = 0; slot < world.slots && !possible; slot++) {
          if ((slotMask & (1 << slot)) === 0) continue;
          possible = nightExists(world, allowed, barred, lies, killer, room, slot);
        }
        if (possible) break;
      }
      if (!possible) continue;
      for (let w = 0; w < world.weapons; w++) {
        if (weaponMask & (1 << w)) answers.push({ killer, room, weapon: w });
      }
    }
  }
  return answers;
}

/**
 * Every way of giving `count` secrets to suspects other than the killer. One
 * person may be behind more than one. With no secrets there is exactly one
 * way: nobody.
 */
function handOut(count: number, suspects: number, killer: number): number[][] {
  if (count === 0) return [[]];
  const out: number[][] = [];
  for (const rest of handOut(count - 1, suspects, killer)) {
    for (let s = 0; s < suspects; s++) {
      if (s !== killer) out.push([...rest, s]);
    }
  }
  return out;
}

function nightExists(
  world: World,
  allowed: readonly number[][],
  barred: readonly number[],
  lies: readonly Statement[],
  killer: number,
  room: number,
  slot: number,
): boolean {
  // The killer was in the room at the time; no innocent person was.
  const night = allowed.map((row, s) =>
    withSlot(row, slot, s === killer ? 1 << room : ~(1 << room)),
  );
  for (let s = 0; s < world.suspects; s++) {
    if (!walkExists(world, night[s]!, barred)) return false;
  }

  // And at least one thing the killer said has to be able to be false. Each
  // way a statement can fail needs just one person to be somewhere else, and
  // that person's evening is independent of everyone else's.
  for (const lie of lies) {
    const here = 1 << lie.room;
    if (walkExists(world, withSlot(night[killer]!, lie.slot, ~here), barred)) return true;
    if (lie.kind === 'sawOther') {
      if (walkExists(world, withSlot(night[lie.other]!, lie.slot, ~here), barred)) return true;
    }
    if (lie.kind === 'sawNobody') {
      for (let s = 0; s < world.suspects; s++) {
        if (s === killer) continue;
        if (walkExists(world, withSlot(night[s]!, lie.slot, here), barred)) return true;
      }
    }
  }
  return false;
}
