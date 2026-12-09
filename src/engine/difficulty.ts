// The second solver: slower, weaker on purpose, and the one that explains.
//
// solver.ts says whether a case has one answer. It cannot say how hard that
// answer is to find, because it never reasons the way a person does. This file
// does: it keeps a notebook of who could have been where, applies the kinds of
// step a player would, and remembers which step each conclusion rested on.
//
// The steps come in three strengths, and a case is rated by the weakest set
// that cracks it:
//
//   1. One statement contradicted by one piece of hard evidence, read off
//      directly. No walking through the house, no trusting anyone.
//   2. Chains: the doors rule carried from hour to hour, people cleared because
//      they could not have been at the scene, and the statements of people who
//      have been cleared.
//   3. Suppositions: assume someone is innocent, or guilty, and follow it until
//      it breaks.
//
// The third set is as strong as the exact solver — it has to be, because the
// two are written independently and the generator throws a case away if they
// disagree. The steps that led to the answer are returned in order, and that
// list is the solution the player is shown.

import {
  isStatement,
  type Answer,
  type Clue,
  type Secret,
  type Statement,
  type Tier,
  type World,
} from './model';

export type Deduction =
  | { kind: 'clue'; clue: number }
  | { kind: 'move'; suspect: number; from: number; to: number; source: number; left: number; doors: number }
  | { kind: 'trust'; clue: number }
  | { kind: 'alibi'; suspect: number }
  | { kind: 'allTrue'; suspect: number }
  | { kind: 'lie'; clue: number; who: number; where: number; slot: number }
  | { kind: 'clash'; clue: number; who: number; where: number; slot: number }
  | { kind: 'last'; suspect: number }
  | { kind: 'others'; killer: number }
  | { kind: 'suppose'; suspect: number; as: 'innocent' | 'killer'; room: number; slot: number }
  | { kind: 'therefore'; suspect: number; as: 'innocent' | 'killer' }
  | { kind: 'nowhere'; suspect: number; slot: number }
  | { kind: 'noScene'; suspect: number }
  | { kind: 'noOne' }
  | { kind: 'noLie'; suspect: number }
  | { kind: 'room'; room: number; killer: number }
  | { kind: 'notRoom'; room: number; killer: number }
  | { kind: 'weapon'; weapon: number }
  /** Only this person could have been there, so they did the secret. */
  | { kind: 'thief'; clue: number; suspect: number }
  /** Nobody could have done the secret, or only the killer could. */
  | { kind: 'noThief'; clue: number };

export interface Rating {
  tier: Tier;
  answer: Answer;
  /** The deductions that led to the answer, in the order they were made. */
  steps: Deduction[];
}

interface Step {
  body: Deduction;
  deps: number[];
}

/** One notebook. `-1` everywhere means "not ruled out" or "not known". */
interface Notebook {
  /** ex[s][t][r]: the step that ruled room r out for suspect s at slot t. */
  ex: number[][][];
  /** The step that proved (or supposed) each suspect innocent. */
  cleared: number[];
  roomEx: number[];
  slotEx: number[];
  weaponEx: number[];
  killer: number;
  killerStep: number;
  /** Statements already written into the notebook as true. */
  used: boolean[];
  /** The step at which this notebook contradicted itself. */
  dead: number;
  /** Per secret, in order: who did it, once known, and the step that showed it. */
  thief: number[];
  thiefStep: number[];
}

const NONE = -1;

class Reasoner {
  readonly steps: Step[] = [];
  private readonly clueStep: number[];
  private readonly barred: number[];
  private readonly barredBy: number[][];
  private readonly statements: { index: number; clue: Statement }[] = [];
  private readonly secrets: { index: number; clue: Secret }[] = [];

  constructor(
    private readonly world: World,
    private readonly clues: readonly Clue[],
    /**
     * Try every supposition and keep the one with the shortest chain, rather
     * than the first that works. Slower, so it is used once, on the finished
     * case, to build the explanation the player reads.
     */
    private readonly thorough = false,
  ) {
    this.clueStep = new Array<number>(clues.length).fill(NONE);
    this.barred = new Array<number>(world.slots).fill(0);
    this.barredBy = [];
    for (let t = 0; t < world.slots; t++) this.barredBy.push([]);
    clues.forEach((clue, index) => {
      if (isStatement(clue)) this.statements.push({ index, clue });
      if (clue.kind === 'secret') this.secrets.push({ index, clue });
    });
  }

