'use client';
import * as React from 'react';
import { AnimatePresence } from 'motion/react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDownToLine,
  ArrowUpToLine,
  Bell,
  BellOff,
  Clock3,
  Eye,
  Laptop,
  Moon,
  Music2,
  Palette,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  Vibrate,
  X,
} from 'lucide-react';
import {
  NOTIFICATION_ACCENTS,
  NOTIFICATION_APPEAR_DELAYS,
  NOTIFICATION_BACKGROUNDS,
  NETWORK_SILENT_CATEGORIES,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CATEGORY_GROUPS,
  NOTIFICATION_CORNERS,
  NOTIFICATION_ENTER_ANIMATIONS,
  NOTIFICATION_EXIT_ANIMATIONS,
  NOTIFICATION_FREQUENCIES,
  NOTIFICATION_LOOK_PRESETS,
  NOTIFICATION_PREVIEW_INFO,
  NOTIFICATION_PREVIEW_MODES,
  NOTIFICATION_PRIORITIES,
  NOTIFICATION_PRIORITY_INFO,
  NOTIFICATION_SPEEDS,
  NOTIFICATION_STACKING,
  NOTIFICATION_STYLE_INFO,
  NOTIFICATION_STYLES,
  NOTIFICATION_TONES,
  NotificationLookSchema,
  QUIET_SCHEDULES_MAX,
  SOUND_PROFILES,
  SOUND_PROFILES_MAX,
  VIBRATION_PATTERNS,
  VIBRATION_PATTERN_MS,
  isMutedNow,
  MUTE_OPTIONS,
  muteUntilFor,
  notificationCategoryInfo,
  shapePreview,
  previewModeFor,
  soundProfileFrom,
  soundProfilePatch,
  type CategoryPref,
  type NotificationCategory,
  type NotificationLook,
  type NotificationPreviewMode,
  type QuietSchedule,
  type ToneChoice,
} from '@sampledge/contracts';
import { Avatar, Card, cn, TimeSelect, PersonLink } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { usePreview } from '@/lib/call-sounds';
import { toApiUrl } from '@/lib/config';
import { useEngine } from '@/lib/engine';
import { useNotificationPrefs } from '@/lib/notification-prefs';
import { Switch } from '../network/profile';
import { avatarOf, nameOf } from '../workspace/helpers';
import { TEST_POPUP_EVENT } from '../workspace/notification-center';
import { KIND_META, NotificationPopup, type PopupData } from './popup';

type Tab = 'look' | 'text' | 'timing' | 'sounds' | 'kinds' | 'quiet';
const TABS: { id: Tab; label: string; icon: typeof Bell }[] = [
  { id: 'look', label: 'Look', icon: Palette },
  { id: 'text', label: 'Text and privacy', icon: Eye },
  { id: 'timing', label: 'Timing', icon: Clock3 },
  { id: 'sounds', label: 'Sounds and vibration', icon: Music2 },
  { id: 'kinds', label: 'Kinds', icon: Bell },
  { id: 'quiet', label: 'Mute and quiet', icon: Moon },
];

/** Where a setting works: inside SampConnect, outside it (pushes), or needs the device. */
export function Scope({ kind }: { kind: 'app' | 'push' | 'device' }) {
  const m = {
    app: {
      label: 'In the app',
      cls: 'bg-emerald-500/12 text-text',
      Icon: Sparkles,
    },
    push: {
      label: 'Outside the app',
      cls: 'bg-teal-500/12 text-text',
      Icon: Smartphone,
    },
    device: {
      label: 'Needs device permission',
      cls: 'bg-amber-500/15 text-text',
      Icon: Laptop,
    },
  }[kind];
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 self-start whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold',
        m.cls,
      )}
      data-scope={kind}
    >
      <m.Icon className="size-3" aria-hidden />
      {m.label}
    </span>
  );
}

const SAMPLE: Record<string, { title: string; body: string }> = {
  messages: {
    title: 'Priya Sharma',
    body: 'Can you send me the slides before 4? I want to go through them once more.',
  },
  groups: { title: 'Arjun in Design team', body: 'New mockups are up, have a look 🎨' },
  mentions: { title: 'Lena Fischer', body: 'Mentioned you: @you can you approve the budget?' },
  reactions: { title: 'Marco Rossi', body: 'liked your post: “Launch day!”' },
  followers: { title: 'Sara Khan', body: 'started following you' },
  streaks: { title: 'Your streak', body: '🔥 7 days! One status today keeps it going.' },
  achievements: { title: 'Achievement unlocked', body: '🏆 Storyteller: 30 stories shared' },
  games: { title: 'Word duel', body: 'Ravi played. It’s your move!' },
};
const sampleFor = (c: NotificationCategory) =>
  SAMPLE[c] ?? {
    title: notificationCategoryInfo(c).generic,
    body: notificationCategoryInfo(c).description,
  };

/**
 * Notification studio (docs/notifications.md): every way to adjust notifications, with a live
 * preview. Pop-up look, text and privacy, timing, sounds and vibration, each kind, mute and
 * quiet periods. Each control says whether it works in the app, outside the app, or needs the
 * device's permission. Saved to the account and synced live to every device.
 */
