import { describe, expect, it } from 'vitest';
import names from '../src/data/names.json';
import rooms from '../src/data/rooms.json';
import story from '../src/data/story.json';
import { addDays, caseNumber, dailyCase } from '../src/engine/daily';
import { tellStory } from '../src/engine/story';

const TWO_YEARS = Array.from({ length: 730 }, (_, i) => i + 1);

describe('the story', () => {
  it('does not bring a victim back for 64 days', () => {
    const last = new Map<string, number>();
    for (const day of TWO_YEARS) {
      const { victim } = tellStory(day);
      const before = last.get(victim);
      if (before !== undefined) expect(day - before, victim).toBe(story.victims.length);
      last.set(victim, day);
    }
  });

  it('never tells the same line two days running, except where a month turns', () => {
    let repeats = 0;
    for (const day of TWO_YEARS.slice(1)) {
      const today = tellStory(day).parts;
      const yesterday = tellStory(day - 1).parts;
      repeats += today.filter((line) => yesterday.includes(line)).length;
    }
    expect(repeats).toBeLessThanOrEqual(24);
  });

  it('keeps Diwali, the monsoon and the rest to their months', () => {
    let date = '2026-01-01';
    for (let i = 0; i < 730; i++, date = addDays(date, 1)) {
      const month = Number(date.slice(5, 7));
      const { parts } = tellStory(caseNumber(date));
      for (const entry of [...story.occasions, ...story.weather]) {
        if (typeof entry === 'string') continue;
        const pattern = new RegExp(`^${entry.text.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\w+\}/g, '\\w+')}$`);
        if (parts.some((line) => pattern.test(line))) expect(entry.months, `${date}: ${entry.text}`).toContain(month);
      }
    }
  });

  it('never names a suspect, a room or an hour, so it is never evidence', () => {
    const people = names.suspects.map((s) => s.name);
    const places = (rooms.rooms as { name: string }[]).map((r) => r.name.toLowerCase());
    for (const day of TWO_YEARS) {
      const { opening, found } = tellStory(day);
      const text = `${opening} ${found}`;
      expect(text).not.toMatch(/\{|\}/);
      expect(text).not.toMatch(/\b\d{1,2}(:\d\d)?\s?(am|pm)\b|midnight/i);
      for (const name of people) expect(text, name).not.toMatch(new RegExp(`\\b${name}\\b`));
      for (const place of places) expect(text.toLowerCase(), place).not.toContain(`the ${place}`);
    }
  });

  it('is the same in every level of a day', () => {
    const date = '2026-12-08';
    const opening = dailyCase(date, 'easy').files.story;
    for (const level of ['medium', 'hard', 'impossible'] as const) {
      expect(dailyCase(date, level).files.story).toBe(opening);
    }
  });
});
