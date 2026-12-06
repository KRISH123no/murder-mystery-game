import { describe, expect, it } from 'vitest';
import found from '../src/data/daily-cases.json';
import { addDays, caseNumber, dailyCase, searchDailyCase, dailySeed, dateOfCase, EPOCH, isDate, today } from '../src/engine/daily';
import { DIFFICULTIES } from '../src/engine/model';

describe('the daily case', () => {
  it('numbers cases from the epoch', () => {
    expect(caseNumber(EPOCH)).toBe(1);
    expect(caseNumber('2026-11-14')).toBe(318);
    expect(dateOfCase(318)).toBe('2026-11-14');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('turns over at midnight in India', () => {
    // 18:29:59 UTC is 23:59:59 in India; a second later it is the next day.
    expect(today(new Date('2026-11-14T18:29:59Z'))).toBe('2026-11-14');
    expect(today(new Date('2026-11-14T18:30:00Z'))).toBe('2026-11-15');
    expect(today(new Date('2026-11-15T05:00:00Z'))).toBe('2026-11-15');
  });

  it('tells a date from something that only looks like one', () => {
    expect(isDate('2026-11-14')).toBe(true);
    expect(isDate('2026-13-40')).toBe(false);
    expect(isDate('yesterday')).toBe(false);
  });

  it('gives each tier its own seed and the same house', () => {
    const date = '2026-11-14';
    const seeds = DIFFICULTIES.map((d) => dailySeed(date, d));
    expect(new Set(seeds).size).toBe(DIFFICULTIES.length);
    const cases = DIFFICULTIES.map((d) => dailyCase(date, d));
    expect(new Set(cases.map((c) => c.files.title)).size).toBe(1);
    expect(dailyCase(date, 'medium')).toEqual(cases[1]);
  });

  it('reads the precomputed table to the same case the search finds', () => {
    // If this fails, the generator has changed: run npm run precompute.
    const dates = Object.keys(found);
    if (dates.length === 0) return;
    for (const date of [dates[0]!, dates[Math.floor(dates.length / 2)]!, dates[dates.length - 1]!]) {
      for (const difficulty of ['hard', 'impossible'] as const) {
        expect(dailyCase(date, difficulty), `${date} ${difficulty}`).toEqual(searchDailyCase(date, difficulty));
      }
    }
  });
});
