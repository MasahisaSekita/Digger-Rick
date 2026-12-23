import * as Sentry from '@sentry/react';

let initialized = false;

function buildTracePropagationTargets(): Array<string | RegExp> {
  const targets: Array<string | RegExp> = [
    /^\//,
    /^http:\/\/localhost:8080/,
    /^http:\/\/127\.0\.0\.1:8080/,
  ];
  const apiBase = import.meta.env.VITE_API_BASE_URL?.trim();
  if (apiBase) {
    try {
      targets.push(new URL(apiBase).origin);
    } catch {
      // Ignore malformed env URL; apiClient handles fallback
    }
  }
  return targets;
}

/**
 * Initializes Sentry browser monitoring (errors, tracing, Session Replay, and console logs)
 * when `VITE_SENTRY_DSN` is configured. Safe no-op when unset.
 */
export function initSentry(): boolean {
  if (import.meta.env.MODE === 'test') {
    return false;
  }
  const dsn = import.meta.env.VITE_SENTRY_DSN?.trim();
  if (!dsn || initialized) {
    return initialized;
  }

  const isDev = Boolean(import.meta.env.DEV);
  const release = import.meta.env.VITE_APP_VERSION?.trim() || 'digger-rick-web@0.1.0';
  const environment = import.meta.env.VITE_SENTRY_ENV?.trim() || import.meta.env.MODE;

  Sentry.init({
    dsn,
    environment,
    release,
    integrations: [
      Sentry.browserTracingIntegration(),
      Sentry.replayIntegration(),
      Sentry.consoleLoggingIntegration({ levels: ['warn', 'error'] }),
    ],
    tracesSampleRate: isDev ? 1.0 : 0.1,
    tracePropagationTargets: buildTracePropagationTargets(),
    replaysSessionSampleRate: 0.1,
    replaysOnErrorSampleRate: 1.0,
    dataCollection: {
      userInfo: false,
    },
  });

  initialized = true;
  return true;
}

/** Captures an unexpected UI exception in Sentry when configured. */
export function captureUiError(error: unknown, extra?: Record<string, unknown>): void {
  if (!initialized) return;
  Sentry.captureException(error, extra ? { extra } : undefined);
}
