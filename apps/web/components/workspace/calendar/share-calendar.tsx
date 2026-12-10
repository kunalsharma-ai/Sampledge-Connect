'use client';
import * as React from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Share2,
  Mail,
  MessageCircle,
  PenLine,
  QrCode,
  Signature,
} from 'lucide-react';
import {
  bookingSignature,
  qrMatrix,
  shareLinks,
  type BookingPage,
  type BookingProfile,
} from '@sampledge/contracts';
import { Badge, Button, Field, Input, Textarea, cn, useToast } from '@sampledge/ui';
import { useEngineChange } from '@/lib/engine';
import { useMeetingsApi } from '@/lib/meetings';

/** A QR code as SVG (quiet zone included), from the shared encoder. */
export function qrSvg(text: string, dark = '#1e1b4b') {
  const m = qrMatrix(text);
  const q = 4;
  const n = m.size + q * 2;
  let path = '';
  m.data.forEach((row, y) =>
    row.forEach((on, x) => {
      if (on) path += `M${x + q} ${y + q}h1v1h-1z`;
    }),
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#fff"/><path d="${path}" fill="${dark}"/></svg>`;
}

const download = (name: string, href: string) => {
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  a.click();
};

/**
 * My personal booking link (`/book/<handle>`) for an email signature: the link itself, which
 * meeting types it offers, a short intro, every way to share it (copy, email, WhatsApp, LinkedIn,
 * QR code, preview) and a ready-made email signature.
 */
export function PersonalLinkPanel({
  pages,
  myName,
}: {
  pages: BookingPage[] | null;
  myName: string;
}) {
  const api = useMeetingsApi();
  const { toast } = useToast();
  const [profile, setProfile] = React.useState<BookingProfile | null>(null);
  const [handle, setHandle] = React.useState('');
  const [intro, setIntro] = React.useState('');
  const [editing, setEditing] = React.useState(false);
  const [showQr, setShowQr] = React.useState(false);
  const [copied, setCopied] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  const take = React.useCallback((p: BookingProfile) => {
    setProfile(p);
    setHandle(p.handle);
    setIntro(p.intro);
  }, []);
  const load = React.useCallback(
    () =>
      api
        .bookingProfile()
        .then(take)
        .catch((e) => setError((e as Error).message)),
    [api, take],
  );
  React.useEffect(() => void load(), [load]);
  useEngineChange(['meetings'], (e) => {
    if (e.type === 'reconnected' || (e.type === 'meetings' && e.area === 'booking_profile'))
      void load();
  });

  const save = async (body: Parameters<typeof api.updateBookingProfile>[0]) => {
    setSaving(true);
    setError(null);
    try {
      take(await api.updateBookingProfile(body));
      setEditing(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  const copy = async (key: string, text: string, html?: string) => {
    try {
      if (html && typeof ClipboardItem !== 'undefined')
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/html': new Blob([html], { type: 'text/html' }),
            'text/plain': new Blob([text], { type: 'text/plain' }),
          }),
        ]);
      else await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 1600);
    } catch {
      toast({ title: 'Copy didn’t work here. Select the text and copy it.', tone: 'danger' });
    }
  };

  if (!profile)
    return (
      <section className="rounded-2xl border border-border bg-surface p-4" aria-busy>
        <p className="text-meta text-text-subtle">{error ?? 'Preparing your personal link…'}</p>
      </section>
    );

  const url = profile.url;
  const share = shareLinks(url, 'Book a meeting with me:', myName);
  const sig = bookingSignature(url, myName.split(' ')[0]);
  const qr = qrSvg(url);
  const qrHref = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qr)}`;
  const mine = pages ?? [];
  const chosen = profile.pageIds.length ? profile.pageIds : mine.map((p) => p.bookingPageId);

  return (
    <section
      className="overflow-hidden rounded-2xl border border-violet-500/30 bg-gradient-to-br from-violet-500/10 via-surface to-sky-500/5"
      data-testid="personal-link"
    >
      <div className="space-y-4 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-label text-text">
              My personal booking link
              {profile.enabled ? (
                <Badge tone="success">Live</Badge>
              ) : (
                <Badge tone="warning">Off</Badge>
              )}
            </p>
            <p className="text-meta text-text-subtle">
              Put it in your email signature. People see only your free times, never your meetings.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={profile.enabled}
            aria-label="Personal link on"
            onClick={() => void save({ enabled: !profile.enabled })}
            className={cn(
              'relative h-6 w-11 shrink-0 rounded-full transition',
              profile.enabled ? 'bg-violet-600' : 'bg-border-strong',
            )}
          >
            <span
              className={cn(
                'absolute top-0.5 size-5 rounded-full bg-white shadow transition-all',
                profile.enabled ? 'left-[22px]' : 'left-0.5',
              )}
            />
          </button>
        </div>

        {editing ? (
          <div className="space-y-3">
            <Field label="Your link" htmlFor="pl-handle" hint="Letters, numbers and dashes.">
              <div className="flex items-center gap-1.5">
                <span className="shrink-0 text-meta text-text-subtle">…/book/</span>
                <Input
                  id="pl-handle"
                  value={handle}
                  maxLength={40}
                  onChange={(e) =>
                    setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-'))
                  }
                />
              </div>
            </Field>
            <Field label="Short introduction (optional)" htmlFor="pl-intro">
              <Textarea
                id="pl-intro"
                rows={2}
                maxLength={600}
                value={intro}
                placeholder="What people can book you for"
                onChange={(e) => setIntro(e.target.value)}
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Button
                variant="ghost"
                onClick={() => {
                  take(profile);
                  setEditing(false);
                }}
              >
                Cancel
              </Button>
              <Button
                loading={saving}
                disabled={handle.length < 3}
                onClick={() =>
                  void save({ ...(handle !== profile.handle ? { handle } : {}), intro })
                }
              >
                <Check /> Save
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2">
            <span className="min-w-0 flex-1 truncate text-label text-violet-600 dark:text-violet-300">
              {url}
            </span>
            <Button
              size="sm"
              variant="ghost"
              aria-label="Edit link"
              onClick={() => setEditing(true)}
            >
              <PenLine />
            </Button>
          </div>
        )}

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Share your link">
          <Button size="sm" onClick={() => void copy('link', url)}>
            {copied === 'link' ? <Check /> : <Copy />} Copy link
          </Button>
          <a href={share.email}>
            <Button size="sm" variant="secondary">
              <Mail /> Email
            </Button>
          </a>
          <a href={share.whatsapp} target="_blank" rel="noreferrer">
            <Button size="sm" variant="secondary">
              <MessageCircle /> WhatsApp
            </Button>
          </a>
          <a href={share.linkedin} target="_blank" rel="noreferrer">
            <Button size="sm" variant="secondary">
              <Share2 /> LinkedIn
            </Button>
          </a>
          <Button
            size="sm"
            variant="secondary"
            aria-pressed={showQr}
            onClick={() => setShowQr((v) => !v)}
          >
            <QrCode /> QR code
          </Button>
          <a href={url} target="_blank" rel="noreferrer">
            <Button size="sm" variant="ghost">
              <ExternalLink /> Preview
            </Button>
          </a>
        </div>

        {showQr ? (
          <div className="flex items-center gap-4 rounded-xl border border-border bg-surface p-3">
            <span
              className="block size-32 shrink-0 overflow-hidden rounded-lg"
              data-testid="booking-qr"
              // Built here from the link only (shared encoder), no outside input.
              dangerouslySetInnerHTML={{ __html: qr }}
            />
            <div className="space-y-2">
              <p className="text-meta text-text-muted">
                For business cards, slides and posters. Scanning opens your booking page.
              </p>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => download('booking-link-qr.svg', qrHref)}
              >
                <Download /> Download
              </Button>
            </div>
          </div>
        ) : null}

        <div className="rounded-xl border border-border bg-surface p-3">
          <p className="flex items-center gap-2 text-label text-text">
            <Signature className="size-4 text-violet-500" /> Email signature
          </p>
          <div
            className="mt-2 rounded-lg border border-dashed border-border bg-white p-3"
            data-testid="signature-preview"
            // Our own template, filled with the link only.
            dangerouslySetInnerHTML={{ __html: sig.html }}
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Button size="sm" onClick={() => void copy('sig', sig.text, sig.html)}>
              {copied === 'sig' ? <Check /> : <Copy />} Copy signature
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void copy('sigtext', sig.text)}>
              {copied === 'sigtext' ? <Check /> : <Copy />} Copy as plain text
            </Button>
          </div>
          <p className="mt-1.5 text-meta text-text-subtle">
            Paste it into Gmail, Outlook or Apple Mail signature settings.
          </p>
        </div>

        {mine.length > 1 ? (
          <div>
            <p className="text-label text-text">Meeting types on this link</p>
            <ul className="mt-1.5 space-y-1">
              {mine.map((p) => {
                const on = chosen.includes(p.bookingPageId);
                return (
                  <li key={p.bookingPageId}>
                    <label className="flex items-center gap-2 text-body text-text">
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => {
                          const next = on
                            ? chosen.filter((x) => x !== p.bookingPageId)
                            : [...chosen, p.bookingPageId];
                          if (next.length) void save({ pageIds: next });
                        }}
                      />
                      <span className="size-2.5 rounded-full" style={{ background: p.color }} />
                      <span className={cn(!p.enabled && 'text-text-subtle line-through')}>
                        {p.title}
                      </span>
                      <span className="text-meta text-text-subtle">{p.durationMinutes} min</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
        {error ? <p className="text-meta text-danger">{error}</p> : null}
      </div>
    </section>
  );
}
