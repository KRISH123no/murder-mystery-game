import { Component, type ErrorInfo, type ReactNode } from 'react';
import { clearSaved } from './store';

// Without this, any error while drawing a page leaves the player looking at a
// blank screen with no way out. The likeliest cause is saved progress that has
// been edited or corrupted, so the way out offered is to forget it.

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

  private reset = (): void => {
    clearSaved();
    window.location.hash = '#/';
    this.setState({ failed: false });
  };

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="page">
        <main className="prose">
          <h1>Something went wrong</h1>
          <p>
            This page could not be drawn. The usual cause is saved progress in this browser that
            has been damaged.
          </p>
          <p>
            <button type="button" className="button" onClick={this.reset}>
              Clear saved progress and start again
            </button>
          </p>
          <p className="note left">
            That removes your streak and past results on this device. Today’s case is unaffected.
          </p>
        </main>
      </div>
    );
  }
}
