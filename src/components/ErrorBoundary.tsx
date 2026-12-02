import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let displayMsg = error?.message || 'An unexpected error occurred.';
    if (displayMsg.startsWith('{')) {
      try {
        const parsed = JSON.parse(displayMsg) as { error?: string; operationType?: string };
        if (parsed?.error) {
          displayMsg = parsed.error.includes('Missing or insufficient permissions')
            ? 'Permission denied while accessing your cloud wardrobe data. Please sign out and sign in again.'
            : parsed.error;
        }
      } catch {
        // keep original message
      }
    }
    return { hasError: true, message: displayMsg };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#FAF7F2] text-[#1C1917] p-6">
          <div className="max-w-md w-full bg-white border border-[#E6DFD3] rounded-lg p-6 space-y-4">
            <h1 className="font-display text-2xl font-semibold">Something went wrong</h1>
            <p className="text-sm text-[#575049]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-xs font-semibold bg-[#1C1917] text-[#FAF7F2] rounded-md"
            >
              Reload AstroColour
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
