// Turns typed clues and typed deductions into the sentences a player reads.
// Nothing in here decides anything: every fact was fixed before this file was
// called, and a different template changes the wording and never the case.

import templates from '../data/templates.json';
import type { Deduction } from './difficulty';
import type { CaseClue } from './generator';
import { isStatement, type Statement, type Truth } from './model';
import { hashString, mulberry32, pick, type Rng } from './rng';
import { hourLabel, type Setting } from './setting';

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

export interface Files {
  title: string;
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
): { files: Files; explanation: string[] } {
  // Its own stream, so that rewording a template can never move a clue.
  const rng = mulberry32(hashString(`words:${seed}`));
  const words = new Words(setting);
  return {
    files: renderFiles(setting, clues, words, rng),
    explanation: renderExplanation(setting, clues, truth, deductions, words),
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

  timed.sort((a, b) => a.at - b.at || a.kind - b.kind || a.line.text.localeCompare(b.line.text));

  const count = COUNT[setting.suspects.length] ?? String(setting.suspects.length);
  const brief =
    scene !== null
      ? fill(pick(rng, templates.brief), {
          victim: setting.victim,
          room: words.bare(scene),
          night: setting.night,
          count,
        })
      : fill(pick(rng, templates.briefMoved), { victim: setting.victim, night: setting.night, count });

  return {
    title: `The ${setting.victim.split(' ').slice(1).join(' ')} house`,
    brief,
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
): string[] {
  const lines: string[] = [];
  const hasScene = clues.some((clue) => clue.kind === 'scene');
  // Clean weapons are gathered up and said in one breath, just before the answer.
  const clean: string[] = [];

  for (const step of deductions) {
    switch (step.kind) {
      case 'clue': {
        const clue = clues[step.clue]!;
        if (clue.kind === 'cctv') {
          lines.push(
            `The ${w.bare(clue.room)} camera has ${w.name(clue.suspect)} on film at ${w.time(clue.slot)}.`,
          );
        } else if (clue.kind === 'keycard') {
          const before =
            clue.slot > 0 ? ` and was not there at ${w.time(clue.slot - 1)}` : '';
          lines.push(
            `${w.name(clue.suspect)}'s card opened the ${w.bare(clue.room)} door at ${w.time(clue.slot)}, so ${w.he(clue.suspect)} was in ${w.room(clue.room)} then${before}.`,
          );
        } else if (clue.kind === 'noEntry') {
          const span =
            clue.from === clue.to
              ? `at ${w.time(clue.from)}`
              : `from ${w.time(clue.from)} to ${w.time(clue.to)}`;
          lines.push(`The door log shows nobody walked into ${w.room(clue.room)} ${span}.`);
        } else if (clue.kind === 'scene') {
          lines.push(`${setting.victim} died in ${w.room(clue.room)}.`);
        } else if (clue.kind === 'deathWindow') {
          lines.push(
            clue.from === clue.to
              ? `The time of death is ${w.time(clue.from)}.`
              : `The time of death is ${w.time(clue.from)} or ${w.time(clue.to)}.`,
          );
        } else if (clue.kind === 'wound') {
          lines.push(`The wound was made by ${setting.wounds[clue.weaponClass]!.short}.`);
        } else if (clue.kind === 'trace') {
          clean.push(`the ${setting.weapons[clue.weapon]!.name}`);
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
          lines.push(`${start}, and from there ${he} had nowhere to be at ${w.time(step.to)}.${shut}`);
        } else {
          const verb = step.to > step.from ? 'could only have been in' : 'must have been in';
          lines.push(
            `${start}, so at ${w.time(step.to)} ${he} ${verb} ${w.rooms(step.left, 'or')}.${shut}`,
          );
        }
        break;
      }
      case 'trust': {
        const clue = clues[step.clue] as CaseClue & Statement;
        lines.push(`${w.name(clue.speaker)} is telling the truth, so ${w.retell(clue)}.`);
        break;
      }
      case 'alibi':
        lines.push(
          `${w.name(step.suspect)} could not have been at the scene at the time of death, so ${w.he(step.suspect)} is not the killer.`,
        );
        break;
      case 'allTrue':
        lines.push(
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
        lines.push(
          step.kind === 'lie'
            ? `${speaker} says ${w.retell(clue)}. But ${fact}. ${speaker} lied, and only the killer lies.`
            : `${speaker} says ${w.retell(clue)}. But ${fact}.`,
        );
        break;
      }
      case 'last':
        lines.push(`Everyone else is cleared. ${w.name(step.suspect)} is the killer.`);
        break;
      case 'others':
        lines.push(`With ${w.name(step.killer)} named, everyone else is telling the truth.`);
        break;
      case 'suppose':
        lines.push(
          step.as === 'innocent'
            ? `Suppose ${w.name(step.suspect)} is innocent. Then everything ${w.he(step.suspect)} said is true.`
            : `Suppose ${w.name(step.suspect)} did it, in ${w.room(step.room)} at ${w.time(step.slot)}. Then everyone else is telling the truth.`,
        );
        break;
      case 'therefore':
        lines.push(
          step.as === 'killer'
            ? `That cannot be, so ${w.name(step.suspect)} is not innocent. ${w.name(step.suspect)} is the killer.`
            : `That cannot be. ${w.name(step.suspect)} is not the killer.`,
        );
        break;
      case 'nowhere':
        lines.push(`That leaves ${w.name(step.suspect)} nowhere to be at ${w.time(step.slot)}.`);
        break;
      case 'noScene':
        lines.push(`But ${w.name(step.suspect)} could not have been at the scene at the time of death.`);
        break;
      case 'noOne':
        lines.push('That would clear everybody, and somebody did it.');
        break;
      case 'noLie':
        lines.push(
          `Then everything ${w.name(step.suspect)} said would be true, and the killer lies at least once.`,
        );
        break;
      case 'notRoom':
        lines.push(`${w.name(step.killer)} could not have done it in ${w.room(step.room)}.`);
        break;
      case 'room':
        if (!hasScene) {
          lines.push(
            `The killer was in the murder room at the time of death, and the only room ${w.name(step.killer)} could have been in then is ${w.room(step.room)}.`,
          );
        }
        break;
      case 'weapon':
        if (clean.length > 0) {
          const found = clean.length === 1 ? 'was found clean' : 'were all found clean';
          lines.push(`${capital(listOf(clean, 'and'))} ${found}.`);
        }
        lines.push(`That leaves the ${setting.weapons[step.weapon]!.name}.`);
        break;
    }
  }
  lines.push(
    `${w.name(truth.killer)}, in ${w.room(truth.murderRoom)}, with the ${setting.weapons[truth.weapon]!.name}.`,
  );
  return lines;
}