export function NotificationStudio({
  peopleSlot,
  chatsSlot,
  onlineSlot,
}: {
  peopleSlot?: React.ReactNode;
  chatsSlot?: React.ReactNode;
  onlineSlot?: React.ReactNode;
}) {
  const { prefs, save } = useNotificationPrefs();
  const [tab, setTab] = React.useState<Tab>('look');
  const [previewCat, setPreviewCat] = React.useState<NotificationCategory>('messages');
  const muted = isMutedNow(prefs);

  return (
    <Card className="mt-6 p-0" data-testid="notification-studio">
      <div className="relative rounded-t-[inherit] border-b border-border bg-[radial-gradient(120%_140%_at_0%_0%,rgba(18,130,92,.18),transparent_55%),radial-gradient(120%_140%_at_100%_0%,rgba(99,102,241,.16),transparent_55%)] p-5">
        <div className="flex flex-wrap items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,#12825C,#189060)] text-white shadow-lg">
            <Bell className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-title text-text">Notification studio</h3>
            <p className="mt-0.5 max-w-2xl text-meta text-text-subtle">
              Make notifications yours: where they pop up, how big, how they look and move, how much
              they say, how long they stay and how they sound. Saved to your account and synced to
              every device at once.
            </p>
          </div>
          <MuteButton />
        </div>
        {muted ? (
          <p
            className="mt-3 flex items-center gap-2 rounded-lg bg-amber-500/15 px-3 py-2 text-meta text-amber-800 dark:text-amber-200"
            data-testid="muted-banner"
          >
            <BellOff className="size-4" aria-hidden />
            {prefs.mutedUntil && Date.parse(prefs.mutedUntil) > Date.now()
              ? `Muted until ${new Date(prefs.mutedUntil).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}. Priority people still get through.`
              : 'A quiet period is on now. Priority people still get through.'}
            {prefs.mutedUntil ? (
              <button
                type="button"
                className="ml-auto font-semibold underline"
                onClick={() => save({ mutedUntil: null })}
              >
                Unmute
              </button>
            ) : null}
          </p>
        ) : null}
        <nav
          className="mt-4 flex gap-1.5 overflow-x-auto pb-1 scroll-fade-x"
          role="tablist"
          aria-label="Notification studio"
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                'flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-meta font-medium transition',
                tab === t.id
                  ? 'bg-text text-surface shadow'
                  : 'bg-surface/70 text-text-muted hover:bg-surface hover:text-text',
              )}
              data-testid={`studio-tab-${t.id}`}
            >
              <t.icon className="size-3.5" aria-hidden />
              {t.label}
            </button>
          ))}
        </nav>
      </div>

      <div className="grid gap-6 p-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-5" role="tabpanel">
          {tab === 'look' ? <LookTab /> : null}
          {tab === 'text' ? <TextTab /> : null}
          {tab === 'timing' ? <TimingTab /> : null}
          {tab === 'sounds' ? <SoundsTab /> : null}
          {tab === 'kinds' ? <KindsTab onPreview={setPreviewCat} /> : null}
          {tab === 'quiet' ? (
            <QuietTab peopleSlot={peopleSlot} chatsSlot={chatsSlot} onlineSlot={onlineSlot} />
          ) : null}
        </div>
        <aside className="lg:sticky lg:top-4 lg:self-start">
          <LivePreview category={previewCat} onCategory={setPreviewCat} />
          <WhereItWorks />
        </aside>
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------------------------------
// Building blocks

function Section({
  title,
  hint,
  scope,
  children,
  testId,
}: {
  title: string;
  hint?: string;
  scope?: 'app' | 'push' | 'device';
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <section data-testid={testId}>
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-label text-text">{title}</h4>
        {scope ? <Scope kind={scope} /> : null}
      </div>
      {hint ? <p className="mt-0.5 text-meta text-text-subtle">{hint}</p> : null}
      <div className="mt-2">{children}</div>
    </section>
  );
}

function Chips<T extends string | number>({
  value,
  options,
  onChange,
  label,
  render,
}: {
  value: T;
  options: readonly T[];
  onChange: (v: T) => void;
  label: string;
  render?: (v: T) => React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o)}
          type="button"
          role="radio"
          aria-checked={value === o}
          onClick={() => onChange(o)}
          className={cn(
            'rounded-full border px-3 py-1.5 text-meta font-medium capitalize transition',
            value === o
              ? 'border-accent bg-accent text-accent-fg shadow-sm'
              : 'border-border bg-surface text-text-muted hover:border-border-strong hover:text-text',
          )}
        >
          {render ? render(o) : String(o)}
        </button>
      ))}
    </div>
  );
}

function Toggle({
  title,
  hint,
  checked,
  onChange,
  scope,
}: {
  title: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  scope?: 'app' | 'push' | 'device';
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border px-3 py-2.5">
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2 text-label text-text">
          {title}
          {scope ? <Scope kind={scope} /> : null}
        </span>
        {hint ? <span className="block text-meta text-text-subtle">{hint}</span> : null}
      </span>
      <Switch checked={checked} onChange={onChange} label={title} />
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
  disabled,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit: string;
  onChange: (v: number) => void;
  disabled?: boolean;
}) {
  const [v, setV] = React.useState(value);
  React.useEffect(() => setV(value), [value]);
  return (
    <label
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border px-3 py-2.5',
        disabled && 'opacity-50',
      )}
    >
      <span className="basis-32 text-label text-text">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={v}
        disabled={disabled}
        onChange={(e) => setV(Number(e.target.value))}
        onPointerUp={() => v !== value && onChange(v)}
        onKeyUp={() => v !== value && onChange(v)}
        onBlur={() => v !== value && onChange(v)}
        className="h-1.5 min-w-0 flex-1 accent-[var(--color-accent,#12825C)]"
        aria-label={label}
        aria-valuetext={`${v}${unit}`}
      />
      <span className="w-12 shrink-0 text-end text-meta tabular-nums text-text-muted">
        {v}
        {unit}
      </span>
    </label>
  );
}

// ------------------------------------------------------------------------------------------
// Live preview

function LivePreview({
  category,
  onCategory,
}: {
  category: NotificationCategory;
  onCategory: (c: NotificationCategory) => void;
}) {
  const { prefs } = useNotificationPrefs();
  const look = prefs.look;
  const [run, setRun] = React.useState(0);
  // Replay the entrance whenever the look changes.
  const sig = JSON.stringify(look);
  React.useEffect(() => setRun((r) => r + 1), [sig]);
  const sample = sampleFor(category);
  const mode = previewModeFor(prefs, category, { isGroup: category === 'groups' });
  const text = shapePreview(mode, { category, ...sample }, prefs.content);
  const data: PopupData = {
    id: `preview-${run}`,
    category,
    title: text.title,
    body: text.body,
    avatar: null,
    count: look.grouping === 'chat' ? 2 : undefined,
  };
  const v =
    look.position === 'top'
      ? 'top-3'
      : look.position === 'bottom'
        ? 'bottom-3'
        : 'top-1/2 -translate-y-1/2';
  const h =
    look.align === 'left'
      ? 'left-3'
      : look.align === 'center'
        ? 'left-1/2 -translate-x-1/2'
        : 'right-3';
  return (
    <div data-testid="studio-preview">
      <div className="flex items-center justify-between">
        <span className="text-label text-text">Live preview</span>
        <select
          value={category}
          onChange={(e) => onCategory(e.target.value as NotificationCategory)}
          aria-label="Preview kind"
          className="h-8 rounded-md border border-border bg-surface px-2 text-meta text-text"
        >
          {NOTIFICATION_CATEGORIES.filter((c) => c.id !== 'calls').map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className="relative mt-2 h-[300px] overflow-hidden rounded-2xl border border-border bg-[linear-gradient(160deg,var(--color-surface-sunken),var(--color-surface))]">
        {/* A tiny app behind the pop-up, so transparency and position read clearly. */}
        <div aria-hidden className="absolute inset-0 p-3 opacity-60">
          <div className="h-6 rounded-md bg-border/60" />
          <div className="mt-3 grid grid-cols-[70px_1fr] gap-3">
            <div className="space-y-2">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="h-4 rounded bg-border/60" />
              ))}
            </div>
            <div className="space-y-2">
              <div className="h-16 rounded-lg bg-[linear-gradient(120deg,#12825C33,#6366F133)]" />
              <div className="h-4 w-3/4 rounded bg-border/60" />
              <div className="h-4 w-1/2 rounded bg-border/60" />
              <div className="h-16 rounded-lg bg-[linear-gradient(120deg,#F59E0B33,#EC489933)]" />
            </div>
          </div>
        </div>
        <div className={cn('absolute w-[300px]', v, h)}>
          <AnimatePresence mode="popLayout">
            <NotificationPopup
              key={data.id}
              data={data}
              look={{ ...look, size: look.size === 'custom' ? 'custom' : look.size }}
              durationMs={prefs.timing.autoDismiss ? prefs.timing.durationSeconds * 1000 : null}
              actions={[
                { label: 'Reply', onClick: () => undefined },
                { label: 'Mute 1 h', onClick: () => undefined },
              ]}
              onClose={() => undefined}
              layoutAnimate={false}
            />
          </AnimatePresence>
        </div>
      </div>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          onClick={() => setRun((r) => r + 1)}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-border px-3 py-2 text-meta font-medium text-text hover:bg-surface-raised"
        >
          <RotateCcw className="size-3.5" aria-hidden /> Replay
        </button>
        <button
          type="button"
          onClick={() =>
            window.dispatchEvent(
              new CustomEvent(TEST_POPUP_EVENT, { detail: { category, ...sample } }),
            )
          }
          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-meta font-semibold text-accent-fg hover:opacity-90"
          data-testid="studio-test-popup"
        >
          <Sparkles className="size-3.5" aria-hidden /> Real test pop-up
        </button>
      </div>
    </div>
  );
}

