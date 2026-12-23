import { Component, type ErrorInfo, type ReactNode } from 'react';
import { captureUiError } from '../sentry';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Unexpected rendering error',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Digger Rick UI crashed:', error, info.componentStack);
    captureUiError(error, { componentStack: info.componentStack });
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        style={{
          minHeight: '100dvh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          background: '#090b10',
          color: '#f1f5f9',
          fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif",
        }}
      >
        <div
          style={{
            maxWidth: 440,
            width: '100%',
            padding: '22px 24px',
            borderRadius: 12,
            background: 'linear-gradient(180deg, rgba(19, 24, 36, 0.96), rgba(11, 15, 24, 0.98))',
            border: '1px solid #334155',
            boxShadow: '0 18px 40px rgba(0, 0, 0, 0.55)',
          }}
        >
          <div style={{ fontSize: 12, letterSpacing: '0.08em', color: '#fbbf24', fontWeight: 700 }}>
            DIGGER RICK
          </div>
          <h1 style={{ margin: '8px 0 8px', fontSize: 20, color: '#f8fafc' }}>
            Cave-in on the interface
          </h1>
          <p style={{ margin: '0 0 14px', fontSize: 13.5, lineHeight: 1.5, color: '#cbd5e1' }}>
            Something unexpected broke while rendering the game UI. Your local guest runs are safely
            stored in this browser.
          </p>
          {this.state.errorMessage && (
            <pre
              style={{
                margin: '0 0 16px',
                padding: '8px 10px',
                borderRadius: 8,
                background: 'rgba(15, 23, 42, 0.8)',
                border: '1px solid #1e293b',
                color: '#fca5a5',
                fontSize: 11.5,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
            >
              {this.state.errorMessage}
            </pre>
          )}
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              padding: '9px 16px',
              borderRadius: 8,
              border: '1px solid rgba(245, 158, 11, 0.55)',
              background: '#f59e0b',
              color: '#111827',
              fontWeight: 700,
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            Reload Game
          </button>
        </div>
      </div>
    );
  }
}
