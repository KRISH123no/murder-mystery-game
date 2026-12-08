// Turns typed clues and typed deductions into the sentences a player reads.
// Nothing in here decides anything: every fact was fixed before this file was
// called, and a different template changes the wording and never the case.

import templates from '../data/templates.json';
import type { Deduction } from './difficulty';
import type { CaseClue } from './generator';
import { isStatement, type Statement, type Truth } from './model';
import { hashString, mulberry32, pick, type Rng } from './rng';
import { hourLabel, type Setting } from './setting';

const STRENGTH = ['', 'a weak', 'a real', 'a strong'];

export interface StatementFile {
  suspect: number;
  name: string;
  /** "niece, owed money" */
  about: string;
  text: string;
}

export interface LogLine {
  time: string;
  text: string;
}

/**
 * One line of the explanation the player reads. A supposition is told as one
 * line — "Leela could not have done it" — with the steps that show it folded
 * underneath, as in the nested explanations of Bogaerts, Gamba and Guns (2021).
 */
export interface Line {
  text: string;
  working: string[];
}

export interface Files {
  title: string;
  /** Who the victim was and how the evening went. */
  story: string;
  /** How the body was found, and how many were in the house. */
  brief: string;
  statements: StatementFile[];
  logs: LogLine[];
  forensics: string[];
}

