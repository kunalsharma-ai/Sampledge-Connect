'use client';
import * as React from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'motion/react';
import { CountUp } from '../home/dashboard';
import {
  BarChart3,
  Bookmark,
  BookmarkCheck,
  Check,
  Copy,
  ExternalLink,
  Eye,
  Globe,
  Link2,
  Lock,
  MessageCircle,
  Palette,
  Power,
  QrCode,
  RefreshCcw,
  ScanLine,
  Share2,
  ShieldCheck,
  Trash2,
  UserPlus,
  UserRoundCheck,
  ContactRound,
} from 'lucide-react';
import {
  CARD_FIELDS,
  CARD_FIELD_LABELS,
  qrFileName,
  type CardField,
  type InsightRange,
  type MyCard,
  type PublicCard,
  type ScannedTarget,
} from '@sampledge/contracts';
import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  Skeleton,
  StateView,
  cn,
  useToast,
} from '@sampledge/ui';
import { ApiFailure, apiRequest } from '@/lib/api';
import { API_URL } from '@/lib/config';
import { useAuth } from '@/lib/auth';
import { avatarUrl } from '@/components/workspace/helpers';
import {
  cardSvg,
  downloadBlob,
  useCardInsights,
  useMyCard,
  useScanCheck,
  useScannedCards,
} from '@/lib/scan-profile';
import { CardProfile, QrCardView } from './card-profile';
import { InsightsPanel } from './insights';
import { QrScanner } from './scanner';
import { DownloadButtons, SharePanel, useShareActions } from './share';
import { QrStudio, ScanMeter } from './studio';

type Tab = 'code' | 'design' | 'share' | 'scan' | 'insights' | 'privacy';
const TABS: { id: Tab; label: string; icon: React.ElementType }[] = [
  { id: 'code', label: 'My code', icon: QrCode },
  { id: 'design', label: 'Design studio', icon: Palette },
  { id: 'share', label: 'Share', icon: Share2 },
  { id: 'scan', label: 'Scan', icon: ScanLine },
  { id: 'insights', label: 'Insights', icon: BarChart3 },
  { id: 'privacy', label: 'Privacy', icon: ShieldCheck },
];

function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-6 w-11 shrink-0 rounded-full transition',
        checked ? 'bg-accent' : 'bg-border-strong',
      )}
    >
      <motion.span
        layout
        className={cn(
          'absolute top-0.5 size-5 rounded-full bg-white shadow',
          checked ? 'left-[22px]' : 'left-0.5',
        )}
      />
    </button>
  );
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');

/**
 * Scan Profile: your QR code and digital profile card. My code (big live card, link, downloads),
 * Design studio, Share (every channel does its real action), Scan (camera, gallery, saved
 * cards), Insights and Privacy. Works in a workspace and in SampConnect Network.
 */
