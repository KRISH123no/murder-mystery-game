// The house, the people in it and the things lying around — everything about a
// case that is furniture rather than logic. It is built from its own seed so
// that one date gives one house: the easy, medium and hard cases on a given
// morning share a victim, a floor plan and a cast, and the harder ones simply
// open more doors and let more people in.

import names from '../data/names.json';
import rooms from '../data/rooms.json';
import secretItems from '../data/secrets.json';
import weapons from '../data/weapons.json';
import { SIZES, type Difficulty, type World } from './model';
import { int, mulberry32, shuffle, type Rng } from './rng';
import { tellStory, type Story } from './story';

export interface Suspect {
  name: string;
  pronoun: 'he' | 'she';
  role: string;
  motive: string;
  /** How strong a reason it is, 1 to 3. It never decides who did it. */
  strength: number;
}

export interface Room {
  id: string;
  name: string;
  x: number;
  y: number;
  camera: boolean;
  keycard: boolean;
}

export interface Weapon {
  name: string;
  /** Index into `Setting.wounds`. */
  class: number;
  place: string;
}

export interface Setting {
  victim: string;
  /** Who the victim was and how the evening went. Never evidence. */
  story: Story;
  suspects: Suspect[];
  rooms: Room[];
  /** Pairs of room indices with a door between them. */
  doors: [number, number][];
  weapons: Weapon[];
  wounds: { wound: string; short: string }[];
  /** Things that can go missing on the night, for the secrets. */
  secrets: string[];
  /** The hour each slot stands for, on a 24-hour clock. The last is 11 pm. */
  hours: number[];
  world: World;
}

const LAST_HOUR = 23;

function isPlain(room: Room): boolean {
  return !room.camera && !room.keycard;
}

/**
 * Grow a connected set of rooms outwards from a random start, one door at a
 * time. Every prefix of the result is itself connected, which is what lets the
 * easy case use the first four and the hard case all six.
 */
function growHouse(rng: Rng, count: number): Room[] {
  const all = rooms.rooms as Room[];
  const neighbours = new Map<string, string[]>();
  for (const room of all) neighbours.set(room.id, []);
  for (const [a, b] of rooms.doors as [string, string][]) {
    neighbours.get(a)!.push(b);
    neighbours.get(b)!.push(a);
  }
  const chosen: Room[] = [all[int(rng, all.length)]!];
  while (chosen.length < count) {
    const frontier: string[] = [];
    for (const room of chosen) {
      for (const next of neighbours.get(room.id)!) {
        if (!chosen.some((r) => r.id === next) && !frontier.includes(next)) frontier.push(next);
      }
    }
    const next = frontier[int(rng, frontier.length)]!;
    chosen.push(all.find((room) => room.id === next)!);
  }
  return chosen;
}

/** A house is usable when even its smallest version has a murder to stage. */
function usable(house: Room[]): boolean {
  const smallest = house.slice(0, SIZES.easy.rooms);
  return smallest.filter(isPlain).length >= 2 && smallest.some((room) => room.camera);
}

/**
 * `day` picks the story: Case No. 1 is day 1. Anything that is not a daily
 * case passes nothing and gets the story for its seed.
 */
export function buildSetting(settingSeed: number, difficulty: Difficulty, day = settingSeed): Setting {
  const size = SIZES[difficulty];
  const largest = SIZES.hard;
  const rng = mulberry32(settingSeed);

  // These two draws once picked the victim and the night. The story has its
  // own seed now, but the draws stay, so that every house, cast and murder is
  // exactly what it was before.
  rng();
  rng();
  const story = tellStory(day);

  let house = growHouse(rng, largest.rooms);
  while (!usable(house)) house = growHouse(rng, largest.rooms);

  const people = shuffle(rng, names.suspects).slice(0, largest.suspects);
  const roles = shuffle(rng, names.roles);
  const cast: Suspect[] = people.map((person) => {
    const at = roles.findIndex((role) => !('pronoun' in role) || role.pronoun === person.pronoun);
    const role = roles.splice(at, 1)[0]!;
    return {
      name: person.name,
      pronoun: person.pronoun as 'he' | 'she',
      role: role.role,
      ...(({ text, strength }) => ({ motive: text, strength }))(
        role.motives[int(rng, role.motives.length)]!,
      ),
    };
  });

  const classIndex = new Map(weapons.classes.map((c, index) => [c.id, index]));
  const things: Weapon[] = shuffle(rng, weapons.weapons)
    .slice(0, largest.weapons)
    .map((w) => ({ name: w.name, class: classIndex.get(w.class)!, place: w.place }));

  const missing = shuffle(rng, secretItems.items);
  const suspects = cast.slice(0, size.suspects);
  const houseRooms = house.slice(0, size.rooms);
  const caseWeapons = things.slice(0, size.weapons);

  const doors: [number, number][] = [];
  const adjacent = new Array<number>(size.rooms).fill(0);
  for (const [a, b] of rooms.doors as [string, string][]) {
    const i = houseRooms.findIndex((room) => room.id === a);
    const j = houseRooms.findIndex((room) => room.id === b);
    if (i < 0 || j < 0) continue;
    doors.push([Math.min(i, j), Math.max(i, j)]);
    adjacent[i]! |= 1 << j;
    adjacent[j]! |= 1 << i;
  }
  doors.sort((p, q) => p[0] - q[0] || p[1] - q[1]);

  const hours: number[] = [];
  for (let t = 0; t < size.slots; t++) hours.push(LAST_HOUR - (size.slots - 1) + t);

  return {
    victim: story.victim,
    story,
    suspects,
    rooms: houseRooms,
    doors,
    weapons: caseWeapons,
    wounds: weapons.classes.map((c) => ({ wound: c.wound, short: c.short })),
    secrets: missing,
    hours,
    world: {
      suspects: size.suspects,
      rooms: size.rooms,
      slots: size.slots,
      weapons: size.weapons,
      adjacent,
      weaponClass: caseWeapons.map((w) => w.class),
    },
  };
}

/** "9 pm", "11 pm". Every slot is in the evening, so that is all it handles. */
export function hourLabel(hour: number): string {
  if (hour === 0 || hour === 24) return 'midnight';
  if (hour === 12) return 'noon';
  return hour > 12 ? `${hour - 12} pm` : `${hour} am`;
}
