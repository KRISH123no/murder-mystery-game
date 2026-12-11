// GitHub Pages cannot send the header that stops another site showing this one
// inside a frame, and the rule is ignored when it is written in the page. So a
// framed copy of the game draws this instead: nothing to play, and a way here.

export function isFramed(): boolean {
  return window.self !== window.top;
}

export function Framed() {
  const { origin, pathname } = window.location;
  return (
    <div className="page">
      <main className="prose">
        <h1>Murder Mystery</h1>
        <p>This game can only be played on its own site.</p>
        <p>
          <a className="button" href="./" target="_blank" rel="noopener">
            Open the game
          </a>
        </p>
        <p className="note left">{origin + pathname}</p>
      </main>
    </div>
  );
}
