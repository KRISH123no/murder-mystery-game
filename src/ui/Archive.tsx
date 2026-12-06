import { useState } from 'react';
import { caseNumber, EPOCH, today as todayIST } from '../engine/daily';
import { DIFFICULTIES } from '../engine/model';
import { getCase } from './cases';
import { clock, LABEL, longDate, MONTHS } from './format';
import { allProgress, getProgress, impossibleOpen, useSaved } from './store';

const pad = (n: number) => String(n).padStart(2, '0');

export function Archive({ month }: { month: string | null }) {
  useSaved();
  const today = todayIST();
  const shown = month ?? today.slice(0, 7);
  const year = Number(shown.slice(0, 4));
  const monthIndex = Number(shown.slice(5, 7)) - 1;
  const [picked, setPicked] = useState<string | null>(null);

  const first = new Date(Date.UTC(year, monthIndex, 1));
  const length = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  // Monday first, as the mockup has it.
  const lead = (first.getUTCDay() + 6) % 7;

  const step = (by: number) => {
    const d = new Date(Date.UTC(year, monthIndex + by, 1));
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
  };
  const earlier = step(-1) >= EPOCH.slice(0, 7);
  const later = step(1) <= today.slice(0, 7);

  const cells: (string | null)[] = [];
  for (let i = 0; i < lead; i++) cells.push(null);
  for (let day = 1; day <= length; day++) cells.push(`${shown}-${pad(day)}`);

  return (
    <main>
      <div className="archive-head">
        <div className="month">
          {earlier ? <a href={`#/archive/${step(-1)}`} aria-label="Earlier month">‹</a> : <span className="off">‹</span>}
          <h1>
            {MONTHS[monthIndex]} {year}
          </h1>
          {later ? <a href={`#/archive/${step(1)}`} aria-label="Later month">›</a> : <span className="off">›</span>}
        </div>
        <p className="note">Archive cases don’t count toward your streak</p>
      </div>

      <section className="card">
        <div className="calendar">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => (
            <span key={day} className="weekday">{day}</span>
          ))}
          {cells.map((date, index) => {
            if (date === null) return <span key={`blank-${index}`} />;
            if (date < EPOCH || date > today) {
              return (
                <span key={date} className="day off">
                  {Number(date.slice(8))}
                </span>
              );
            }
            const records = DIFFICULTIES.map((d) => getProgress(date, d));
            const cleared = DIFFICULTIES.filter((_, i) => records[i]?.status === 'solved');
            const wrong = records.some((r) => r?.status === 'failed');
            const state = cleared.length > 0 ? 'solved' : wrong ? 'failed' : '';
            return (
              <button
                key={date}
                type="button"
                className={`day ${state}${date === today ? ' today' : ''}${picked === date ? ' picked' : ''}`}
                onClick={() => setPicked(picked === date ? null : date)}
                aria-label={`${longDate(date)}${cleared.length > 0 ? `, cleared ${cleared.map((d) => LABEL[d]).join(', ')}` : ''}`}
              >
                <span>{Number(date.slice(8))}</span>
                <span className="letters">{cleared.map((d) => LABEL[d][0]).join(' ')}</span>
              </button>
            );
          })}
        </div>
        <p className="note left">Green = solved · red = wrong accusation · letters show levels cleared</p>

        {picked !== null && (
          <div className="picked-day">
            <h2>
              {longDate(picked)} · Case No. {caseNumber(picked)} · {getCase(picked, 'easy').files.title}
            </h2>
            <div className="tiers small">
              {DIFFICULTIES.filter((d) => d !== 'impossible' || impossibleOpen()).map((difficulty) => {
                const progress = getProgress(picked, difficulty);
                return (
                  <a
                    key={difficulty}
                    className={`tier ${progress?.status ?? 'new'}`}
                    href={`#/case/${caseNumber(picked)}/${difficulty}`}
                  >
                    <span className="tier-name">{LABEL[difficulty]}</span>
                    <span className="tier-status">
                      {progress?.status === 'solved' && `✓ Solved ${clock(progress.elapsed)}`}
                      {progress?.status === 'failed' && '✗ Wrong accusation'}
                      {progress?.status === 'open' && 'Open case'}
                      {progress === undefined && 'Not started'}
                    </span>
                  </a>
                );
              })}
            </div>
          </div>
        )}
      </section>

      <section className="figures">
        {DIFFICULTIES.map((difficulty) => {
          const done = allProgress().filter((p) => p.difficulty === difficulty && p.status !== 'open');
          return (
            <div key={difficulty} className="card figure">
              <span className="label">{LABEL[difficulty]}</span>
              <span className="value">
                {done.filter((p) => p.status === 'solved').length} / {done.length}
              </span>
            </div>
          );
        })}
      </section>
    </main>
  );
}