export function ScanProfileScreen({
  onMessage,
  embedded,
}: {
  onMessage?: (userId: string) => void;
  /** Inside your profile (its Scan Profile tab): no page scroller of its own, card look. */
  embedded?: boolean;
}) {
  const [tab, setTab] = React.useState<Tab>('code');
  const { data: card, error, update, newLink, logShare } = useMyCard();
  const [range, setRange] = React.useState<InsightRange>('30d');
  const insights = useCardInsights(range);
  const scanned = useScannedCards();
  const [open, setOpen] = React.useState<string | null>(null);
  const { toast } = useToast();
  const svg = React.useMemo(() => (card ? cardSvg(card, card.settings.design) : null), [card]);
  const check = useScanCheck(svg, card?.settings.design ?? null, card?.qrUrl ?? null);
  const ok = !!check?.ok;

  const onScan = (t: ScannedTarget) => {
    if (t.kind === 'card') setOpen(t.code);
    else if (t.kind === 'network') window.open(`/n/${t.handle}`, '_blank', 'noopener');
    else if (t.kind === 'link')
      toast({ title: "That's not a SampConnect profile", description: t.url, tone: 'info' });
  };

  if (!card)
    return (
      <div className={cn('flex flex-col gap-4 p-6', !embedded && 'h-full')}>
        {error ? (
          <StateView state="error" title="Couldn't load your Scan Profile" description={error} />
        ) : (
          <>
            <Skeleton className="h-10 w-64" />
            <Skeleton className="h-96 w-full max-w-md rounded-3xl" />
          </>
        )}
      </div>
    );

  return (
    <div
      className={cn(
        'flex flex-col',
        embedded
          ? 'overflow-hidden rounded-3xl border border-border bg-surface shadow-sm'
          : 'h-full min-h-0 overflow-y-auto',
      )}
      data-testid="scan-profile-screen"
    >
      <header className="relative isolate overflow-hidden border-b border-border px-6 pb-4 pt-7">
        <ScanStage colors={card.settings.design.canvas.colors} />
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-meta font-semibold uppercase tracking-[0.18em] text-accent backdrop-blur">
              <QrCode className="size-3.5" aria-hidden /> Digital identity
            </p>
            <h1 className="mt-2 bg-gradient-to-r from-text via-accent to-accent-2 bg-clip-text font-display text-[34px] font-bold leading-tight tracking-tight text-transparent sm:text-[40px]">
              Scan Profile
            </h1>
            <p className="text-label font-normal text-text-muted">
              One scan and people have your profile, contacts and links. Share it anywhere.
            </p>
          </div>
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-meta font-semibold backdrop-blur',
              card.settings.active ? 'bg-success/15 text-success' : 'bg-danger/15 text-danger',
            )}
          >
            <span className="relative flex size-2">
              {card.settings.active ? (
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-70" />
              ) : null}
              <span
                className={cn(
                  'relative size-2 rounded-full',
                  card.settings.active ? 'bg-success' : 'bg-danger',
                )}
              />
            </span>
            {card.settings.active
              ? card.settings.access === 'everyone'
                ? 'Live for everyone'
                : 'Live for signed-in people'
              : 'QR code turned off'}
          </span>
        </div>
        <nav
          className="mt-5 flex w-fit max-w-full gap-1 overflow-x-auto rounded-2xl border border-border bg-surface/70 p-1 shadow-sm backdrop-blur scroll-fade-x"
          role="tablist"
          aria-label="Scan Profile"
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              type="button"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                'relative flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-label transition',
                tab === t.id ? 'text-white' : 'text-text-muted hover:text-text',
              )}
            >
              {tab === t.id ? (
                <motion.span
                  layoutId="scan-tab"
                  className="absolute inset-0 -z-0 rounded-xl bg-gradient-to-r from-accent to-accent-2 shadow-md"
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                />
              ) : null}
              <t.icon className="relative size-4" aria-hidden />
              <span className="relative">{t.label}</span>
            </button>
          ))}
        </nav>
      </header>

      <AnimatePresence mode="wait">
        <motion.div
          key={tab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.18 }}
          className="mx-auto w-full max-w-6xl p-6"
          role="tabpanel"
        >
          {tab === 'code' && svg ? (
            <MyCodeTab
              card={card}
              svg={svg}
              ok={ok}
              check={check}
              onTab={setTab}
              onLog={(c) => void logShare(c)}
              insights={insights.data?.totals ?? null}
            />
          ) : tab === 'design' ? (
            <QrStudio card={card} onSave={(design) => update({ design })} />
          ) : tab === 'share' && svg ? (
            <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
              <div className="flex flex-col gap-3">
                <QrCardView svg={svg} label="Your QR code" className="drop-shadow-xl" />
                <ScanMeter check={check} />
                <DownloadButtons
                  svg={svg}
                  name={card.preview.displayName}
                  ok={ok}
                  onLog={(c) => void logShare(c)}
                />
              </div>
              <SharePanel
                card={card}
                svg={svg}
                ok={ok}
                onLog={(c) => void logShare(c)}
                onMessage={(message) => update({ message })}
              />
            </div>
          ) : tab === 'scan' ? (
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
              <QrScanner onResult={onScan} />
              <ScannedList scanned={scanned} onOpen={setOpen} />
            </div>
          ) : tab === 'insights' ? (
            <InsightsPanel
              data={insights.data}
              range={range}
              onRange={setRange}
              onClear={() => void insights.clear()}
            />
          ) : tab === 'privacy' ? (
            <PrivacyTab card={card} update={update} newLink={newLink} />
          ) : null}
        </motion.div>
      </AnimatePresence>

      <ScannedCardDialog
        code={open}
        onClose={() => setOpen(null)}
        onMessage={onMessage}
        onSaved={() => void scanned.reload()}
      />
    </div>
  );
}