function WhereItWorks() {
  return (
    <div
      className="mt-4 rounded-2xl border border-border p-3.5 text-meta text-text-muted"
      data-testid="where-it-works"
    >
      <p className="font-semibold text-text">Where each setting works</p>
      <ul className="mt-2 space-y-2">
        <li className="flex flex-col gap-1">
          <Scope kind="app" />
          <span>
            Pop-ups SampConnect draws while it’s open: position, size, style, colours, animation,
            duration, stacking, tones you upload.
          </span>
        </li>
        <li className="flex flex-col gap-1">
          <Scope kind="push" />
          <span>
            What SampConnect sends when it’s closed: whether it’s sent, how much text it carries,
            mute and quiet periods, priority, and the tone on phones.
          </span>
        </li>
        <li className="flex flex-col gap-1">
          <Scope kind="device" />
          <span>
            Your phone or computer decides if notifications are allowed, where system banners
            appear, how long they stay, lock-screen previews, Focus / Do not disturb and the
            vibration of closed-app notifications. Change those in the device’s Settings →
            Notifications → SampConnect (or your browser).
          </span>
        </li>
      </ul>
    </div>
  );
}

// ------------------------------------------------------------------------------------------
// Look

function LookTab() {
  const { prefs, save } = useNotificationPrefs();
  const look = prefs.look;
  const set = (p: Partial<NotificationLook>) => save({ look: p });
  const defaults = NotificationLookSchema.parse({});
  return (
    <>
      <Section
        title="Quick looks"
        hint="One tap changes the whole look. Fine-tune below."
        scope="app"
        testId="look-presets"
      >
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {NOTIFICATION_LOOK_PRESETS.map((p) => {
            const next = { ...defaults, ...p.look };
            const active =
              JSON.stringify({ ...look, maxVisible: 0 }) ===
              JSON.stringify({ ...next, maxVisible: 0 });
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => save({ look: next })}
                className={cn(
                  'rounded-xl border p-2 text-left transition hover:-translate-y-0.5 hover:shadow-md',
                  active ? 'border-accent ring-2 ring-accent/40' : 'border-border',
                )}
                aria-pressed={active}
              >
                <div className="pointer-events-none relative h-[64px] overflow-hidden rounded-lg bg-surface-sunken">
                  <div className="absolute left-1.5 top-1.5 w-[300px] origin-top-left scale-[0.52]">
                    <NotificationPopup
                      data={{
                        id: p.id,
                        category: 'messages',
                        title: 'Priya',
                        body: 'See you at 4 🙂',
                        avatar: null,
                      }}
                      look={{ ...next, position: 'top', size: 'medium' }}
                      durationMs={null}
                      staticPreview
                      layoutAnimate={false}
                    />
                  </div>
                </div>
                <span className="mt-1 block text-meta font-semibold text-text">{p.name}</span>
              </button>
            );
          })}
        </div>
      </Section>

      <Section
        title="Position"
        hint="Where pop-ups appear. Phones use top, middle or bottom."
        scope="app"
        testId="look-position"
      >
        <div className="flex flex-wrap gap-4">
          <Chips
            label="Position"
            value={look.position}
            options={['top', 'middle', 'bottom'] as const}
            onChange={(v) => set({ position: v })}
            render={(v) => (
              <span className="flex items-center gap-1">
                {v === 'top' ? (
                  <ArrowUpToLine className="size-3.5" />
                ) : v === 'bottom' ? (
                  <ArrowDownToLine className="size-3.5" />
                ) : (
                  <AlignCenter className="size-3.5 rotate-90" />
                )}
                {v}
              </span>
            )}
          />
          <div className="flex items-center gap-2">
            <Chips
              label="Side"
              value={look.align}
              options={['left', 'center', 'right'] as const}
              onChange={(v) => set({ align: v })}
              render={(v) => (
                <span className="flex items-center gap-1">
                  {v === 'left' ? (
                    <AlignLeft className="size-3.5" />
                  ) : v === 'right' ? (
                    <AlignRight className="size-3.5" />
                  ) : (
                    <AlignCenter className="size-3.5" />
                  )}
                  {v}
                </span>
              )}
            />
            <span className="text-[11px] text-text-subtle">computers</span>
          </div>
        </div>
      </Section>

      <Section title="Size" scope="app" testId="look-size">
        <Chips
          label="Size"
          value={look.size}
          options={['small', 'medium', 'large', 'custom'] as const}
          onChange={(v) => set({ size: v })}
        />
        {look.size === 'custom' ? (
          <div className="mt-2">
            <Slider
              label="Custom size"
              value={look.scale}
              min={70}
              max={160}
              step={5}
              unit="%"
              onChange={(v) => set({ scale: v })}
            />
          </div>
        ) : null}
      </Section>

      <Section title="Style" scope="app" testId="look-style">
        <div className="grid gap-2 sm:grid-cols-3">
          {NOTIFICATION_STYLES.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => set({ style: st })}
              aria-pressed={look.style === st}
              className={cn(
                'rounded-xl border px-3 py-2 text-left transition',
                look.style === st
                  ? 'border-accent bg-accent/10 ring-1 ring-accent/40'
                  : 'border-border hover:border-border-strong',
              )}
            >
              <span className="block text-label text-text">{NOTIFICATION_STYLE_INFO[st].name}</span>
              <span className="block text-meta text-text-subtle">
                {NOTIFICATION_STYLE_INFO[st].description}
              </span>
            </button>
          ))}
        </div>
      </Section>

      <Section title="Background and colour" scope="app" testId="look-colours">
        <Chips
          label="Background"
          value={look.background}
          options={NOTIFICATION_BACKGROUNDS}
          onChange={(v) => set({ background: v })}
        />
        <div className="mt-2">
          <Slider
            label="Transparency"
            value={look.opacity}
            min={40}
            max={100}
            step={2}
            unit="%"
            onChange={(v) => set({ opacity: v })}
          />
        </div>
        <div
          className="mt-2 flex flex-wrap items-center gap-2"
          role="radiogroup"
          aria-label="Colour"
        >
          {NOTIFICATION_ACCENTS.map((a) => (
            <button
              key={a}
              type="button"
              role="radio"
              aria-checked={look.accent === a}
              aria-label={
                a === 'category' ? 'Each kind’s colour' : a === 'theme' ? 'App theme colour' : a
              }
              onClick={() => set({ accent: a })}
              className={cn(
                'flex h-8 items-center justify-center rounded-full border-2 text-[11px] font-semibold',
                a.startsWith('#') ? 'w-8' : 'px-3',
                look.accent === a ? 'border-text' : 'border-transparent',
              )}
              style={
                a.startsWith('#')
                  ? { background: a }
                  : a === 'theme'
                    ? { background: 'var(--color-accent)', color: '#fff' }
                    : {
                        background:
                          'conic-gradient(#10B981,#63AB89,#BD6236,#EC4899,#F59E0B,#10B981)',
                        color: '#fff',
                      }
              }
            >
              {a === 'category' ? 'Per kind' : a === 'theme' ? 'Theme' : ''}
            </button>
          ))}
        </div>
      </Section>

      <Section title="Corners" scope="app">
        <Chips
          label="Corners"
          value={look.corners}
          options={NOTIFICATION_CORNERS}
          onChange={(v) => set({ corners: v })}
        />
      </Section>

      <Section
        title="Animation"
        hint="Follows your device’s reduce-motion setting."
        scope="app"
        testId="look-animation"
      >
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-14 text-meta text-text-subtle">Enter</span>
            <Chips
              label="Entry animation"
              value={look.enter}
              options={NOTIFICATION_ENTER_ANIMATIONS}
              onChange={(v) => set({ enter: v })}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-14 text-meta text-text-subtle">Leave</span>
            <Chips
              label="Exit animation"
              value={look.exit}
              options={NOTIFICATION_EXIT_ANIMATIONS}
              onChange={(v) => set({ exit: v })}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-14 text-meta text-text-subtle">Speed</span>
            <Chips
              label="Animation speed"
              value={look.speed}
              options={NOTIFICATION_SPEEDS}
              onChange={(v) => set({ speed: v })}
            />
          </div>
        </div>
      </Section>

      <Section title="Stacking and grouping" scope="app" testId="look-stacking">
        <Chips
          label="Stacking"
          value={look.stacking}
          options={NOTIFICATION_STACKING}
          onChange={(v) => set({ stacking: v })}
          render={(v) => ({ stack: 'Stack', replace: 'One at a time', pile: 'Pile' })[v]}
        />
        {look.stacking !== 'replace' ? (
          <div className="mt-2">
            <Slider
              label="On screen at once"
              value={look.maxVisible}
              min={1}
              max={5}
              unit=""
              onChange={(v) => set({ maxVisible: v })}
            />
          </div>
        ) : null}
        <div className="mt-2">
          <Chips
            label="Grouping"
            value={look.grouping}
            options={['off', 'chat', 'kind'] as const}
            onChange={(v) => set({ grouping: v })}
            render={(v) =>
              ({
                off: 'Every one separately',
                chat: 'Group by chat or person',
                kind: 'Group by kind',
              })[v]
            }
          />
        </div>
      </Section>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-2">
        <Toggle title="Photo" checked={look.showAvatar} onChange={(v) => set({ showAvatar: v })} />
        <Toggle
          title="Time bar"
          checked={look.showProgress}
          onChange={(v) => set({ showProgress: v })}
        />
        <Toggle
          title="Quick actions"
          checked={look.showActions}
          onChange={(v) => set({ showActions: v })}
        />
      </div>
    </>
  );
}

