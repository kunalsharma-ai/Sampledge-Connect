import { describe, expect, it } from 'vitest';
import { LoginRequestSchema, loginErrorMessage, SessionPolicySchema } from './index.js';

describe('loginErrorMessage', () => {
  it('uses the reason the server gave', () => {
    expect(
      loginErrorMessage({ code: 'UNAUTHENTICATED', details: { reason: 'wrong_password' } }),
    ).toBe('The password you entered is incorrect.');
    expect(
      loginErrorMessage({ code: 'UNAUTHENTICATED', details: { reason: 'account_not_found' } }),
    ).toBe('No account was found with these details.');
  });

  it('never calls a network or server failure a wrong password', () => {
    expect(loginErrorMessage({ status: 0 })).toBe(
      'Unable to connect. Please check your internet connection.',
    );
    expect(loginErrorMessage({ status: 0, timeout: true })).toMatch(/too long/);
    expect(loginErrorMessage({ status: 502, code: 'INTERNAL' })).toBe(
      'Something went wrong. Please try again.',
    );
    expect(loginErrorMessage({ status: 503, code: 'UNAVAILABLE' })).toBe(
      'Something went wrong. Please try again.',
    );
    expect(loginErrorMessage({ status: 429, code: 'RATE_LIMITED' })).toMatch(/Too many/);
  });
});

describe('LoginRequestSchema', () => {
  const base = { password: 'x', device: { deviceId: '01936f3e-1c2b-7cde-8f00-112233445566' } };
  it('normalizes the email and treats an empty workspace as none', () => {
    const r = LoginRequestSchema.parse({ ...base, email: '  Dana@Example.COM ', tenantSlug: ' ' });
    expect(r.email).toBe('dana@example.com');
    expect(r.tenantSlug).toBeUndefined();
    expect(
      LoginRequestSchema.parse({ ...base, email: 'a@b.co', tenantSlug: ' Acme ' }).tenantSlug,
    ).toBe('acme');
  });
});

describe('SessionPolicySchema', () => {
  it('accepts only the offered lengths', () => {
    expect(SessionPolicySchema.safeParse({ idleDays: 365, maxAgeDays: null }).success).toBe(true);
    expect(SessionPolicySchema.safeParse({ idleDays: 1, maxAgeDays: null }).success).toBe(false);
    expect(SessionPolicySchema.safeParse({ idleDays: 30, maxAgeDays: 9999 }).success).toBe(false);
  });
});
