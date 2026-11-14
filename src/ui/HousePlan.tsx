import type { Setting } from '../engine/setting';

// The doors rule is half the game, so the player has to be able to see the
// doors. Rooms sit where the data file puts them; only the rooms open in this
// case are drawn.

const W = 124;
const H = 46;
const GAP_X = 34;
const GAP_Y = 30;

export function HousePlan({ setting }: { setting: Setting }) {
  const xs = setting.rooms.map((room) => room.x);
  const ys = setting.rooms.map((room) => room.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const at = (index: number) => {
    const room = setting.rooms[index]!;
    return {
      x: (room.x - minX) * (W + GAP_X) + 2,
      y: (room.y - minY) * (H + GAP_Y) + 2,
    };
  };
  const width = (Math.max(...xs) - minX) * (W + GAP_X) + W + 4;
  const height = (Math.max(...ys) - minY) * (H + GAP_Y) + H + 4;

  const summary = setting.doors
    .map(([a, b]) => `${setting.rooms[a]!.name} to ${setting.rooms[b]!.name}`)
    .join(', ');

  return (
    <section className="card plan">
      <h2>The house</h2>
      <div className="plan-scroll">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ maxWidth: width, minWidth: Math.min(width, 440) }}
        role="img"
        aria-label={`Doors: ${summary}.`}
      >
        {setting.doors.map(([a, b]) => {
          const p = at(a);
          const q = at(b);
          return (
            <line
              key={`${a}-${b}`}
              x1={p.x + W / 2}
              y1={p.y + H / 2}
              x2={q.x + W / 2}
              y2={q.y + H / 2}
              className="door"
            />
          );
        })}
        {setting.rooms.map((room, index) => {
          const p = at(index);
          return (
            <g key={room.id}>
              <rect x={p.x} y={p.y} width={W} height={H} rx={8} className="room" />
              <text x={p.x + W / 2} y={p.y + H / 2 + 5} textAnchor="middle" className="room-name">
                {room.name}
              </text>
              {room.camera && <circle cx={p.x + W - 12} cy={p.y + 12} r={4.5} className="camera" />}
              {room.keycard && (
                <rect x={p.x + W - 17} y={p.y + 7} width={9} height={9} rx={1.5} className="lock" />
              )}
            </g>
          );
        })}
      </svg>
      </div>
      <p className="legend">
        <span className="dot" /> camera
        <span className="square" /> door log
        <span className="line" /> a door: one hour to walk through
      </p>
    </section>
  );
}