// ------------------------------------------------------------------------------------------
// Text and privacy

function PreviewModePicker({
  value,
  onChange,
  withSame,
  name,
}: {
  value: NotificationPreviewMode | 'same';
  onChange: (v: NotificationPreviewMode | 'same') => void;
  withSame?: boolean;
  name: string;
}) {
  const options = [...(withSame ? (['same'] as const) : []), ...NOTIFICATION_PREVIEW_MODES];
  return (
    <div className="grid gap-1.5 sm:grid-cols-2" role="radiogroup" aria-label={name}>
      {options.map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={value === m}
          onClick={() => onChange(m)}
          className={cn(
            'rounded-xl border px-3 py-2 text-left',
            value === m
              ? 'border-accent bg-accent/10 ring-1 ring-accent/40'
              : 'border-border hover:border-border-strong',
          )}
        >
          <span className="block text-label text-text">
            {m === 'same' ? 'Same as in the app' : NOTIFICATION_PREVIEW_INFO[m].name}
          </span>
          <span className="block truncate text-meta text-text-subtle">
            {m === 'same' ? 'Follows the choice above' : NOTIFICATION_PREVIEW_INFO[m].example}
          </span>
        </button>
      ))}
    </div>
  );
}

function TextTab() {
  const { prefs, save } = useNotificationPrefs();
  const c = prefs.content;
  return (
    <>
      <Section
        title="In the app"
        hint="How much a pop-up says while SampConnect is open."
        scope="app"
        testId="text-inapp"
      >
        <PreviewModePicker
          name="In-app preview"
          value={c.previewMode}
          onChange={(v) => save({ content: { previewMode: v as NotificationPreviewMode } })}
        />
      </Section>
      <Section
        title="Outside the app"
        hint="Lock screen and notification centre when SampConnect is closed. Your phone can hide even more: iPhone Settings → Notifications → Show Previews, Android → Lock screen → Sensitive notifications."
        scope="push"
        testId="text-push"
      >
        <PreviewModePicker
          name="Outside preview"
          withSame
          value={c.pushPreviewMode}
          onChange={(v) => save({ content: { pushPreviewMode: v } })}
        />
      </Section>
      <div className="grid gap-2">
        <Toggle
          title="Say what media was sent"
          hint="📷 Photo, 🎥 Video, a file name. Off: just “📎 Media”."
          checked={c.mediaPreviews}
          onChange={(v) => save({ content: { mediaPreviews: v } })}
        />
        <Toggle
          title="Group message text"
          hint="Off: only “New group message”."
          checked={c.groupPreviews}
          onChange={(v) => save({ content: { groupPreviews: v } })}
        />
        <Toggle
          title="Show sensitive text"
          hint="Codes, passwords, card numbers. Off: “Sensitive content hidden”."
          checked={c.sensitivePreviews}
          onChange={(v) => save({ content: { sensitivePreviews: v } })}
        />
      </div>
      <HiddenPeople />
    </>
  );
}

