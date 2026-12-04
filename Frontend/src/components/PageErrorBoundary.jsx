import { Component } from "react";

export default class PageErrorBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    console.error("Page rendering failed:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="p-6">
          <section
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-5 text-red-800"
          >
            <h1 className="font-semibold">This page could not be displayed.</h1>
            <p className="mt-1 text-sm">
              The rest of the application is still available.
            </p>
            <button
              type="button"
              className="mt-4 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800"
              onClick={() => this.setState({ hasError: false })}
            >
              Try again
            </button>
          </section>
        </main>
      );
    }

    return this.props.children;
  }
}
