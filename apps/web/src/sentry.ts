import * as Sentry from '@sentry/react';

let initialized = false;

/**
 * Initializes Sentry browser error tracking when `VITE_SENTRY_DSN` is configured.
 * Safe no-op in local dev or builds without a DSN.
 */
export function initSentry(): boolean {
  const dsn = import.meta.env.VITE_SENTRY_DSN?.trim();
  if (!dsn || initialized) {
    return initialized;
  }

  const release = import.meta.env.VITE_APP_VERSION?.trim();
  const environment = import.meta.env.VITE_SENTRY_ENV?.trim() || import.meta.env.MODE;

  Sentry.init({
    dsn,
    environment,
    ...(release ? { release } : {}),
    tracesSampleRate: 0,
  });

  initialized = true;
  return true;
}

/** Captures an unexpected UI exception in Sentry when configured. */
export function captureUiError(error: unknown, extra?: Record<string, unknown>): void {
  if (!initialized) return;
  Sentry.captureException(error, extra ? { extra } : undefined);
}
