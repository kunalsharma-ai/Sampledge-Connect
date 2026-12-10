import { useEffect, useState } from 'react';
import {
  DEFAULT_NOTIFICATION_PREFS,
  type NotificationPrefs,
  type NotificationPrefsPatch,
} from '@sampledge/contracts';
import { useWorkspace } from './AppProvider';

/** My notification settings, live (changes here or on another device). Works offline. */
export function useNotificationPrefs(): [
  NotificationPrefs,
  (patch: NotificationPrefsPatch) => void,
] {
  const { engine } = useWorkspace();
  const [prefs, setPrefs] = useState<NotificationPrefs>(DEFAULT_NOTIFICATION_PREFS);
  useEffect(() => {
    let live = true;
    void engine.getNotificationPrefs().then((p) => live && setPrefs(p));
    const off = engine.events.on('notificationPrefs', setPrefs);
    return () => {
      live = false;
      off();
    };
  }, [engine]);
  const save = (patch: NotificationPrefsPatch) => void engine.setNotificationPrefs(patch);
  return [prefs, save];
}