function MyCodeTab({
  card,
  svg,
  ok,
  check,
  onTab,
  onLog,
  insights,
}: {
  card: MyCard;
  svg: ReturnType<typeof cardSvg>;
  ok: boolean;
  check: ReturnType<typeof useScanCheck>;
  onTab: (t: Tab) => void;
  onLog: Parameters<typeof useShareActions>[3];
  insights: { scans: number; visits: number; uniqueVisitors: number } | null;
}) {
  const share = useShareActions(card, svg, card.settings.message, onLog, ok);
  const [copied, setCopied] = React.useState(false);
  const [side, setSide] = React.useState<'code' | 'profile'>('code');
  const first = card.preview.displayName.split(' ')[0];
  const tiles: {
    label: string;
    hint: string;
    icon: React.ElementType;
    tone: string;
    onClick?: () => void;
    href?: string;
    disabled?: boolean;
    testId: string;
  }[] = [
    {
      label: 'Share my code',
      hint: 'WhatsApp, email, any app',
      icon: Share2,
      tone: 'from-emerald-500 to-green-600',
      onClick: () => void share('native'),
      disabled: !ok,
      testId: 'scan-tile-share',
    },
    {
      label: 'Customize',
      hint: '19 designs, colours, logo',
      icon: Palette,
      tone: 'from-fuchsia-500 to-violet-600',
      onClick: () => onTab('design'),
      testId: 'scan-tile-design',
    },
    {
      label: 'Preview',
      hint: 'What scanners see',
      icon: Eye,
      tone: 'from-sky-500 to-blue-600',
      href: `/p/${card.code}`,
      testId: 'scan-tile-preview',
    },
    {
      label: 'Scan a code',
      hint: 'Camera or a picture',
      icon: ScanLine,
      tone: 'from-amber-400 to-orange-600',
      onClick: () => onTab('scan'),
      testId: 'scan-tile-scan',
    },
    {
      label: 'Insights',
      hint: 'Scans and visits',
      icon: BarChart3,
      tone: 'from-rose-500 to-pink-600',
      onClick: () => onTab('insights'),
      testId: 'scan-tile-insights',
    },
    {
      label: 'Privacy',
      hint: 'What your card shows',
      icon: ShieldCheck,
      tone: 'from-slate-500 to-slate-700',
      onClick: () => onTab('privacy'),
      testId: 'scan-tile-privacy',
    },
  ];
  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,430px)_minmax(0,1fr)]">
      <div className="flex flex-col items-center gap-4">
        <IdentityPass
          colors={card.settings.design.canvas.colors}
          side={side}
          off={!card.settings.active}
          front={
            <QrCardView
              svg={svg}
              label={`Your QR code. It opens ${card.url}`}
              className={cn(!card.settings.active && 'opacity-40 grayscale')}
            />
          }
          back={<CardProfile card={card.preview} compact />}
        />
        <div
          className="flex rounded-full border border-border bg-surface p-1 shadow-sm"
          role="radiogroup"
          aria-label="Show"
        >
          {(['code', 'profile'] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={side === v}
              onClick={() => setSide(v)}
              className={cn(
                'rounded-full px-4 py-1.5 text-label transition',
                side === v ? 'bg-accent text-accent-fg shadow' : 'text-text-muted hover:text-text',
              )}
              data-testid={`pass-${v}`}
            >
              {v === 'code' ? 'QR code' : 'Profile card'}
            </button>
          ))}
        </div>
        <div className="flex w-full max-w-[420px] items-center gap-2 rounded-2xl border border-border bg-surface p-2 pl-4 shadow-sm">
          <Link2 className="size-4 shrink-0 text-accent" aria-hidden />
          <span className="min-w-0 flex-1 truncate font-mono text-meta text-text" title={card.url}>
            {card.url.replace(/^https?:\/\//, '')}
          </span>
          <Button
            size="sm"
            variant={copied ? 'secondary' : 'primary'}
            onClick={async () => {
              await navigator.clipboard.writeText(card.url);
              setCopied(true);
              onLog('copy_link');
              setTimeout(() => setCopied(false), 1800);
            }}
          >
            {copied ? <Check /> : <Copy />} {copied ? 'Copied' : 'Copy'}
          </Button>
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-6">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
        >
          <h2 className="font-display text-h1 text-text">
            Hi {first}, this is your{' '}
            <span className="bg-gradient-to-r from-accent to-accent-2 bg-clip-text text-transparent">
              digital identity
            </span>
          </h2>
          <p className="mt-1 text-label font-normal text-text-muted">
            Put it on a slide, a visiting card, your email signature or a desk stand. Anyone who
            scans it gets your profile in one tap, even without SampConnect.
          </p>
        </motion.div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {tiles.map((t, i) => {
            const inner = (
              <>
                <span
                  className={`grid size-11 place-items-center rounded-2xl bg-gradient-to-br ${t.tone} text-white shadow-lg transition group-hover:scale-110 group-hover:rotate-[-6deg]`}
                >
                  <t.icon className="size-5" aria-hidden />
                </span>
                <span className="mt-3 block text-label font-semibold text-text">{t.label}</span>
                <span className="block text-meta text-text-muted">{t.hint}</span>
                <span
                  aria-hidden
                  className={`pointer-events-none absolute -bottom-10 -right-10 size-28 rounded-full bg-gradient-to-br ${t.tone} opacity-10 blur-2xl transition group-hover:opacity-25`}
                />
              </>
            );
            const cls =
              'group relative overflow-hidden rounded-3xl border border-border bg-surface p-4 text-left shadow-sm transition hover:-translate-y-1 hover:shadow-xl disabled:pointer-events-none disabled:opacity-50';
            return (
              <motion.div
                key={t.label}
                initial={{ opacity: 0, y: 14, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ delay: 0.12 + i * 0.05, type: 'spring', stiffness: 260, damping: 22 }}
              >
                {t.href ? (
                  <a
                    href={t.href}
                    target="_blank"
                    rel="noopener"
                    className={cn(cls, 'block')}
                    data-testid={t.testId}
                  >
                    {inner}
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={t.onClick}
                    disabled={t.disabled}
                    className={cn(cls, 'w-full')}
                    data-testid={t.testId}
                  >
                    {inner}
                  </button>
                )}
              </motion.div>
            );
          })}
        </div>

        <div className="grid grid-cols-3 gap-3">
          {[
            { label: 'Scans', v: insights?.scans, icon: ScanLine },
            { label: 'Profile views', v: insights?.visits, icon: Eye },
            { label: 'Unique visitors', v: insights?.uniqueVisitors, icon: UserRoundCheck },
          ].map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => onTab('insights')}
              className="rounded-2xl border border-border bg-gradient-to-b from-surface-raised to-surface p-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <s.icon className="size-4 text-accent" aria-hidden />
              <p className="mt-1 font-display text-h2 text-text">
                {s.v === undefined ? '–' : <CountUp value={s.v} />}
              </p>
              <p className="text-meta text-text-muted">{s.label} · 30 days</p>
            </button>
          ))}
        </div>
        <ScanMeter check={check} />
        <div>
          <p className="mb-2 text-meta font-semibold uppercase tracking-wider text-text-subtle">
            Download in high quality
          </p>
          <DownloadButtons svg={svg} name={card.preview.displayName} ok={ok} onLog={onLog} />
        </div>
      </div>
    </div>
  );
}

