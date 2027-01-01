import { Component, type ReactNode } from "react";

/** One broken screen shouldn't leave the whole window empty. */
export class Oops extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError = (error: Error) => ({ error });

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="cont" role="alert">
        <h1>Something broke here</h1>
        <p className="lead">Your tabs and notes are safe. {this.state.error.message}</p>
        <button className="btn agent gap16" onClick={() => location.reload()}>
          Load the window again
        </button>
      </div>
    );
  }
}
