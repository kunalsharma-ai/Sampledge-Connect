/*
 * SampConnect service worker: app-shell caching only.
 * Message data is never cached here; it lives in IndexedDB and is managed by the offline engine.
 * API requests always go to the network (no stale auth or data responses from cache).
 */
const VERSION = 'sc-shell-v5';
// Kept across versions: what's needed to renew browser push while SampConnect is closed.
const PUSH_STORE = 'sc-push';
const RENEW_KEY = '/__sc/push-renew';
// The manifest and /app-icon/* follow your chosen app icon, so they are never cached here.
const SHELL = ['/app', '/login', '/register', '/icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== VERSION && k !== PUSH_STORE).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // API and sockets: network only

  // Build files are content-hashed (a new build has new names): cache first.
  if (url.pathname.startsWith('/_next/static/') || /\.woff2?$/.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) caches.open(VERSION).then((c) => c.put(req, res.clone()));
            return res;
          }),
      ),
    );
    return;
  }

  // Other files (pictures, worklets) keep their names across updates: show the cached
  // copy at once and refresh it in the background, so an update reaches them at the next open.
  if (
    !url.pathname.startsWith('/app-icon/') &&
    /\.(?:svg|png|jpe?g|webp|gif|css|js)$/.test(url.pathname)
  ) {
    event.respondWith(
      caches.open(VERSION).then((c) =>
        c.match(req).then((hit) => {
          const fresh = fetch(req)
            .then((res) => {
              if (res.status === 200) c.put(req, res.clone()).catch(() => undefined);
              return res;
            })
            .catch(() => hit || Response.error());
          if (hit) event.waitUntil(fresh.catch(() => undefined));
          return hit || fresh;
        }),
      ),
    );
    return;
  }

  // Pages: network first, fall back to the cached shell when offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) caches.open(VERSION).then((c) => c.put(req, res.clone()));
          return res;
        })
        .catch(
          async () => (await caches.match(req)) || (await caches.match('/app')) || Response.error(),
        ),
    );
  }
});

/*
 * Notifications when SampConnect isn't in front (docs/notifications.md). Pushes come from the
 * server through Web Push (VAPID) or Firebase Cloud Messaging; both carry the same payload
 * (FCM wraps it in data.payload). Payloads are encrypted end to end and decrypted by the
 * browser.
 *
 * Who shows what:
 *  - A SampConnect tab in front shows its own banner and plays the tone: nothing here.
 *  - A SampConnect tab in the background plays the tone (so it's SampConnect's own sound),
 *    and the system notification here is silent.
 *  - No tab open, or the tab can't play audio: the system notification makes the system's
 *    notification sound. Browsers don't let a service worker pick its own sound.
 */
const ASK_TIMEOUT_MS = 1200;

function readPayload(event) {
  let p = {};
  try {
    p = event.data ? event.data.json() : {};
  } catch {
    p = { title: 'SampConnect', body: event.data ? event.data.text() : '' };
  }
  // Firebase Cloud Messaging: { data: { payload: "<our JSON>" }, from, fcmMessageId, ... }
  if (p && !p.title && p.data && typeof p.data.payload === 'string') {
    try {
      p = JSON.parse(p.data.payload);
    } catch {
      /* keep as is */
    }
  }
  return p || {};
}

/** Asks one tab what it did with a push: 'shown' (banner + tone), 'sound' (tone only) or 'none'. */
function ask(tab, payload) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      resolve(v);
    };
    try {
      const ch = new MessageChannel();
      ch.port1.onmessage = (e) => finish((e.data && e.data.handled) || 'none');
      tab.postMessage({ type: 'push', payload }, [ch.port2]);
    } catch {
      finish(null);
    }
    // No answer (signed out, or a page from before this version): show it here.
    setTimeout(() => finish(null), ASK_TIMEOUT_MS);
  });
}

const CALL_VIBRATION = [600, 250, 180, 200, 180, 1200, 600, 250, 180, 200, 180];

async function confirmRing(ack) {
  try {
    const info = await readRenewInfo();
    const api = ((info && info.api) || '/api').replace(/\/+$/, '');
    await fetch(`${api}/v1/calls/ring-ack`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ack }),
    });
  } catch {
    /* offline: the caller hears "not answering" when the ring runs out */
  }
}

async function handlePush(p) {
  const data = p.data || {};
  const isCall = data.type === 'call';
  // Tell the caller this browser is ringing (docs/call-status.md), so they hear "Ringing"
  // and never a wrong "offline". The token is signed by the server for this call and person.
  if (isCall && data.ack) await confirmRing(data.ack);
  // Every SampConnect tab is asked (a tab's url can be stale after in-app navigation); only
  // a signed-in app answers.
  const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const answers = await Promise.all(tabs.map((t) => ask(t, p)));
  if (typeof p.badge === 'number' && self.navigator.setAppBadge)
    self.navigator.setAppBadge(p.badge).catch(() => undefined);
  // A test from Settings always shows the system notification, so you see what one looks
  // like (silent if the tab already played the tone).
  if (answers.includes('shown') && !data.test) return undefined;
  const sounded = answers.includes('sound') || (!!data.test && answers.includes('shown'));
  const vibrate = data.vibrate === false ? undefined : isCall ? CALL_VIBRATION : [200, 100, 200];
  return self.registration.showNotification(p.title || 'SampConnect', {
    body: p.body || '',
    icon: p.icon || '/app-icon/192', // your chosen app icon
    badge: '/icon.svg',
    tag: p.tag || undefined,
    renotify: !!p.tag,
    timestamp: Date.now(),
    requireInteraction: isCall || p.priority === true,
    // A background tab already played SampConnect's tone: don't add the system sound on top.
    silent: sounded && !isCall,
    ...(vibrate && !(sounded && !isCall) ? { vibrate } : {}),
    // Incoming calls: answer or decline from the notification.
    ...(isCall
      ? {
          actions: [
            { action: 'answer', title: data.media === 'video' ? 'Answer video' : 'Answer' },
            { action: 'decline', title: 'Decline' },
          ],
        }
      : data.type === 'message' && data.conversationId
        ? { actions: [{ action: 'open', title: 'Open chat' }] }
        : {}),
    data: { url: p.url || '/app', ...data },
  });
}