/** Moving colour behind the Scan Profile header, in the card's own colours. */
function ScanStage({ colors }: { colors: readonly string[] }) {
  const reduce = useReducedMotion();
  const [a, b] = [colors[0] ?? '#2952e3', colors[1] ?? colors[0] ?? '#22c55e'];
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <motion.div
        className="absolute -left-20 -top-24 size-80 rounded-full opacity-40 blur-3xl"
        style={{ background: a }}
        animate={reduce ? undefined : { x: [0, 60, 0], y: [0, 20, 0] }}
        transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.div
        className="absolute -top-28 right-0 size-96 rounded-full opacity-30 blur-3xl"
        style={{ background: b }}
        animate={reduce ? undefined : { x: [0, -50, 0], y: [0, 30, 0] }}
        transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }}
      />
      <svg className="absolute inset-0 size-full opacity-[0.07]">
        <defs>
          <pattern id="scan-grid" width="26" height="26" patternUnits="userSpaceOnUse">
            <path d="M26 0H0V26" fill="none" stroke="currentColor" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#scan-grid)" className="text-text" />
      </svg>
    </div>
  );
}

/**
 * The QR card as a physical pass: tilts in 3D toward the pointer, a light sweeps across it,
 * a scan line runs over the code, and it flips to show the profile card on the back.
 */