  add(body: Deduction, deps: number[]): number {
    const unique = [...new Set(deps.filter((d) => d !== NONE))].sort((a, b) => a - b);
    this.steps.push({ body, deps: unique });
    return this.steps.length - 1;
  }

  // ------------------------------------------------------------- notebooks

  /** A fresh notebook holding only what the hard evidence says outright. */
  open(): Notebook {
    const { world, clues } = this;
    const ex: number[][][] = [];
    for (let s = 0; s < world.suspects; s++) {
      const rows: number[][] = [];
      for (let t = 0; t < world.slots; t++) rows.push(new Array<number>(world.rooms).fill(NONE));
      ex.push(rows);
    }
    const book: Notebook = {
      ex,
      cleared: new Array<number>(world.suspects).fill(NONE),
      roomEx: new Array<number>(world.rooms).fill(NONE),
      slotEx: new Array<number>(world.slots).fill(NONE),
      weaponEx: new Array<number>(world.weapons).fill(NONE),
      killer: NONE,
      killerStep: NONE,
      used: new Array<boolean>(clues.length).fill(false),
      dead: NONE,
      thief: this.secrets.map(() => NONE),
      thiefStep: this.secrets.map(() => NONE),
    };
    clues.forEach((clue, index) => {
      if (isStatement(clue)) return;
      const id = this.add({ kind: 'clue', clue: index }, []);
      this.clueStep[index] = id;
      switch (clue.kind) {
        case 'cctv':
          this.only(book, clue.suspect, clue.slot, clue.room, id);
          break;
        case 'keycard':
          this.only(book, clue.suspect, clue.slot, clue.room, id);
          if (clue.slot > 0) this.rule(book, clue.suspect, clue.slot - 1, clue.room, id);
          break;
        case 'noEntry':
          for (let t = Math.max(1, clue.from); t <= clue.to; t++) {
            this.barred[t]! |= 1 << clue.room;
            this.barredBy[t]!.push(index);
          }
          break;
        case 'deathWindow':
          for (let t = 0; t < world.slots; t++) {
            if ((t < clue.from || t > clue.to) && book.slotEx[t] === NONE) book.slotEx[t] = id;
          }
          break;
        case 'scene':
          for (let r = 0; r < world.rooms; r++) {
            if (r !== clue.room && book.roomEx[r] === NONE) book.roomEx[r] = id;
          }
          break;
        case 'wound':
          for (let w = 0; w < world.weapons; w++) {
            if (world.weaponClass[w] !== clue.weaponClass && book.weaponEx[w] === NONE) {
              book.weaponEx[w] = id;
            }
          }
          break;
        case 'trace':
          if (book.weaponEx[clue.weapon] === NONE) book.weaponEx[clue.weapon] = id;
          break;
      }
    });
    return book;
  }

  copy(book: Notebook): Notebook {
    return {
      ex: book.ex.map((rows) => rows.map((row) => row.slice())),
      cleared: book.cleared.slice(),
      roomEx: book.roomEx.slice(),
      slotEx: book.slotEx.slice(),
      weaponEx: book.weaponEx.slice(),
      killer: book.killer,
      killerStep: book.killerStep,
      used: book.used.slice(),
      dead: book.dead,
      thief: book.thief.slice(),
      thiefStep: book.thiefStep.slice(),
    };
  }

  private dom(book: Notebook, s: number, t: number): number {
    const row = book.ex[s]![t]!;
    let mask = 0;
    for (let r = 0; r < this.world.rooms; r++) if (row[r] === NONE) mask |= 1 << r;
    return mask;
  }

  /** Rule one room out. Returns whether that was news. */
  private rule(book: Notebook, s: number, t: number, room: number, step: number): boolean {
    if (book.ex[s]![t]![room] !== NONE) return false;
    book.ex[s]![t]![room] = step;
    return true;
  }

  /**
   * Rule out every room but one. With `settle`, this step also takes over as
   * the reason for rooms that were already out: "she says she was in the
   * library" is a better explanation of why she was not in the kitchen than
   * the three-step walk that happened to get there first.
   */
  private only(
    book: Notebook,
    s: number,
    t: number,
    room: number,
    step: number,
    settle = false,
  ): boolean {
    let changed = false;
    for (let r = 0; r < this.world.rooms; r++) {
      if (r === room) continue;
      if (this.rule(book, s, t, r, step)) changed = true;
      else if (settle) book.ex[s]![t]![r] = step;
    }
    return changed;
  }

