import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';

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
 * Pushes that arrive while the app is open are not shown by the OS (the in-app banner covers
 * them). Calls back with the push data when the person taps a notification, and which button
 * they pressed (`answer` / `decline` on call notifications), if any.
 */
export function onPushOpened(
  cb: (data: Record<string, unknown>, action?: string) => void,
): () => void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: false,
      shouldShowList: false,
      shouldPlaySound: false,
      shouldSetBadge: true,
    }),
  });
  void setupCallNotifications();
  const act = (id: string) => (id === Notifications.DEFAULT_ACTION_IDENTIFIER ? undefined : id);
  const last = Notifications.getLastNotificationResponse();
  if (last) cb(last.notification.request.content.data ?? {}, act(last.actionIdentifier));
  const sub = Notifications.addNotificationResponseReceivedListener((r) =>
    cb(r.notification.request.content.data ?? {}, act(r.actionIdentifier)),
  );
  return () => sub.remove();
}
