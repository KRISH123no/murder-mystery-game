import { caseNumber, today as todayIST } from '../engine/daily';
import { DIFFICULTIES } from '../engine/model';
import { getCase } from './cases';
import { ABOUT, clock, days, LABEL, longDate } from './format';
import { getProgress, hardSolved, IMPOSSIBLE_AFTER, impossibleOpen, streak, totals, useSaved } from './store';

export function Home() {
  useSaved();
  const today = todayIST();
  const number = caseNumber(today);
  const title = getCase(today, 'easy').files.title;
  const sum = totals();

  return (
    <main>
      <section className="hero">
        <p className="dateline">
          {longDate(today)} · Case No. {number}
        </p>
        <h1>A new murder every morning.</h1>
        <p className="strap">Three files. One killer. Find the killer, the room and the weapon.</p>
      </section>

      <section className="card today">
        <div className="today-head">
          <h2>Today: {title}</h2>
          <p className="note">Same case for every detective</p>
        </div>
        <div className="tiers">
          {DIFFICULTIES.map((difficulty) => {
            if (difficulty === 'impossible' && !impossibleOpen()) {
              const left = IMPOSSIBLE_AFTER - hardSolved();
              return (
                <div key={difficulty} className="tier locked" aria-disabled="true">
                  <span className="tier-name">{LABEL[difficulty]}</span>
                  <span className="tier-about">{ABOUT[difficulty]}</span>
                  <span className="tier-status">
                    Solve {left} more hard {left === 1 ? 'case' : 'cases'} to open
                  </span>
                </div>
              );
            }
            const progress = getProgress(today, difficulty);
            const status = progress?.status;
            return (
              <a
                key={difficulty}
                className={`tier ${status ?? 'new'}`}
                href={`#/case/${number}/${difficulty}`}
              >
                <span className="tier-name">{LABEL[difficulty]}</span>
                <span className="tier-about">{ABOUT[difficulty]}</span>
                <span className="tier-status">
                  {status === 'solved' && `✓ Solved ${clock(progress!.elapsed)}`}
                  {status === 'failed' && '✗ Wrong accusation'}
                  {status === 'open' && 'Open case'}
                  {status === undefined && 'Not started'}
                </span>
              </a>
            );
          })}
        </div>
      </section>

      <section className="figures">
        <div className="card figure">
          <span className="label">Streak</span>
          <span className="value">{days(streak(today))}</span>
        </div>
        <div className="card figure">
          <span className="label">Cases closed</span>
          <span className="value">{sum.solved}</span>
        </div>
        <div className="card figure">
          <span className="label">Accuracy</span>
          <span className="value">{sum.accuracy === null ? '—' : `${sum.accuracy}%`}</span>
        </div>
      </section>
    </main>
  );
}
