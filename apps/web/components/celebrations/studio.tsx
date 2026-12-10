'use client';
import * as React from 'react';
import { Download, ImagePlus, Share2, Sparkles as SparkIcon, X } from 'lucide-react';
import {
  CARD_ANIMATIONS,
  CARD_STICKERS,
  GREETING_OCCASIONS,
  cardTemplate,
  offeredTemplates,
  type BirthdayCard,
  type CardAnimation,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Input, Textarea, cn, useToast } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import {
  cardSvg,
  fileToDataUrl,
  shareLinks,
  svgDataUrl,
  svgToPng,
  useCelebrationActions,
  useCelebrationImage,
  useCelebrationState,
} from '@/lib/celebrations';
import { Balloons, Confetti, Sparkles } from './effects';

const BIRTHDAY_MESSAGES = (GREETING_OCCASIONS.find((o) => o.id === 'birthday')?.messages ?? []).map(
  (m) => m.text,
);

const ANIMATION_LABEL: Record<CardAnimation, string> = {
  confetti: 'Confetti',
  balloons: 'Balloons',
  sparkles: 'Sparkles',
  hearts: 'Hearts',
  none: 'Still',
};

/** A card with its moving effect on top (the SVG itself is a still picture). */
export function AnimatedCard({
  svg,
  animation,
  className,
}: {
  svg: string;
  animation: CardAnimation;
  className?: string;
}) {
  return (
    <div className={cn('relative overflow-hidden rounded-[22px] shadow-xl', className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={svgDataUrl(svg)} alt="Birthday card" className="block h-auto w-full" />
      {animation === 'confetti' ? (
        <Confetti colors={['#ff5d8f', '#ffc93c', '#5ee7b0', '#6aa9ff', '#ffffff']} burst={50} />
      ) : animation === 'balloons' ? (
        <Balloons colors={['#ff5d8f', '#ffc93c', '#6aa9ff', '#b388ff']} count={5} />
      ) : animation === 'sparkles' ? (
        <Sparkles color="#ffe08a" count={16} />
      ) : animation === 'hearts' ? (
        <div aria-hidden className="pointer-events-none absolute inset-0">
          {Array.from({ length: 8 }, (_, i) => (
            <span
              key={i}
              className="sc-balloon absolute bottom-[-40px] text-2xl"
              style={{
                left: `${(i * 31) % 95}%`,
                ['--dur' as string]: `${7 + (i % 4)}s`,
                ['--delay' as string]: `${-i * 0.9}s`,
              }}
            >
              {i % 2 ? '💖' : '❤️'}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * The greeting studio: pick a template, colours, headline, message, stickers, an animation and
 * an optional photo, see it live, then post it to their birthday wall (works offline: it is
 * queued and sent when you reconnect) or share it on WhatsApp, SMS, email and social apps.
 */
export function GreetingStudio({
  open,
  onOpenChange,
  person,
  onSent,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  person: { userId: string; displayName: string };
  onSent?: () => void;
}) {
  const { session } = useAuth();
  const { policy } = useCelebrationState();
  const actions = useCelebrationActions();
  const upload = useCelebrationImage();
  const { toast } = useToast();
  const templates = [
    ...offeredTemplates(policy).map((t) => ({
      id: t.id as string,
      name: t.name,
      description: t.description as string,
      title: t.defaultTitle as string,
      message: t.defaultMessage as string,
      animation: t.animation as CardAnimation,
      palettes: t.palettes.length,
    })),
    ...policy.customTemplates.map((t) => ({
      id: t.id,
      name: t.name,
      description: 'Your organization’s card',
      title: t.title,
      message: t.message,
      animation: t.animation,
      palettes: 1,
    })),
  ];
  const first = templates[0];
  const firstName = person.displayName.split(' ')[0] ?? person.displayName;
  const [card, setCard] = React.useState<BirthdayCard>(() => ({
    templateId: first?.id ?? 'premium',
    palette: 0,
    title: first?.title ?? 'Happy Birthday',
    to: firstName,
    stickers: ['🎂', '🎉', '🎈'],
    animation: first?.animation ?? 'confetti',
    photoUrl: null,
  }));
  const [message, setMessage] = React.useState(first?.message ?? BIRTHDAY_MESSAGES[0] ?? '');
  const [busy, setBusy] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const me = session!.user.displayName;
  const svg = cardSvg(card, message, me, policy, session!.tenant.name);

  const pick = (id: string) => {
    const t = templates.find((x) => x.id === id);
    if (!t) return;
    setCard((c) => ({ ...c, templateId: id, palette: 0, title: t.title, animation: t.animation }));
    setMessage(t.message);
  };
  const toggleSticker = (s: string) =>
    setCard((c) => ({
      ...c,
      stickers: c.stickers.includes(s)
        ? c.stickers.filter((x) => x !== s)
        : [...c.stickers, s].slice(-6),
    }));

  const send = async () => {
    setBusy(true);
    try {
      await actions.wish(person.userId, person.displayName, { kind: 'card', text: message, card });
      toast({ title: 'Your birthday wishes have been sent successfully! 🎉', tone: 'success' });
      onSent?.();
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  };
  const shareText = `${card.title}${card.to ? `, ${card.to}` : ''}! ${message} — ${me}`;
  const download = async () => {
    const blob = await svgToPng(svg);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `birthday-card-${firstName.toLowerCase()}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const nativeShare = async () => {
    try {
      const blob = await svgToPng(svg);
      const file = new File([blob], 'birthday-card.png', { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] }))
        await navigator.share({ files: [file], text: shareText, title: card.title });
      else if (navigator.share) await navigator.share({ text: shareText, title: card.title });
      else await download();
    } catch {
      /* the person closed the share sheet */
    }
  };

  const tplInfo = templates.find((t) => t.id === card.templateId);
  const builtIn = !card.templateId.startsWith('custom-');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={`Birthday card for ${person.displayName}`}
        description="Pick a design, make it yours and send it to their birthday wall."
        className="w-[min(1000px,calc(100vw-2rem))]"
      >
        <div className="grid max-h-[72vh] gap-5 overflow-y-auto md:grid-cols-[minmax(0,1fr)_340px]">
          <div className="flex min-w-0 flex-col gap-4">
            <section aria-label="Templates">
              <h3 className="mb-2 text-overline uppercase text-text-subtle">Design</h3>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {templates.map((t) => {
                  const preview = cardSvg(
                    {
                      ...card,
                      templateId: t.id,
                      palette: 0,
                      title: t.title,
                      photoUrl: null,
                      stickers: [],
                    },
                    '',
                    null,
                    policy,
                  );
                  return (
                    <button
                      key={t.id}
                      onClick={() => pick(t.id)}
                      aria-pressed={card.templateId === t.id}
                      className={cn(
                        'group flex flex-col gap-1 rounded-lg border p-1.5 text-left transition-all',
                        card.templateId === t.id
                          ? 'border-accent bg-accent-soft ring-2 ring-accent/40'
                          : 'border-border hover:border-border-strong hover:bg-surface-raised',
                      )}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={svgDataUrl(preview)}
                        alt=""
                        className="aspect-[3/4] w-full rounded-md object-cover object-top"
                      />
                      <span className="px-1 text-meta font-semibold text-text">{t.name}</span>
                    </button>
                  );
                })}
              </div>
              {tplInfo ? (
                <p className="mt-1 text-meta text-text-subtle">{tplInfo.description}</p>
              ) : null}
            </section>

            {builtIn ? (
              <section aria-label="Background">
                <h3 className="mb-2 text-overline uppercase text-text-subtle">Background</h3>
                <div className="flex gap-2">
                  {cardTemplate(card.templateId).palettes.map((p, i) => (
                    <button
                      key={i}
                      aria-label={`Colours ${i + 1}`}
                      aria-pressed={card.palette === i}
                      onClick={() => setCard((c) => ({ ...c, palette: i }))}
                      className={cn(
                        'size-9 rounded-full border-2 shadow-sm',
                        card.palette === i
                          ? 'border-accent ring-2 ring-accent/40'
                          : 'border-border',
                      )}
                      style={{
                        background: `linear-gradient(135deg, ${p[0]}, ${p[1]} 60%, ${p[2]})`,
                      }}
                    />
                  ))}
                </div>
              </section>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-label text-text">
                Headline
                <Input
                  value={card.title}
                  maxLength={60}
                  onChange={(e) => setCard((c) => ({ ...c, title: e.target.value }))}
                />
              </label>
              <label className="flex flex-col gap-1 text-label text-text">
                Their name on the card
                <Input
                  value={card.to ?? ''}
                  maxLength={60}
                  onChange={(e) => setCard((c) => ({ ...c, to: e.target.value || null }))}
                />
              </label>
            </div>
            <label className="flex flex-col gap-1 text-label text-text">
              Your message
              <Textarea
                rows={3}
                value={message}
                maxLength={400}
                onChange={(e) => setMessage(e.target.value)}
              />
            </label>
            <div className="flex flex-wrap gap-1.5" aria-label="Message ideas">
              {BIRTHDAY_MESSAGES.map((m, i) => (
                <button
                  key={i}
                  onClick={() => setMessage(m)}
                  className="rounded-full border border-border px-2.5 py-1 text-meta text-text-muted hover:border-accent hover:text-text"
                >
                  {['Warm', 'Professional', 'Fun', 'Poetic'][i] ?? 'Idea'}
                </button>
              ))}
            </div>

            <section aria-label="Stickers">
              <h3 className="mb-2 text-overline uppercase text-text-subtle">
                Stickers <span className="normal-case text-text-subtle">(up to 6)</span>
              </h3>
              <div className="flex flex-wrap gap-1">
                {CARD_STICKERS.map((s) => (
                  <button
                    key={s}
                    aria-pressed={card.stickers.includes(s)}
                    onClick={() => toggleSticker(s)}
                    className={cn(
                      'size-9 rounded-md text-xl transition-transform hover:scale-110',
                      card.stickers.includes(s)
                        ? 'bg-accent-soft ring-2 ring-accent/50'
                        : 'hover:bg-surface-raised',
                    )}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </section>

            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-1" role="radiogroup" aria-label="Animation">
                <SparkIcon className="mr-1 size-4 text-text-subtle" aria-hidden />
                {CARD_ANIMATIONS.map((a) => (
                  <button
                    key={a}
                    role="radio"
                    aria-checked={card.animation === a}
                    onClick={() => setCard((c) => ({ ...c, animation: a }))}
                    className={cn(
                      'rounded-full px-2.5 py-1 text-meta',
                      card.animation === a
                        ? 'bg-accent text-accent-fg'
                        : 'text-text-muted hover:bg-surface-raised',
                    )}
                  >
                    {ANIMATION_LABEL[a]}
                  </button>
                ))}
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  setUploading(true);
                  try {
                    const url = await upload(await fileToDataUrl(f, 900));
                    setCard((c) => ({ ...c, photoUrl: url }));
                  } catch (err) {
                    toast({ title: (err as Error).message, tone: 'danger' });
                  } finally {
                    setUploading(false);
                  }
                }}
              />
              {card.photoUrl ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setCard((c) => ({ ...c, photoUrl: null }))}
                >
                  <X /> Remove photo
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={uploading}
                  onClick={() => fileRef.current?.click()}
                >
                  <ImagePlus /> Add a photo
                </Button>
              )}
            </div>
          </div>

          <aside className="flex flex-col gap-3 md:sticky md:top-0">
            <AnimatedCard svg={svg} animation={card.animation} />
            <Button onClick={() => void send()} loading={busy} disabled={!card.title.trim()}>
              🎉 Send to {firstName}’s birthday wall
            </Button>
            <div className="rounded-lg border border-border p-2">
              <p className="mb-1.5 px-1 text-meta text-text-subtle">Share outside SampConnect</p>
              <div className="flex flex-wrap gap-1">
                {shareLinks(shareText).map((l) => (
                  <a
                    key={l.id}
                    href={l.href}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="rounded-md border border-border px-2 py-1 text-meta text-text hover:bg-surface-raised"
                  >
                    {l.label}
                  </a>
                ))}
                <Button size="sm" variant="ghost" onClick={() => void download()}>
                  <Download /> PNG
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void nativeShare()}>
                  <Share2 /> More
                </Button>
              </div>
            </div>
          </aside>
        </div>
      </DialogContent>
    </Dialog>
  );
}
