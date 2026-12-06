import { today as todayIST } from '../engine/daily';
import { DIFFICULTIES } from '../engine/model';
import { clock, days, LABEL } from './format';
import { streak, totals, useSaved } from './store';

export function Stats() {
  useSaved();
  const sum = totals();
  const played = sum.solved + sum.failed;
  return (
    <main>
      <h1 className="page-title">Stats</h1>
      <section className="figures">
        <div className="card figure">
          <span className="label">Streak</span>
          <span className="value">{days(streak(todayIST()))}</span>
        </div>
        <div className="card figure">
          <span className="label">Cases closed</span>
          <span className="value">
            {sum.solved} / {played}
          </span>
        </div>
        <div className="card figure">
          <span className="label">Accuracy</span>
          <span className="value">{sum.accuracy === null ? '—' : `${sum.accuracy}%`}</span>
        </div>
      </section>
      <section className="card">
        <table className="stats-table">
          <thead>
            <tr>
              <th scope="col">Difficulty</th>
              <th scope="col">Solved</th>
              <th scope="col">Best</th>
              <th scope="col">Average</th>
            </tr>
          </thead>
          <tbody>
            {DIFFICULTIES.map((difficulty) => {
              const row = sum.byDifficulty[difficulty];
              return (
                <tr key={difficulty}>
                  <th scope="row">{LABEL[difficulty]}</th>
                  <td>
                    {row.solved} / {row.played}
                  </td>
                  <td>{row.best === null ? '—' : clock(row.best)}</td>
                  <td>{row.mean === null ? '—' : clock(row.mean)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="note left">
          Kept in this browser only. There is no account and nothing is sent anywhere.
        </p>
      </section>
    </main>
  );
}
