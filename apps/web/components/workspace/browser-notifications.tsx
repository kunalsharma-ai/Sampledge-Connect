'use client';
import * as React from 'react';
import { BellRing, ChevronDown, Send } from 'lucide-react';
import { Badge, Button, cn } from '@sampledge/ui';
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
    text: 'Calls, messages and every other activity reach this browser when SampConnect is closed or in the background, for your work and personal accounts.',
  },
  off: {
    badge: 'Off',
    tone: 'neutral',
    text: 'Turn on to get calls, messages, requests, likes and comments even when SampConnect isn’t open.',
  },
  blocked: {
    badge: 'Blocked',
    tone: 'warning',
    text: 'Notifications are blocked for this site. Click the lock or settings icon next to the address, allow Notifications, then reload.',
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
  insecure: {
    badge: 'Needs HTTPS',
    tone: 'warning',
    text: 'Browsers only allow notifications on secure (https://) addresses. Open SampConnect through its https address.',
  },
};

const TEST_DELAY_S = 5;

/** This browser: turn notifications on or off, send a test, and what to check if none arrive. */
export function BrowserNotificationsCard() {
  const push = useWebPush();
  const { getAccessToken } = useAuth();
  const s = push.state;
  const [count, setCount] = React.useState<number | null>(null);
  const [result, setResult] = React.useState<string | null>(null);
  const [help, setHelp] = React.useState(false);

  const test = async () => {
    setResult(null);
    // Gives time to switch to another app or tab, to see it as it arrives when you're away.
    for (let i = TEST_DELAY_S; i > 0; i--) {
      setCount(i);
      await new Promise((r) => setTimeout(r, 1000));
    }
    setCount(null);
    try {
      const r = await sendTestNotification(await getAccessToken(), 'messages');
      setResult(
        r.sent
          ? 'Sent. You should see it and hear its sound now.'
          : r.error === 'no-device'
            ? 'This browser isn’t subscribed yet. Turn notifications on first.'
            : 'Notifications aren’t set up on the server yet.',
      );
    } catch (e) {
      setResult((e as Error).message);
    }
  };

  return (
    <section
      className="mt-6 rounded-xl border border-border p-4"
      data-testid="browser-notifications"
      aria-busy={s === null}
    >
      <div className="flex items-start gap-3">
        <BellRing className="mt-0.5 size-4 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <p className="text-label text-text">Notifications on this browser</p>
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
        {s === 'off' ? (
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
      {s === 'on' ? (
        <div className="mt-3 flex flex-wrap items-center gap-3 pl-7">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void test()}
            disabled={count !== null}
            data-testid="test-notification"
          >
            <Send /> {count !== null ? `Sending in ${count}…` : 'Send a test notification'}
          </Button>
          <span className="text-meta text-text-subtle">
            {count !== null
              ? 'Switch to another tab or app now to see it arrive.'
              : (result ?? `Arrives ${TEST_DELAY_S} seconds after you press it.`)}
          </span>
        </div>
      ) : null}
      <button
        type="button"
        onClick={() => setHelp(!help)}
        aria-expanded={help}
        className="mt-3 flex items-center gap-1 pl-7 text-meta font-medium text-accent hover:underline"
      >
        Not getting notifications or sounds?
        <ChevronDown className={cn('size-3.5 transition-transform', help && 'rotate-180')} />
      </button>
      {help ? (
        <ul className="mt-2 list-disc space-y-1 pl-12 text-meta text-text-muted">
          <li>
            Allow your browser in the computer’s notification settings (Windows: Settings → System →
            Notifications; Mac: System Settings → Notifications) and turn off Focus / Do not disturb
            there.
          </li>
          <li>
            With the SampConnect tab in the background, you hear SampConnect’s own tones. With the
            tab closed, browsers play the system notification sound: they don’t let websites choose
            a sound then.
          </li>
          <li>
            Notifications arrive while the browser is running. On Windows, Chrome and Edge keep
            delivering after the last window closes when “Continue running background apps” is on
            (browser Settings → System).
          </li>
          <li>
            For an app-like experience, install SampConnect (the install icon in the address bar, or
            Share → Add to Home Screen on iPhone).
          </li>
          <li>Your status or quiet hours may be holding notifications (below).</li>
        </ul>
      ) : null}
    </section>
  );
}
