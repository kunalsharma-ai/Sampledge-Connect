import { describe, expect, it } from 'vitest';
import { answeredToast } from './request-answer';

describe('answeredToast', () => {
  it('says connected only when the server connected them', () => {
    expect(answeredToast({}, true, 'Riya').title).toBe('You and Riya are connected');
    expect(answeredToast({ status: 'accepted' }, true, 'Riya').tone).toBe('success');
  });
  it('says so when the request was taken back in the meantime', () => {
    for (const accept of [true, false])
      expect(answeredToast({ status: 'cancelled' }, accept, 'Riya').title).toMatch(
        /took the request back/,
      );
  });
  it('knows an answer given earlier on another device', () => {
    expect(answeredToast({ status: 'declined' }, true, 'Riya').title).toMatch(/already declined/);
    expect(answeredToast({ status: 'declined' }, false, 'Riya').title).toBe('Request declined');
  });
});
