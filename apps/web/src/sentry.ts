import * as Sentry from '@sentry/react';

let initialized = false;

/**
 * Initializes lightweight Sentry browser error tracking when `VITE_SENTRY_DSN` is configured.
 * Omits Replay, BrowserTracing, and Console integrations so zero PerformanceObservers or loop
 * wrappers run during high-FPS gameplay. Safe no-op when unset or running tests.
 */
export function initSentry(): boolean {
  if (import.meta.env.MODE === 'test') {
    return false;
  }
  const dsn = import.meta.env.VITE_SENTRY_DSN?.trim();
  if (!dsn || initialized) {
    return initialized;
  }

  const release = import.meta.env.VITE_APP_VERSION?.trim() || 'digger-rick-web@0.1.0';
  const environment = import.meta.env.VITE_SENTRY_ENV?.trim() || import.meta.env.MODE;

  Sentry.init({
    dsn,
    environment,
    release,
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