self.addEventListener('push', (event) => {
  event.waitUntil(handlePush(readPayload(event)));
});

/** Asks a tab to open a link in the app; resolves true if a signed-in app took it. */
function openIn(tab, url) {
  return new Promise((resolve) => {
    try {
      const ch = new MessageChannel();
      ch.port1.onmessage = () => resolve(true);
      tab.postMessage({ type: 'open', url }, [ch.port2]);
    } catch {
      resolve(false);
    }
    setTimeout(() => resolve(false), 1000);
  });
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // Decline: just stop ringing here; the call counts as missed if nobody else answers.
  if (event.action === 'decline') return;
  const target = new URL(
    (event.notification.data && event.notification.data.url) || '/app',
    self.location.origin,
  );
  if (event.action === 'answer' && target.searchParams.get('call'))
    target.searchParams.set('answer', '1');
  const link = target.pathname + target.search;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (tabs) => {
      // The tab used last first (matchAll lists the most recently focused first), and SampConnect
      // app tabs before sign-in or public pages.
      const inApp = (t) => {
        try {
          return new URL(t.url).pathname.startsWith('/app');
        } catch {
          return false;
        }
      };
      const sorted = tabs
        .map((t, i) => ({ t, i }))
        .sort(
          (a, b) =>
            Number(b.t.focused) - Number(a.t.focused) ||
            Number(inApp(b.t)) - Number(inApp(a.t)) ||
            a.i - b.i,
        )
        .map((x) => x.t);
      // Bring the window forward first, while the browser still allows it (a click only lets
      // a worker focus or open a window for a short time), then ask the app to open the item.
      for (const tab of sorted) {
        await tab.focus().catch(() => undefined);
        if (await openIn(tab, link)) return;
      }
      // No signed-in app answered (closed, signed out, still loading): load the link. The app
      // opens it after loading, and after signing in if it has to (docs/notifications.md).
      const tab = sorted[0];
      if (tab && 'navigate' in tab) {
        const moved = await tab.navigate(target.href).catch(() => null);
        if (moved) {
          await moved.focus().catch(() => undefined);
          return;
        }
      }
      await self.clients.openWindow(target.href);
    }),
  );
});

/*
 * Renewing browser push while SampConnect is closed (docs/notifications.md). The page hands us
 * the API address, the subscription's endpoint and a signed ticket per signed-in account
 * (lib/web-push.ts). When the browser renews or drops the subscription, we subscribe again
 * with the same key and give the new one to the API, so notifications keep arriving without
 * opening SampConnect. Open tabs also re-register it themselves.
 */
async function readRenewInfo() {
  try {
    const c = await caches.open(PUSH_STORE);
    const r = await c.match(RENEW_KEY);
    return r ? await r.json() : null;
  } catch {
    return null;
  }
}
async function saveRenewInfo(info) {
  const c = await caches.open(PUSH_STORE);
  await c.put(
    RENEW_KEY,
    new Response(JSON.stringify(info), { headers: { 'content-type': 'application/json' } }),
  );
}

self.addEventListener('message', (event) => {
  const d = event.data;
  if (!d || d.type !== 'push-renew-info' || !d.info || !Array.isArray(d.info.tickets)) return;
  event.waitUntil(saveRenewInfo(d.info).catch(() => undefined));
});

async function renewSubscription(event) {
  const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  tabs.forEach((t) => t.postMessage({ type: 'resubscribe' }));
  const info = await readRenewInfo();
  if (!info || !info.tickets || !info.tickets.length || !info.api) return;
  const old = event.oldSubscription || null;
  let sub = event.newSubscription || null;
  if (!sub) {
    const key = (old && old.options && old.options.applicationServerKey) || null;
    if (!key) return;
    sub = await self.registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    });
  }
  const oldEndpoint = (old && old.endpoint) || info.endpoint;
  const json = sub.toJSON();
  if (!oldEndpoint || !json.endpoint || json.endpoint === oldEndpoint) return;
  const res = await fetch(`${info.api.replace(/\/+$/, '')}/v1/push/renew`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      tickets: info.tickets,
      oldEndpoint,
      subscription: { endpoint: json.endpoint, keys: json.keys },
    }),
  });
  if (res.ok) await saveRenewInfo({ ...info, endpoint: json.endpoint });
}

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(renewSubscription(event).catch(() => undefined));
});
