import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "./button";
import { isModuleLoadError, reloadWorkspace } from "../../lib/reloadWorkspace";
import { parseFriendlyError } from "../../lib/firebase";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
  moduleLoadFailed: boolean;
  reloading: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: "", moduleLoadFailed: false, reloading: false };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: parseFriendlyError(error), moduleLoadFailed: isModuleLoadError(error), reloading: false };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Currio ErrorBoundary:", error.message, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="page">
          <div className="card stack max-w-lg mx-auto mt-16" role="alert">
            <h1>{this.state.moduleLoadFailed ? "Currio needs a reload" : "Something went wrong"}</h1>
            <p className="text-sm">{this.state.moduleLoadFailed ? "A workspace file could not load. This can happen after an update or a connection interruption. Reload to request the latest version. Your saved data and locally stored drafts will not be cleared." : this.state.message}</p>
            <Button disabled={this.state.reloading} onClick={() => {
              this.setState({ reloading: true });
              void reloadWorkspace();
            }}>{this.state.reloading ? "Checking for updates…" : "Reload Currio"}</Button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
