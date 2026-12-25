import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "./button";
import { parseFriendlyError } from "../../lib/firebase";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: parseFriendlyError(error) };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("StudyOS ErrorBoundary:", error.message, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="page">
          <div className="card stack max-w-lg mx-auto mt-16" role="alert">
            <h1>Something went wrong</h1>
            <p className="text-sm">{this.state.message}</p>
            <Button onClick={() => location.reload()}>Reload StudyOS</Button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