const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'];

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? `{${key}}`);
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function listOf(items: string[], joiner: string): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} ${joiner} ${items[items.length - 1]}`;
}

class Words {
  constructor(private readonly setting: Setting) {}

  name(s: number): string {
    return this.setting.suspects[s]!.name;
  }
  he(s: number): string {
    return this.setting.suspects[s]!.pronoun;
  }
  him(s: number): string {
    return this.setting.suspects[s]!.pronoun === 'he' ? 'him' : 'her';
  }
  room(r: number): string {
    return `the ${this.setting.rooms[r]!.name}`;
  }
  bare(r: number): string {
    return this.setting.rooms[r]!.name;
  }
  time(t: number): string {
    return hourLabel(this.setting.hours[t]!);
  }
  rooms(mask: number, joiner: string): string {
    const out: string[] = [];
    this.setting.rooms.forEach((_, r) => {
      if (mask & (1 << r)) out.push(this.room(r));
    });
    return listOf(out, joiner);
  }
  /** "she was in the library at 10 pm", for retelling a statement. */
  retell(clue: Statement): string {
    const who = this.he(clue.speaker);
    const where = this.room(clue.room);
    const when = this.time(clue.slot);
    if (clue.kind === 'sawOther') {
      return `${who} was in ${where} with ${this.name(clue.other)} at ${when}`;
    }
    if (clue.kind === 'sawNobody') return `${who} was alone in ${where} at ${when}`;
    return `${who} was in ${where} at ${when}`;
  }
}

export function render(
  setting: Setting,
  clues: readonly CaseClue[],
  truth: Truth,
  deductions: readonly Deduction[],
  seed: number,
): { files: Files; explanation: Line[]; depth: number } {
  // Its own stream, so that rewording a template can never move a clue.
  const rng = mulberry32(hashString(`words:${seed}`));
  const words = new Words(setting);
  return {
    files: renderFiles(setting, clues, words, rng),
    ...renderExplanation(setting, clues, truth, deductions, words),
  };
}

function renderFiles(
  setting: Setting,
  clues: readonly CaseClue[],
  words: Words,
  rng: Rng,
): Files {
  const statements: StatementFile[] = setting.suspects.map((suspect, index) => {
    const said = clues
      .filter((clue): clue is CaseClue & Statement => isStatement(clue) && clue.speaker === index)
      .sort((a, b) => a.slot - b.slot);
    const lines = said.map((clue) => {
      const time = words.time(clue.slot);
      return fill(pick(rng, templates[clue.kind]), {
        time,
        Time: capital(time),
        room: words.bare(clue.room),
        other: clue.kind === 'sawOther' ? words.name(clue.other) : '',
      });
    });
    return {
      suspect: index,
      name: suspect.name,
      about: `${suspect.role}, ${suspect.motive}`,
      text: lines.join(' '),
    };
  });

  const timed: { at: number; kind: number; line: LogLine }[] = [];
  const forensics: string[] = [];
  let scene: number | null = null;
  const traces: string[] = [];
  const missing: string[] = [];
  let window = '';
  let wound = '';
  for (const clue of clues) {
    switch (clue.kind) {
      case 'cctv':
        timed.push({
          at: clue.slot,
          kind: 0,
          line: {
            time: words.time(clue.slot),
            text: fill(pick(rng, templates.cctv), {
              room: words.bare(clue.room),
              name: words.name(clue.suspect),
            }),
          },
        });
        break;
      case 'keycard':
        timed.push({
          at: clue.slot,
          kind: 1,
          line: {
            time: words.time(clue.slot),
            text: fill(pick(rng, templates.keycard), {
              room: words.bare(clue.room),
              name: words.name(clue.suspect),
              them: words.him(clue.suspect),
            }),
          },
        });
        break;
      case 'noEntry':
        timed.push({
          at: clue.from,
          kind: 2,
          line: {
            time:
              clue.from === clue.to
                ? words.time(clue.from)
                : `${words.time(clue.from)} to ${words.time(clue.to)}`,
            text: fill(pick(rng, templates.noEntry), { room: words.bare(clue.room) }),
          },
        });
        break;
      case 'scene':
        scene = clue.room;
        break;
      case 'deathWindow':
        window =
          clue.from === clue.to
            ? fill(pick(rng, templates.deathWindowExact), { time: words.time(clue.from) })
            : fill(pick(rng, templates.deathWindowRange), {
                from: words.time(clue.from),
                to: words.time(clue.to),
              });
        break;
      case 'wound':
        wound = fill(pick(rng, templates.wound), { wound: setting.wounds[clue.weaponClass]!.wound });
        break;
      case 'secret':
        missing.push(
          `${capital(setting.secrets[clue.item]!)} went missing from the ${words.bare(clue.room)} at ${words.time(clue.slot)}. Whoever took it was alone there, and is not the killer.`,
        );
        break;
      case 'trace':
        traces.push(
          fill(pick(rng, templates.trace), {
            weapon: setting.weapons[clue.weapon]!.name,
            place: setting.weapons[clue.weapon]!.place,
          }),
        );
        break;
    }
  }
  if (scene !== null) {
    forensics.push(
      fill(pick(rng, templates.scene), { room: words.bare(scene), victim: setting.victim }),
    );
  }
  if (window) forensics.push(window);
  if (wound) forensics.push(wound);
  forensics.push(...traces);
  forensics.push(...missing);

  timed.sort((a, b) => a.at - b.at || a.kind - b.kind || a.line.text.localeCompare(b.line.text));

  const count = COUNT[setting.suspects.length] ?? String(setting.suspects.length);
  const { found } = setting.story;
  const brief =
    scene !== null
      ? `${found} in the ${words.bare(scene)}.`
      : `${found}. The body had been moved, so the room is yours to work out.`;

  return {
    title: `The ${setting.victim.split(' ').slice(1).join(' ')} house`,
    story: setting.story.opening,
    brief: `${brief} ${count} people were in the house that night. Every one of them had a reason to want ${setting.victim} gone.`,
    statements,
    logs: timed.map((entry) => entry.line),
    forensics,
  };
}

function renderExplanation(
  setting: Setting,
  clues: readonly CaseClue[],
  truth: Truth,
  deductions: readonly Deduction[],
  w: Words,
): { explanation: Line[]; depth: number } {
  const items: { step: Deduction | Walk; text: string }[] = [];
  const hasScene = clues.some((clue) => clue.kind === 'scene');
  // Clean weapons are gathered up and said in one breath, just before the answer.
  const clean: string[] = [];

  for (const step of mergeWalks(deductions)) {
    const emit = (text: string) => items.push({ step, text });
    switch (step.kind) {
      case 'walk': {
        const who = w.name(step.suspect);
        const he = w.he(step.suspect);
        const forward = step.to > step.from;
        const shut =
          step.doors !== 0
            ? ` Nobody walked into ${w.rooms(step.doors, 'or')} on the way, so those doors are no way through.`
            : '';
        const start = `${who} was in ${w.rooms(step.source, 'or')} at ${w.time(step.from)}`;
        const route = `following ${w.him(step.suspect)} ${forward ? 'forward' : 'back'} hour by hour`;
        emit(
          step.left === 0
            ? `${start}; ${route}, by ${w.time(step.to)} ${he} had nowhere to be.${shut}`
            : `${start}; ${route}, at ${w.time(step.to)} ${he} ${forward ? 'could only have been in' : 'must have been in'} ${w.rooms(step.left, 'or')}.${shut}`,
        );
        break;
      }
      case 'clue': {
        const clue = clues[step.clue]!;
        if (clue.kind === 'cctv') {
          emit(
            `The ${w.bare(clue.room)} camera has ${w.name(clue.suspect)} on film at ${w.time(clue.slot)}.`,
          );
        } else if (clue.kind === 'keycard') {
          const before =
            clue.slot > 0 ? ` and was not there at ${w.time(clue.slot - 1)}` : '';
          emit(
            `${w.name(clue.suspect)}'s card opened the ${w.bare(clue.room)} door at ${w.time(clue.slot)}, so ${w.he(clue.suspect)} was in ${w.room(clue.room)} then${before}.`,
          );
        } else if (clue.kind === 'noEntry') {
          const span =
            clue.from === clue.to
              ? `at ${w.time(clue.from)}`
              : `from ${w.time(clue.from)} to ${w.time(clue.to)}`;
          emit(`The door log shows nobody walked into ${w.room(clue.room)} ${span}.`);
        } else if (clue.kind === 'scene') {
          emit(`${setting.victim} died in ${w.room(clue.room)}.`);
        } else if (clue.kind === 'deathWindow') {
          emit(
            clue.from === clue.to
              ? `The time of death is ${w.time(clue.from)}.`
              : `The time of death is ${w.time(clue.from)} or ${w.time(clue.to)}.`,
          );
        } else if (clue.kind === 'wound') {
          emit(`The wound was made by ${setting.wounds[clue.weaponClass]!.short}.`);
        } else if (clue.kind === 'trace') {
          clean.push(`the ${setting.weapons[clue.weapon]!.name}`);
        } else if (clue.kind === 'secret') {
          emit(
            `${capital(setting.secrets[clue.item]!)} was taken from ${w.room(clue.room)} at ${w.time(clue.slot)} by someone alone there, who may lie about that hour.`,
          );
        }
        break;
      }
      case 'move': {
        const who = w.name(step.suspect);
        const he = w.he(step.suspect);
        const single = (step.source & (step.source - 1)) === 0;
        const start = single
          ? `${who} was in ${w.rooms(step.source, 'or')} at ${w.time(step.from)}`
          : `At ${w.time(step.from)} ${who} was in ${w.rooms(step.source, 'or')}`;
        const shut =
          step.doors !== 0
            ? ` Nobody walked into ${w.rooms(step.doors, 'or')} then, so that door is no way through.`
            : '';
        if (step.left === 0) {
          emit(`${start}, and from there ${he} had nowhere to be at ${w.time(step.to)}.${shut}`);
        } else {
          const verb = step.to > step.from ? 'could only have been in' : 'must have been in';
          emit(
            `${start}, so at ${w.time(step.to)} ${he} ${verb} ${w.rooms(step.left, 'or')}.${shut}`,
          );
        }
        break;
      }
      case 'trust': {
        const clue = clues[step.clue] as CaseClue & Statement;
        emit(`${w.name(clue.speaker)} is telling the truth, so ${w.retell(clue)}.`);
        break;
      }
      case 'alibi':
        emit(
          `${w.name(step.suspect)} could not have been at the scene at the time of death, so ${w.he(step.suspect)} is not the killer.`,
        );
        break;
      case 'allTrue':
        emit(
          `Everything ${w.name(step.suspect)} said checks out, and the killer lies at least once. ${w.name(step.suspect)} is not the killer.`,
        );
        break;
      case 'lie':
      case 'clash': {
        const clue = clues[step.clue] as CaseClue & Statement;
        const speaker = w.name(clue.speaker);
        const present = clue.kind === 'sawNobody' && step.who !== clue.speaker;
        const fact = present
          ? `${w.name(step.who)} was in ${w.room(step.where)} at ${w.time(step.slot)}`
          : `${w.name(step.who)} was not in ${w.room(step.where)} at ${w.time(step.slot)}`;
        emit(
          step.kind === 'lie'
            ? `${speaker} says ${w.retell(clue)}. But ${fact}. ${speaker} lied, and only the killer lies.`
            : `${speaker} says ${w.retell(clue)}. But ${fact}.`,
        );
        break;
      }
      case 'last':
        emit(`Everyone else is cleared. ${w.name(step.suspect)} is the killer.`);
        break;
      case 'others':
        emit(`With ${w.name(step.killer)} named, everyone else is telling the truth.`);
        break;
      case 'suppose':
        emit(
          step.as === 'innocent'
            ? `Suppose ${w.name(step.suspect)} is innocent. Then everything ${w.he(step.suspect)} said is true.`
            : `Suppose ${w.name(step.suspect)} did it, in ${w.room(step.room)} at ${w.time(step.slot)}. Then everyone else is telling the truth.`,
        );
        break;
      case 'therefore':
        emit(
          step.as === 'killer'
            ? `That cannot be, so ${w.name(step.suspect)} is not innocent. ${w.name(step.suspect)} is the killer.`
            : `That cannot be. ${w.name(step.suspect)} is not the killer.`,
        );
        break;
      case 'nowhere':
        emit(`That leaves ${w.name(step.suspect)} nowhere to be at ${w.time(step.slot)}.`);
        break;
      case 'noScene':
        emit(`But ${w.name(step.suspect)} could not have been at the scene at the time of death.`);
        break;
      case 'noOne':
        emit('That would clear everybody, and somebody did it.');
        break;
      case 'noLie':
        emit(
          `Then everything ${w.name(step.suspect)} said would be true, and the killer lies at least once.`,
        );
        break;
      case 'notRoom':
        emit(`${w.name(step.killer)} could not have done it in ${w.room(step.room)}.`);
        break;
      case 'room':
        if (!hasScene) {
          emit(
            `The killer was in the murder room at the time of death, and the only room ${w.name(step.killer)} could have been in then is ${w.room(step.room)}.`,
          );
        }
        break;
      case 'thief': {
        const secret = clues[step.clue]!;
        if (secret.kind === 'secret') {
          const who = w.name(step.suspect);
          emit(
            `Only ${who} could have been in ${w.room(secret.room)} at ${w.time(secret.slot)}, so ${who} took ${setting.secrets[secret.item]}. ${capital(w.he(step.suspect))} is not the killer, but what ${w.he(step.suspect)} says about ${w.time(secret.slot)} cannot be trusted.`,
          );
        }
        break;
      }
      case 'noThief': {
        const secret = clues[step.clue]!;
        if (secret.kind === 'secret') {
          emit(
            `Then nobody innocent could have taken ${setting.secrets[secret.item]} from ${w.room(secret.room)} at ${w.time(secret.slot)}, and somebody innocent did.`,
          );
        }
        break;
      }
      case 'weapon':
        if (clean.length > 0) {
          const found = clean.length === 1 ? 'was found clean' : 'were all found clean';
          emit(`${capital(listOf(clean, 'and'))} ${found}.`);
        }
        emit(`That leaves the ${setting.weapons[step.weapon]!.name}.`);
        break;
    }
  }
  const explanation = nest(items, w);
  const depth = explanation.reduce((n, line) => n + 1 + line.working.length, 0);

  // The story the logic does not need: whose reason turned out to matter, and
  // whose did not.
  const killer = setting.suspects[truth.killer]!;
  let strongest = -1;
  setting.suspects.forEach((suspect, s) => {
    if (s !== truth.killer && (strongest === -1 || suspect.strength > setting.suspects[strongest]!.strength)) {
      strongest = s;
    }
  });
  const rival = strongest === -1 ? undefined : setting.suspects[strongest];
  explanation.push({
    text:
      rival !== undefined && rival.strength > killer.strength
        ? `${killer.name}'s reason was ${STRENGTH[killer.strength]} one: ${killer.motive}. ${rival.name}'s was stronger — ${rival.motive} — and ${rival.name} was in the next room when it happened. The motive was never going to name the killer.`
        : `${killer.name}'s reason was ${STRENGTH[killer.strength]} one: ${killer.motive}. Others had reasons too; only the evidence could say which of them acted.`,
    working: [],
  });
  explanation.push({
    text: `${w.name(truth.killer)}, in ${w.room(truth.murderRoom)}, with the ${setting.weapons[truth.weapon]!.name}.`,
    working: [],
  });
  return { explanation, depth };
}

