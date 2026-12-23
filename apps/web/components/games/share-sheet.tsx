'use client';
import * as React from 'react';
import { Copy, Download, Mail, Share2 } from 'lucide-react';
import { BRAND_ICONS, shareLinks } from '@sampledge/contracts';
import { Button, useToast } from '@sampledge/ui';

const APPS = [
  ['whatsapp', 'WhatsApp', '#25D366'],
  ['linkedin', 'LinkedIn', '#0A66C2'],
  ['facebook', 'Facebook', '#1877F2'],
  ['x', 'X', '#000000'],
  ['telegram', 'Telegram', '#26A5E4'],
] as const;

/**
 * Sends a link to other apps (game invites, scores and badges). Every button opens that app's
 * own share page with the words filled in; nothing is posted by itself.
 */
export function ShareSheet({
  url,
  text,
  title,
  picture,
}: {
  url: string;
  text: string;
  title: string;
  /** Address of a PNG to download or hand to the device's share sheet. */
  picture?: string;
}) {
  const { toast } = useToast();
  const links = shareLinks(url, text, title);
  const [native, setNative] = React.useState(false);
  React.useEffect(() => setNative(typeof navigator.share === 'function'), []);
  const share = async () => {
    const data: ShareData = { title, text, url };
    if (picture) {
      const blob = await fetch(picture)
        .then((r) => (r.ok ? r.blob() : null))
        .catch(() => null);
      const files = blob ? [new File([blob], 'sampconnect.png', { type: 'image/png' })] : [];
      if (files.length && navigator.canShare?.({ files })) data.files = files;
    }
    await navigator.share(data).catch(() => undefined); // closed without sharing
  };
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Share">
      {APPS.map(([id, label, bg]) => (
        <a
          key={id}
          href={links[id]}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Share on ${label}`}
          title={label}
          className="grid size-10 place-items-center rounded-xl shadow-sm transition hover:-translate-y-0.5"
          style={{ background: bg }}
          data-testid={`share-${id}`}
        >
          <svg viewBox="0 0 24 24" className="size-5" fill="#fff" aria-hidden>
            <path d={BRAND_ICONS[id]!.path} />
          </svg>
        </a>
      ))}
      <a
        href={links.email}
        aria-label="Share by email"
        title="Email"
        className="grid size-10 place-items-center rounded-xl bg-orange-600 text-white shadow-sm transition hover:-translate-y-0.5"
      >
        <Mail className="size-5" />
      </a>
      <Button
        variant="secondary"
        onClick={() =>
          void navigator.clipboard.writeText(url).then(
            () => toast({ title: 'Link copied', tone: 'success' }),
            () => toast({ title: 'Copy the link by hand', description: url, tone: 'info' }),
          )
        }
        data-testid="share-copy"
      >
        <Copy /> Copy link
      </Button>
      {picture ? (
        <Button asChild variant="secondary">
          <a href={picture} download="sampconnect.png">
            <Download /> Picture
          </a>
        </Button>
      ) : null}
      {native ? (
        <Button variant="secondary" onClick={() => void share()}>
          <Share2 /> More
        </Button>
      ) : null}
    </div>
  );
}
