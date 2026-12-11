import { caseNumber, today as todayIST } from '../engine/daily';
import { DIFFICULTIES, type Difficulty } from '../engine/model';
import type { ReactNode } from 'react';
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
                <div key={difficulty} className={`tier tier-${difficulty} locked`} aria-disabled="true">
                  <TierName difficulty={difficulty} />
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
                className={`tier tier-${difficulty} ${status ?? 'new'}`}
                href={`#/case/${number}/${difficulty}`}
              >
                <TierName difficulty={difficulty} />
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
        <Figure icon={<Flame />} label="Streak" value={days(streak(today))} />
        <Figure icon={<Closed />} label="Cases closed" value={String(sum.solved)} />
        <Figure icon={<Target />} label="Accuracy" value={sum.accuracy === null ? '—' : `${sum.accuracy}%`} />
      </section>
    </main>
  );
}

/** One pip for each step up, so the levels read at a glance as well as by colour. */
function TierName({ difficulty }: { difficulty: Difficulty }) {
  const pips = DIFFICULTIES.indexOf(difficulty) + 1;
  return (
    <span className="tier-name">
      {LABEL[difficulty]}
      <span className="pips" aria-hidden="true">
        {Array.from({ length: pips }, (_, i) => (
          <i key={i} />
        ))}
      </span>
    </span>
  );
}

function Figure({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="card figure">
      <span className="figure-icon" aria-hidden="true">
        {icon}
      </span>
      <span className="figure-text">
        <span className="label">{label}</span>
        <span className="value">{value}</span>
      </span>
    </div>
  );
}

function Flame() {
  return (
    <svg viewBox="0 0 24 24">
      <path d="M12 3c.5 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.2 1-3.7 2.3-4.8.2 1.6.9 2.6 2 3.1C11 9 11 6 12 3z" />
    </svg>
  );
}

function Closed() {
  return (
    <svg viewBox="0 0 24 24">
      <rect x="4.5" y="4.5" width="15" height="15" rx="2.5" />
      <path d="M8.5 12.2l2.4 2.4 4.8-5" />
    </svg>
  );
}

function Target() {
  return (
    <svg viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="12" cy="12" r="0.9" className="dot" />
    </svg>
  );
}