function IdentityPass({
  colors,
  side,
  off,
  front,
  back,
}: {
  colors: readonly string[];
  side: 'code' | 'profile';
  off: boolean;
  front: React.ReactNode;
  back: React.ReactNode;
}) {
  const reduce = useReducedMotion();
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const rx = useSpring(useTransform(my, [-0.5, 0.5], [10, -10]), { stiffness: 150, damping: 16 });
  const ry = useSpring(useTransform(mx, [-0.5, 0.5], [-12, 12]), { stiffness: 150, damping: 16 });
  return (
    <div
      className="relative w-full max-w-[420px]"
      style={{ perspective: 1200 }}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        mx.set((e.clientX - r.left) / r.width - 0.5);
        my.set((e.clientY - r.top) / r.height - 0.5);
      }}
      onPointerLeave={() => {
        mx.set(0);
        my.set(0);
      }}
      data-testid="identity-pass"
    >
      <div
        className="absolute -inset-10 -z-10 animate-[qrglow_6s_ease-in-out_infinite] rounded-[56px] opacity-70 blur-3xl"
        style={{ background: `linear-gradient(135deg, ${colors[0]}, ${colors[1] ?? colors[0]})` }}
      />
      <motion.div
        initial={{ rotateX: 18, y: 30, opacity: 0 }}
        animate={{ rotateX: 0, y: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 90, damping: 14 }}
        style={reduce ? undefined : { rotateX: rx, rotateY: ry, transformStyle: 'preserve-3d' }}
      >
        <motion.div
          animate={{ rotateY: side === 'profile' ? 180 : 0 }}
          transition={{ type: 'spring', stiffness: 120, damping: 18 }}
          style={{ transformStyle: 'preserve-3d' }}
          className="relative"
        >
          <div
            className="relative overflow-hidden rounded-[30px] drop-shadow-2xl"
            style={{ backfaceVisibility: 'hidden' }}
          >
            {front}
            {!reduce && !off ? (
              <>
                <motion.span
                  aria-hidden
                  className="pointer-events-none absolute inset-x-[12%] h-[3px] rounded-full bg-gradient-to-r from-transparent via-emerald-300 to-transparent shadow-[0_0_18px_4px_rgba(52,211,153,0.6)]"
                  animate={{ top: ['18%', '72%', '18%'] }}
                  transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
                />
                <motion.span
                  aria-hidden
                  className="pointer-events-none absolute inset-y-0 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/25 to-transparent"
                  animate={{ left: ['-40%', '140%'] }}
                  transition={{
                    duration: 2.8,
                    repeat: Infinity,
                    repeatDelay: 2.5,
                    ease: 'easeInOut',
                  }}
                />
              </>
            ) : null}
            {off ? (
              <div className="absolute inset-0 grid place-items-center">
                <span className="rounded-full bg-danger px-4 py-2 text-label font-semibold text-white shadow-lg">
                  Turned off
                </span>
              </div>
            ) : null}
          </div>
          <div
            className="absolute inset-0 overflow-y-auto rounded-[30px]"
            style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}
            aria-hidden={side !== 'profile'}
          >
            {back}
          </div>
        </motion.div>
      </motion.div>
    </div>
  );
}

