import { describe, expect, it } from 'vitest';
import { addDays, caseNumber, dailyCase, dailySeed, dateOfCase, EPOCH, isDate, todayUTC } from '../src/engine/daily';
import { DIFFICULTIES } from '../src/engine/model';

describe('the daily case', () => {
  it('numbers cases from the epoch', () => {
    expect(caseNumber(EPOCH)).toBe(1);
    expect(caseNumber('2026-11-14')).toBe(318);
    expect(dateOfCase(318)).toBe('2026-11-14');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('turns over on the UTC date', () => {
    expect(todayUTC(new Date('2026-11-14T23:59:59Z'))).toBe('2026-11-14');
    expect(todayUTC(new Date('2026-11-15T00:00:00Z'))).toBe('2026-11-15');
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
});
