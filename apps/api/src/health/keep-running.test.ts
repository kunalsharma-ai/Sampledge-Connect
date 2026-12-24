import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { drainFailures } from './jobs.js';
import { keepRunning } from './keep-running.js';

afterEach(() => vi.restoreAllMocks());

describe('an error nobody handled', () => {
  it('is counted every time and logged once a second, instead of ending the process', () => {
    // Kept away from the real process: the test runner has its own handler.
    const on = vi.spyOn(process, 'on').mockReturnValue(process);
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    keepRunning();
    const [event, handler] = on.mock.calls[0]! as unknown as [string, (e: unknown) => void];
    expect(event).toBe('unhandledRejection');
    drainFailures();
    for (let i = 0; i < 3; i++) handler(new Error('cache is away'));
    expect(drainFailures().get('unhandled')).toBe(3);
    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0]![0]).toContain('cache is away');
    // Exceptions still end it.
    expect(on.mock.calls.map((c) => c[0])).not.toContain('uncaughtException');
  });
});
