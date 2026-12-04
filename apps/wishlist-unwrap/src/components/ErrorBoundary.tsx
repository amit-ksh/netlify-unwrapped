import { Component } from "react";
import type { ReactNode } from "react";
import { Button } from "@unwrapped/ui";
import { StateView } from "./StateView";

interface State {
  failed: boolean;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <StateView
        emoji="🎀"
        title="Oops, we dropped the parcel"
        actions={
          <>
            <Button onClick={() => location.reload()}>Reload the page</Button>
            <Button variant="secondary" onClick={() => location.assign("/")}>
              Go home
            </Button>
          </>
        }
      >
        Something unexpected went wrong. Reloading usually sorts it out.
      </StateView>
    );
  }
}
