'use client';
import * as React from 'react';
import type { PushStatus, TestNotificationResult, WebPushConfig } from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { API_URL } from './config';
import { desktopApp } from './desktop';

export type WebPushState =
  | 'unsupported' // no service worker / Push API (or not a production build)
  | 'insecure' // not https: browsers only allow push on secure sites
  | 'org-off' // an admin turned browser notifications off
  | 'blocked' // the person denied permission in the browser
  | 'off'
  | 'on'
  | 'desktop'; // the SampConnect desktop app: it stays running in the tray and notifies itself

/** Which key this browser's subscription was made with (`vapid:<key>` or `fcm:<key>`). */
const KEY_LS = 'sampledge.webpush.key';

function supported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

function keyBytes(b64url: string) {
  const pad = '='.repeat((4 - (b64url.length % 4)) % 4);
  const raw = atob((b64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function stored(): string | null {
  try {
    return localStorage.getItem(KEY_LS);
  } catch {
    return null;
  }
}
function store(v: string) {
  try {
    localStorage.setItem(KEY_LS, v);
  } catch {
    /* ignore */
  }
}

/**
 * A token from Firebase Cloud Messaging for this browser, made on SampConnect's own service
 * worker (public/sw.js shows the notifications). Null when Firebase isn't available here.
 */
async function fcmToken(
  cfg: NonNullable<WebPushConfig['fcm']>,
  reg: ServiceWorkerRegistration,
): Promise<string | null> {
  const [{ initializeApp, getApps }, messaging] = await Promise.all([
    import('@firebase/app'),
    import('@firebase/messaging'),
  ]);
  if (!(await messaging.isSupported())) return null;
  const app =
    getApps().find((a) => a.name === 'sampconnect') ??
    initializeApp(
      {
        apiKey: cfg.apiKey,
        projectId: cfg.projectId,
        appId: cfg.appId,
        messagingSenderId: cfg.messagingSenderId,
      },
      'sampconnect',
    );
  return messaging.getToken(messaging.getMessaging(app), {
    vapidKey: cfg.vapidKey,
    serviceWorkerRegistration: reg,
  });
}

/**
 * Browser notifications for this browser: one subscription (Firebase when an admin connected
 * it, otherwise the built-in Web Push), registered with every account signed in here (work
 * and personal), so both reach you when SampConnect is closed. Signing out or revoking the
 * device stops them.
 */
export function useWebPush() {
  const { getAccessToken, tokenFor, primary, linked } = useAuth();
  // Both accounts signed in here get this browser's subscription: share it again when one
  // signs in, links or changes (not only on page load).
  const accounts = `${primary?.tenant?.tenantId ?? ''}:${primary?.user?.userId ?? ''}|${linked?.tenant?.tenantId ?? ''}:${linked?.user?.userId ?? ''}`;
  const [state, setState] = React.useState<WebPushState | null>(null);
  const [provider, setProvider] = React.useState<'webpush' | 'fcm' | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  /**
   * Sends the subscription to every signed-in account; true if at least one took it. Browser
   * push hands each account's renew ticket to the service worker, so a subscription the
   * browser renews while SampConnect is closed keeps reaching every account (public/sw.js).
   */
  const share = React.useCallback(
    async (body: { provider: 'webpush' | 'fcm'; token: string }) => {
      let ok = false;
      let lastError: Error | null = null;
      const tickets: string[] = [];
      for (const slot of ['current', 'network'] as const) {
        const token = await tokenFor(slot).catch(() => null);
        if (!token) continue;
        try {
          const st = await apiRequest<PushStatus>('POST', '/v1/push/token', {
            token,
            body: { ...body, platform: 'web' },
          });
          if (st.renewTicket) tickets.push(st.renewTicket);
          ok = true;
        } catch (e) {
          lastError = e as Error;
        }
      }
      if (!ok && lastError) throw lastError;
      if (body.provider === 'webpush') {
        const reg = await navigator.serviceWorker.ready;
        reg.active?.postMessage({
          type: 'push-renew-info',
          info: {
            api: new URL(API_URL, window.location.origin).href,
            endpoint: (JSON.parse(body.token) as { endpoint: string }).endpoint,
            tickets,
          },
        });
      }
      return ok;
    },
    [tokenFor],
  );

  const register = React.useCallback(
    async (cfg: WebPushConfig, ask: boolean) => {
      const reg = await navigator.serviceWorker.ready;
      if (ask && Notification.permission === 'default') {
        const p = await Notification.requestPermission();
        if (p !== 'granted') return setState(p === 'denied' ? 'blocked' : 'off');
      }
      if (Notification.permission !== 'granted') return setState('off');
      const want = cfg.fcm?.vapidKey ? `fcm:${cfg.fcm.vapidKey}` : `vapid:${cfg.publicKey}`;
      let sub = await reg.pushManager.getSubscription();
      const had = stored();
      // The key changed (Firebase connected or removed, keys rotated): start over.
      if (sub && had !== want && had !== cfg.publicKey) {
        await sub.unsubscribe().catch(() => undefined);
        sub = null;
      }
      if (cfg.fcm?.vapidKey) {
        try {
          const token = await fcmToken(cfg.fcm, reg);
          if (token) {
            await share({ provider: 'fcm', token });
            store(want);
            setProvider('fcm');
            return setState('on');
          }
        } catch {
          // Firebase unreachable or blocked here: fall back to the built-in Web Push.
        }
        sub = await reg.pushManager.getSubscription();
        if (sub) await sub.unsubscribe().catch(() => undefined);
        sub = null;
      }
      if (!cfg.publicKey) return setState('org-off');
      sub ??= await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(cfg.publicKey),
      });
      await share({ provider: 'webpush', token: JSON.stringify(sub.toJSON()) });
      store(`vapid:${cfg.publicKey}`);
      setProvider('webpush');
      setState('on');
    },
    [share],
  );

  const refresh = React.useCallback(async () => {
    // The desktop app has no browser push service; it keeps running in the tray instead.
    if (desktopApp()) return setState('desktop');
    if (typeof window !== 'undefined' && !window.isSecureContext) return setState('insecure');
    // The service worker is only registered in production builds.
    if (!supported() || process.env.NODE_ENV !== 'production') return setState('unsupported');
    try {
      const cfg = await apiRequest<WebPushConfig>('GET', '/v1/push/web', {
        token: await getAccessToken(),
      });
      if (!cfg.enabled) return setState('org-off');
      if (Notification.permission === 'denied') return setState('blocked');
      if (Notification.permission === 'granted') {
        // Keep the server's copy current (subscriptions rotate; sessions change).
        try {
          await register(cfg, false);
        } catch (e) {
          // The browser's push service refused (private window, blocked network...).
          setError(`This browser couldn’t subscribe: ${(e as Error).message}`);
          setState('off');
        }
        return;
      }
      setState(cfg.subscribed ? 'on' : 'off');
    } catch {
      /* offline: leave as is */
    }
  }, [getAccessToken, register]);

  React.useEffect(() => {
    void refresh();
    if (!supported()) return;
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type === 'resubscribe') void refresh();
    };
    navigator.serviceWorker.addEventListener('message', onMsg);
    return () => navigator.serviceWorker.removeEventListener('message', onMsg);
  }, [refresh, accounts]);

  const enable = async () => {
    setBusy(true);
    setError(null);
    try {
      const cfg = await apiRequest<WebPushConfig>('GET', '/v1/push/web', {
        token: await getAccessToken(),
      });
      if (!cfg.enabled) return setState('org-off');
      await register(cfg, true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    setError(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      await (await reg.pushManager.getSubscription())?.unsubscribe();
      for (const slot of ['current', 'network'] as const) {
        const token = await tokenFor(slot).catch(() => null);
        if (token) await apiRequest('DELETE', '/v1/push/token', { token }).catch(() => undefined);
      }
      try {
        localStorage.removeItem(KEY_LS);
      } catch {
        /* ignore */
      }
      setProvider(null);
      setState('off');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return { state, provider, busy, error, enable, disable, refresh };
}

/**
 * "Send a test notification" for this browser (or all your devices): one kind or `all`, now or
 * after `delaySeconds` (sent by the server, so it arrives even if you close SampConnect).
 */
export async function sendTestNotification(
  token: string | null,
  category: string,
  allDevices = false,
  delaySeconds = 0,
): Promise<TestNotificationResult> {
  return apiRequest('POST', '/v1/me/notification-prefs/test', {
    token,
    body: { category, allDevices, delaySeconds },
  });
}