  /** The steps that between them leave `room` as the only place s could be. */
  private whyOnly(book: Notebook, s: number, t: number, room: number): number[] {
    const out: number[] = [];
    for (let r = 0; r < this.world.rooms; r++) if (r !== room) out.push(book.ex[s]![t]![r]!);
    return out;
  }

  private isOnly(book: Notebook, s: number, t: number, room: number): boolean {
    return this.dom(book, s, t) === 1 << room;
  }

  // ------------------------------------------------------------ statements

  /** What makes this statement impossible, if anything does. */
  private refutation(
    book: Notebook,
    clue: Statement,
  ): { who: number; deps: number[] } | null {
    const { speaker, room, slot } = clue;
    if (book.ex[speaker]![slot]![room] !== NONE) {
      return { who: speaker, deps: [book.ex[speaker]![slot]![room]!] };
    }
    if (clue.kind === 'sawOther' && book.ex[clue.other]![slot]![room] !== NONE) {
      return { who: clue.other, deps: [book.ex[clue.other]![slot]![room]!] };
    }
    if (clue.kind === 'sawNobody') {
      for (let s = 0; s < this.world.suspects; s++) {
        if (s !== speaker && this.isOnly(book, s, slot, room)) {
          return { who: s, deps: this.whyOnly(book, s, slot, room) };
        }
      }
    }
    return null;
  }

  /** Is this statement certainly true, given the notebook? */
  private entailed(book: Notebook, clue: Statement): boolean {
    const { speaker, room, slot } = clue;
    if (!this.isOnly(book, speaker, slot, room)) return false;
    if (clue.kind === 'sawOther') return this.isOnly(book, clue.other, slot, room);
    if (clue.kind === 'sawNobody') {
      for (let s = 0; s < this.world.suspects; s++) {
        if (s !== speaker && book.ex[s]![slot]![room] === NONE) return false;
      }
    }
    return true;
  }

  private entailedBy(book: Notebook, clue: Statement): number[] {
    const { speaker, room, slot } = clue;
    const deps = this.whyOnly(book, speaker, slot, room);
    if (clue.kind === 'sawOther') deps.push(...this.whyOnly(book, clue.other, slot, room));
    if (clue.kind === 'sawNobody') {
      for (let s = 0; s < this.world.suspects; s++) {
        if (s !== speaker) deps.push(book.ex[s]![slot]![room]!);
      }
    }
    return deps;
  }

  private write(book: Notebook, clue: Statement, step: number): boolean {
    // Only take over as the reason if the place is still possible; if it is
    // not, the older reasons are what the coming contradiction rests on.
    const fits = (s: number) => book.ex[s]![clue.slot]![clue.room] === NONE;
    let changed = this.only(book, clue.speaker, clue.slot, clue.room, step, fits(clue.speaker));
    if (clue.kind === 'sawOther') {
      if (this.only(book, clue.other, clue.slot, clue.room, step, fits(clue.other))) changed = true;
    }
    if (clue.kind === 'sawNobody') {
      for (let s = 0; s < this.world.suspects; s++) {
        if (s !== clue.speaker && this.rule(book, s, clue.slot, clue.room, step)) changed = true;
      }
    }
    return changed;
  }

  // ------------------------------------------------------------ the murder

  /** Could `suspect` have been the one in `room` at `slot`? */
  private momentOpen(book: Notebook, suspect: number, room: number, slot: number): boolean {
    if (book.roomEx[room] !== NONE || book.slotEx[slot] !== NONE) return false;
    if (book.ex[suspect]![slot]![room] !== NONE) return false;
    for (let s = 0; s < this.world.suspects; s++) {
      // Someone else certainly there would have to be the killer instead.
      if (s !== suspect && this.isOnly(book, s, slot, room)) return false;
    }
    return true;
  }

  private whyMomentShut(book: Notebook, suspect: number, room: number, slot: number): number[] {
    if (book.roomEx[room] !== NONE) return [book.roomEx[room]!];
    if (book.slotEx[slot] !== NONE) return [book.slotEx[slot]!];
    if (book.ex[suspect]![slot]![room] !== NONE) return [book.ex[suspect]![slot]![room]!];
    for (let s = 0; s < this.world.suspects; s++) {
      if (s !== suspect && this.isOnly(book, s, slot, room)) return this.whyOnly(book, s, slot, room);
    }
    return [];
  }

