'use client';
import * as React from 'react';
import { Check, Copy, Globe2, Mail, RefreshCw, ShieldCheck } from 'lucide-react';
import type { Meeting, MeetingGuestLink } from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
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
            {link.enabled
              ? 'Anyone outside your organization can join with this link. They wait in the lobby until someone lets them in.'
              : 'Turned off. Nobody new can join with the link.'}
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
            <Button size="sm" onClick={() => void copy()} data-testid="copy-guest-link">
              {copied ? <Check /> : <Copy />} {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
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
