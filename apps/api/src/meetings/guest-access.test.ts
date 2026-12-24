import { describe, expect, it } from 'vitest';
import { addToCalendarLinks } from '@sampledge/contracts';
import { isPrivateHost } from './guests.service.js';
import { guestCodeEmail, guestEmail, rsvpUrl } from './guest-email.js';
import { linkSettings } from './guest-access.js';

describe('guest access', () => {
  it('spots addresses outsiders cannot open', () => {
    for (const h of [
      'localhost',
      '127.0.0.1',
      '10.0.0.5',
      '192.168.1.20',
      '172.20.1.1',
      'box.local',
      '[::1]',
    ])
      expect(isPrivateHost(h), h).toBe(true);
    for (const h of ['connect.acme.com', '203.0.113.7', '172.32.0.1', 'fcbarcelona.com'])
      expect(isPrivateHost(h), h).toBe(false);
  });

  it('defaults: link on, no email code, lobby, no passcode, unlocked', () => {
    expect(linkSettings(null)).toEqual({
      nonce: '',
      enabled: true,
      verifyEmail: false,
      admission: 'lobby',
      passcode: null,
      locked: false,
    });
    // Saved before these settings existed: the new ones take their defaults.
    expect(
      linkSettings({
        guestLink: { nonce: 'n', enabled: true, verifyEmail: true, updatedAt: new Date() },
      }),
    ).toMatchObject({ verifyEmail: true, admission: 'lobby', locked: false });
  });

  it('add-to-calendar links for Google, Outlook, Microsoft 365 and Yahoo', () => {
    const l = addToCalendarLinks({
      title: 'Review & plan',
      startsAt: '2026-12-20T09:30:00.000Z',
      endsAt: '2026-12-20T10:00:00.000Z',
      details: 'Join: https://x.test/join/abc',
      location: 'https://x.test/join/abc',
    });
    expect(l.google).toContain('dates=20261220T093000Z%2F20261220T100000Z');
    expect(l.google).toContain('text=Review+%26+plan');
    expect(l.outlook).toMatch(/^https:\/\/outlook\.live\.com\/calendar\/0\/action\/compose\?/);
    expect(l.office365).toMatch(/^https:\/\/outlook\.office\.com\//);
    expect(l.yahoo).toContain('st=20261220T093000Z');
  });

  it('invitations carry one-click answers and calendar links; cancellations do not', () => {
    const base = {
      title: 'Kickoff',
      agenda: '',
      startsAt: new Date('2026-12-20T09:30:00Z'),
      endsAt: new Date('2026-12-20T10:00:00Z'),
      timeZone: 'Asia/Kolkata',
      organizerName: 'Kunal',
      organizationName: 'Acme',
      poweredBy: 'SampConnect',
      guestName: 'Gina',
      url: 'https://x.test/join/abc.def',
    };
    const inv = guestEmail('invite', base);
    expect(inv.html).toContain(rsvpUrl(base.url, 'accepted'));
    expect(inv.html).toContain(rsvpUrl(base.url, 'declined'));
    expect(inv.text).toContain('Google: https://calendar.google.com/');
    expect(inv.text).toContain('Zoho');
    const cancel = guestEmail('cancelled', base);
    expect(cancel.html).not.toContain('rsvp=');
    expect(cancel.text).not.toContain('calendar.google.com');
    expect(rsvpUrl('https://x/join/a?x=1', 'tentative')).toBe(
      'https://x/join/a?x=1&rsvp=tentative',
    );
  });

  it("emails show the company's current logo from its versioned image address", () => {
    const base = {
      title: 'Kickoff',
      agenda: '',
      startsAt: new Date('2026-12-20T09:30:00Z'),
      endsAt: new Date('2026-12-20T10:00:00Z'),
      timeZone: 'Asia/Kolkata',
      organizerName: 'Kunal',
      organizationName: 'Frequent Research',
      poweredBy: null,
      guestName: 'Gina',
      url: 'https://x.test/join/abc.def',
    };
    const logo = 'https://x.test/api/v1/branding/logo/t1?v=abc123';
    const inv = guestEmail('invite', { ...base, organizationLogoUrl: logo });
    expect(inv.html).toContain(`<img src="${logo}" alt="Frequent Research"`);
    expect(guestEmail('invite', base).html).not.toContain('alt="Frequent Research"');
    // Data URLs are blocked by most mail clients: only real addresses are used.
    expect(
      guestEmail('invite', { ...base, organizationLogoUrl: 'data:image/png;base64,AA==' }).html,
    ).not.toContain('data:image');
    const code = guestCodeEmail({
      code: '123456',
      minutes: 10,
      guestName: 'Gina',
      title: 'Kickoff',
      organizationName: 'Frequent Research',
      poweredBy: null,
      organizationLogoUrl: logo,
    });
    expect(code.html).toContain(logo);
  });
});
