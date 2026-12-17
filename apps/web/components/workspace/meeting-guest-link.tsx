'use client';
import * as React from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  DoorOpen,
  Globe2,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  Unlock,
  Zap,
} from 'lucide-react';
import type { Meeting, MeetingGuestLink } from '@sampledge/contracts';
import { Button, Input, cn } from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { useMeetingsApi } from '@/lib/meetings';
import { Switch } from '../network/profile';

const errText = (e: unknown) =>
  e instanceof ApiFailure ? e.error.message : 'Something went wrong. Try again.';

/** The meeting's guest link, loaded on demand and refreshed when the meeting changes. */
export function useMeetingGuestLink(m: Meeting, enabled = true) {
  const api = useMeetingsApi();
  const [link, setLink] = React.useState<MeetingGuestLink | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!enabled || m.status === 'cancelled') return;
    let live = true;
    api.meetingLink(m.meetingId).then(
      (l) => live && (setLink(l), setError(null)),
      (e) => live && (setLink(null), setError(errText(e))),
    );
    return () => {
      live = false;
    };
    // A meeting:upsert (the link changed on another device) brings a new meeting object.
  }, [api, m, enabled]);
  return { link, setLink, error };
}

/**
 * "Anyone with the link": one link to send to people outside the organization. They give
 * their name and email (and the emailed code when verification is on), wait in the lobby and
 * join once someone in the call lets them in.
 */
