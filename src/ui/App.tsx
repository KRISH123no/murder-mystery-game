import { useEffect, useState, type ReactNode } from 'react';
import { Archive } from './Archive';
import { CasePage } from './CasePage';
import { Home } from './Home';
import { HowToPlay } from './HowToPlay';
import { parse, type Route } from './route';
import { Stats } from './Stats';

// Hash routes, so the site is a single static file wherever it is hosted and
// a refresh on any page still finds it.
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
      <circle className="glass" cx="11.2" cy="13.8" r="2.7" />
      <path className="glass" d="M13.2 15.8l2.6 2.6" />
    </svg>
  );
}
