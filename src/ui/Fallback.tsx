import { Component, type ErrorInfo, type ReactNode } from 'react';
import { clearSaved } from './store';

// Without this, any error while drawing a page leaves the player looking at a
// blank screen with no way out. The first way out offered keeps saved progress:
// a bad link can break a page too, and whoever sent it must not be able to
// talk a player into wiping their streak.

interface State {
  failed: boolean;
}

export class Fallback extends Component<{ children: ReactNode }, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // Kept in the console for anyone debugging; nothing is sent anywhere.
    console.error('Murder Mystery could not draw this page', error, info.componentStack);
  }

  override componentDidMount(): void {
    window.addEventListener('hashchange', this.retry);
  }

  override componentWillUnmount(): void {
    window.removeEventListener('hashchange', this.retry);
  }

  // Going to another page is a fresh start: one bad link must not stick.
  private retry = (): void => {
    if (this.state.failed) this.setState({ failed: false });
  };

  private home = (): void => {
    window.location.hash = '#/';
    this.setState({ failed: false });
  };

  private reset = (): void => {
    clearSaved();
    this.home();
  };

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="page">
        <main className="prose">
          <h1>Something went wrong</h1>
          <p>This page could not be drawn. Your saved progress is safe.</p>
          <p>
            <button type="button" className="button" onClick={this.home}>
              Go to today’s case
            </button>
          </p>
          <p className="note left">
            If today’s case shows this message too, the progress saved in this browser may be damaged.
            Clearing it removes your streak and past results on this device.
          </p>
          <p>
            <button type="button" className="button quiet" onClick={this.reset}>
              Clear saved progress
            </button>
          </p>
        </main>
      </div>
    );
  }
}
