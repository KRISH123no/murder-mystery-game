import { useEffect, useState, type ReactNode } from 'react';
import { DIFFICULTIES, type Difficulty } from '../engine/model';
import { Archive } from './Archive';
import { CasePage } from './CasePage';
import { Home } from './Home';
import { HowToPlay } from './HowToPlay';
import { Stats } from './Stats';

type Route =
  | { page: 'home' }
  | { page: 'case'; number: number; difficulty: Difficulty }
  | { page: 'archive'; month: string | null }
  | { page: 'how' }
  | { page: 'stats' };

// Hash routes, so the site is a single static file wherever it is hosted and
// a refresh on any page still finds it.
function parse(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts[0] === 'case') {
    const number = Number(parts[1]);
    const difficulty = parts[2] as Difficulty;
    if (Number.isInteger(number) && DIFFICULTIES.includes(difficulty)) {
      return { page: 'case', number, difficulty };
    }
  }
  if (parts[0] === 'archive') {
    return { page: 'archive', month: /^\d{4}-\d{2}$/.test(parts[1] ?? '') ? parts[1]! : null };
  }
  if (parts[0] === 'how') return { page: 'how' };
  if (parts[0] === 'stats') return { page: 'stats' };
  return { page: 'home' };
}

export function App() {
  const [route, setRoute] = useState<Route>(() => parse(window.location.hash));
  useEffect(() => {
    const onChange = () => {
      setRoute(parse(window.location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  if (route.page === 'case') {
    return (
      <div className="page">
        <CasePage key={`${route.number}:${route.difficulty}`} number={route.number} difficulty={route.difficulty} />
      </div>
    );
  }
  let body: ReactNode;
  if (route.page === 'archive') body = <Archive month={route.month} />;
  else if (route.page === 'how') body = <HowToPlay />;
  else if (route.page === 'stats') body = <Stats />;
  else body = <Home />;

  return (
    <div className="page">
      <header className="masthead">
        <a className="brand" href="#/">
          <Folder />
          <span>Murder Mystery</span>
        </a>
        <nav>
          <a href="#/how" aria-current={route.page === 'how' ? 'page' : undefined}>How to play</a>
          <a href="#/archive" aria-current={route.page === 'archive' ? 'page' : undefined}>Archive</a>
          <a href="#/stats" aria-current={route.page === 'stats' ? 'page' : undefined}>Stats</a>
        </nav>
      </header>
      {body}
    </div>
  );
}

export function Folder() {
  return (
    <svg className="folder" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 6.5h6.5l2 2.5H21v10.5H3z" />
    </svg>
  );
}
