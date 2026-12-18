import { describe, expect, it } from 'vitest';
import {
  ANNOUNCEMENT_LANGUAGES,
  ANNOUNCEMENT_TEXT,
  CALL_ANNOUNCEMENT_IDS,
  RING_ACK_DEADLINE_MS,
  RING_ACK_GRACE_MS,
  announcementFor,
  announcementLanguage,
  announcementSoundId,
  earlyRingVerdict,
  visibleUnanswered,
} from './call-status.js';
import { CallSoundPrefsSchema, DEFAULT_CALL_SOUND_PREFS } from './call-sounds.js';

const facts = (over: Partial<Parameters<typeof earlyRingVerdict>[0]> = {}) => ({
  elapsedMs: 0,
  acked: false,
  sockets: false,
  ackable: 0,
  blind: 0,
  ...over,
});

describe('earlyRingVerdict', () => {
  it('keeps ringing once a device confirmed it rings', () => {
    expect(earlyRingVerdict(facts({ acked: true, elapsedMs: 60_000 }))).toBeNull();
  });

  it('never calls someone offline while a phone notification may be ringing', () => {
    expect(earlyRingVerdict(facts({ blind: 1, elapsedMs: 60_000 }))).toBeNull();
  });

  it('says offline when no device can ring, after a short grace', () => {
    expect(earlyRingVerdict(facts({ elapsedMs: RING_ACK_GRACE_MS - 1 }))).toBeNull();
    expect(earlyRingVerdict(facts({ elapsedMs: RING_ACK_GRACE_MS }))).toBe('offline');
  });

  it('says unreachable when a connection looked live but never confirmed', () => {
    expect(earlyRingVerdict(facts({ sockets: true, elapsedMs: 5_000 }))).toBeNull();
    expect(earlyRingVerdict(facts({ sockets: true, elapsedMs: RING_ACK_DEADLINE_MS }))).toBe(
      'unreachable',
    );
  });

  it('says offline when only a closed browser was notified and it never confirmed', () => {
    expect(earlyRingVerdict(facts({ ackable: 1, elapsedMs: RING_ACK_DEADLINE_MS }))).toBe(
      'offline',
    );
  });
});

describe('visibleUnanswered', () => {
  const all = { online: true, busy: true, declined: true };
  it('tells callers what the person allows', () => {
    expect(visibleUnanswered('busy', all)).toBe('busy');
    expect(visibleUnanswered('declined', all)).toBe('declined');
    expect(visibleUnanswered('offline', all)).toBe('offline');
  });
  it('hides busy and declined as no answer, and offline as unavailable', () => {
    const none = { online: false, busy: false, declined: false };
    expect(visibleUnanswered('busy', none)).toBe('no_answer');
    expect(visibleUnanswered('declined', none)).toBe('no_answer');
    expect(visibleUnanswered('offline', none)).toBe('unreachable');
    expect(visibleUnanswered('no_answer', none)).toBe('no_answer');
  });
});

describe('announcements', () => {
  it('has a text for every announcement in every language', () => {
    for (const lang of ANNOUNCEMENT_LANGUAGES)
      for (const id of CALL_ANNOUNCEMENT_IDS)
        expect(ANNOUNCEMENT_TEXT[lang][id].length).toBeGreaterThan(20);
  });

  it('never speaks for declined or disconnected calls', () => {
    expect(announcementFor('declined')).toBeNull();
    expect(announcementFor('disconnected')).toBeNull();
    expect(announcementFor('busy')).toBe('busy');
  });

  it('picks the language from the choice, then the app language, then English', () => {
    expect(announcementLanguage('hi', 'en')).toBe('hi');
    expect(announcementLanguage('auto', 'fr')).toBe('fr');
    expect(announcementLanguage('auto', 'pt-BR')).toBe('pt');
    expect(announcementLanguage('auto', 'ta')).toBe('en');
    expect(announcementLanguage(null, null)).toBe('en');
  });

  it('names the clip files', () => {
    expect(announcementSoundId('hi', 'male', 'slow', 'no_answer')).toBe(
      'announce-hi-male-slow-no-answer',
    );
  });
});

describe('calling sound prefs', () => {
  it('older saved prefs gain the new defaults', () => {
    const old = CallSoundPrefsSchema.parse({ voice: 'pulse', ringback: false });
    expect(old.ringbackTone).toBe('ringback');
    expect(old.announce).toBe(true);
    expect(old.showDeclined).toBe(true);
    expect(old.callWaiting).toBe(true);
    expect(DEFAULT_CALL_SOUND_PREFS.showBusyTo).toBe('everyone');
  });
});
