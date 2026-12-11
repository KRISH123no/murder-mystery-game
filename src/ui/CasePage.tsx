import { useEffect, useRef, useState } from 'react';
import { caseNumber, dateOfCase, hasHappened, today as todayIST } from '../engine/daily';
import type { Case } from '../engine/generator';
import { DIFFICULTIES, type Answer, type Difficulty } from '../engine/model';
import { getCase } from './cases';
import { clock, LABEL, longDate } from './format';
import { HousePlan } from './HousePlan';
import { Rules } from './HowToPlay';
import { NotebookGrid } from './NotebookGrid';
import {
  emptyNotebook,
  getProgress,
  IMPOSSIBLE_AFTER,
  impossibleOpen,
  putProgress,
  streak,
  useSaved,
  type Progress,
} from './store';

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function CasePage({ number, difficulty }: { number: number; difficulty: Difficulty }) {
  useSaved();
  const today = todayIST();
  // Before a date is made: a huge number has no date.
  if (!hasHappened(number, today)) {
    return (
      <main className="prose">
        <h1>No such case yet</h1>
        <p>
          Case No. {number} has not happened. Today’s is No. {caseNumber(today)}.
        </p>
        <p>
          <a className="button" href="#/">Today’s case</a>
        </p>
      </main>
    );
  }
  const date = dateOfCase(number);
  if (difficulty === 'impossible' && !impossibleOpen()) {
    return (
      <main className="prose">
        <h1>Impossible is not open yet</h1>
        <p>
          Impossible cases take fifty or more steps of reasoning. Solve {IMPOSSIBLE_AFTER} hard cases
          first and it opens.
        </p>
        <p>
          <a className="button" href="#/">Back to today</a>
        </p>
      </main>
    );
  }
  return <Built key={`${date}:${difficulty}`} date={date} number={number} difficulty={difficulty} />;
}

/**
 * A deep case can take a second or more to find on a slow phone, so the page
 * says so first and builds the case after it has drawn.
 */
function Built({ date, number, difficulty }: { date: string; number: number; difficulty: Difficulty }) {
  const [file, setFile] = useState<Case | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => setFile(getCase(date, difficulty)), 30);
    return () => window.clearTimeout(timer);
  }, [date, difficulty]);
  if (file === null) {
    return (
      <main className="prose">
        <p className="building">Building the case…</p>
      </main>
    );
  }
  const progress = getProgress(date, difficulty);
  if (progress !== undefined && progress.status !== 'open') {
    return <Result file={file} progress={progress} number={number} />;
  }
  return <Investigation file={file} date={date} number={number} saved={progress} />;
}

type Tab = 'statements' | 'logs' | 'forensics';