function PersonPicker({
  ids,
  onChange,
  max,
  label,
  tone,
}: {
  ids: string[];
  onChange: (ids: string[]) => void;
  max: number;
  label: string;
  tone: 'amber' | 'slate';
}) {
  const { directory } = useEngine();
  const { session } = useAuth();
  const me = session?.user.userId;
  const [adding, setAdding] = React.useState('');
  const people = React.useMemo(
    () =>
      [...directory.values()]
        .filter((d) => d.userId !== me && !ids.includes(d.userId))
        .sort((a, b) => a.displayName.localeCompare(b.displayName))
        .slice(0, 500),
    [directory, me, ids],
  );
  return (
    <div className="flex flex-wrap items-center gap-2">
      {ids.map((id) => (
        <span
          key={id}
          className={cn(
            'flex items-center gap-1.5 rounded-full border py-1 pl-1 pr-2 text-meta text-text',
            tone === 'amber'
              ? 'border-[#F5B83D]/60 bg-[#F5B83D]/10'
              : 'border-border bg-surface-sunken',
          )}
        >
          <Avatar
            profileId={id}
            src={avatarOf(id, directory)}
            name={nameOf(id, directory)}
            size="xs"
          />
          <PersonLink userId={id} name={nameOf(id, directory)} />
          <button
            type="button"
            aria-label={`Remove ${nameOf(id, directory)}`}
            onClick={() => onChange(ids.filter((x) => x !== id))}
            className="rounded-full p-0.5 hover:bg-surface-raised"
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
      <select
        value={adding}
        onChange={(e) => {
          const id = e.target.value;
          setAdding('');
          if (id) onChange([...ids, id].slice(0, max));
        }}
        aria-label={label}
        className="h-8 rounded-full border border-dashed border-border-strong bg-surface px-3 text-meta text-text-muted"
      >
        <option value="">+ Add person</option>
        {people.map((d) => (
          <option key={d.userId} value={d.userId}>
            <PersonLink userId={d.userId} name={d.displayName} />
          </option>
        ))}
      </select>
    </div>
  );
}

function HiddenPeople() {
  const { prefs, save } = useNotificationPrefs();
  return (
    <Section
      title="Hide notifications from"
      hint="Their messages and activity never pop up, make a sound or reach your devices. You still see them in chats and the bell. Muting is private: they aren’t told."
      scope="push"
      testId="hidden-people"
    >
      <PersonPicker
        ids={prefs.content.hiddenSenderIds}
        max={200}
        label="Hide notifications from a person"
        tone="slate"
        onChange={(ids) => save({ content: { hiddenSenderIds: ids } })}
      />
    </Section>
  );
}

// ------------------------------------------------------------------------------------------
// Timing

function TimingTab() {
  const { prefs, save } = useNotificationPrefs();
  const t = prefs.timing;
  return (
    <>
      <Section title="How quickly they appear" scope="app" testId="timing-delay">
        <Chips
          label="Appear delay"
          value={t.appearDelayMs}
          options={NOTIFICATION_APPEAR_DELAYS}
          onChange={(v) => save({ timing: { appearDelayMs: v } })}
          render={(v) => (v === 0 ? 'Instantly' : `${v / 1000} s`)}
        />
      </Section>
      <Section title="How long they stay" scope="app" testId="timing-duration">
        <div className="space-y-2">
          <Slider
            label="Stay for"
            value={t.durationSeconds}
            min={2}
            max={60}
            unit=" s"
            disabled={!t.autoDismiss}
            onChange={(v) => save({ timing: { durationSeconds: v } })}
          />
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-2">
            <Toggle
              title="Close by themselves"
              hint="Off: they stay until you close them."
              checked={t.autoDismiss}
              onChange={(v) => save({ timing: { autoDismiss: v } })}
            />
            <Toggle
              title="Pause while I point at it"
              checked={t.pauseOnHover}
              onChange={(v) => save({ timing: { pauseOnHover: v } })}
            />
          </div>
          <p className="text-meta text-text-subtle">
            High-priority kinds stay twice as long. Calls ring until answered.
          </p>
        </div>
      </Section>
      <Section
        title="How often"
        hint="At most one pop-up and one notification per chat (or person) in this time. The rest wait quietly in the bell."
        scope="push"
        testId="timing-frequency"
      >
        <Chips
          label="Frequency"
          value={t.frequency}
          options={NOTIFICATION_FREQUENCIES}
          onChange={(v) => save({ timing: { frequency: v } })}
          render={(v) =>
            ({
              instant: 'Every one',
              '1m': '1 per minute',
              '5m': '1 per 5 min',
              '15m': '1 per 15 min',
              '60m': '1 per hour',
            })[v]
          }
        />
      </Section>
      <Section
        title="Remind me again"
        hint="Unread direct messages and mentions notify you again until you read them."
        scope="push"
        testId="timing-repeat"
      >
        <Toggle
          title="Repeat reminders"
          checked={t.repeat.enabled}
          onChange={(v) => save({ timing: { repeat: { ...t.repeat, enabled: v } } })}
        />
        {t.repeat.enabled ? (
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <Slider
              label="Every"
              value={t.repeat.everyMinutes}
              min={1}
              max={60}
              unit=" min"
              onChange={(v) => save({ timing: { repeat: { ...t.repeat, everyMinutes: v } } })}
            />
            <Slider
              label="Times"
              value={t.repeat.times}
              min={1}
              max={5}
              unit="×"
              onChange={(v) => save({ timing: { repeat: { ...t.repeat, times: v } } })}
            />
          </div>
        ) : null}
      </Section>
    </>
  );
}

// ------------------------------------------------------------------------------------------
// Sounds and vibration

function SoundsTab() {
  const { prefs, save, uploadTone, deleteTone } = useNotificationPrefs();
  const preview = usePreview();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [name, setName] = React.useState('');
  const [fallback, setFallback] = React.useState<string>('tone-pop');
  const file = React.useRef<HTMLInputElement>(null);
  const profiles = [...SOUND_PROFILES, ...prefs.soundProfiles];
  const play = (id: string) =>
    preview.playing === id
      ? preview.stop()
      : preview.play(id.includes('/') ? toApiUrl(id) : id, prefs.volume);

  return (
    <>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-2">
        <Toggle
          title="Notification sounds"
          hint="Off: everything is silent (calls keep their ringtone)."
          checked={prefs.sounds}
          onChange={(v) => save({ sounds: v, activeSoundProfile: null })}
          scope="app"
        />
        <Toggle
          title="Vibrate"
          hint="Phones and tablets."
          checked={prefs.vibrate}
          onChange={(v) => save({ vibrate: v })}
        />
        <Toggle
          title="Switch sounds"
          hint="A short sound when you switch between Work, Connect and Business, or between apps in a chat."
          checked={prefs.switchSounds}
          onChange={(v) => save({ switchSounds: v })}
          scope="app"
        />
      </div>
      <Slider
        label="Volume"
        value={prefs.volume}
        min={0}
        max={100}
        step={5}
        unit="%"
        disabled={!prefs.sounds}
        onChange={(v) => save({ volume: v })}
      />

      <Section
        title="Vibration pattern"
        hint="In the app. With SampConnect closed, Android and iPhone use the system vibration."
        scope="app"
        testId="vibration-pattern"
      >
        <Chips
          label="Vibration pattern"
          value={prefs.vibration}
          options={VIBRATION_PATTERNS}
          onChange={(v) => {
            save({ vibration: v });
            try {
              navigator.vibrate?.(VIBRATION_PATTERN_MS[v]);
            } catch {
              /* not supported */
            }
          }}
        />
      </Section>

      <Section
        title="Sound profiles"
        hint="Switch every tone, the volume and vibration in one tap."
        testId="sound-profiles"
      >
        <div className="grid gap-2 sm:grid-cols-2">
          {profiles.map((p) => {
            const mine = !SOUND_PROFILES.some((b) => b.id === p.id);
            const active = prefs.activeSoundProfile === p.id;
            return (
              <div
                key={p.id}
                className={cn(
                  'flex items-center gap-2 rounded-xl border px-3 py-2',
                  active ? 'border-accent bg-accent/10 ring-1 ring-accent/40' : 'border-border',
                )}
              >
                <Music2 className="size-4 text-text-subtle" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label text-text">{p.name}</span>
                  <span className="block text-meta text-text-subtle">
                    {p.sounds ? `${p.volume}% volume` : 'Silent'}
                    {p.vibrate ? ' · vibrate' : ''}
                    {mine ? ' · yours' : ''}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => save(soundProfilePatch(p))}
                  className="rounded-full bg-accent px-3 py-1 text-meta font-semibold text-accent-fg disabled:opacity-50"
                  disabled={active}
                >
                  {active ? 'On' : 'Use'}
                </button>
                {mine ? (
                  <button
                    type="button"
                    aria-label={`Delete ${p.name}`}
                    onClick={() =>
                      save({ soundProfiles: prefs.soundProfiles.filter((x) => x.id !== p.id) })
                    }
                    className="rounded-full p-1 text-text-subtle hover:text-text"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
        {prefs.soundProfiles.length < SOUND_PROFILES_MAX ? (
          <button
            type="button"
            className="mt-2 flex items-center gap-1.5 rounded-full border border-dashed border-border-strong px-3 py-1.5 text-meta text-text-muted hover:text-text"
            onClick={() => {
              const n = window.prompt('Name this sound profile', 'My sounds');
              if (!n?.trim()) return;
              const id = `mine-${Date.now().toString(36)}`;
              save({
                soundProfiles: [
                  ...prefs.soundProfiles,
                  soundProfileFrom(prefs, id, n.trim().slice(0, 40)),
                ],
                activeSoundProfile: id,
              });
            }}
          >
            <Plus className="size-3.5" aria-hidden /> Save my current tones as a profile
          </button>
        ) : null}
      </Section>

      <Section
        title="My tones"
        hint="Upload a short sound (WAV, MP3, OGG, M4A; 400 KB). It plays inside SampConnect on every device. With SampConnect closed, the built-in tone you pick here plays instead, because phones only play tones built into the app."
        scope="app"
        testId="my-tones"
      >
        <ul className="space-y-1.5">
          {prefs.customTones.map((t) => (
            <li
              key={t.id}
              className="flex items-center gap-2 rounded-xl border border-border px-3 py-2"
            >
              <button
                type="button"
                onClick={() => play(t.url)}
                aria-label={`Play ${t.name}`}
                className="flex size-8 items-center justify-center rounded-full bg-accent/15 text-accent"
              >
                {preview.playing === toApiUrl(t.url) ? (
                  <Pause className="size-3.5" />
                ) : (
                  <Play className="size-3.5" />
                )}
              </button>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-label text-text">{t.name}</span>
                <span className="block text-meta text-text-subtle">
                  Outside the app:{' '}
                  {NOTIFICATION_TONES.find((x) => x.id === t.fallback)?.name ?? 'Bubble'}
                </span>
              </span>
              <button
                type="button"
                aria-label={`Delete ${t.name}`}
                onClick={() => void deleteTone(t.id)}
                className="rounded-full p-1 text-text-subtle hover:text-text"
              >
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Tone name"
            maxLength={40}
            className="h-9 w-40 rounded-lg border border-border bg-surface px-2 text-meta text-text"
            aria-label="Tone name"
          />
          <select
            value={fallback}
            onChange={(e) => setFallback(e.target.value)}
            aria-label="Tone outside the app"
            className="h-9 rounded-lg border border-border bg-surface px-2 text-meta text-text"
          >
            {NOTIFICATION_TONES.map((t) => (
              <option key={t.id} value={t.id}>
                Outside: {t.name}
              </option>
            ))}
          </select>
          <input
            ref={file}
            type="file"
            accept="audio/*,.wav,.mp3,.ogg,.m4a"
            className="hidden"
            data-testid="tone-file"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              setBusy(true);
              setError(null);
              try {
                await uploadTone(f, name.trim() || f.name.replace(/\.[^.]+$/, ''), fallback);
                setName('');
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Couldn’t add the tone');
              } finally {
                setBusy(false);
              }
            }}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => file.current?.click()}
            className="flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-meta font-semibold text-accent-fg disabled:opacity-50"
          >
            <Upload className="size-3.5" aria-hidden /> {busy ? 'Adding…' : 'Upload a tone'}
          </button>
        </div>
        {error ? <p className="mt-1 text-meta text-danger">{error}</p> : null}
      </Section>
      <p className="rounded-xl bg-surface-sunken px-3 py-2 text-meta text-text-subtle">
        Pick a tone for each kind under <strong>Kinds</strong>. Browsers can’t choose the sound of
        system notifications: with every SampConnect tab closed you hear your computer’s
        notification sound.
      </p>
    </>
  );
}

// ------------------------------------------------------------------------------------------
// Kinds

function KindsTab({ onPreview }: { onPreview: (c: NotificationCategory) => void }) {
  const { prefs, save } = useNotificationPrefs();
  const { space } = useAuth();
  const preview = usePreview();
  const [open, setOpen] = React.useState<NotificationCategory | null>(null);
  const setCategory = (id: NotificationCategory, patch: Partial<CategoryPref>) =>
    save({ categories: { [id]: patch }, ...(patch.sound ? { activeSoundProfile: null } : {}) });
  const tones = [
    ...NOTIFICATION_TONES.map((t) => ({
      id: t.id as string,
      name: t.name,
      url: null as string | null,
    })),
    ...prefs.customTones.map((t) => ({ id: t.id as string, name: `★ ${t.name}`, url: t.url })),
  ];
  const playChoice = (sound: string) => {
    const t = tones.find((x) => x.id === sound);
    const src = t?.url ? toApiUrl(t.url) : sound;
    return preview.playing === src ? preview.stop() : preview.play(src, prefs.volume);
  };
  return (
    <div className="space-y-5" data-testid="notification-kinds">
      <p className="text-meta text-text-subtle">
        Every kind has its own switches. <Scope kind="push" /> = notifications when SampConnect is
        closed, <Scope kind="app" /> = pop-ups and tones while it’s open. Tap ⋯ for its preview,
        priority and vibration.
      </p>
      {NOTIFICATION_CATEGORY_GROUPS.map((g) => {
        const list = NOTIFICATION_CATEGORIES.filter(
          (c) =>
            c.group === g.id &&
            (space === 'work'
              ? c.id !== 'support'
              : !c.workOnly && !NETWORK_SILENT_CATEGORIES.includes(c.id)),
        );
        if (!list.length) return null;
        return (
          <section key={g.id}>
            <h4 className="text-meta font-semibold uppercase tracking-wide text-text-subtle">
              {g.name}
            </h4>
            <ul className="mt-2 divide-y divide-border overflow-hidden rounded-xl border border-border">
              {list.map((c) => {
                const v = prefs.categories[c.id];
                const meta = KIND_META[c.id];
                const callTone = c.id === 'calls' || c.id === 'missed_calls';
                const expanded = open === c.id;
                return (
                  <li key={c.id} data-testid={`category-${c.id}`}>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
                      <span
                        className="flex size-8 items-center justify-center rounded-full text-white"
                        style={{ background: `linear-gradient(135deg, ${meta.from}, ${meta.to})` }}
                      >
                        <meta.icon className="size-4" aria-hidden />
                      </span>
                      <span className="min-w-[200px] flex-1">
                        <span className="flex items-center gap-2 text-label text-text">
                          {c.name}
                          {v.priority !== 'normal' ? (
                            <span
                              className={cn(
                                'rounded-full px-1.5 text-[10px] font-semibold uppercase',
                                v.priority === 'high'
                                  ? 'bg-rose-500/15 text-rose-600'
                                  : 'bg-slate-500/15 text-slate-600',
                              )}
                            >
                              {v.priority === 'high' ? 'High' : 'Quiet'}
                            </span>
                          ) : null}
                        </span>
                        <span className="block text-meta text-text-subtle">{c.description}</span>
                      </span>
                      <span className="ml-auto flex flex-wrap items-center gap-2.5">
                        <label className="flex flex-col items-center gap-0.5 text-[10px] text-text-subtle">
                          <Switch
                            checked={v.push}
                            onChange={(x) => setCategory(c.id, { push: x })}
                            label={`${c.name}: push`}
                          />
                          Outside
                        </label>
                        <label className="flex flex-col items-center gap-0.5 text-[10px] text-text-subtle">
                          <Switch
                            checked={v.inApp}
                            onChange={(x) => setCategory(c.id, { inApp: x })}
                            label={`${c.name}: in app`}
                          />
                          In app
                        </label>
                        {callTone ? (
                          <span className="w-40 text-meta text-text-subtle">
                            Ringtones in Calls settings
                          </span>
                        ) : (
                          <span className="flex w-40 items-center gap-1.5">
                            <select
                              value={v.sound}
                              onChange={(e) => {
                                const sound = e.target.value as ToneChoice;
                                setCategory(c.id, { sound });
                                if (sound !== 'none') playChoice(sound);
                              }}
                              aria-label={`${c.name}: sound`}
                              className="h-8 min-w-0 flex-1 rounded-md border border-border bg-surface px-2 text-meta text-text"
                            >
                              {tones.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.name}
                                </option>
                              ))}
                              <option value="none">None (silent)</option>
                            </select>
                            <button
                              type="button"
                              disabled={v.sound === 'none'}
                              onClick={() => playChoice(v.sound)}
                              aria-label={`Play ${c.name} sound`}
                              className="flex size-8 items-center justify-center rounded-md border border-border text-text-muted hover:bg-surface-raised disabled:opacity-40"
                            >
                              <Play className="size-3.5" />
                            </button>
                          </span>
                        )}
                        <button
                          type="button"
                          aria-expanded={expanded}
                          aria-label={`More for ${c.name}`}
                          onClick={() => {
                            setOpen(expanded ? null : c.id);
                            onPreview(c.id);
                          }}
                          className="flex size-8 items-center justify-center rounded-md text-text-muted hover:bg-surface-raised"
                        >
                          ⋯
                        </button>
                      </span>
                    </div>
                    {expanded ? (
                      <div
                        className="grid gap-3 border-t border-border bg-surface-sunken/60 px-4 py-3 sm:grid-cols-3"
                        data-testid={`category-more-${c.id}`}
                      >
                        <label className="text-meta text-text-subtle">
                          Preview
                          <select
                            value={v.preview}
                            onChange={(e) =>
                              setCategory(c.id, {
                                preview: e.target.value as CategoryPref['preview'],
                              })
                            }
                            className="mt-1 h-8 w-full rounded-md border border-border bg-surface px-2 text-meta text-text"
                          >
                            <option value="default">Default</option>
                            {NOTIFICATION_PREVIEW_MODES.map((m) => (
                              <option key={m} value={m}>
                                {NOTIFICATION_PREVIEW_INFO[m].name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="text-meta text-text-subtle">
                          Priority
                          <select
                            value={v.priority}
                            onChange={(e) =>
                              setCategory(c.id, {
                                priority: e.target.value as CategoryPref['priority'],
                              })
                            }
                            className="mt-1 h-8 w-full rounded-md border border-border bg-surface px-2 text-meta text-text"
                          >
                            {NOTIFICATION_PRIORITIES.map((p) => (
                              <option key={p} value={p}>
                                {NOTIFICATION_PRIORITY_INFO[p].name}
                              </option>
                            ))}
                          </select>
                          <span className="mt-1 block text-[11px]">
                            {NOTIFICATION_PRIORITY_INFO[v.priority].description}
                          </span>
                        </label>
                        <div className="space-y-2">
                          <label className="flex items-center justify-between gap-2 text-meta text-text">
                            <span className="flex items-center gap-1.5">
                              <Vibrate className="size-3.5" /> Vibrate
                            </span>
                            <Switch
                              checked={v.vibrate}
                              onChange={(x) => setCategory(c.id, { vibrate: x })}
                              label={`${c.name}: vibrate`}
                            />
                          </label>

                          <button
                            type="button"
                            onClick={() =>
                              window.dispatchEvent(
                                new CustomEvent(TEST_POPUP_EVENT, {
                                  detail: { category: c.id, ...sampleFor(c.id) },
                                }),
                              )
                            }
                            className="w-full rounded-lg border border-border px-3 py-1.5 text-meta font-medium text-text hover:bg-surface-raised"
                          >
                            Test this kind
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------------------------------
// Mute and quiet

function MuteButton() {
  const { prefs, save } = useNotificationPrefs();
  const [open, setOpen] = React.useState(false);
  const muted = !!prefs.mutedUntil && Date.parse(prefs.mutedUntil) > Date.now();
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => (muted ? save({ mutedUntil: null }) : setOpen((o) => !o))}
        className={cn(
          'flex items-center gap-1.5 rounded-full px-3.5 py-2 text-meta font-semibold shadow-sm',
          muted
            ? 'bg-amber-500 text-white'
            : 'bg-surface text-text ring-1 ring-border hover:bg-surface-raised',
        )}
        data-testid="mute-button"
      >
        <BellOff className="size-4" aria-hidden />
        {muted ? 'Unmute' : 'Mute notifications'}
      </button>
      {open ? (
        <div
          className="absolute right-0 z-50 mt-2 w-56 rounded-xl border border-border bg-surface p-1 shadow-xl"
          role="menu"
        >
          {MUTE_OPTIONS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                save({ mutedUntil: muteUntilFor(id) });
              }}
              className="block w-full rounded-lg px-3 py-2 text-left text-meta text-text hover:bg-surface-raised"
            >
              {label}
            </button>
          ))}
          <label className="flex items-center justify-between gap-2 border-t border-border px-3 py-2 text-meta text-text">
            Mute calls too
            <Switch
              checked={prefs.muteCalls}
              onChange={(v) => save({ muteCalls: v })}
              label="Mute calls too"
            />
          </label>
        </div>
      ) : null}
    </div>
  );
}

const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function QuietTab({
  peopleSlot,
  chatsSlot,
  onlineSlot,
}: {
  peopleSlot?: React.ReactNode;
  chatsSlot?: React.ReactNode;
  onlineSlot?: React.ReactNode;
}) {
  const { prefs, save } = useNotificationPrefs();
  const list = prefs.quietSchedules;
  const update = (q: QuietSchedule) =>
    save({ quietSchedules: list.map((x) => (x.id === q.id ? q : x)) });
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  return (
    <>
      <Section
        title="Quiet periods"
        hint="No pop-ups, sounds or notifications in these hours (priority people still get through). Your status also has a Do not disturb schedule."
        scope="push"
        testId="quiet-schedules"
      >
        <ul className="space-y-2">
          {list.map((q) => (
            <li
              key={q.id}
              className="rounded-xl border border-border p-3"
              data-testid="quiet-schedule"
            >
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={q.name}
                  onChange={(e) => update({ ...q, name: e.target.value.slice(0, 40) || 'Quiet' })}
                  aria-label="Quiet period name"
                  className="h-8 w-36 rounded-md border border-border bg-surface px-2 text-label text-text"
                />
                <TimeSelect
                  value={q.start}
                  onChange={(e) => e.target.value && update({ ...q, start: e.target.value })}
                  aria-label="From"
                  className="h-8 rounded-md border border-border bg-surface px-2 text-meta text-text"
                />
                <span className="text-meta text-text-subtle">to</span>
                <TimeSelect
                  value={q.end}
                  onChange={(e) => e.target.value && update({ ...q, end: e.target.value })}
                  aria-label="To"
                  className="h-8 rounded-md border border-border bg-surface px-2 text-meta text-text"
                />
                <span className="ml-auto flex items-center gap-2">
                  <Switch
                    checked={q.enabled}
                    onChange={(v) => update({ ...q, enabled: v })}
                    label={`${q.name} on`}
                  />
                  <button
                    type="button"
                    aria-label={`Delete ${q.name}`}
                    onClick={() => save({ quietSchedules: list.filter((x) => x.id !== q.id) })}
                    className="rounded-full p-1 text-text-subtle hover:text-text"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </span>
              </div>
              <div className="mt-2 flex gap-1">
                {DAYS.map((d, i) => (
                  <button
                    key={i}
                    type="button"
                    aria-pressed={q.days.includes(i)}
                    onClick={() =>
                      update({
                        ...q,
                        days: q.days.includes(i)
                          ? q.days.filter((x) => x !== i)
                          : [...q.days, i].sort(),
                      })
                    }
                    className={cn(
                      'size-8 rounded-full text-meta font-semibold',
                      q.days.includes(i)
                        ? 'bg-accent text-accent-fg'
                        : 'bg-surface-sunken text-text-muted',
                    )}
                  >
                    {d}
                  </button>
                ))}
                <span className="ml-2 self-center text-[11px] text-text-subtle">{q.timeZone}</span>
              </div>
            </li>
          ))}
        </ul>
        {list.length < QUIET_SCHEDULES_MAX ? (
          <div className="mt-2 flex flex-wrap gap-2">
            {[
              { name: 'Sleep', days: [0, 1, 2, 3, 4, 5, 6], start: '22:30', end: '07:00' },
              { name: 'Focus time', days: [1, 2, 3, 4, 5], start: '10:00', end: '12:00' },
              { name: 'Weekend', days: [0, 6], start: '00:00', end: '23:59' },
            ].map((t) => (
              <button
                key={t.name}
                type="button"
                onClick={() =>
                  save({
                    quietSchedules: [
                      ...list,
                      { id: `q-${Date.now().toString(36)}`, enabled: true, timeZone: tz, ...t },
                    ],
                  })
                }
                className="flex items-center gap-1.5 rounded-full border border-dashed border-border-strong px-3 py-1.5 text-meta text-text-muted hover:text-text"
              >
                <Plus className="size-3.5" aria-hidden /> {t.name}
              </button>
            ))}
          </div>
        ) : null}
      </Section>
      {peopleSlot}
      <Toggle
        title="Calls ring through do not disturb"
        hint="Incoming calls still ring during quiet hours and do not disturb."
        checked={prefs.callsBypassDnd}
        onChange={(v) => save({ callsBypassDnd: v })}
      />
      {onlineSlot}
      {chatsSlot}
    </>
  );
}
