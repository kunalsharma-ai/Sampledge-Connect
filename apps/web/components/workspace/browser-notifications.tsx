'use client';
import * as React from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  ChevronDown,
  CircleDashed,
  Clock,
  Laptop,
  RefreshCw,
  Send,
  Smartphone,
  XCircle,
} from 'lucide-react';
import {
  NOTIFICATION_CATEGORIES,
  type NotificationCategory,
  type NotificationHealth,
  type TestNotificationResult,
  type WebPushConfig,
} from '@sampledge/contracts';
import { Badge, Button, cn } from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { sendTestNotification, useWebPush, type WebPushState } from '@/lib/web-push';
import { FeatureHelp } from '../feature-help';

const COPY: Record<
  WebPushState,
  { badge: string; tone: 'success' | 'neutral' | 'warning' | 'planned'; text: string }
> = {
  on: {
    badge: 'On',
    tone: 'success',
    text: 'Every kind of notification (messages, calls, missed calls, groups, requests, tasks, approvals, meetings, games, birthdays, likes and comments) reaches this browser with sound when SampConnect is closed or in the background.',
  },
  off: {
    badge: 'Off',
    tone: 'warning',
    text: 'Right now you only hear SampConnect while it is open. Turn on to get every notification with sound when it is closed or you are in another app.',
  },
  blocked: {
    badge: 'Blocked',
    tone: 'warning',
    text: 'Notifications are blocked for this site. Click the lock or settings icon next to the address, set Notifications to Allow, then reload.',
  },
  'org-off': {
    badge: 'Turned off',
    tone: 'neutral',
    text: 'An admin turned browser notifications off for your organization (Integrations → Browser notifications).',
  },
  unsupported: {
    badge: 'Unavailable',
    tone: 'planned',
    text: 'This browser can’t receive notifications. On iPhone and iPad, add SampConnect to your Home Screen (Share → Add to Home Screen) and open it from there.',
  },
  desktop: {
    badge: 'Desktop app',
    tone: 'success',
    text: 'You are using the SampConnect desktop app. It keeps running in the tray when you close the window, so every notification reaches you with its sound. Turn on “Start SampConnect when I sign in” in the tray menu so it is always running.',
  },
  insecure: {
    badge: 'Needs HTTPS',
    tone: 'warning',
    text: 'Browsers only allow notifications on secure (https://) addresses. Open SampConnect through its https address.',
  },
};

type Check = 'ok' | 'bad' | 'warn' | 'wait';

/** Sends after this long, so you can close SampConnect or switch away first. */
const LATER_S = 10;

type Os = 'windows' | 'mac' | 'android' | 'ios' | 'linux' | 'other';
function osOf(): Os {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1))
    return 'ios';
  if (/Android/.test(ua)) return 'android';
  if (/Windows/.test(ua)) return 'windows';
  if (/Macintosh|Mac OS X/.test(ua)) return 'mac';
  if (/Linux/.test(ua)) return 'linux';
  return 'other';
}