  private moments(book: Notebook, suspect: number): { room: number; slot: number }[] {
    const out: { room: number; slot: number }[] = [];
    for (let slot = 0; slot < this.world.slots; slot++) {
      for (let room = 0; room < this.world.rooms; room++) {
        if (this.momentOpen(book, suspect, room, slot)) out.push({ room, slot });
      }
    }
    return out;
  }

  private whyNoMoment(book: Notebook, suspect: number): number[] {
    const deps: number[] = [];
    for (let slot = 0; slot < this.world.slots; slot++) {
      for (let room = 0; room < this.world.rooms; room++) {
        deps.push(...this.whyMomentShut(book, suspect, room, slot));
      }
    }
    return deps;
  }

  private nameKiller(book: Notebook, killer: number, step: number): void {
    book.killer = killer;
    book.killerStep = step;
    let others = NONE;
    for (let s = 0; s < this.world.suspects; s++) {
      if (s === killer || book.cleared[s] !== NONE) continue;
      if (others === NONE) others = this.add({ kind: 'others', killer }, [step]);
      book.cleared[s] = others;
    }
  }

  // ----------------------------------------------------------- propagation

  /** Look for a lie among the statements. Returns whether anything changed. */
  private checkStatements(book: Notebook): boolean {
    let changed = false;
    for (const { index, clue } of this.statements) {
      const speaker = clue.speaker;
      if (speaker === book.killer) continue;
      const found = this.refutation(book, clue);
      if (found === null) continue;
      // Whoever did a secret may lie about its hour. Until it is clear who
      // that was, a false word about that hour proves nothing.
      if (this.excusable(book, clue)) continue;
      if (book.cleared[speaker] !== NONE) {
        // Someone we are treating as honest has said something impossible.
        book.dead = this.add(
          { kind: 'clash', clue: index, who: found.who, where: clue.room, slot: clue.slot },
          [...found.deps, book.cleared[speaker]!],
        );
        return true;
      }
      if (book.killer === NONE) {
        const step = this.add(
          { kind: 'lie', clue: index, who: found.who, where: clue.room, slot: clue.slot },
          found.deps,
        );
        this.nameKiller(book, speaker, step);
        changed = true;
      }
    }
    return changed;
  }

  /** The doors rule, one hour forward or back, including shut doors. */
  private walk(book: Notebook): boolean {
    const { world } = this;
    let changed = false;
    for (let s = 0; s < world.suspects; s++) {
      for (let t = 0; t + 1 < world.slots; t++) {
        const shut = this.barred[t + 1]!;
        // Forward: where could s be at t+1, given where s could be at t?
        const before = this.dom(book, s, t);
        const after = this.dom(book, s, t + 1);
        // An empty hour is already a contradiction; propagate() reports it.
        if (before === 0 || after === 0) return changed;
        let reach = 0;
        for (let r = 0; r < world.rooms; r++) {
          if (before & (1 << r)) reach |= (1 << r) | (world.adjacent[r]! & ~shut);
        }
        const lost = after & ~reach;
        if (lost !== 0) {
          const deps: number[] = [];
          let doors = 0;
          for (let r = 0; r < world.rooms; r++) {
            if ((lost & (1 << r)) === 0) continue;
            // r is unreachable because every room that leads to it is out.
            deps.push(book.ex[s]![t]![r]!);
            for (let q = 0; q < world.rooms; q++) {
              if ((world.adjacent[q]! & (1 << r)) === 0) continue;
              if (shut & (1 << r)) {
                if (before & (1 << q)) doors |= 1 << r;
              } else {
                deps.push(book.ex[s]![t]![q]!);
              }
            }
          }
          if (doors !== 0) deps.push(...this.doorSteps(t + 1, doors));
          const step = this.add(
            { kind: 'move', suspect: s, from: t, to: t + 1, source: before, left: after & reach, doors },
            deps,
          );
          for (let r = 0; r < world.rooms; r++) {
            if (lost & (1 << r)) this.rule(book, s, t + 1, r, step);
          }
          changed = true;
        }
        // Backward: where must s have been at t, to be where s is at t+1?
        const now = this.dom(book, s, t + 1);
        const earlier = this.dom(book, s, t);
        if (now === 0) return true;
        let lostBack = 0;
        let doorsBack = 0;
        const depsBack: number[] = [];
        for (let r = 0; r < world.rooms; r++) {
          if ((earlier & (1 << r)) === 0) continue;
          const onward = (1 << r) | (world.adjacent[r]! & ~shut);
          if ((onward & now) !== 0) continue;
          lostBack |= 1 << r;
          depsBack.push(book.ex[s]![t + 1]![r]!);
          for (let q = 0; q < world.rooms; q++) {
            if ((world.adjacent[r]! & (1 << q)) === 0) continue;
            if (shut & (1 << q)) {
              if (now & (1 << q)) doorsBack |= 1 << q;
            } else {
              depsBack.push(book.ex[s]![t + 1]![q]!);
            }
          }
        }
        if (lostBack !== 0) {
          if (doorsBack !== 0) depsBack.push(...this.doorSteps(t + 1, doorsBack));
          const step = this.add(
            {
              kind: 'move',
              suspect: s,
              from: t + 1,
              to: t,
              source: now,
              left: earlier & ~lostBack,
              doors: doorsBack,
            },
            depsBack,
          );
          for (let r = 0; r < world.rooms; r++) {
            if (lostBack & (1 << r)) this.rule(book, s, t, r, step);
          }
          changed = true;
        }
      }
    }
    return changed;
  }

