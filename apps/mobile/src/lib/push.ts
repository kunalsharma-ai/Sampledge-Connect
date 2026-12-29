import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { liveToJoin } from './liveAlerts';
import { NOTIFICATION_TONES, pushChannelFor, toneSoundFile } from '@sampledge/contracts';

export type PushPermission = 'granted' | 'denied' | 'undetermined' | 'unsupported';

/** EAS project id from app config; Expo push tokens cannot be issued without it. */
export function easProjectId(): string | null {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? null;
}

export async function pushPermission(): Promise<PushPermission> {
  const { status } = await Notifications.getPermissionsAsync();
  return status as PushPermission;
}

/** Asks the OS for permission to show notifications. Nothing is registered with a server. */
export async function requestPushPermission(): Promise<PushPermission> {
  const { status } = await Notifications.requestPermissionsAsync();
  return status as PushPermission;
}

/** Expo push token for this install, or null when this build cannot get one. */
export async function expoPushToken(): Promise<string | null> {
  const projectId = easProjectId();
  if (!projectId || (await pushPermission()) !== 'granted') return null;
  return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
}

/**
 * Incoming calls when the app is closed: a high-importance Android channel that plays
 * SampConnect's own ringtone (assets/sounds/sampconnect_ring.wav, bundled by the
 * expo-notifications plugin in app.json) and Answer / Decline buttons on both platforms.
 * The server sends call pushes with channelId "calls" and categoryId "incoming_call".
 */
export async function setupCallNotifications(): Promise<void> {
  try {
    await Notifications.setNotificationChannelAsync('calls', {
      name: 'Incoming calls',
      description: 'Rings when someone calls you on SampConnect',
      importance: Notifications.AndroidImportance.MAX,
      sound: 'sampconnect_ring.wav',
      vibrationPattern: [0, 600, 250, 180, 200, 180, 1200],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      enableVibrate: true,
    });
    await Notifications.setNotificationCategoryAsync('incoming_call', [
      {
        identifier: 'answer',
        buttonTitle: 'Answer',
        options: { opensAppToForeground: true },
      },
      {
        identifier: 'decline',
        buttonTitle: 'Decline',
        options: { opensAppToForeground: true, isDestructive: true },
      },
    ]);
  } catch {
    // Older OS versions without channels or categories: the plain notification still rings.
  }
}

/**
 * One Android channel per notification tone (the server picks the channel from your
 * notification settings: notification-prefs.ts pushChannelFor), plus a silent one. Android
 * fixes a channel's sound when it is created, hence one per tone. iOS plays the `sound` file
 * named in the push; both use the WAVs bundled by the expo-notifications plugin (app.json).
 */
export async function setupToneChannels(): Promise<void> {
  try {
    for (const t of NOTIFICATION_TONES)
      await Notifications.setNotificationChannelAsync(pushChannelFor(t.id), {
        name: `${t.name} notifications`,
        description: `SampConnect notifications that play “${t.name}”`,
        importance: Notifications.AndroidImportance.HIGH,
        sound: toneSoundFile(t.id),
        vibrationPattern: [0, 200, 100, 200],
        enableVibrate: true,
      });
    await Notifications.setNotificationChannelAsync(pushChannelFor(null), {
      name: 'Silent notifications',
      description: 'SampConnect notifications set to no sound',
      importance: Notifications.AndroidImportance.DEFAULT,
      sound: null,
      enableVibrate: false,
    });
  } catch {
    // Older Android without channels: the default sound plays.
  }
}

/** The account on screen ('work' / 'network'), set by the app (state/AppProvider.tsx). */
let foregroundSpace: 'work' | 'network' | null = null;
export function setForegroundSpace(space: 'work' | 'network' | null): void {
  foregroundSpace = space;
}

/** Somebody goes live: the app shows its own card, with Join, over whichever account is open. */
const livePush = new Set<() => void>();
export function onLivePush(cb: () => void): () => void {
  livePush.add(cb);
  return () => void livePush.delete(cb);
}
const isLive = (data: Record<string, unknown> | undefined) =>
  liveToJoin({ kind: String(data?.kind), liveId: data?.liveId as string | undefined });

/**
 * Whether the OS shows a push that arrives while the app is open. The account on screen has
 * a live connection and shows its own in-app banner, so its pushes stay quiet. A push from
 * your OTHER account (Network while you're in Work, and back) has nothing else to show it,
 * so it appears as a normal notification with its sound.
 */
export function showsWhileOpen(data: Record<string, unknown> | undefined): boolean {
  const space = data?.space;
  return (
    (space === 'work' || space === 'network') &&
    foregroundSpace !== null &&
    space !== foregroundSpace
  );
}

/**
 * Pushes that arrive while the app is open are not shown by the OS (the in-app banner covers
 * them), except those from your other account (showsWhileOpen). Calls back with the push data when the person taps a notification, and which button
 * they pressed (`answer` / `decline` on call notifications), if any. Each tap is handled once;
 * `later` keeps it for the next subscriber (the account it belongs to is still opening).
 */
export function onPushOpened(
  cb: (data: Record<string, unknown>, action?: string) => void | 'later',
): () => void {
  Notifications.setNotificationHandler({
    handleNotification: async (n) => {
      const data = n.request.content.data as Record<string, unknown> | undefined;
      const card = livePush.size > 0 && isLive(data);
      if (card) for (const cb of livePush) cb();
      const other = !card && showsWhileOpen(data);
      return {
        shouldShowBanner: other,
        shouldShowList: other,
        shouldPlaySound: other,
        shouldSetBadge: true,
      };
    },
  });
  void setupCallNotifications();
  void setupToneChannels();
  const act = (id: string) => (id === Notifications.DEFAULT_ACTION_IDENTIFIER ? undefined : id);
  const open = (r: Notifications.NotificationResponse) => {
    const key = `${r.notification.request.identifier}:${r.notification.date}:${r.actionIdentifier}`;
    if (key === openedResponse) return;
    if (cb(r.notification.request.content.data ?? {}, act(r.actionIdentifier)) === 'later') return;
    openedResponse = key;
    try {
      Notifications.clearLastNotificationResponse();
    } catch {
      // Not on this platform: the key above is enough while the app runs.
    }
  };
  const last = Notifications.getLastNotificationResponse();
  if (last) open(last);
  const sub = Notifications.addNotificationResponseReceivedListener(open);
  return () => sub.remove();
}

/**
 * The tap already dealt with. The system keeps handing out the last tapped notification, and
 * this subscribes again whenever the two accounts swap: without it, opening a chat of the other
 * account reopened the old notification on top of it, or swapped straight back.
 */
let openedResponse: string | null = null;
