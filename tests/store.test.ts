import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DIFFICULTIES, type Difficulty } from '../src/engine/model';
import { SIZES } from '../src/engine/model';

// The store reads localStorage once, on first use, so each test loads a fresh copy.
function withStorage(contents: string | null) {
  const data = new Map<string, string>();
  if (contents !== null) data.set('casefile:v1', contents);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, v),
    removeItem: (k: string) => data.delete(k),
  });
  return data;
}

const good = {
  date: '2026-11-14',
  difficulty: 'medium',
  status: 'solved',
  elapsed: 478,
  playedOn: '2026-11-14',
  notebook: { rooms: {}, lies: {}, crossed: [] },
};

describe('saved progress', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
  });

  it('keeps a well-formed record', async () => {
    withStorage(JSON.stringify({ '2026-11-14:medium': good }));
    const store = await import('../src/ui/store');
    expect(store.getProgress('2026-11-14', 'medium')?.elapsed).toBe(478);
  });

  it('drops records that would break a page, and keeps the rest', async () => {
    withStorage(
      JSON.stringify({
        '2026-11-14:medium': good,
        a: { ...good, status: 'hacked' },
        b: { ...good, elapsed: 'soon' },
        c: { ...good, notebook: null },
        d: { ...good, difficulty: 'nightmare' },
        e: 'not even an object',
        f: { ...good, notebook: { rooms: null, lies: {}, crossed: [] } },
        '2026-11-15:hard': { ...good, date: '2026-11-15', difficulty: 'hard', status: 'failed', accused: null },
        '2026-11-16:hard': { ...good, date: '2026-11-16', difficulty: 'hard', accused: { killer: 1e9, room: 0, weapon: 0 } },
        '9999-99-99:easy': { ...good, date: '9999-99-99', difficulty: 'easy' },
        '2026-11-17:easy': { ...good, date: '2026-11-17', difficulty: 'easy', notebook: { rooms: { '0:0': 500 }, lies: {}, crossed: [] } },
        '2026-11-18:easy': good,
        g: { ...good, notebook: { rooms: {}, lies: null, crossed: [] } },
      }),
    );
    const store = await import('../src/ui/store');
    expect(store.allProgress()).toHaveLength(1);
  });

  it('survives storage that is not JSON at all', async () => {
    withStorage('{this is not json');
    const store = await import('../src/ui/store');
    expect(store.allProgress()).toEqual([]);
  });

  it('can forget everything', async () => {
    const data = withStorage(JSON.stringify({ '2026-11-14:medium': good }));
    const store = await import('../src/ui/store');
    expect(store.allProgress()).toHaveLength(1);
    store.clearSaved();
    expect(store.allProgress()).toEqual([]);
    expect(data.has('casefile:v1')).toBe(false);
  });

  it('does not write an old copy over what another tab saved', async () => {
    const data = withStorage(JSON.stringify({ '2026-11-14:medium': good }));
    const store = await import('../src/ui/store');
    store.getProgress('2026-11-14', 'medium'); // this tab has loaded its copy
    // Another tab closes a different case.
    const other = { ...good, difficulty: 'hard', status: 'solved' };
    data.set('casefile:v1', JSON.stringify({ '2026-11-14:medium': good, '2026-11-14:hard': other }));
    // This tab saves its own case.
    store.putProgress({ ...good, difficulty: 'easy', status: 'open' } as never);
    const stored = JSON.parse(data.get('casefile:v1')!);
    expect(Object.keys(stored).sort()).toEqual(['2026-11-14:easy', '2026-11-14:hard', '2026-11-14:medium']);
  });

  it('does not reopen a case another tab closed', async () => {
    const open = { ...good, status: 'open', elapsed: 100 };
    const data = withStorage(JSON.stringify({ '2026-11-14:medium': open }));
    const store = await import('../src/ui/store');
    store.getProgress('2026-11-14', 'medium');
    data.set('casefile:v1', JSON.stringify({ '2026-11-14:medium': good }));
    // A timer still running in this tab saves the case as open.
    store.putProgress({ ...open, elapsed: 130 } as never);
    expect(JSON.parse(data.get('casefile:v1')!)['2026-11-14:medium'].status).toBe('solved');
    expect(store.getProgress('2026-11-14', 'medium')?.status).toBe('solved');
  });

  it('keeps an accusation only if that case has such a suspect, room and weapon', async () => {
    const kept = async (difficulty: Difficulty, accused: unknown) => {
      vi.resetModules();
      withStorage(JSON.stringify({ [`2026-11-14:${difficulty}`]: { ...good, difficulty, status: 'failed', accused } }));
      const store = await import('../src/ui/store');
      return store.allProgress().length === 1;
    };
    for (const difficulty of DIFFICULTIES) {
      const { suspects, rooms, weapons } = SIZES[difficulty];
      const last = { killer: suspects - 1, room: rooms - 1, weapon: weapons - 1 };
      expect(await kept(difficulty, last)).toBe(true);
      expect(await kept(difficulty, { ...last, killer: suspects })).toBe(false);
      expect(await kept(difficulty, { ...last, room: rooms })).toBe(false);
      expect(await kept(difficulty, { ...last, weapon: weapons })).toBe(false);
      for (const bad of [null, 'Meera', [], {}, { ...last, killer: -1 }, { ...last, room: 0.5 }, { ...last, weapon: '0' }]) {
        expect(await kept(difficulty, bad), JSON.stringify(bad)).toBe(false);
      }
    }
  });

  it('does not count days that never happened', async () => {
    const days = ['2026-01-01', '2025-12-31', '1999-01-01', '2026-02-31', '9999-12-31'];
    const made = days.map((date) => [`${date}:medium`, { ...good, date, playedOn: date }]);
    const data = withStorage(JSON.stringify(Object.fromEntries(made)));
    const store = await import('../src/ui/store');
    expect(store.allProgress().map((p) => p.date)).toEqual(['2026-01-01']);
    expect(store.totals().solved).toBe(1);
    // A wrong clock must not cost anyone a real case.
    store.putProgress({ ...good, difficulty: 'easy' } as never);
    expect(Object.keys(JSON.parse(data.get('casefile:v1')!))).toContain('9999-12-31:medium');
  });

  it('cannot be given a streak longer than there have been cases', async () => {
    const { addDays, caseNumber, today } = await import('../src/engine/daily');
    const now = today();
    const fake = Array.from({ length: caseNumber(now) + 999 }, (_, i) => {
      const date = addDays(now, -i);
      return [`${date}:medium`, { ...good, date, playedOn: date }];
    });
    withStorage(JSON.stringify(Object.fromEntries(fake)));
    const store = await import('../src/ui/store');
    expect(store.streak(now)).toBe(caseNumber(now));
  });
});