  private doorSteps(slot: number, rooms: number): number[] {
    const out: number[] = [];
    for (const index of this.barredBy[slot]!) {
      const clue = this.clues[index]!;
      if (clue.kind === 'noEntry' && rooms & (1 << clue.room)) out.push(this.clueStep[index]!);
    }
    return out;
  }

  /** Has some suspect been left with nowhere to be? Then this notebook is impossible. */
  private contradiction(book: Notebook): boolean {
    for (let s = 0; s < this.world.suspects; s++) {
      for (let t = 0; t < this.world.slots; t++) {
        if (this.dom(book, s, t) === 0) {
          book.dead = this.add({ kind: 'nowhere', suspect: s, slot: t }, book.ex[s]![t]!.slice());
          return true;
        }
      }
    }
    return false;
  }

  /** Statements by people already cleared are true; write them in. */
  private trustCleared(book: Notebook): boolean {
    let changed = false;
    for (const { index, clue } of this.statements) {
      const why = book.cleared[clue.speaker]!;
      if (why === NONE || book.used[index]) continue;
      // Not yet: they may be the one with a secret at this hour.
      if (this.excusable(book, clue)) continue;
      book.used[index] = true;
      const step = this.add({ kind: 'trust', clue: index }, [why]);
      if (this.write(book, clue, step)) changed = true;
    }
    return changed;
  }

  /**
   * Could this statement be an innocent person's lie about a secret? Only if
   * it is about a secret's hour and its speaker is, or may yet turn out to
   * be, the one who did it.
   */
  private excusable(book: Notebook, clue: Statement): boolean {
    return this.secrets.some(({ clue: secret }, i) => {
      if (secret.slot !== clue.slot) return false;
      if (book.thief[i] !== NONE) return book.thief[i] === clue.speaker;
      return (
        clue.speaker !== book.killer && book.ex[clue.speaker]![secret.slot]![secret.room] === NONE
      );
    });
  }

  /**
   * Work out who did each secret. It was one person, alone, and not the
   * killer: so if only one person could have been in that room at that hour,
   * it was them, and nobody else was there.
   */
  private findThieves(book: Notebook): boolean {
    const { world } = this;
    let changed = false;
    this.secrets.forEach(({ index, clue: secret }, i) => {
      if (book.dead !== NONE || book.thief[i] !== NONE) return;
      const { room, slot } = secret;
      let who = NONE;
      let deps: number[] = [];
      for (let s = 0; s < world.suspects; s++) {
        if (this.isOnly(book, s, slot, room)) {
          who = s;
          deps = this.whyOnly(book, s, slot, room);
          break;
        }
      }
      if (who === NONE) {
        const could: number[] = [];
        for (let s = 0; s < world.suspects; s++) {
          if (s !== book.killer && book.ex[s]![slot]![room] === NONE) could.push(s);
        }
        if (could.length > 1) return;
        for (let s = 0; s < world.suspects; s++) {
          if (could.includes(s)) continue;
          deps.push(s === book.killer ? book.killerStep : book.ex[s]![slot]![room]!);
        }
        if (could.length === 0) {
          book.dead = this.add({ kind: 'noThief', clue: index }, [...deps, this.clueStep[index]!]);
          return;
        }
        who = could[0]!;
      }
      if (who === book.killer) {
        book.dead = this.add({ kind: 'noThief', clue: index }, [...deps, book.killerStep, this.clueStep[index]!]);
        return;
      }
      const step = this.add({ kind: 'thief', clue: index, suspect: who }, [...deps, this.clueStep[index]!]);
      book.thief[i] = who;
      book.thiefStep[i] = step;
      this.only(book, who, slot, room, step);
      for (let s = 0; s < world.suspects; s++) if (s !== who) this.rule(book, s, slot, room, step);
      // The thief is innocent of the murder.
      if (book.cleared[who] === NONE && book.killer === NONE) book.cleared[who] = step;
      changed = true;
    });
    return changed;
  }

