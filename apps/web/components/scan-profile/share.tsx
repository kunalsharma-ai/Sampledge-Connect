'use client';
import * as React from 'react';
import { motion } from 'motion/react';
import {
  Copy,
  Download,
  FileImage,
  Image as ImageIcon,
  Link2,
  Mail,
  MessageSquareText,
  Share2,
} from 'lucide-react';
import {
  BRAND_ICONS,
  SHARE_CHANNEL_LABELS,
  shareLinks,
  type MyCard,
  type QrCardSvg,
  type ShareChannel,
} from '@sampledge/contracts';
import { Button, Textarea, cn, useToast } from '@sampledge/ui';
import { copyCardImage, downloadCard, shareNative, type ExportFormat } from '@/lib/scan-profile';

function Brand({
  network,
  className,
}: {
  network: 'whatsapp' | 'instagram' | 'facebook' | 'linkedin' | 'x' | 'telegram';
  className?: string;
}) {
  const icon = BRAND_ICONS[network];
  return (
    <svg viewBox="0 0 24 24" className={cn('size-6', className)} fill="#fff" aria-hidden>
      <path d={icon!.path} />
    </svg>
  );
}

const TILES: {
  channel: ShareChannel;
  bg: string;
  icon: React.ReactNode;
  hint: string;
}[] = [
  {
    channel: 'whatsapp',
    bg: '#25D366',
    icon: <Brand network="whatsapp" />,
    hint: 'Picture + message where supported, otherwise your link',
  },
  {
    channel: 'instagram',
    bg: 'linear-gradient(45deg,#F58529,#DD2A7B 50%,#8134AF 80%,#515BD4)',
    icon: <Brand network="instagram" />,
    hint: 'Saves the picture to post in Stories, a post or a DM',
  },
  {
    channel: 'linkedin',
    bg: '#0A66C2',
    icon: <Brand network="linkedin" />,
    hint: 'Shares your profile link with a preview card',
  },
  {
    channel: 'x',
    bg: '#000000',
    icon: <Brand network="x" />,
    hint: 'Post with your message and link',
  },
  {
    channel: 'facebook',
    bg: '#1877F2',
    icon: <Brand network="facebook" />,
    hint: 'Share your profile link',
  },
  {
    channel: 'telegram',
    bg: '#26A5E4',
    icon: <Brand network="telegram" />,
    hint: 'Send your link in Telegram',
  },
  {
    channel: 'sms',
    bg: '#22C55E',
    icon: <MessageSquareText className="size-6 text-white" />,
    hint: 'Text your link with your message',
  },
  {
    channel: 'email',
    bg: '#EA580C',
    icon: <Mail className="size-6 text-white" />,
    hint: 'Email with your message and link',
  },
  {
    channel: 'native',
    bg: 'linear-gradient(135deg,#5B8CFF,#8B5CF6)',
    icon: <Share2 className="size-6 text-white" />,
    hint: "Your device's share sheet with the picture",
  },
  {
    channel: 'copy_link',
    bg: '#334155',
    icon: <Link2 className="size-6 text-white" />,
    hint: 'Copy your profile link',
  },
  {
    channel: 'copy_image',
    bg: '#0F766E',
    icon: <ImageIcon className="size-6 text-white" />,
    hint: 'Copy the QR picture to paste anywhere',
  },
  {
    channel: 'download',
    bg: '#7C3AED',
    icon: <Download className="size-6 text-white" />,
    hint: 'High-resolution PNG',
  },
];

