import { describe, expect, it } from 'vitest';
import { captureUiError, initSentry } from './sentry';

describe('sentry helper', () => {
  it('stays disabled and safely no-ops when VITE_SENTRY_DSN is not configured', () => {
    expect(initSentry()).toBe(false);
    expect(() => captureUiError(new Error('test crash'), { componentStack: 'App' })).not.toThrow();
  });
});
