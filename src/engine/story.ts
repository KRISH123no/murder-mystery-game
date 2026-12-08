// The opening of a case: who the victim was, why everyone was in the house,
// what the evening was like. It is drawn from its own seed, never from the one
// that builds the house and the murder, so it cannot move a single clue, and
// it never names a suspect, a room or an hour, so it cannot point at anyone.
//
// Each part steps through its list in a shuffled order, one entry a day, and
// only starts again once every entry has had its turn: the same victim does
// not come back for 64 days, and the lists are of different lengths, so the
// same victim never comes back with the same story. Lines that belong to a season (Diwali,
// the monsoon, the first cold) are only used in their months.

import story from '../data/story.json';
import { hashString, mulberry32, shuffle } from './rng';

type Entry = string | { text: string; months: number[] };

export interface Story {
  /** "Mrs. Iyer". */
  victim: string;
  pronoun: 'he' | 'she';
  /** Who she was, why they came, the weather, the evening. */
  opening: string;
  /** The same four, one by one. */
  parts: string[];
  /** "The woman who comes in to sweep found her just after dawn": the room, or that there is none, follows. */
  found: string;
}

const DAY = 86_400_000;
const EPOCH = Date.UTC(2026, 0, 1);

/** The calendar month, 1 to 12, of day `day` counted from 1 January 2026 as day 1. */
function monthOf(day: number): number {
  return new Date(EPOCH + (day - 1) * DAY).getUTCMonth() + 1;
}

function text(entry: Entry): string {
  return typeof entry === 'string' ? entry : entry.text;
}

function fits(entry: Entry, month: number): boolean {
  return typeof entry === 'string' || entry.months.includes(month);
}

/**
 * The entry for `day`. Each list is shuffled once, into a fixed order, and the
 * days walk round it: an entry comes back exactly once the whole list has been
 * used. (Shuffling afresh for every pass let the end of one pass meet the
 * start of the next, and a victim came back after three days.) Seasonal lists
 * walk round only the entries in season, in their own order for each month.
 */
function turn<T>(list: readonly T[], day: number, salt: string, month = 0): T {
  const usable = month === 0 ? list : list.filter((entry) => fits(entry as Entry, month));
  const order = shuffle(mulberry32(hashString(`${salt}:${month}`)), usable);
  return order[((day % order.length) + order.length) % order.length]!;
}

export function tellStory(day: number): Story {
  const month = monthOf(day);
  const victim = turn(story.victims, day, 'victim');
  const pronoun = victim.pronoun as 'he' | 'she';
  const name = `${victim.title} ${victim.surname}`;
  const he = pronoun === 'he';
  const words: Record<string, string> = {
    name,
    he: he ? 'he' : 'she',
    He: he ? 'He' : 'She',
    his: he ? 'his' : 'her',
    His: he ? 'His' : 'Her',
    him: he ? 'him' : 'her',
    self: he ? 'himself' : 'herself',
  };
  const fill = (entry: Entry) => text(entry).replace(/\{(\w+)\}/g, (_, key: string) => words[key] ?? `{${key}}`);
  const parts = [
    fill(turn(story.portraits, day, 'portrait')),
    fill(turn(story.occasions as Entry[], day, 'occasion', month)),
    fill(turn(story.weather as Entry[], day, 'weather', month)),
    fill(turn(story.evenings, day, 'evening')),
  ];
  const opening = parts.join(' ');
  words.when = turn(story.when, day, 'when');
  return { victim: name, pronoun, opening, parts, found: fill(turn(story.finders, day, 'finder')) };
}
