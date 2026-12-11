import { beforeEach, describe, expect, it, vi } from 'vitest';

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
});
