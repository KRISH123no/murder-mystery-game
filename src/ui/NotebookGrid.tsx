import { useState } from 'react';
import type { Setting } from '../engine/setting';
import { hourLabel } from '../engine/setting';
import type { Notebook } from './store';

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function NotebookGrid({
  setting,
  notebook,
  onChange,
}: {
  setting: Setting;
  notebook: Notebook;
  onChange: (next: Notebook) => void;
}) {
  const [open, setOpen] = useState<{ suspect: number; slot: number } | null>(null);
  const key = open === null ? '' : `${open.suspect}:${open.slot}`;

  const setRoom = (room: number | null) => {
    const rooms = { ...notebook.rooms };
    const lies = { ...notebook.lies };
    if (room === null) {
      delete rooms[key];
      delete lies[key];
    } else {
      rooms[key] = room;
    }
    onChange({ ...notebook, rooms, lies });
    if (room === null) setOpen(null);
  };
  const toggleLie = () => {
    const lies = { ...notebook.lies };
    if (lies[key]) delete lies[key];
    else lies[key] = true;
    onChange({ ...notebook, lies });
  };
  const toggleCrossed = (suspect: number) => {
    const crossed = notebook.crossed.includes(suspect)
      ? notebook.crossed.filter((s) => s !== suspect)
      : [...notebook.crossed, suspect];
    onChange({ ...notebook, crossed });
  };

  return (
    <section className="card notebook">
      <h2>Notebook</h2>
      <div className="grid-scroll">
        <table>
          <thead>
            <tr>
              <td />
              {setting.hours.map((hour) => (
                <th key={hour} scope="col">
                  {hourLabel(hour)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {setting.suspects.map((suspect, s) => (
              <tr key={suspect.name}>
                <th scope="row">
                  <button
                    type="button"
                    className={notebook.crossed.includes(s) ? 'name crossed' : 'name'}
                    onClick={() => toggleCrossed(s)}
                    aria-pressed={notebook.crossed.includes(s)}
                    title="Cross this suspect out"
                  >
                    {suspect.name}
                  </button>
                </th>
                {setting.hours.map((hour, t) => {
                  const cell = `${s}:${t}`;
                  const room = notebook.rooms[cell];
                  const lie = notebook.lies[cell] === true;
                  const active = open?.suspect === s && open.slot === t;
                  return (
                    <td key={hour}>
                      <button
                        type="button"
                        className={`cell${lie ? ' lie' : ''}${active ? ' active' : ''}`}
                        onClick={() => setOpen(active ? null : { suspect: s, slot: t })}
                        aria-label={`${suspect.name} at ${hourLabel(hour)}: ${
                          room === undefined ? 'unknown' : (setting.rooms[room]?.name ?? '?')
                        }${lie ? ', marked as a lie' : ''}`}
                      >
                        {room === undefined ? '?' : capital((setting.rooms[room]?.name ?? '?'))}
                        {lie && ' ✗'}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {open === null ? (
        <p className="hint">Tap a cell to note a room. Tap a name to cross someone out.</p>
      ) : (
        <div className="picker">
          <p>
            {setting.suspects[open.suspect]!.name} at {hourLabel(setting.hours[open.slot]!)}
          </p>
          <div className="choices">
            {setting.rooms.map((room, r) => (
              <button
                key={room.id}
                type="button"
                className={notebook.rooms[key] === r ? 'chosen' : ''}
                onClick={() => setRoom(r)}
              >
                {capital(room.name)}
              </button>
            ))}
            <button type="button" onClick={() => setRoom(null)}>
              Unknown
            </button>
          </div>
          {notebook.rooms[key] !== undefined && (
            <label className="lie-toggle">
              <input type="checkbox" checked={notebook.lies[key] === true} onChange={toggleLie} />
              This was claimed, and it is a lie
            </label>
          )}
        </div>
      )}
    </section>
  );
}
