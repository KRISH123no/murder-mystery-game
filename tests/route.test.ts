import { describe, expect, it } from 'vitest';
import { parse } from '../src/ui/route';

const at = (hash: string) => parse(hash, '2026-12-11');
const home = { page: 'home' };

describe('links', () => {
  it('opens real pages', () => {
    expect(at('')).toEqual(home);
    expect(at('#/case/345/hard')).toEqual({ page: 'case', number: 345, difficulty: 'hard' });
    expect(at('#/archive')).toEqual({ page: 'archive', month: null });
    expect(at('#/archive/2026-11')).toEqual({ page: 'archive', month: '2026-11' });
    expect(at('#/how')).toEqual({ page: 'how' });
  });

  it('sends a hostile or nonsense link home instead of crashing on it', () => {
    for (const hash of [
      '#/case/1e300/easy',
      '#/case/-5/easy',
      '#/case/3000000/hard',
      '#/case/999999/hard',
      '#/case/Infinity/easy',
      '#/case/0x10/easy',
      '#/case/345/__proto__',
      '#/case/345/<img src=x onerror=alert(1)>',
      '#/%E0%A4%A',
      '#/' + 'a/'.repeat(10_000),
    ]) {
      expect(at(hash), hash.slice(0, 40)).toEqual(home);
    }
  });

  it('ignores a month that does not exist or has no cases', () => {
    for (const month of ['2026-99', '2026-00', '0000-00', '9999-12', '2025-12', '2027-01']) {
      expect(at(`#/archive/${month}`), month).toEqual({ page: 'archive', month: null });
    }
  });
});