function ScannedList({
  scanned,
  onOpen,
}: {
  scanned: ReturnType<typeof useScannedCards>;
  onOpen: (code: string) => void;
}) {
  const items = scanned.data?.items ?? [];
  return (
    <section className="rounded-2xl border border-border bg-surface p-4">
      <h2 className="text-label font-semibold text-text">Scanned and saved</h2>
      <p className="mb-3 text-meta text-text-subtle">
        On all your devices. Bookmark the ones to keep at the top.
      </p>
      {items.length ? (
        <ul className="flex flex-col gap-1">
          {items.map((i) => (
            <li
              key={i.code}
              className="group flex items-center gap-3 rounded-xl p-2 transition hover:bg-surface-raised"
            >
              <button
                type="button"
                onClick={() => onOpen(i.code)}
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
              >
                <Avatar name={i.displayName} src={avatarUrl(i.avatarUrl) ?? undefined} size="md" />
                <span className="min-w-0">
                  <span className="block truncate text-label text-text">{i.displayName}</span>
                  <span className="block truncate text-meta text-text-subtle">
                    {[i.headline, i.organizationName].filter(Boolean).join(' · ') ||
                      `Scanned ${new Date(i.scannedAt).toLocaleDateString()}`}
                  </span>
                </span>
              </button>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={
                  i.saved ? `Remove ${i.displayName} from saved` : `Save ${i.displayName}`
                }
                aria-pressed={i.saved}
                onClick={() => void scanned.setSaved(i.code, !i.saved)}
              >
                {i.saved ? <BookmarkCheck className="text-accent" /> : <Bookmark />}
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={`Forget ${i.displayName}`}
                onClick={() => void scanned.forget(i.code)}
                className="opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100"
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-6 text-center text-meta text-text-subtle">
          Profiles you scan show up here.
        </p>
      )}
    </section>
  );
}

const unavailableText: Record<string, string> = {
  inactive: 'This QR code is turned off by its owner.',
  hidden: "This profile isn't available to you.",
  not_found: "We couldn't find this profile. The link may be old or mistyped.",
  sign_in: 'Sign in to see this profile.',
};

/** Someone's card opened in the app: Connect, Message, Save contact, Bookmark, Open page. */
export function ScannedCardDialog({
  code,
  onClose,
  onMessage,
  onSaved,
}: {
  code: string | null;
  onClose: () => void;
  onMessage?: (userId: string) => void;
  onSaved?: () => void;
}) {
  const auth = useAuth();
  const { toast } = useToast();
  const [card, setCard] = React.useState<PublicCard | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);
  const [requested, setRequested] = React.useState(false);
  React.useEffect(() => {
    setCard(null);
    setErr(null);
    setRequested(false);
    if (!code) return;
    void (async () => {
      try {
        const c = await apiRequest<PublicCard>('GET', `/v1/scan/cards/${code}`, {
          token: await auth.getAccessToken(),
        });
        setCard(c);
        setSaved(!!c.viewer?.saved);
        onSaved?.();
      } catch (e) {
        const reason =
          e instanceof ApiFailure
            ? (e.error.details as { reason?: string } | undefined)?.reason
            : undefined;
        setErr(unavailableText[reason ?? ''] ?? errorText(e));
      }
    })();
  }, [code]); // eslint-disable-line react-hooks/exhaustive-deps

  const connect = async () => {
    if (!card?.networkUserId) return;
    try {
      const token = auth.personal ? await auth.tokenFor('current') : await auth.tokenFor('network');
      if (!token) {
        toast({
          title: 'Open SampConnect Network first',
          description: 'Switch to Network once to connect with people outside your organization.',
          tone: 'info',
        });
        return;
      }
      await apiRequest('POST', '/v1/network/requests', {
        token,
        body: { clientActionId: crypto.randomUUID(), toUserId: card.networkUserId },
      });
      setRequested(true);
      toast({ title: `Request sent to ${card.displayName}`, tone: 'success' });
    } catch (e) {
      toast({ title: "Couldn't send the request", description: errorText(e), tone: 'danger' });
    }
  };
  const saveContact = async () => {
    if (!card) return;
    const res = await fetch(`${API_URL}/v1/scan/cards/${card.code}/vcard`, {
      headers: { authorization: `Bearer ${await auth.getAccessToken()}` },
    });
    if (!res.ok) return toast({ title: "Couldn't make the contact", tone: 'danger' });
    downloadBlob(await res.blob(), qrFileName(card.displayName, 'vcf'));
  };
  const bookmark = async () => {
    if (!card) return;
    const next = !saved;
    setSaved(next);
    try {
      await apiRequest('PUT', `/v1/me/scanned/${card.code}`, {
        token: await auth.getAccessToken(),
        body: { saved: next },
      });
      onSaved?.();
    } catch {
      setSaved(!next);
    }
  };

  return (
    <Dialog open={!!code} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Scanned profile"
        className="w-[min(640px,calc(100vw-2rem))] p-4"
        bodyClassName="mt-3"
      >
        <div className="max-h-[78dvh] overflow-y-auto">
          {err ? (
            <StateView state="empty" title="Profile not available" description={err} />
          ) : !card ? (
            <div className="flex flex-col gap-3 p-4">
              <Skeleton className="h-40 w-full rounded-3xl" />
              <Skeleton className="h-6 w-40" />
            </div>
          ) : (
            <CardProfile
              card={card}
              actions={
                card.viewer?.isSelf ? (
                  <span className="text-label text-text-muted">This is your own card.</span>
                ) : (
                  <>
                    {card.viewer?.sameWorkspaceUserId && onMessage ? (
                      <Button
                        onClick={() => {
                          onMessage(card.viewer!.sameWorkspaceUserId!);
                          onClose();
                        }}
                      >
                        <MessageCircle /> Message
                      </Button>
                    ) : null}
                    {card.networkUserId ? (
                      card.viewer?.connected ? (
                        <Button variant="secondary" disabled>
                          <UserRoundCheck /> Connected
                        </Button>
                      ) : (
                        <Button
                          variant={card.viewer?.sameWorkspaceUserId ? 'secondary' : 'primary'}
                          onClick={() => void connect()}
                          disabled={requested}
                        >
                          <UserPlus /> {requested ? 'Requested' : 'Connect'}
                        </Button>
                      )
                    ) : null}
                    <Button variant="secondary" onClick={() => void saveContact()}>
                      <ContactRound /> Save contact
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => void bookmark()}
                      aria-pressed={saved}
                    >
                      {saved ? <BookmarkCheck /> : <Bookmark />} {saved ? 'Saved' : 'Save'}
                    </Button>
                    <Button variant="ghost" asChild>
                      <a href={`/p/${card.code}`} target="_blank" rel="noopener">
                        <Globe /> Open page
                      </a>
                    </Button>
                  </>
                )
              }
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PrivacyTab({
  card,
  update,
  newLink,
}: {
  card: MyCard;
  update: ReturnType<typeof useMyCard>['update'];
  newLink: () => Promise<MyCard>;
}) {
  const { toast } = useToast();
  const s = card.settings;
  const run = (p: Promise<unknown>, done?: string) =>
    void p
      .then(() => done && toast({ title: done, tone: 'success' }))
      .catch((e) => toast({ title: "Couldn't save", description: errorText(e), tone: 'danger' }));
  const [confirm, setConfirm] = React.useState(false);
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-5">
        <h2 className="text-h3 text-text">Your QR code and link</h2>
        <Row
          icon={Power}
          title="QR code active"
          body="Off: your code and link show “This QR code is turned off”. Turn it back on any time; nothing changes."
          control={
            <Switch
              label="QR code active"
              checked={s.active}
              onChange={(v) => run(update({ active: v }), v ? 'QR code is on' : 'QR code is off')}
            />
          }
        />
        <Row
          icon={Lock}
          title="Who can open your card"
          body="Everyone with the link, or only people signed in to SampConnect."
          control={
            <select
              value={s.access}
              onChange={(e) => run(update({ access: e.target.value as 'everyone' | 'signed_in' }))}
              className="h-9 rounded-lg border border-border bg-surface px-2 text-label text-text"
              aria-label="Who can open your card"
            >
              <option value="everyone">Everyone</option>
              <option value="signed_in">Signed-in people</option>
            </select>
          }
        />
        <div className="rounded-xl border border-warning/40 bg-warning/10 p-4">
          <div className="flex items-start gap-3">
            <RefreshCcw className="mt-0.5 size-4 text-warning" aria-hidden />
            <div className="flex-1">
              <p className="text-label font-semibold text-text">Change my link</p>
              <p className="text-meta text-text-muted">
                Makes a new link and QR code. Old printouts and shared links stop working. Only do
                this if your code was shared somewhere it shouldn&apos;t be.
              </p>
              {confirm ? (
                <div className="mt-3 flex gap-2">
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      setConfirm(false);
                      run(newLink(), 'New link ready');
                    }}
                  >
                    Yes, make a new link
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
                    Keep my link
                  </Button>
                </div>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  className="mt-3"
                  onClick={() => setConfirm(true)}
                >
                  Change my link
                </Button>
              )}
            </div>
          </div>
        </div>
        <h2 className="mt-2 text-h3 text-text">Insights</h2>
        <Row
          icon={BarChart3}
          title="Count visits"
          body="Counts scans and visits for you. Never names or IP addresses."
          control={
            <Switch
              label="Count visits"
              checked={s.insights}
              onChange={(v) => run(update({ insights: v }))}
            />
          }
        />
        <Row
          icon={Globe}
          title="Device and country"
          body="Adds device type and country or region. Visitors who ask browsers not to track are only counted."
          control={
            <Switch
              label="Device and country"
              checked={s.insightDetails}
              onChange={(v) => run(update({ insightDetails: v }))}
            />
          }
        />
      </section>
      <section className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5">
        <h2 className="text-h3 text-text">What your card shows</h2>
        <p className="text-meta text-text-muted">
          Switch on what people see after scanning. Anything set to <strong>Only me</strong> in your
          profile privacy stays hidden here too.
        </p>
        <ul className="flex flex-col divide-y divide-border">
          {CARD_FIELDS.map((f: CardField) => (
            <li key={f} className="flex items-center justify-between gap-3 py-2.5">
              <span className="text-label text-text">{CARD_FIELD_LABELS[f]}</span>
              <Switch
                label={`Show ${CARD_FIELD_LABELS[f]}`}
                checked={s.show[f]}
                onChange={(v) => run(update({ show: { [f]: v } }))}
              />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Row({
  icon: I,
  title,
  body,
  control,
}: {
  icon: React.ElementType;
  title: string;
  body: string;
  control: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent">
        <I className="size-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-label font-semibold text-text">{title}</p>
        <p className="text-meta text-text-muted">{body}</p>
      </div>
      {control}
    </div>
  );
}