/** Every share button does its real action; channels that can't take a picture get the link. */
export function useShareActions(
  card: MyCard,
  svg: QrCardSvg,
  message: string,
  log: (c: ShareChannel) => void,
  ok: boolean,
) {
  const { toast } = useToast();
  const name = card.preview.displayName;
  const links = shareLinks(card.url, message, name);
  const open = (url: string) => window.open(url, '_blank', 'noopener,noreferrer');
  return async (channel: ShareChannel) => {
    if (!ok && ['whatsapp', 'instagram', 'native', 'copy_image', 'download'].includes(channel)) {
      toast({
        title: 'Fix the design first',
        description: 'It must pass the scan check before you share the picture.',
        tone: 'danger',
      });
      return;
    }
    switch (channel) {
      case 'whatsapp': {
        // Phones: the share sheet carries the picture and the message to WhatsApp.
        const r = /Android|iPhone|iPad/i.test(navigator.userAgent)
          ? await shareNative(svg, card.url, message, name)
          : 'unsupported';
        if (r === 'unsupported') open(links.whatsapp);
        if (r === 'cancelled') return;
        break;
      }
      case 'instagram': {
        // Instagram has no web share link: save the picture, then the share sheet where there is one.
        const r = await shareNative(svg, card.url, message, name);
        if (r === 'cancelled') return;
        if (r === 'unsupported') {
          await downloadCard(svg, 'png', name);
          toast({
            title: 'Picture saved for Instagram',
            description:
              'Open Instagram and add it to your Story, a post or a DM. Add a link sticker with your profile link.',
            tone: 'success',
          });
          await navigator.clipboard?.writeText(card.url).catch(() => undefined);
        }
        break;
      }
      case 'native': {
        const r = await shareNative(svg, card.url, message, name);
        if (r === 'cancelled') return;
        if (r === 'unsupported') {
          await navigator.clipboard?.writeText(`${message} ${card.url}`).catch(() => undefined);
          toast({
            title: 'Message and link copied',
            description: "This browser can't open a share sheet. Paste it anywhere.",
            tone: 'info',
          });
        }
        break;
      }
      case 'sms':
        window.location.href = links.sms;
        break;
      case 'email':
        window.location.href = links.email;
        break;
      case 'linkedin':
        open(links.linkedin);
        break;
      case 'x':
        open(links.x);
        break;
      case 'facebook':
        open(links.facebook);
        break;
      case 'telegram':
        open(links.telegram);
        break;
      case 'copy_link':
        await navigator.clipboard.writeText(card.url);
        toast({ title: 'Link copied', description: card.url, tone: 'success' });
        break;
      case 'copy_image': {
        const done = await copyCardImage(svg);
        if (done) toast({ title: 'QR picture copied', tone: 'success' });
        else {
          await downloadCard(svg, 'png', name);
          toast({
            title: "This browser can't copy pictures",
            description: 'We downloaded it instead.',
            tone: 'info',
          });
        }
        break;
      }
      case 'download':
        await downloadCard(svg, 'png', name);
        break;
    }
    log(channel);
  };
}

export function SharePanel({
  card,
  svg,
  ok,
  onLog,
  onMessage,
}: {
  card: MyCard;
  svg: QrCardSvg;
  ok: boolean;
  onLog: (c: ShareChannel) => void;
  onMessage: (m: string) => Promise<unknown>;
}) {
  const [message, setMessage] = React.useState(card.settings.message);
  React.useEffect(() => setMessage(card.settings.message), [card.settings.message]);
  const act = useShareActions(card, svg, message, onLog, ok);
  const { toast } = useToast();
  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {TILES.map((t, i) => (
          <motion.button
            key={t.channel}
            type="button"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0, transition: { delay: i * 0.03 } }}
            whileHover={{ y: -4 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => void act(t.channel)}
            title={t.hint}
            className="group flex flex-col items-center gap-2 rounded-2xl border border-border bg-surface p-3 text-center shadow-sm transition hover:shadow-lg"
          >
            <span
              className="grid size-12 place-items-center rounded-2xl shadow-md transition group-hover:scale-105"
              style={{ background: t.bg }}
            >
              {t.icon}
            </span>
            <span className="text-meta font-semibold text-text">
              {SHARE_CHANNEL_LABELS[t.channel]}
            </span>
          </motion.button>
        ))}
      </div>
      <div className="rounded-2xl border border-border bg-surface p-4">
        <label htmlFor="share-message" className="text-label font-semibold text-text">
          Message that goes with your link
        </label>
        <Textarea
          id="share-message"
          className="mt-2"
          rows={3}
          maxLength={300}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
        <div className="mt-2 flex items-center justify-between gap-2">
          <p className="truncate text-meta text-text-subtle">
            Preview: {message} <span className="text-accent">{card.url}</span>
          </p>
          <Button
            size="sm"
            variant="secondary"
            disabled={message === card.settings.message}
            onClick={() =>
              void onMessage(message).then(() => toast({ title: 'Message saved', tone: 'success' }))
            }
          >
            Save as default
          </Button>
        </div>
      </div>
    </div>
  );
}

export function DownloadButtons({
  svg,
  name,
  ok,
  onLog,
}: {
  svg: QrCardSvg;
  name: string;
  ok: boolean;
  onLog: (c: ShareChannel) => void;
}) {
  const [busy, setBusy] = React.useState<ExportFormat | null>(null);
  const formats: { f: ExportFormat; label: string; icon: React.ReactNode }[] = [
    { f: 'png', label: 'PNG', icon: <FileImage /> },
    { f: 'jpg', label: 'JPG', icon: <FileImage /> },
    { f: 'pdf', label: 'PDF', icon: <Download /> },
    { f: 'svg', label: 'SVG', icon: <Copy /> },
  ];
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Download your QR code">
      {formats.map(({ f, label, icon }) => (
        <Button
          key={f}
          size="sm"
          variant="secondary"
          disabled={!ok}
          loading={busy === f}
          onClick={async () => {
            setBusy(f);
            try {
              await downloadCard(svg, f, name);
              onLog('download');
            } finally {
              setBusy(null);
            }
          }}
        >
          {icon} {label}
        </Button>
      ))}
    </div>
  );
}
