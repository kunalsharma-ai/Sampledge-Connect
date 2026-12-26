import { describe, expect, it } from 'vitest';
import {
  DEFAULT_NOTIFICATION_PREFS,
  SOUND_PROFILES,
  activeMute,
  muteUntilFor,
  inAppToneFor,
  isMutedNow,
  looksSensitive,
  mergeNotificationPrefs,
  notificationCategoryOf,
  planInAppNotification,
  previewModeFor,
  readNotificationPrefs,
  shapePreview,
  sideSwitchSound,
  soundProfilePatch,
  toneFor,
} from './notification-prefs.js';

const P = DEFAULT_NOTIFICATION_PREFS;
const msg = {
  category: 'messages' as const,
  title: 'Priya',
  body: 'Can you send me the slides before 4 today? Thanks a lot!',
  actorId: 'u1',
};

describe('notification studio settings', () => {
  it('has defaults for look, content and timing', () => {
    expect(P.look.position).toBe('top');
    expect(P.look.style).toBe('modern');
    expect(P.content.previewMode).toBe('full');
    expect(P.timing.durationSeconds).toBe(6);
    expect(P.categories.streaks.push).toBe(true);
    expect(P.categories.announcements.push).toBe(true);
  });

  it('merges nested look/content/timing patches', () => {
    const a = mergeNotificationPrefs(P, { look: { position: 'bottom', size: 'large' } });
    const b = mergeNotificationPrefs(a, {
      look: { style: 'minimal' },
      timing: { durationSeconds: 3 },
    });
    expect(b.look).toMatchObject({ position: 'bottom', size: 'large', style: 'minimal' });
    expect(b.timing.durationSeconds).toBe(3);
  });

  it('keeps showPreviews in step with the outside-the-app preview', () => {
    const a = mergeNotificationPrefs(P, { content: { pushPreviewMode: 'hidden' } });
    expect(a.showPreviews).toBe(false);
    const b = mergeNotificationPrefs(a, { content: { pushPreviewMode: 'sender' } });
    expect(b.showPreviews).toBe(true);
  });

  it('new kinds start from the kind they were split from', () => {
    const old = { categories: { connections: { push: false, inApp: false, sound: 'tone-knock' } } };
    const p = readNotificationPrefs(old);
    expect(p.categories.followers.push).toBe(false);
    expect(p.categories.followers.inApp).toBe(false);
    expect(p.categories.stories.push).toBe(true);
  });

  it('routes follows, statuses, achievements and future kinds', () => {
    expect(notificationCategoryOf({ kind: 'follow' })).toBe('followers');
    expect(notificationCategoryOf({ kind: 'request' })).toBe('connections');
    expect(notificationCategoryOf({ kind: 'status' })).toBe('stories');
    expect(notificationCategoryOf({ kind: 'game_achievement' })).toBe('achievements');
    expect(notificationCategoryOf({ kind: 'streak_reminder' as never })).toBe('streaks');
    expect(notificationCategoryOf({ kind: 'reward_unlocked' as never })).toBe('achievements');
  });

  it('shapes previews', () => {
    expect(shapePreview('full', msg).body).toBe(msg.body);
    expect(shapePreview('short', msg).body.length).toBeLessThanOrEqual(48);
    expect(shapePreview('sender', msg)).toEqual({ title: 'Priya', body: 'New message' });
    expect(shapePreview('title', msg)).toEqual({ title: 'New message', body: '' });
    expect(shapePreview('hidden', msg).title).toBe('SampConnect');
    expect(shapePreview('full', { ...msg, body: 'Your OTP is 482913' }).body).toBe(
      'Sensitive content hidden',
    );
    expect(
      shapePreview(
        'full',
        { ...msg, body: 'Your OTP is 482913' },
        { sensitivePreviews: true, mediaPreviews: true },
      ).body,
    ).toContain('482913');
    expect(
      shapePreview(
        'full',
        { ...msg, body: '📷 beach.jpg', mediaLabel: '📷 Photo' },
        { sensitivePreviews: false, mediaPreviews: false },
      ).body,
    ).toBe('📷 Photo');
  });

  it('spots sensitive text', () => {
    expect(looksSensitive('my password is hunter2')).toBe(true);
    expect(looksSensitive('card 4111 1111 1111 1111')).toBe(true);
    expect(looksSensitive('login code: 1234')).toBe(true);
    expect(looksSensitive('see you at 4 pm')).toBe(false);
  });

  it('uses per-kind and group preview rules', () => {
    const p = mergeNotificationPrefs(P, {
      content: { groupPreviews: false },
      categories: { mentions: { preview: 'title' } },
    });
    expect(previewModeFor(p, 'groups', { isGroup: true })).toBe('sender');
    expect(previewModeFor(p, 'mentions')).toBe('title');
    expect(
      previewModeFor(mergeNotificationPrefs(P, { showPreviews: false }), 'messages', {
        push: true,
      }),
    ).toBe('hidden');
  });

  it('plans a pop-up', () => {
    const plan = planInAppNotification(P, msg);
    expect(plan.banner).toBe(true);
    expect(plan.sound).toEqual({ tone: 'tone-pop' });
    expect(plan.durationMs).toBe(6000);
    expect(plan.groupKey).toBe('chat:u1');
  });

  it('hides people, honours mute, quiet periods and quiet delivery', () => {
    const hidden = mergeNotificationPrefs(P, { content: { hiddenSenderIds: ['u1'] } });
    expect(planInAppNotification(hidden, msg).reason).toBe('hidden-person');
    const muted = mergeNotificationPrefs(P, {
      mutedUntil: new Date(Date.now() + 60_000).toISOString(),
    });
    expect(planInAppNotification(muted, msg).reason).toBe('muted');
    expect(
      planInAppNotification(mergeNotificationPrefs(muted, { priorityUserIds: ['u1'] }), msg).banner,
    ).toBe(true);
    expect(
      isMutedNow(
        mergeNotificationPrefs(P, { mutedUntil: new Date(Date.now() - 1000).toISOString() }),
      ),
    ).toBe(false);
    const allDay = mergeNotificationPrefs(P, {
      quietSchedules: [
        {
          id: 'q',
          name: 'Always',
          enabled: true,
          timeZone: 'UTC',
          days: [0, 1, 2, 3, 4, 5, 6],
          start: '00:00',
          end: '23:59',
        },
      ],
    });
    expect(isMutedNow(allDay)).toBe(true);
    const low = mergeNotificationPrefs(P, { categories: { messages: { priority: 'low' } } });
    const lp = planInAppNotification(low, msg);
    expect(lp.banner).toBe(false);
    expect(lp.sound).toBeNull();
    const high = mergeNotificationPrefs(P, {
      categories: { messages: { priority: 'high' } },
      timing: { frequency: '5m' },
    });
    expect(planInAppNotification(high, msg).durationMs).toBe(12000);
    expect(planInAppNotification(high, msg).throttleMs).toBe(0);
    expect(
      planInAppNotification(mergeNotificationPrefs(P, { timing: { autoDismiss: false } }), msg)
        .durationMs,
    ).toBeNull();
  });

  it('plays uploaded tones in the app and their fallback outside', () => {
    const id = `custom-${'a'.repeat(32)}`;
    const p = mergeNotificationPrefs(P, {
      customTones: [{ id, name: 'Mine', url: '/api/x', fallback: 'tone-ding' }],
      categories: { messages: { sound: id } },
    });
    expect(inAppToneFor(p, 'messages')).toEqual({ url: '/api/x' });
    expect(toneFor(p, 'messages')).toBe('tone-ding');
    // Deleting the upload puts the default back.
    const q = mergeNotificationPrefs(p, { customTones: [] });
    expect(q.categories.messages.sound).toBe('tone-pop');
  });

  it('gives each side of the menu switch its own sound, and keeps quiet when asked to', () => {
    const ids = (['work', 'social', 'business'] as const).map((s) => sideSwitchSound(s, P)?.id);
    expect(new Set(ids).size).toBe(3);
    expect(sideSwitchSound('work', P)).toEqual({ id: 'switch-work', volume: P.volume });
    const muted = mergeNotificationPrefs(P, { mutedUntil: muteUntilFor('1h') });
    expect(sideSwitchSound('work', mergeNotificationPrefs(P, { switchSounds: false }))).toBeNull();
    expect(sideSwitchSound('work', mergeNotificationPrefs(P, { sounds: false }))).toBeNull();
    expect(sideSwitchSound('work', mergeNotificationPrefs(P, { volume: 0 }))).toBeNull();
    expect(sideSwitchSound('work', muted)).toBeNull();
    // Muted in the person's other account.
    expect(sideSwitchSound('work', P, muted)).toBeNull();
    // Saved before this setting existed: on.
    const { switchSounds: _s, ...old } = P;
    expect(readNotificationPrefs(old).switchSounds).toBe(true);
  });

  it('applies sound profiles', () => {
    const silent = SOUND_PROFILES.find((x) => x.id === 'silent')!;
    const p = mergeNotificationPrefs(P, soundProfilePatch(silent));
    expect(p.sounds).toBe(false);
    expect(p.activeSoundProfile).toBe('silent');
    const gentle = mergeNotificationPrefs(
      P,
      soundProfilePatch(SOUND_PROFILES.find((x) => x.id === 'gentle')!),
    );
    expect(gentle.categories.reactions.sound).toBe('tone-tap');
    expect(gentle.volume).toBe(45);
  });

  it('turns quick mute choices into an end time', () => {
    const now = new Date(2026, 11, 16, 22, 30);
    expect(Date.parse(muteUntilFor('1h', now)) - now.getTime()).toBe(3_600_000);
    const tomorrow = new Date(muteUntilFor('tomorrow', now));
    expect([tomorrow.getDate(), tomorrow.getHours(), tomorrow.getMinutes()]).toEqual([17, 8, 0]);
    expect(activeMute({ mutedUntil: muteUntilFor('8h', now) }, now)?.forever).toBe(false);
    expect(activeMute({ mutedUntil: muteUntilFor('forever', now) }, now)?.forever).toBe(true);
    expect(activeMute({ mutedUntil: now.toISOString() }, now)).toBeNull();
    expect(activeMute({ mutedUntil: null }, now)).toBeNull();
  });
});
