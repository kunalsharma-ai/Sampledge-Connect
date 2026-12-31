'use client';
import * as React from 'react';
import {
  Ban,
  BellRing,
  FileWarning,
  Flag,
  ShieldCheck,
  Store,
  UserRoundX,
  Users,
} from 'lucide-react';
import {
  SAFETY_CATEGORY_INFO,
  SAFETY_HIDDEN_LABELS,
  type MySafety,
  type SafetyPrivacy,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { Avatar, Button, Card, Switch, cn, useToast, LogoLoader } from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { isConnect } from '@/lib/connect-mode';
import { useMySafety, useMySafetyActions } from '@/lib/my-safety';
import { BusinessMessagesSettings } from '../workspace/business-chat';
import { avatarUrl } from '../workspace/helpers';

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

const WHO: { key: 'messagesFrom' | 'callsFrom' | 'filesFrom' | 'groupsFrom'; label: string }[] = [
  { key: 'messagesFrom', label: 'Write to me' },
  { key: 'callsFrom', label: 'Call me' },
  { key: 'filesFrom', label: 'Send me pictures, videos and files' },
  { key: 'groupsFrom', label: 'Add me to groups' },
];

const STATE = {
  received: 'Received',
  checking: 'Being checked',
  closed: 'Closed',
} as const;

/** Settings → My Safety & Privacy (docs/safety.md). Everything here is only your own choice. */
export function MySafetyPanel() {
  const t = useT();
  const s = useMySafety();
  const { setBlocked, savePrivacy, act } = useMySafetyActions();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState<string | null>(null);
  if (!s) return <LogoLoader label={t('Loading…')} size="sm" row className="mt-6" />;
  const run = async (key: string, done: string | null, fn: () => Promise<unknown>) => {
    setBusy(key);
    try {
      await fn();
      if (done) toast({ title: done, tone: 'success' });
    } catch (e) {
      toast({
        title: e instanceof ApiFailure ? e.error.message : t('That didn’t work. Try again.'),
        tone: 'danger',
      });
    } finally {
      setBusy(null);
    }
  };
  const privacy = (patch: Partial<SafetyPrivacy>) => run('privacy', null, () => savePrivacy(patch));
  const reported = reportedPeople(s);
  const isBlocked = (id: string) => s.blocked.some((b) => b.ids.includes(id));
  return (
    <div className="grid gap-5 pt-4" data-testid="my-safety">
      <div className="grid grid-cols-3 gap-3">
        {(
          [
            [ShieldCheck, t('Hidden from you'), s.notices.length],
            [Ban, t('Blocked people'), s.blocked.length],
            [Flag, t('Reports sent'), s.reports.length],
          ] as const
        ).map(([Icon, label, n]) => (
          <Card key={label} className="grid gap-1 p-4">
            <Icon className="size-5 text-accent" aria-hidden />
            <b className="text-h2 tabular-nums text-text">{n}</b>
            <span className="text-meta text-text-muted">{label}</span>
          </Card>
        ))}
      </div>

      <Section
        icon={Users}
        title={t('Who can reach me')}
        hint={t(
          isConnect()
            ? 'Only your connections can write to you, and only text.'
            : 'People you know are the ones you wrote to, your connections and favourites. The owner and admins of your organization can always reach you.',
        )}
      >
        <div className="grid gap-3">
          {(isConnect() ? [] : WHO).map(({ key, label }) => (
            <div key={key} className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-label font-normal text-text">{t(label)}</span>
              <span
                role="radiogroup"
                aria-label={t(label)}
                className="flex gap-1 rounded-lg border border-border bg-surface-sunken p-1"
              >
                {(['everyone', 'known'] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    role="radio"
                    aria-checked={s.privacy[key] === w}
                    onClick={() => void privacy({ [key]: w })}
                    className={cn(
                      'rounded-md px-2.5 py-1 text-meta',
                      s.privacy[key] === w
                        ? 'bg-surface text-text shadow-sm'
                        : 'text-text-muted hover:text-text',
                    )}
                  >
                    {w === 'everyone' ? t('Everyone') : t('People I know')}
                  </button>
                ))}
              </span>
            </div>
          ))}
        </div>
      </Section>

      <Section
        icon={Store}
        title={t('Business messages')}
        hint={t(
          'Businesses you have something to do with can send you news and surveys. Offers come only when you say yes.',
        )}
      >
        <BusinessMessagesSettings />
      </Section>

      <Section
        icon={UserRoundX}
        title={t('Blocked people')}
        hint={t(
          isConnect()
            ? 'They can’t write to you or see your profile. This is your own choice.'
            : 'They can’t message you, call you, send you files or add you to groups. This is your own choice and is not a suspension by SampConnect.',
        )}
        empty={s.blocked.length ? null : t('You haven’t blocked anyone.')}
      >
        <ul className="divide-y divide-border">
          {s.blocked.map((b) => (
            <li key={b.userId} className="flex items-center gap-3 py-2.5">
              <Avatar name={b.name} who={b.userId} src={avatarUrl(b.avatarUrl)} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-label text-text">{b.name}</span>
                <span className="block truncate text-meta text-text-muted">
                  {t('Blocked on {date}', { date: when(b.at) })}
                </span>
              </span>
              <Button
                size="sm"
                variant="secondary"
                disabled={busy === b.userId}
                onClick={() =>
                  void run(b.userId, t('{name} is unblocked', { name: b.name }), () =>
                    setBlocked(b.userId, false),
                  )
                }
              >
                {t('Unblock')}
              </Button>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        icon={FileWarning}
        title={t('Security notifications')}
        hint={t('What SampConnect hid before it reached you. The content itself is never shown.')}
        empty={s.notices.length ? null : t('Nothing was hidden from you.')}
      >
        <ul className="divide-y divide-border">
          {s.notices.map((n) => (
            <li key={n.id} className="flex flex-wrap items-center gap-3 py-2.5">
              <Avatar
                name={n.sender.name}
                who={n.sender.userId}
                src={avatarUrl(n.sender.avatarUrl)}
                size="sm"
              />
              <span className="min-w-0 flex-1 basis-48">
                <span className="block text-label text-text">
                  {n.sender.name} · {t(SAFETY_HIDDEN_LABELS[n.hidden])}
                  {n.count > 1 ? ` · ${t('{n} attempts', { n: n.count })}` : ''}
                </span>
                <span className="block text-meta text-text-muted">
                  {when(n.at)} · {n.group?.name ?? t('Direct')} · {n.reference}
                </span>
              </span>
              {n.reported ? (
                <span className="text-meta text-text-muted">{t('Reported')}</span>
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy === n.id}
                  onClick={() =>
                    void run(n.id, t('Report sent'), () => act(n.id, { action: 'report' }))
                  }
                >
                  {t('Report')}
                </Button>
              )}
              {isBlocked(n.sender.userId) ? (
                <span className="text-meta text-text-muted">{t('Blocked')}</span>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy === n.id}
                  onClick={() =>
                    void run(n.id, t('{name} is blocked', { name: n.sender.name }), () =>
                      act(n.id, { action: 'block' }),
                    )
                  }
                >
                  {t('Block')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      </Section>

      <Section
        icon={Flag}
        title={t('Reported people')}
        hint={t('They never learn that you reported them.')}
        empty={reported.length ? null : t('You haven’t reported anyone.')}
      >
        <ul className="flex flex-wrap gap-2">
          {reported.map((p) => (
            <li
              key={p.userId}
              className="flex items-center gap-2 rounded-full border border-border py-1 pl-1 pr-3 text-label font-normal text-text"
            >
              <Avatar name={p.name} who={p.userId} size="xs" /> {p.name}
              {isBlocked(p.userId) ? (
                <Ban className="size-3.5 text-text-subtle" aria-label={t('Blocked')} />
              ) : null}
            </li>
          ))}
        </ul>
      </Section>

      <Section
        icon={Flag}
        title={t('My submitted reports')}
        hint={t(
          'A SampConnect moderator reads every report. What is decided about someone else’s account stays private.',
        )}
        empty={s.reports.length ? null : t('You haven’t sent any reports.')}
      >
        <ul className="divide-y divide-border">
          {s.reports.map((r) => (
            <li key={r.caseNo} className="flex items-center gap-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block text-label text-text">
                  {r.caseNo} · {t(SAFETY_CATEGORY_INFO[r.category].label)}
                </span>
                <span className="block text-meta text-text-muted">
                  {when(r.at)}
                  {r.about ? ` · ${r.about.name}` : ''}
                </span>
              </span>
              <span className="rounded-full bg-surface-sunken px-2.5 py-1 text-meta text-text">
                {t(STATE[r.state])}
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        icon={BellRing}
        title={t('Notification preferences')}
        hint={t('The notice inside SampConnect always shows. It never says what was hidden.')}
      >
        <div className="grid gap-3">
          <Toggle
            label={t('Also notify me on my devices when something was hidden')}
            on={s.privacy.noticePush}
            set={(noticePush) => void privacy({ noticePush })}
          />
          <Toggle
            label={t('Moving pictures in safety notices')}
            on={s.privacy.animations}
            set={(animations) => void privacy({ animations })}
          />
        </div>
      </Section>
    </div>
  );
}

function reportedPeople(s: MySafety) {
  const out = new Map<string, { userId: string; name: string }>();
  for (const r of s.reports) if (r.about) out.set(r.about.userId, r.about);
  return [...out.values()];
}

function Toggle({ label, on, set }: { label: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 text-label font-normal text-text">
      {label}
      <Switch size="sm" checked={on} onChange={set} label={label} />
    </label>
  );
}

function Section({
  icon: Icon,
  title,
  hint,
  empty,
  children,
}: {
  icon: typeof Ban;
  title: string;
  hint?: string;
  /** Shown instead of the content. */
  empty?: string | null;
  children: React.ReactNode;
}) {
  return (
    <Card className="p-5">
      <h2 className="flex items-center gap-2 text-label text-text">
        <Icon className="size-4 text-accent" aria-hidden /> {title}
      </h2>
      {hint ? <p className="mt-1 text-meta text-text-muted">{hint}</p> : null}
      <div className="mt-3">
        {empty ? <p className="text-meta text-text-subtle">{empty}</p> : children}
      </div>
    </Card>
  );
}