const OS_STEPS: Record<Os, { title: string; steps: string[] }> = {
  windows: {
    title: 'Windows',
    steps: [
      'Settings → System → Notifications: turn Notifications on, and turn on your browser (Chrome or Edge) in the list, with “Play a sound when a notification arrives”.',
      'Turn off Do not disturb / Focus (Settings → System → Focus), or add your browser to its priority list.',
      'Keep notifications coming after you close the last browser window: browser Settings → System → “Continue running background apps when … is closed”.',
    ],
  },
  mac: {
    title: 'Mac',
    steps: [
      'System Settings → Notifications → your browser (Google Chrome, Microsoft Edge, Safari, Firefox): Allow notifications, style Banners or Alerts, and “Play sound for notifications” on.',
      'Turn off Focus / Do not disturb in Control Centre, or allow your browser in the Focus settings.',
      'Closing the window is fine: notifications keep coming while the browser app is running (it stays running until you Quit it with ⌘Q).',
    ],
  },
  android: {
    title: 'Android',
    steps: [
      'Phone Settings → Apps → your browser → Notifications: allowed, and the SampConnect site category allowed with sound.',
      'Phone Settings → Apps → your browser → Battery: Unrestricted, so notifications aren’t held back while the phone sleeps.',
      'For the best experience install the SampConnect phone app, which rings for calls like a phone call.',
    ],
  },
  ios: {
    title: 'iPhone and iPad',
    steps: [
      'Open SampConnect in Safari, tap Share → Add to Home Screen, then open it from the Home Screen icon (iOS 16.4 or later).',
      'Settings → Notifications → SampConnect: Allow Notifications, Sounds on.',
      'Or install the SampConnect phone app for calls that ring like phone calls.',
    ],
  },
  linux: {
    title: 'Linux',
    steps: [
      'Make sure your desktop’s notification daemon is running and not in Do not disturb mode.',
      'Notifications arrive while the browser is running; keep it open in the background.',
    ],
  },
  other: {
    title: 'This device',
    steps: [
      'Allow your browser to show notifications in the device’s settings, and turn off Do not disturb / Focus.',
    ],
  },
};

const NAMES = Object.fromEntries(NOTIFICATION_CATEGORIES.map((c) => [c.id, c.name])) as Record<
  NotificationCategory,
  string
>;

function ago(iso: string | null): string {
  if (!iso) return 'never';
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86_400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString();
}

function Mark({ c }: { c: Check }) {
  if (c === 'ok') return <CheckCircle2 className="size-4 shrink-0 text-success" aria-label="OK" />;
  if (c === 'bad') return <XCircle className="size-4 shrink-0 text-danger" aria-label="Problem" />;
  if (c === 'warn')
    return <AlertTriangle className="size-4 shrink-0 text-warning" aria-label="Check this" />;
  return (
    <CircleDashed className="size-4 shrink-0 animate-spin text-text-subtle" aria-label="Checking" />
  );
}

function Row({ c, title, detail }: { c: Check; title: string; detail?: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2.5 py-1.5" data-check={c}>
      <Mark c={c} />
      <div className="min-w-0">
        <p className="text-meta font-medium text-text">{title}</p>
        {detail ? <p className="text-meta text-text-subtle">{detail}</p> : null}
      </div>
    </li>
  );
}

interface AccountSub {
  slot: 'current' | 'network';
  label: string;
  subscribed: boolean;
}

/**
 * Notifications outside SampConnect (docs/notifications.md): turn them on for this browser, a
 * health check that says what would stop them (address, permission, subscription per account,
 * server, last delivery, do not disturb, switched-off kinds), tests (now, later so you can close
 * SampConnect, or one of every kind), your other devices, and step-by-step help for this OS.
 */
