import { describe, expect, it } from 'vitest';
import { NOTIFICATION_KINDS } from './notifications.js';
import {
  DEFAULT_NOTIFICATION_PREFS,
  planInAppNotification,
  readNotificationPrefs,
} from './notification-prefs.js';
import {
  NOTIFICATION_RULES_ALWAYS,
  NOTIFICATION_RULES_SOFT,
  NotificationRulesSchema,
  isNight,
  memberClock,
  notificationLevelOf,
  notificationRule,
  notificationRuleIdOf,
  notificationSays,
  teenIsTold,
} from './notification-rules.js';

describe('what makes a sound on the Connect side', () => {
  it('a search for any opponent waits in the bell, a challenge to you is heard', () => {
    expect(notificationLevelOf('game_waiting', 'find:chess')).toBe('bell');
    for (const k of ['challenge:1', 'match:1', 'party:1'])
      expect(notificationLevelOf('game_waiting', k)).toBe('loud');
    expect(notificationLevelOf('support_message')).toBe('loud');
    expect(notificationLevelOf('cpost_new')).toBe('soft');
    expect(notificationLevelOf('follow')).toBe('bell');
    expect(notificationLevelOf('connection_removed')).toBe('never');
  });
  it('every less urgent kind has a switch in MADP that carries its limit', () => {
    for (const kind of NOTIFICATION_KINDS)
      if (notificationLevelOf(kind) === 'soft')
        expect([kind, NOTIFICATION_RULES_SOFT.includes(notificationRuleIdOf({ kind })!)]).toEqual([
          kind,
          true,
        ]);
  });
  it('support, safety and messages stay on whatever was saved', () => {
    const off = { on: false, sound: false, perDay: 0 };
    const rules = NotificationRulesSchema.parse({
      kinds: Object.fromEntries([...NOTIFICATION_RULES_ALWAYS, 'jobs'].map((k) => [k, off])),
    });
    for (const id of NOTIFICATION_RULES_ALWAYS)
      expect(notificationRule(rules, id)).toEqual({ on: true, sound: true, perDay: null });
    expect(notificationRule(rules, 'jobs')).toEqual(off);
    expect(notificationRule(undefined, 'community_posts').perDay).toBe(3);
  });
  it('a teen is told about support and safety only', () => {
    expect(NOTIFICATION_KINDS.filter((kind) => teenIsTold({ kind })).sort()).toEqual([
      'account_status',
      'plan_expiry',
      'safety_notice',
      'security_incident',
      'security_result',
      'security_sign_in',
      'status_removed',
      'support_message',
    ]);
  });
  it('knows the night where the member is', () => {
    const at = new Date('2026-12-30T17:00:00Z');
    expect(memberClock('Asia/Kolkata', at)).toEqual({ day: '2026-12-30', hour: 22 });
    expect(memberClock('America/New_York', at)!.hour).toBe(12);
    expect(memberClock('Nowhere/Here', at)).toBeNull();
    expect([21, 22, 0, 7, 8].map(isNight)).toEqual([false, true, true, true, false]);
  });
  it('says what happened, with and without a name', () => {
    expect(notificationSays({ kind: 'cpost_new' }, null)).toBe('New Community Post');
    expect(notificationSays({ kind: 'game_waiting', messageId: 'challenge:1' }, 'Asha')).toBe(
      'challenges you to a game',
    );
    expect(notificationSays({ kind: 'reminder' }, 'Asha')).toBe('You have a reminder');
    expect(notificationSays({ kind: 'something_new' }, null)).toBe('You have a new update');
  });
  it('safety of the account gets through; messages switched off stay off for the team too', () => {
    const p = readNotificationPrefs({
      categories: {
        messages: { ...DEFAULT_NOTIFICATION_PREFS.categories.messages, push: false, inApp: false },
        security: { ...DEFAULT_NOTIFICATION_PREFS.categories.security, inApp: false },
      },
    });
    expect(p.categories.support).toMatchObject({ push: false, inApp: false });
    const input = { category: 'security' as const, title: 'x', body: 'y' };
    expect(planInAppNotification(p, input).banner).toBe(false);
    expect(planInAppNotification(p, input, { always: true })).toMatchObject({
      banner: true,
      sound: { tone: 'tone-ping' },
    });
  });
});