  /** Clear whoever can be cleared, or check the named killer still fits. */
  private clearSuspects(book: Notebook): boolean {
    const { world } = this;
    let changed = false;
    if (book.killer === NONE) {
      for (let s = 0; s < world.suspects; s++) {
        if (book.cleared[s] !== NONE) continue;
        if (this.moments(book, s).length === 0) {
          book.cleared[s] = this.add({ kind: 'alibi', suspect: s }, this.whyNoMoment(book, s));
          changed = true;
          continue;
        }
        const said = this.statements.filter((st) => st.clue.speaker === s);
        if (said.every((st) => this.entailed(book, st.clue))) {
          const deps = said.flatMap((st) => this.entailedBy(book, st.clue));
          book.cleared[s] = this.add({ kind: 'allTrue', suspect: s }, deps);
          changed = true;
        }
      }
      const open: number[] = [];
      for (let s = 0; s < world.suspects; s++) if (book.cleared[s] === NONE) open.push(s);
      if (open.length === 1) {
        const step = this.add({ kind: 'last', suspect: open[0]! }, book.cleared.slice());
        this.nameKiller(book, open[0]!, step);
        return true;
      }
      if (open.length === 0) {
        book.dead = this.add({ kind: 'noOne' }, book.cleared.slice());
        return true;
      }
      return changed;
    }
    const killer = book.killer;
    if (this.moments(book, killer).length === 0) {
      book.dead = this.add({ kind: 'noScene', suspect: killer }, [
        ...this.whyNoMoment(book, killer),
        book.killerStep,
      ]);
      return true;
    }
    const said = this.statements.filter((st) => st.clue.speaker === killer);
    if (said.every((st) => this.entailed(book, st.clue))) {
      const deps = said.flatMap((st) => this.entailedBy(book, st.clue));
      book.dead = this.add({ kind: 'noLie', suspect: killer }, [...deps, book.killerStep]);
      return true;
    }
    return false;
  }

  /**
   * Run the chain rules until nothing moves or the notebook breaks.
   *
   * The rules are tried cheapest first, and after any of them learns
   * something the search starts again from the top. This follows Bogaerts,
   * Gamba and Guns (Artificial Intelligence, 2021): of all the steps available,
   * take the one that needs the least, so each fact is recorded with its
   * simplest reason. Here "least" is approximated by the kind of rule: the
   * doors are a rule of the house and cost nothing to state; catching a lie
   * uses one statement against what is known; trusting a cleared suspect
   * needs that clearing first; clearing someone weighs everything they said.
   */
  propagate(book: Notebook): void {
    while (book.dead === NONE) {
      if (this.walk(book)) {
        if (this.contradiction(book)) return;
        continue;
      }
      if (this.contradiction(book)) return;
      if (this.findThieves(book)) {
        if (book.dead !== NONE || this.contradiction(book)) return;
        continue;
      }
      if (this.checkStatements(book)) continue;
      if (book.dead !== NONE) return;
      if (this.trustCleared(book)) continue;
      if (this.clearSuspects(book)) continue;
      return;
    }
  }

  // -------------------------------------------------------------- answers

  weapon(book: Notebook): { weapon: number; step: number } | null {
    const open: number[] = [];
    for (let w = 0; w < this.world.weapons; w++) if (book.weaponEx[w] === NONE) open.push(w);
    if (open.length !== 1) return null;
    return {
      weapon: open[0]!,
      step: this.add({ kind: 'weapon', weapon: open[0]! }, book.weaponEx.slice()),
    };
  }