/**
 * Several hours of the doors rule in a row, for one person in one direction.
 * Told one hour at a time it reads like a timetable; a person would say it
 * once: "following her back hour by hour, at 6 pm she must have been in…".
 */
interface Walk {
  kind: 'walk';
  suspect: number;
  from: number;
  to: number;
  source: number;
  left: number;
  doors: number;
}

function mergeWalks(steps: readonly Deduction[]): (Deduction | Walk)[] {
  const out: (Deduction | Walk)[] = [];
  for (const step of steps) {
    const last = out[out.length - 1];
    if (
      step.kind === 'move' &&
      last !== undefined &&
      (last.kind === 'move' || last.kind === 'walk') &&
      last.suspect === step.suspect &&
      last.to === step.from &&
      Math.sign(last.to - last.from) === Math.sign(step.to - step.from) &&
      last.left !== 0
    ) {
      out[out.length - 1] = {
        kind: 'walk',
        suspect: step.suspect,
        from: last.from,
        to: step.to,
        source: last.source,
        left: step.left,
        doors: last.doors | step.doors,
      };
      continue;
    }
    out.push(step);
  }
  return out;
}

/** Fold each run of suppositions into the one line that states what they prove. */
function nest(items: readonly { step: Deduction | Walk; text: string }[], w: Words): Line[] {
  const out: Line[] = [];
  let group: { suspect: number; as: 'innocent' | 'killer'; hours: Set<number>; working: string[] } | null = null;
  for (const { step, text } of items) {
    if (step.kind === 'suppose') {
      if (group === null || group.suspect !== step.suspect || group.as !== step.as) {
        if (group !== null) out.push(...group.working.map((t) => ({ text: t, working: [] })));
        group = { suspect: step.suspect, as: step.as, hours: new Set(), working: [] };
      }
      if (step.as === 'killer') group.hours.add(step.slot);
      group.working.push(text);
      continue;
    }
    if (group !== null && (step.kind === 'therefore' || step.kind === 'notRoom')) {
      const who = w.name(group.suspect);
      const he = w.he(group.suspect);
      let summary: string;
      if (step.kind === 'notRoom') {
        summary = `${w.name(step.killer)} could not have done it in ${w.room(step.room)}: every hour that would allow it leads to a contradiction.`;
      } else if (step.as === 'killer') {
        summary = `If ${who} were innocent, everything ${he} said would be true, and that leads to a contradiction. ${who} is the killer.`;
      } else if (group.hours.size === 1) {
        const [hour] = [...group.hours];
        summary = `Supposing ${who} did it at ${w.time(hour!)} leads to a contradiction, and no other hour was open to ${w.him(group.suspect)}. ${who} is not the killer.`;
      } else {
        summary = `Could ${who} have done it? Each of the ${group.hours.size} hours open to ${w.him(group.suspect)} leads to a contradiction. ${who} is not the killer.`;
      }
      out.push({ text: summary, working: group.working });
      group = null;
      continue;
    }
    if (group !== null) group.working.push(text);
    else out.push({ text, working: [] });
  }
  if (group !== null) out.push(...group.working.map((t) => ({ text: t, working: [] })));
  return out;
}