function Investigation({
  file,
  date,
  number,
  saved,
}: {
  file: Case;
  date: string;
  number: number;
  saved: Progress | undefined;
}) {
  const { setting, files, difficulty } = file;
  const [tab, setTab] = useState<Tab>('statements');
  const [rules, setRules] = useState(false);
  const [elapsed, setElapsed] = useState(saved?.elapsed ?? 0);
  const [notebook, setNotebook] = useState(saved?.notebook ?? emptyNotebook());
  const [killer, setKiller] = useState('');
  const [room, setRoom] = useState('');
  const [weapon, setWeapon] = useState('');
  const [confirming, setConfirming] = useState(false);

  // The latest values, for the timer and the unmount handler to save.
  const live = useRef({ elapsed, notebook });
  live.current = { elapsed, notebook };
  const save = (status: Progress['status'] = 'open', accused?: Answer) => {
    putProgress({
      date,
      difficulty,
      status,
      elapsed: live.current.elapsed,
      notebook: live.current.notebook,
      ...(accused === undefined ? {} : { accused, playedOn: todayIST() }),
    });
  };

  useEffect(() => {
    // The clock only runs while the case is actually being looked at.
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      live.current.elapsed += 1;
      setElapsed(live.current.elapsed);
      if (live.current.elapsed % 5 === 0) save();
    }, 1000);
    const onHide = () => save();
    window.addEventListener('pagehide', onHide);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pagehide', onHide);
      // Leaving the page without accusing keeps the case open.
      const status = getProgress(date, difficulty)?.status;
      if (status !== 'solved' && status !== 'failed') save();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const changeNotebook = (next: typeof notebook) => {
    live.current.notebook = next;
    setNotebook(next);
    save();
  };

  const ready = killer !== '' && room !== '' && weapon !== '';
  const accuse = () => {
    const accused: Answer = { killer: Number(killer), room: Number(room), weapon: Number(weapon) };
    const right =
      accused.killer === file.truth.killer &&
      accused.room === file.truth.murderRoom &&
      accused.weapon === file.truth.weapon;
    save(right ? 'solved' : 'failed', accused);
  };

  return (
    <main className="case">
      <header className="case-head">
        <a className="back" href="#/" aria-label="Back to today">
          ←
        </a>
        <h1>{files.title}</h1>
        <span className="badge">{LABEL[difficulty]}</span>
        <span className="spacer" />
        <span className="timer" aria-label={`Time: ${clock(elapsed)}`}>
          <Clock /> {clock(elapsed)}
        </span>
        <button type="button" className="link" onClick={() => setRules(!rules)} aria-expanded={rules}>
          Rules
        </button>
      </header>
      <p className="case-date">
        {longDate(date)} · Case No. {number}
      </p>

      {rules && (
        <section className="card">
          <Rules />
        </section>
      )}

      <section className="card brief">
        <p className="story">{files.story}</p>
        <p>
          <strong>The brief.</strong> {files.brief}{' '}
          <em>
            {file.clues.some((clue) => clue.kind === 'secret')
              ? 'Innocent people lie only to hide a secret of their own. The killer lies at least once.'
              : 'Innocent people never lie. The killer lies at least once.'}
          </em>
        </p>
      </section>

      <div className="columns">
        <div className="main-col">
        <section className="card files">
          <div className="tabs" role="tablist">
            {(['statements', 'logs', 'forensics'] as const).map((name) => (
              <button
                key={name}
                type="button"
                role="tab"
                aria-selected={tab === name}
                className={tab === name ? 'tab selected' : 'tab'}
                onClick={() => setTab(name)}
              >
                {capital(name)}
              </button>
            ))}
          </div>
          {tab === 'statements' && (
            <div role="tabpanel">
              {files.statements.map((statement) => (
                <article key={statement.suspect} className="statement">
                  <h3>
                    {statement.name} <span>· {statement.about}</span>
                  </h3>
                  <p>“{statement.text}”</p>
                </article>
              ))}
            </div>
          )}
          {tab === 'logs' && (
            <div role="tabpanel">
              {files.logs.length === 0 && <p className="hint">Nothing was recorded tonight.</p>}
              <table className="logs">
                <tbody>
                  {files.logs.map((line, index) => (
                    <tr key={index}>
                      <th scope="row">{line.time}</th>
                      <td>{line.text}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="hint">A camera line is a sighting, not a head-count.</p>
            </div>
          )}
          {tab === 'forensics' && (
            <div role="tabpanel">
              <ul className="forensics">
                {files.forensics.map((line, index) => (
                  <li key={index}>{line}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
        <HousePlan setting={setting} />
        </div>

        <div className="side">
          <NotebookGrid setting={setting} notebook={notebook} onChange={changeNotebook} />
          <section className="card accuse">
            <h2>Accuse</h2>
            <label>
              <span className="sr">Killer</span>
              <select value={killer} onChange={(e) => { setKiller(e.target.value); setConfirming(false); }}>
                <option value="">Killer</option>
                {setting.suspects.map((suspect, index) => (
                  <option key={suspect.name} value={index}>{suspect.name}</option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr">Room</span>
              <select value={room} onChange={(e) => { setRoom(e.target.value); setConfirming(false); }}>
                <option value="">Room</option>
                {setting.rooms.map((r, index) => (
                  <option key={r.id} value={index}>{capital(r.name)}</option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr">Weapon</span>
              <select value={weapon} onChange={(e) => { setWeapon(e.target.value); setConfirming(false); }}>
                <option value="">Weapon</option>
                {setting.weapons.map((w, index) => (
                  <option key={w.name} value={index}>{capital(w.name)}</option>
                ))}
              </select>
            </label>
            {confirming && ready ? (
              <div className="confirm">
                <p>
                  Accuse {setting.suspects[Number(killer)]!.name}, in the{' '}
                  {setting.rooms[Number(room)]!.name}, with the {setting.weapons[Number(weapon)]!.name}?
                </p>
                <button type="button" className="button" onClick={accuse}>
                  Yes, accuse
                </button>
                <button type="button" className="button quiet" onClick={() => setConfirming(false)}>
                  Not yet
                </button>
              </div>
            ) : (
              <button type="button" className="button wide" disabled={!ready} onClick={() => setConfirming(true)}>
                Make accusation
              </button>
            )}
            <p className="note left">One attempt only.</p>
          </section>
        </div>
      </div>
    </main>
  );
}

function Result({ file, progress, number }: { file: Case; progress: Progress; number: number }) {
  const { setting, difficulty } = file;
  const [copied, setCopied] = useState(false);
  // The accusation is made at the bottom of a long page; the verdict is at the top.
  useEffect(() => {
    // Braces matter: newer browsers return a promise from scrollTo, and an
    // effect that returns anything but a clean-up function is an error.
    window.scrollTo(0, 0);
  }, []);
  const solved = progress.status === 'solved';
  const today = todayIST();
  const isToday = progress.date === today;
  const run = streak(today);

  const steps = file.explanation.slice(0, -1);
  const answer = file.explanation[file.explanation.length - 1]!.text;

  // The link is what brings the next player in, so it goes on every result.
  // It is read from the page itself, so it follows the site to a new address.
  const link = `${window.location.origin}${window.location.pathname}`;
  const share =
    `Murder Mystery No. ${number} · ${LABEL[difficulty]} · ${file.depth} steps\n` +
    (solved ? `Solved in ${clock(progress.elapsed)}` : 'Wrong accusation') +
    (isToday && progress.playedOn === today ? ` · streak ${run}` : '') +
    `\n${link}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(share);
      setCopied(true);
    } catch {
      // No clipboard here; the text is on the page to select by hand.
      setCopied(false);
    }
  };

  const next = DIFFICULTIES.find((d) => {
    const other = getProgress(progress.date, d);
    const locked = d === 'impossible' && !impossibleOpen();
    return d !== difficulty && !locked && (other === undefined || other.status === 'open');
  });

  const accused = progress.accused;
  return (
    <main className="result">
      <p className="stamp-row">
        <span className={solved ? 'stamp' : 'stamp cold'}>{solved ? 'Case closed' : 'Case cold'}</span>
      </p>
      <h1>{answer}</h1>
      <p className="dateline">
        {solved ? 'Correct' : 'Wrong'} · {solved ? 'solved in' : 'after'} {clock(progress.elapsed)}
        {isToday && progress.playedOn === today ? ` · streak ${run}` : ''}
      </p>
      {!solved && accused !== undefined && (
        <p className="strap">
          You accused {setting.suspects[accused.killer]?.name ?? 'someone'}, in the {setting.rooms[accused.room]?.name ?? 'house'},
          with the {setting.weapons[accused.weapon]?.name ?? 'weapon'}.
        </p>
      )}

      <section className="card">
        <h2>How it unravels</h2>
        <p className="note left">A {file.depth}-step case.</p>
        <ol className="unravel">
          {steps.map((line, index) => (
            <li key={index}>
              {line.text}
              {line.working.length > 0 && (
                <details className="working">
                  <summary>Show the working ({line.working.length} steps)</summary>
                  <ol>
                    {line.working.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ol>
                </details>
              )}
            </li>
          ))}
        </ol>
      </section>

      <div className="pair">
        <section className="card">
          <span className="label">Share</span>
          <pre className="share">{share}</pre>
          <button type="button" className="button quiet" onClick={copy}>
            {copied ? 'Copied' : 'Copy result'}
          </button>
        </section>
        <section className="card">
          <span className="label">Next</span>
          {next !== undefined ? (
            <>
              <p className="next">
                {LABEL[next]} is still open{isToday ? ' today' : ' for this date'}.
              </p>
              <a className="button" href={`#/case/${number}/${next}`}>
                Try {next}
              </a>
            </>
          ) : (
            <>
              <p className="next">
                {isToday ? 'That is today’s file closed. A new case at midnight, India time.' : 'Every level is closed for this date.'}
              </p>
              <a className="button" href="#/archive">
                Open the archive
              </a>
            </>
          )}
        </section>
      </div>
      <p className="center">
        <a href="#/">← {isToday ? 'Back to today' : 'Today’s case'}</a>
      </p>
    </main>
  );
}

function Clock() {
  return (
    <svg className="clock" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="6.2" />
      <path d="M8 4.6V8l2.3 1.5" />
    </svg>
  );
}