  /** The rooms the murder could still have been in, for a known killer. */
  roomsFor(book: Notebook): number[] {
    const rooms = new Set<number>();
    for (const moment of this.moments(book, book.killer)) rooms.add(moment.room);
    return [...rooms].sort((a, b) => a - b);
  }

  room(book: Notebook): { room: number; step: number } | null {
    if (book.killer === NONE) return null;
    const rooms = this.roomsFor(book);
    if (rooms.length !== 1) return null;
    const room = rooms[0]!;
    const deps: number[] = [book.killerStep];
    for (let slot = 0; slot < this.world.slots; slot++) {
      for (let r = 0; r < this.world.rooms; r++) {
        if (r !== room) deps.push(...this.whyMomentShut(book, book.killer, r, slot));
      }
    }
    return { room, step: this.add({ kind: 'room', room, killer: book.killer }, deps) };
  }

  // --------------------------------------------------------- suppositions

  /** Suppose `suspect` is innocent. Returns the contradiction, if one follows. */
  supposeInnocent(book: Notebook, suspect: number): number[] | null {
    const trial = this.copy(book);
    const start = this.add({ kind: 'suppose', suspect, as: 'innocent', room: NONE, slot: NONE }, []);
    trial.cleared[suspect] = start;
    this.propagate(trial);
    return trial.dead === NONE ? null : [start, trial.dead];
  }

  /** Suppose `suspect` did it, in this room at this time. */
  supposeGuilty(book: Notebook, suspect: number, room: number, slot: number): number[] | null {
    const trial = this.copy(book);
    const start = this.add({ kind: 'suppose', suspect, as: 'killer', room, slot }, []);
    trial.killer = suspect;
    trial.killerStep = start;
    for (let s = 0; s < this.world.suspects; s++) {
      if (s === suspect) {
        this.only(trial, s, slot, room, start);
      } else {
        if (trial.cleared[s] === NONE) trial.cleared[s] = start;
        this.rule(trial, s, slot, room, start);
      }
    }
    for (let r = 0; r < this.world.rooms; r++) {
      if (r !== room && trial.roomEx[r] === NONE) trial.roomEx[r] = start;
    }
    for (let t = 0; t < this.world.slots; t++) {
      if (t !== slot && trial.slotEx[t] === NONE) trial.slotEx[t] = start;
    }
    this.propagate(trial);
    return trial.dead === NONE ? null : [start, trial.dead];
  }

  /** How many steps a conclusion rests on, all the way back to the clues. */
  private weight(ids: readonly number[]): number {
    const all = new Set<number>();
    for (const id of ids) for (const step of this.support(id)) all.add(step);
    return all.size;
  }

  /**
   * Follow suppositions until the case is closed or none of them helps.
   *
   * Normally the first supposition that breaks is taken. In thorough mode
   * every one is tried and the one resting on the fewest steps is kept, which
   * is the paper's cost-minimal choice applied to the hardest kind of step.
   */
  hypothesise(book: Notebook): void {
    const { world } = this;
    for (;;) {
      if (book.dead !== NONE) return;
      let progress = false;

      if (book.killer === NONE) {
        type Option = { cost: number; apply: () => void };
        const options: Option[] = [];
        for (let s = 0; s < world.suspects; s++) {
          if (book.cleared[s] !== NONE) continue;
          const broke = this.supposeInnocent(book, s);
          if (broke === null) continue;
          options.push({
            cost: this.thorough ? this.weight(broke) : 0,
            apply: () => {
              const step = this.add({ kind: 'therefore', suspect: s, as: 'killer' }, broke);
              this.nameKiller(book, s, step);
            },
          });
          if (!this.thorough) break;
        }
        if (this.thorough || options.length === 0) {
          for (let s = 0; s < world.suspects; s++) {
            if (book.cleared[s] !== NONE) continue;
            const deps: number[] = [];
            let escaped = false;
            for (const moment of this.moments(book, s)) {
              const broke = this.supposeGuilty(book, s, moment.room, moment.slot);
              if (broke === null) {
                escaped = true;
                break;
              }
              deps.push(...broke);
            }
            if (escaped) continue;
            deps.push(...this.whyNoMoment(book, s));
            options.push({
              cost: this.thorough ? this.weight(deps) : 0,
              apply: () => {
                book.cleared[s] = this.add({ kind: 'therefore', suspect: s, as: 'innocent' }, deps);
              },
            });
            if (!this.thorough) break;
          }
        }
        if (options.length > 0) {
          // Ties keep their order, so naming the killer beats clearing someone.
          options.reduce((best, option) => (option.cost < best.cost ? option : best)).apply();
          progress = true;
        }
      } else if (this.roomsFor(book).length > 1) {
        // The killer is known but the room is not: try each room in turn.
        for (const room of this.roomsFor(book)) {
          const deps: number[] = [book.killerStep];
          let escaped = false;
          for (const moment of this.moments(book, book.killer)) {
            if (moment.room !== room) continue;
            const broke = this.supposeGuilty(book, book.killer, room, moment.slot);
            if (broke === null) {
              escaped = true;
              break;
            }
            deps.push(...broke);
          }
          if (escaped) continue;
          book.roomEx[room] = this.add({ kind: 'notRoom', room, killer: book.killer }, deps);
          progress = true;
        }
      }

      if (!progress) return;
      this.propagate(book);
    }
  }

