import { describe, expect, it, vi } from 'vitest';
import { callConnectedAt, sendCallAction } from './call-lifecycle.js';
import { callLogLabel } from './call-log.js';

describe('call lifecycle', () => {
  it('talking time starts when the second person joins', () => {
    const at = (s: number) => new Date(Date.UTC(2026, 11, 23, 10, 0, s)).toISOString();
    expect(callConnectedAt({ participants: [{ joinedAt: at(0) }, { joinedAt: null }] })).toBeNull();
    expect(
      callConnectedAt({
        participants: [{ joinedAt: at(20) }, { joinedAt: at(0) }, { joinedAt: at(40) }],
      })?.toISOString(),
    ).toBe(at(20));
    expect(
      callConnectedAt({
        participants: [{ joinedAt: at(0) }],
        guests: [{ joinedAt: at(9) }],
      })?.toISOString(),
    ).toBe(at(9));
  });

  it('sends a hang-up again until it gets through, but not after a final answer', async () => {
    const lost = vi
      .fn()
      .mockRejectedValueOnce(new Error('network'))
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue('ok');
    expect(await sendCallAction(lost, () => false, [1, 1, 1])).toBe('ok');
    expect(lost).toHaveBeenCalledTimes(3);
    const refused = vi.fn().mockRejectedValue(new Error('over'));
    expect(await sendCallAction(refused, () => true, [1, 1])).toBeNull();
    expect(refused).toHaveBeenCalledTimes(1);
    const down = vi.fn().mockRejectedValue(new Error('network'));
    expect(await sendCallAction(down, () => false, [1, 1])).toBeNull();
    expect(down).toHaveBeenCalledTimes(3);
  });

  it('names why an outgoing call was not answered', () => {
    const label = (reason: Parameters<typeof callLogLabel>[0]['reason']) =>
      callLogLabel({ direction: 'outgoing', outcome: 'unanswered', reason });
    expect(label('cancelled')).toBe('Cancelled');
    expect(label('declined')).toBe('Declined');
    expect(label('busy')).toBe('Busy');
    expect(label('unreachable')).toBe('Unreachable');
    expect(label(undefined)).toBe('No answer');
  });
});