export function MeetingGuestLinkCard({
  meeting: m,
  online,
}: {
  meeting: Meeting;
  online: boolean;
}) {
  const api = useMeetingsApi();
  const { link, setLink } = useMeetingGuestLink(m);
  const [copied, setCopied] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [code, setCode] = React.useState<string | null>(null);
  if (m.status === 'cancelled') return null;
  if (!link) return null;

  const change = async (key: string, body: Parameters<typeof api.updateMeetingLink>[1]) => {
    setBusy(key);
    setErr(null);
    try {
      setLink(await api.updateMeetingLink(m.meetingId, body));
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(null);
    }
  };
  const copy = async () => {
    await navigator.clipboard?.writeText(link.url).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };
  const verifyOn = link.verifyEmail && link.emailEnabled;
  const invite = [
    `Join "${m.title}"`,
    link.url,
    ...(link.passcode ? [`Passcode: ${link.passcode}`] : []),
  ].join('\n');
  const copyInvite = async () => {
    await navigator.clipboard?.writeText(invite).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <section
      className="overflow-hidden rounded-xl border border-accent/25 bg-gradient-to-br from-accent/10 via-surface to-surface"
      data-testid="meeting-guest-link"
    >
      <div className="flex items-start gap-3 p-3.5">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent">
          <Globe2 className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-label text-text">Guest link</p>
          <p className="text-meta text-text-subtle">
            {!link.enabled
              ? 'Turned off. Nobody new can join with the link.'
              : link.locked
                ? 'Locked. Nobody new can join until you unlock the meeting.'
                : link.admission === 'auto'
                  ? 'Anyone with this link can join from any email (Gmail, Outlook, Zoho…) and goes straight into the call.'
                  : 'Anyone with this link can join from any email (Gmail, Outlook, Zoho…). They wait in the lobby until someone lets them in.'}
          </p>
        </div>
        {link.canManage ? (
          <Switch
            checked={link.enabled}
            label="Guest link on"
            onChange={(v) => void change('enabled', { enabled: v })}
          />
        ) : null}
      </div>
      {link.enabled ? (
        <div className="space-y-2.5 border-t border-border/70 px-3.5 py-3">
          <div className="flex items-center gap-2">
            <code
              className="min-w-0 flex-1 truncate rounded-md bg-surface-sunken px-2 py-1.5 text-[11px] text-text-muted"
              data-testid="meeting-guest-link-url"
            >
              {link.url}
            </code>
            <Button
              size="sm"
              onClick={() => void (link.passcode ? copyInvite() : copy())}
              data-testid="copy-guest-link"
              title={link.passcode ? 'Copies the link and the passcode' : undefined}
            >
              {copied ? <Check /> : <Copy />} {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
          {link.problems.length ? (
            <div
              className="space-y-1.5 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2"
              data-testid="guest-access-problems"
            >
              {link.problems.map((p) => (
                <div key={p.code} className="text-meta">
                  <p className="flex items-start gap-1.5 font-semibold text-warning">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> {p.message}
                  </p>
                  {link.canManage ? <p className="pl-5 text-text-muted">{p.fix}</p> : null}
                </div>
              ))}
            </div>
          ) : null}
          {link.canManage ? (
            <div
              className="space-y-2.5 rounded-lg bg-surface-sunken/60 p-2.5"
              data-testid="guest-access"
            >
              <p className="text-meta font-semibold uppercase tracking-wide text-text-subtle">
                Guest access
              </p>
              <div
                className="grid grid-cols-2 gap-1.5"
                role="radiogroup"
                aria-label="How guests get in"
              >
                {(
                  [
                    ['lobby', DoorOpen, 'Wait in lobby', 'You admit each guest'],
                    ['auto', Zap, 'Let in automatically', 'Straight into the call'],
                  ] as const
                ).map(([v, Icon, label, hint]) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={link.admission === v}
                    disabled={!online || !!busy}
                    onClick={() =>
                      link.admission !== v && void change('admission', { admission: v })
                    }
                    className={cn(
                      'flex min-w-0 items-start gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors',
                      link.admission === v
                        ? 'border-accent bg-accent/10 text-text'
                        : 'border-border bg-surface text-text-muted hover:border-accent/40',
                    )}
                    data-testid={`guest-admission-${v}`}
                  >
                    <Icon
                      className={cn(
                        'mt-0.5 size-4 shrink-0',
                        link.admission === v && 'text-accent',
                      )}
                    />
                    <span className="min-w-0">
                      <span className="block text-meta font-semibold leading-tight">{label}</span>
                      <span className="mt-0.5 block text-[11px] leading-tight text-text-subtle">
                        {hint}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <KeyRound className="size-4 shrink-0 text-text-subtle" />
                <span className="text-meta text-text">Passcode</span>
                {code !== null ? (
                  <>
                    <Input
                      value={code}
                      onChange={(e) =>
                        setCode(e.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 12))
                      }
                      className="h-7 w-28 font-mono text-meta tracking-widest"
                      aria-label="Meeting passcode"
                      autoFocus
                      data-testid="guest-passcode-input"
                    />
                    <Button
                      size="sm"
                      className="h-7 px-2"
                      disabled={code.length < 4 || !online}
                      loading={busy === 'passcode'}
                      onClick={() =>
                        void change('passcode', { passcode: code }).then(() => setCode(null))
                      }
                      data-testid="guest-passcode-save"
                    >
                      Save
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2"
                      onClick={() => setCode(null)}
                    >
                      Cancel
                    </Button>
                  </>
                ) : link.passcode ? (
                  <>
                    <code
                      className="rounded bg-surface px-2 py-0.5 font-mono text-meta tracking-widest text-text"
                      data-testid="guest-passcode"
                    >
                      {link.passcode}
                    </code>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2"
                      onClick={() => setCode(link.passcode)}
                    >
                      Change
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-danger"
                      loading={busy === 'nopass'}
                      onClick={() => void change('nopass', { passcode: null })}
                    >
                      Remove
                    </Button>
                  </>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2"
                    disabled={!online}
                    onClick={() => setCode(randomPasscode())}
                    data-testid="guest-passcode-add"
                  >
                    Add a passcode
                  </Button>
                )}
              </div>
              <label className="flex items-center justify-between gap-2 text-meta text-text">
                <span className="flex min-w-0 flex-wrap items-center gap-x-2">
                  {link.locked ? (
                    <Lock className="size-4 text-warning" />
                  ) : (
                    <Unlock className="size-4 text-text-subtle" />
                  )}
                  Lock meeting
                  <span className="text-text-subtle">· nobody new gets in</span>
                </span>
                <Switch
                  checked={link.locked}
                  label="Lock meeting"
                  onChange={(v) => void change('lock', { locked: v })}
                />
              </label>
            </div>
          ) : null}
          <p
            className={cn(
              'flex items-start gap-1.5 text-meta',
              verifyOn ? 'text-success' : 'text-text-subtle',
            )}
          >
            {verifyOn ? (
              <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
            ) : (
              <Mail className="mt-0.5 size-3.5 shrink-0" />
            )}
            {verifyOn
              ? 'Guests confirm their email with a one-time code before they can ask to join.'
              : link.verifyEmail && !link.emailEnabled
                ? "Email codes are on, but email isn't set up (Integrations → Email), so guests join with name and email only."
                : 'Guests join with their name and email, no code.'}
          </p>
          {link.canManage ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-meta text-text-muted">
                <Switch
                  checked={link.verifyEmail}
                  label="Ask for an email code"
                  onChange={(v) => void change('verify', { verifyEmail: v })}
                />
                Ask for an email code
              </label>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2"
                disabled={!online}
                loading={busy === 'reset'}
                onClick={() => void change('reset', { reset: true })}
                title="Make a new link. The old one stops working."
              >
                <RefreshCw /> New link
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      {err ? <p className="px-3.5 pb-3 text-meta text-danger">{err}</p> : null}
    </section>
  );
}

/** Six easy-to-read characters (no 0/O or 1/I). */
function randomPasscode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => abc[b % abc.length]).join('');
}