  private support(target: number): Set<number> {
    const keep = new Set<number>();
    const stack = target === NONE ? [] : [target];
    while (stack.length > 0) {
      const id = stack.pop()!;
      if (keep.has(id)) continue;
      keep.add(id);
      stack.push(...this.steps[id]!.deps);
    }
    return keep;
  }

  /**
   * The steps the answer rests on, arranged the way a person would tell it:
   * where and when first, then who, then the room if it had to be worked out,
   * then the weapon. Within each part, in the order they were made.
   */
  private story(killer: number, room: number, weapon: number): Deduction[] {
    const who = this.support(killer);
    const where = this.support(room);
    const what = this.support(weapon);
    const opening = (id: number): boolean => {
      const body = this.steps[id]!.body;
      if (body.kind !== 'clue') return false;
      const clue = this.clues[body.clue]!;
      return clue.kind === 'scene' || clue.kind === 'deathWindow';
    };
    const seen = new Set<number>();
    const out: number[] = [];
    const take = (ids: Iterable<number>, wanted: (id: number) => boolean) => {
      for (const id of [...ids].sort((a, b) => a - b)) {
        if (seen.has(id) || !wanted(id)) continue;
        seen.add(id);
        out.push(id);
      }
    };
    take([...who, ...where], opening);
    take(who, () => true);
    take(where, () => true);
    take(what, () => true);
    return out.map((id) => this.steps[id]!.body);
  }

  closed(book: Notebook): Rating | null {
    if (book.dead !== NONE || book.killer === NONE) return null;
    const room = this.room(book);
    const weapon = this.weapon(book);
    if (room === null || weapon === null) return null;
    return {
      tier: 1,
      answer: { killer: book.killer, room: room.room, weapon: weapon.weapon },
      steps: this.story(book.killerStep, room.step, weapon.step),
    };
  }

  /** Tier 1: hard evidence read directly against each statement. No chains. */
  direct(book: Notebook): void {
    for (const { index, clue } of this.statements) {
      const found = this.refutation(book, clue);
      if (found === null) continue;
      const step = this.add(
        { kind: 'lie', clue: index, who: found.who, where: clue.room, slot: clue.slot },
        found.deps,
      );
      book.killer = clue.speaker;
      book.killerStep = step;
      return;
    }
  }
}

/**
 * Rate a case by the weakest kind of reasoning that solves it, and return that
 * reasoning. Null means no amount of it closed the case. Without secrets, for a
 * case the exact solver calls unique, that would be a bug in one of the two.
 * With a secret it can happen honestly: the reasoner supposes who is innocent
 * or guilty, never who the thief is, so a case that only opens once the thief
 * is guessed is beyond it. The generator throws such a case away.
 */
export function rate(
  world: World,
  clues: readonly Clue[],
  options: { thorough?: boolean } = {},
): Rating | null {
  // Tier 1. The room must come straight from the scene, not be worked out.
  const first = new Reasoner(world, clues);
  const direct = first.open();
  first.direct(direct);
  if (direct.killer !== NONE && direct.roomEx.filter((step) => step === NONE).length === 1) {
    const rating = first.closed(direct);
    if (rating !== null) return { ...rating, tier: 1 };
  }

  const second = new Reasoner(world, clues, options.thorough ?? false);
  const book = second.open();
  second.propagate(book);
  const chained = second.closed(book);
  if (chained !== null) return { ...chained, tier: 2 };

  second.hypothesise(book);
  const supposed = second.closed(book);
  if (supposed !== null) return { ...supposed, tier: 3 };
  return null;
}