export function BrowserNotificationsCard() {
  const push = useWebPush();
  const { getAccessToken, tokenFor } = useAuth();
  const s = push.state;
  const [health, setHealth] = React.useState<NotificationHealth | null>(null);
  const [accounts, setAccounts] = React.useState<AccountSub[] | null>(null);
  const [sw, setSw] = React.useState<boolean | null>(null);
  const [kind, setKind] = React.useState<NotificationCategory | 'all'>('messages');
  const [sending, setSending] = React.useState<'now' | 'later' | null>(null);
  const [countdown, setCountdown] = React.useState<number | null>(null);
  const [result, setResult] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [help, setHelp] = React.useState(false);
  const os = React.useMemo(osOf, []);
  const permission = typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;

  const check = React.useCallback(async () => {
    try {
      setHealth(
        await apiRequest<NotificationHealth>('GET', '/v1/me/notification-health', {
          token: await getAccessToken(),
        }),
      );
    } catch {
      /* offline: keep the last answer */
    }
    const subs: AccountSub[] = [];
    for (const slot of ['current', 'network'] as const) {
      const token = await tokenFor(slot).catch(() => null);
      if (!token) continue;
      const cfg = await apiRequest<WebPushConfig>('GET', '/v1/push/web', { token }).catch(
        () => null,
      );
      subs.push({
        slot,
        label: slot === 'current' ? 'Your account' : 'Your personal (Network) account',
        subscribed: !!cfg?.subscribed,
      });
    }
    setAccounts(subs);
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration().catch(() => undefined);
      setSw(!!reg?.active);
    } else setSw(false);
  }, [getAccessToken, tokenFor]);

  React.useEffect(() => {
    if (s !== null) void check();
  }, [s, check]);

  const test = async (when: 'now' | 'later') => {
    setResult(null);
    setSending(when);
    try {
      const r: TestNotificationResult = await sendTestNotification(
        await getAccessToken(),
        kind,
        false,
        when === 'later' ? LATER_S : 0,
      );
      if (r.error === 'no-device')
        setResult({
          ok: false,
          text: 'This browser isn’t subscribed yet. Turn notifications on first.',
        });
      else if (r.error === 'no-provider')
        setResult({
          ok: false,
          text: 'Notifications aren’t set up on the server yet (ask your admin).',
        });
      else if (r.error === 'failed')
        setResult({ ok: false, text: r.reason ?? 'The push service refused it.' });
      else if (r.scheduled) {
        const n = Math.max(0, Math.round((Date.parse(r.scheduled) - Date.now()) / 1000));
        if (when === 'later') {
          setSending(null);
          setResult({
            ok: true,
            text: `On its way in ${n} s. Close this tab or switch to another app now: it arrives with sound anyway.`,
          });
          for (let i = n; i > 0; i--) {
            setCountdown(i);
            await new Promise((res) => setTimeout(res, 1000));
          }
          setCountdown(null);
        } else
          setResult({
            ok: true,
            text: 'Sending one of every kind, a second and a half apart.',
          });
      } else setResult({ ok: true, text: 'Sent. You should see it and hear its sound now.' });
      setTimeout(() => void check(), 2500);
    } catch (e) {
      setResult({ ok: false, text: (e as Error).message });
    } finally {
      setSending(null);
    }
  };

  const me = health?.devices.find((d) => d.thisDevice && d.platform === 'web') ?? null;
  const others = health?.devices.filter((d) => !d.thisDevice) ?? [];
  const off = (health?.pushOff ?? []).filter((c) => c !== 'online');

  const checks: { c: Check; title: string; detail?: React.ReactNode }[] = [
    {
      c: s === null ? 'wait' : s === 'insecure' ? 'bad' : 'ok',
      title: s === 'insecure' ? 'Not a secure (https) address' : 'Secure address',
      ...(s === 'insecure'
        ? { detail: 'Ask your admin for the https:// address of SampConnect and open that one.' }
        : {}),
    },
    {
      c: s === 'unsupported' ? 'bad' : sw === null ? 'wait' : sw ? 'ok' : 'warn',
      title:
        s === 'unsupported'
          ? 'This browser can’t get notifications'
          : sw === false
            ? 'Background helper not running yet'
            : 'Background helper running',
      ...(sw === false && s !== 'unsupported'
        ? {
            detail:
              'Reload the page once. It starts the helper that shows notifications when SampConnect is closed.',
          }
        : {}),
    },
    {
      c:
        permission === 'granted'
          ? 'ok'
          : permission === 'denied'
            ? 'bad'
            : permission === 'default'
              ? 'warn'
              : 'bad',
      title:
        permission === 'granted'
          ? 'Browser allows notifications'
          : permission === 'denied'
            ? 'Browser blocks notifications for this site'
            : permission === 'default'
              ? 'Browser hasn’t been asked yet'
              : 'Notifications unavailable here',
      ...(permission === 'denied'
        ? {
            detail:
              'Click the lock icon next to the address → Site settings → Notifications → Allow, then reload.',
          }
        : permission === 'default'
          ? { detail: 'Press Turn on above and choose Allow.' }
          : {}),
    },
    ...(accounts ?? []).map((a) => ({
      c: (a.subscribed ? 'ok' : 'bad') as Check,
      title: `${a.label}: ${a.subscribed ? 'reaches this browser' : 'not reaching this browser'}`,
      ...(a.subscribed ? {} : { detail: 'Press Turn on above (or Turn off and on again).' }),
    })),
    {
      c: !health ? 'wait' : health.server.browsers ? 'ok' : 'bad',
      title:
        health && !health.server.browsers
          ? 'Server can’t send to browsers'
          : 'Server ready to send',
      ...(health && !health.server.browsers
        ? {
            detail:
              'An admin turned browser notifications off (Integrations → Browser notifications).',
          }
        : health?.server.firebase
          ? { detail: 'Through Firebase Cloud Messaging.' }
          : {}),
    },
    {
      c: !me
        ? s === 'on'
          ? 'wait'
          : 'warn'
        : me.lastError
          ? 'bad'
          : me.lastSentAt
            ? 'ok'
            : 'warn',
      title: me?.lastError
        ? 'Last notification to this browser failed'
        : me?.lastSentAt
          ? `Last notification delivered ${ago(me.lastSentAt)}`
          : 'No notification delivered to this browser yet',
      ...(me?.lastError
        ? { detail: `${me.lastError} (${ago(me.lastErrorAt)})` }
        : !me?.lastSentAt
          ? { detail: 'Send a test below.' }
          : {}),
    },
    {
      c: !health ? 'wait' : health.dnd ? 'warn' : 'ok',
      title: health?.dnd ? 'Do not disturb is holding notifications' : 'Not in do not disturb',
      ...(health?.dnd
        ? {
            detail:
              'Your status or quiet hours (below) hold them. Priority people and calls you allow still come through.',
          }
        : {}),
    },
    {
      c: !health ? 'wait' : off.length ? 'warn' : 'ok',
      title: off.length
        ? `${off.length} kind${off.length > 1 ? 's' : ''} switched off outside the app`
        : 'Every kind is switched on',
      ...(off.length
        ? {
            detail: `${off.map((c) => NAMES[c]).join(', ')}. Change it in Notification settings below.`,
          }
        : {}),
    },
    {
      c: !health ? 'wait' : health.soundsOff ? 'warn' : 'ok',
      title: health?.soundsOff ? 'Notification sounds are off' : 'Sounds on',
      ...(health?.soundsOff
        ? { detail: 'Turn Sounds on (or the volume up) in Notification settings below.' }
        : {}),
    },
  ];
  const problems = checks.filter((x) => x.c === 'bad' || x.c === 'warn').length;

  return (
    <section
      id="browser-notifications"
      className="mt-6 rounded-xl border border-border p-4"
      data-testid="browser-notifications"
      aria-busy={s === null}
    >
      <div className="flex items-start gap-3">
        <BellRing className="mt-0.5 size-4 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <p className="text-label text-text">Notifications outside SampConnect</p>
              <FeatureHelp id="quiet-hours" size="sm" inDialog />
            </div>
            {s ? <Badge tone={COPY[s].tone}>{COPY[s].badge}</Badge> : null}
            {s === 'on' && push.provider ? (
              <Badge tone="neutral">
                {push.provider === 'fcm' ? 'Firebase Cloud Messaging' : 'Web Push'}
              </Badge>
            ) : null}
          </div>
          <p className="mt-0.5 text-meta text-text-subtle">{s ? COPY[s].text : 'Checking…'}</p>
          {push.error ? (
            <p role="alert" className="mt-2 text-meta text-danger">
              {push.error}
            </p>
          ) : null}
        </div>
        {s === 'off' || s === 'blocked' ? (
          <Button size="sm" onClick={() => void push.enable()} loading={push.busy}>
            Turn on
          </Button>
        ) : s === 'on' ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void push.disable()}
            loading={push.busy}
          >
            Turn off
          </Button>
        ) : null}
      </div>

      <div
        className="mt-4 rounded-lg border border-border bg-surface-sunken/60 p-3"
        data-testid="notification-health"
      >
        <div className="flex items-center gap-2">
          <p className="flex-1 text-meta font-semibold text-text">
            Health check{' '}
            <span className={cn('font-normal', problems ? 'text-warning' : 'text-success')}>
              {health ? (problems ? `· ${problems} to fix` : '· all good') : ''}
            </span>
          </p>
          <button
            type="button"
            onClick={() => {
              void push.refresh();
              void check();
            }}
            className="flex items-center gap-1 rounded-md px-2 py-1 text-meta text-accent hover:bg-surface-raised"
          >
            <RefreshCw className="size-3.5" /> Check again
          </button>
        </div>
        <ul className="mt-1 grid gap-x-6 sm:grid-cols-2">
          {checks.map((x) => (
            <Row key={x.title} {...x} />
          ))}
        </ul>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2" data-testid="notification-test">
        <label className="text-meta text-text-muted" htmlFor="test-kind">
          Test
        </label>
        <select
          id="test-kind"
          value={kind}
          onChange={(e) => setKind(e.target.value as NotificationCategory | 'all')}
          className="h-8 rounded-md border border-border bg-surface px-2 text-meta text-text"
        >
          {NOTIFICATION_CATEGORIES.filter((c) => c.id !== 'online').map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
          <option value="all">Every kind (one of each)</option>
        </select>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => void test('now')}
          loading={sending === 'now'}
          disabled={!!sending || countdown !== null}
          data-testid="test-notification"
        >
          <Send /> Send now
        </Button>
        <Button
          size="sm"
          onClick={() => void test('later')}
          loading={sending === 'later'}
          disabled={!!sending || countdown !== null}
          data-testid="test-notification-later"
        >
          <Clock /> {countdown !== null ? `Arriving in ${countdown}…` : `Send in ${LATER_S} s`}
        </Button>
      </div>
      <p
        className={cn(
          'mt-1.5 text-meta',
          result ? (result.ok ? 'text-success' : 'text-danger') : 'text-text-subtle',
        )}
        role={result && !result.ok ? 'alert' : undefined}
      >
        {result?.text ??
          `“Send in ${LATER_S} s” lets you close SampConnect or switch to another app first, to see and hear it arrive the way it will when you’re away.`}
      </p>

      {others.length ? (
        <div className="mt-4">
          <p className="text-meta font-semibold text-text">Your other devices</p>
          <ul className="mt-1 divide-y divide-border">
            {others.map((d) => (
              <li key={d.deviceId} className="flex items-center gap-2 py-1.5 text-meta">
                {d.platform === 'web' ? (
                  <Laptop className="size-4 text-text-subtle" />
                ) : (
                  <Smartphone className="size-4 text-text-subtle" />
                )}
                <span className="min-w-0 flex-1 truncate text-text">{d.name}</span>
                <span className={d.lastError ? 'text-danger' : 'text-text-subtle'}>
                  {d.lastError
                    ? `Failed ${ago(d.lastErrorAt)}`
                    : `Last delivered ${ago(d.lastSentAt)}`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => setHelp(!help)}
        aria-expanded={help}
        className="mt-3 flex items-center gap-1 text-meta font-medium text-accent hover:underline"
      >
        Still no notification or sound? Step by step for {OS_STEPS[os].title}
        <ChevronDown className={cn('size-3.5 transition-transform', help && 'rotate-180')} />
      </button>
      {help ? (
        <div className="mt-2 space-y-2 text-meta text-text-muted" data-testid="notification-guide">
          <ol className="list-decimal space-y-1 pl-5">
            {OS_STEPS[os].steps.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ol>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              With a SampConnect tab open in the background you hear SampConnect’s own tones. With
              it closed, the browser plays your computer’s notification sound: browsers don’t let
              websites choose the sound then.
            </li>
            <li>
              Install SampConnect as an app (the install icon in the address bar) so it has its own
              icon, badge and notification settings.
            </li>
            <li>
              Signed in on several browsers? Turn notifications on in each one: every browser has
              its own switch.
            </li>
          </ul>
        </div>
      ) : null}
    </section>
  );
}
