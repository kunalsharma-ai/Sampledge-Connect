'use client';
import * as React from 'react';
import {
  CaseSensitive,
  Check,
  MessagesSquare,
  Monitor,
  Moon,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Sun,
} from 'lucide-react';
import {
  APP_FONTS,
  APPEARANCE_DEFAULTS,
  APPEARANCE_FONT_SIZES,
  DEFAULT_APPEARANCE,
  DEFAULT_DND_SCHEDULE,
  DEFAULT_NOTIFICATION_PREFS,
  MUTE_OPTIONS,
  NOTIFICATION_TONES,
  appFont,
  muteUntilFor,
  notificationCategoryInfo,
  type ConnectSection,
  type NotificationCategory,
} from '@sampledge/contracts';
import { PALETTES, THEMES, paletteTheme, type PaletteId } from '@sampledge/design-tokens';
import { Button, Switch, TimeSelect, cn, useToast } from '@sampledge/ui';
import { useAppearance } from '@/lib/appearance';
import { useTeenPrefs } from './teen-prefs';
import { usePreview } from '@/lib/call-sounds';
import { useConnect, useDashboardAlerts } from '@/lib/connect';
import { useAuth } from '@/lib/auth';
import { usePanelNews } from '@/lib/panel-news';
import { useNotificationPrefs } from '@/lib/notification-prefs';
import { useMyStatus } from '@/lib/status';
import { LanguagePicker } from '../language-picker';
import { LogoColours } from './look-logo';
import { openAppearanceStudio } from '@/lib/appearance-studio';
import { AppMock } from '../workspace/appearance/app-section';
import { Segmented } from '../workspace/appearance/controls';

const box = 'rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5';
const select =
  'h-10 min-w-0 rounded-md border border-border bg-surface px-2.5 text-label font-normal text-text disabled:opacity-50';

/** One setting. The switch has a column of its own, so a long name never runs into it. */
function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 py-3.5">
      <span className="min-w-0">
        <span className="block break-words text-label text-text">{label}</span>
        {hint ? <span className="block text-meta text-text-muted">{hint}</span> : null}
      </span>
      {children}
    </li>
  );
}

/** What a member of a panel can hear about, by the section it comes from. */
const KINDS: { id: NotificationCategory; label: string; from?: ConnectSection }[] = [
  { id: 'support', label: 'Support Team' },
  { id: 'messages', label: 'Messages', from: 'messages' },
  { id: 'mentions', label: 'Replies to you', from: 'messages' },
  { id: 'connections', label: 'Connection requests', from: 'network' },
  { id: 'celebrations', label: 'Birthday wishes for you', from: 'celebration' },
  { id: 'reminders', label: 'Calendar reminders', from: 'my-calendar' },
  { id: 'games', label: 'Games', from: 'games' },
  { id: 'community_posts', label: 'New Community Posts', from: 'community-posts' },
  { id: 'jobs', label: 'Jobs', from: 'jobs' },
  { id: 'benefits', label: 'Your rewards', from: 'rewards-benefits' },
  { id: 'streaks', label: 'Streaks', from: 'streaks-rewards' },
];

/** Shown where the dashboard passes its news on; off stops the pop-ups, the bell keeps them. */
function PanelNewsSwitch() {
  const news = usePanelNews(useAuth().session!.user.userId);
  if (!news.on) return null;
  return (
    <Row
      label="New surveys and profiles"
      hint="A small pop-up with a soft sound when your panel has something new for you, a few times a day at most and never at night. Off: it only waits in the bell. This is for this browser."
    >
      <Switch
        label="New surveys and profiles"
        checked={!news.muted}
        onChange={(v) => news.setMuted(!v)}
      />
    </Row>
  );
}

/** Teens play alone and hear from nobody else: the news of their panel and the answers of the Support Team. */
export function TeenNotificationPage() {
  const { prefs, save } = useTeenPrefs();
  const { toast } = useToast();
  const c = prefs.categories.support;
  return (
    <ul
      className={cn(box, 'divide-y divide-border py-1 sm:py-1')}
      data-testid="connect-notifications"
    >
      <Row
        label="Support Team"
        hint="A pop-up with a sound when the team answers you. Off: the answer waits for you under Support."
      >
        <Switch
          label="Support Team"
          checked={c.inApp || c.push}
          onChange={(on) =>
            void save({ categories: { support: { inApp: on, push: on } } }).catch((e: Error) =>
              toast({ title: 'That didn’t work', description: e.message, tone: 'danger' }),
            )
          }
        />
      </Row>
      <PanelNewsSwitch />
    </ul>
  );
}

/** Notifications and sounds of a member (docs/panel-network.md → Settings). */
export function NotificationPage() {
  const connect = useConnect()!;
  const { prefs, save } = useNotificationPrefs();
  const { status, setStatus, schedule, setSchedule, dnd } = useMyStatus();
  const browser = useDashboardAlerts();
  const preview = usePreview();
  const { toast } = useToast();
  const [volume, setVolume] = React.useState(prefs.volume);
  React.useEffect(() => setVolume(prefs.volume), [prefs.volume]);
  const muted = !!prefs.mutedUntil && Date.parse(prefs.mutedUntil) > Date.now();
  const manual = status.availability === 'dnd';
  const kinds = KINDS.filter((k) => !k.from || connect.has(k.from));
  const keepVolume = () => volume !== prefs.volume && save({ volume });
  const hear = (id: string) =>
    preview.playing === id ? preview.stop() : preview.play(id, prefs.volume);
  const restore = () => {
    const d = DEFAULT_NOTIFICATION_PREFS;
    save({
      sounds: d.sounds,
      volume: d.volume,
      popups: d.popups,
      showPreviews: d.showPreviews,
      vibrate: d.vibrate,
      categories: d.categories,
      content: d.content,
      timing: d.timing,
      look: d.look,
      quietSchedules: d.quietSchedules,
      mutedUntil: null,
      activeSoundProfile: null,
    });
    setSchedule({ ...DEFAULT_DND_SCHEDULE, timeZone: schedule.timeZone });
    if (manual) setStatus({ ...status, availability: 'auto' });
    toast({ title: 'Notifications are back to how they were at the start', tone: 'success' });
  };
  return (
    <div className="flex flex-col gap-4" data-testid="connect-notifications">
      <ul className={cn(box, 'divide-y divide-border py-1 sm:py-1')}>
        {browser.state !== 'none' ? (
          <Row
            label="On this browser"
            hint={
              browser.state === 'blocked'
                ? 'Your browser blocks notifications of your dashboard. Allow them in the browser’s site settings, then come back.'
                : browser.state === 'on'
                  ? 'You hear about new things also while your dashboard is closed.'
                  : 'Hear about new things also while your dashboard is closed. Your browser asks you once.'
            }
          >
            <Switch
              label="On this browser"
              checked={browser.state === 'on'}
              disabled={browser.state === 'blocked' || browser.state === 'busy'}
              onChange={(on) => browser.ask(on)}
            />
          </Row>
        ) : null}
        <Row label="Pop-ups" hint="In SampConnect and in your open dashboard.">
          <Switch label="Pop-ups" checked={prefs.popups} onChange={(v) => save({ popups: v })} />
        </Row>
        <PanelNewsSwitch />
        <Row
          label="Show what a message says"
          hint="Off: only that something came. Your dashboard and locked screen never show it."
        >
          <Switch
            label="Show what a message says"
            checked={prefs.showPreviews}
            onChange={(v) =>
              save({
                showPreviews: v,
                content: {
                  ...prefs.content,
                  previewMode: v ? DEFAULT_NOTIFICATION_PREFS.content.previewMode : 'hidden',
                },
              })
            }
          />
        </Row>
      </ul>

      <section className={box} aria-label="Quiet times">
        <h3 className="text-label font-semibold text-text">Quiet times</h3>
        <ul className="divide-y divide-border">
          <Row
            label="Do not disturb"
            hint={
              manual
                ? 'On. Nothing pops up or makes a sound; it all waits for you here.'
                : 'Nothing pops up or makes a sound until you turn it off.'
            }
          >
            <Switch
              label="Do not disturb"
              checked={manual}
              onChange={(v) =>
                setStatus({ ...status, availability: v ? 'dnd' : 'auto', expiresAt: null })
              }
            />
          </Row>
          <Row
            label="Mute for a while"
            hint={
              muted
                ? `Muted until ${new Date(prefs.mutedUntil!).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}.`
                : 'Turns itself off again.'
            }
          >
            {muted ? (
              <Button size="sm" variant="secondary" onClick={() => save({ mutedUntil: null })}>
                Unmute
              </Button>
            ) : (
              <select
                aria-label="Mute for a while"
                className={select}
                value=""
                onChange={(e) =>
                  e.target.value &&
                  save({
                    mutedUntil: muteUntilFor(e.target.value as (typeof MUTE_OPTIONS)[number]['id']),
                  })
                }
              >
                <option value="">Not muted</option>
                {MUTE_OPTIONS.filter((o) => o.id !== 'forever').map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            )}
          </Row>
          <Row
            label="Quiet hours every day"
            hint={
              schedule.enabled && dnd && !manual
                ? 'They are on right now.'
                : 'For your nights, for example.'
            }
          >
            <Switch
              label="Quiet hours every day"
              checked={schedule.enabled}
              onChange={(v) =>
                setSchedule({
                  ...schedule,
                  enabled: v,
                  days: [0, 1, 2, 3, 4, 5, 6],
                  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || schedule.timeZone,
                })
              }
            />
          </Row>
        </ul>
        {schedule.enabled ? (
          <div className="flex flex-wrap items-end gap-3 pt-1">
            {(['start', 'end'] as const).map((k) => (
              <label key={k} className="flex flex-col gap-1 text-meta text-text-muted">
                {k === 'start' ? 'From' : 'Until'}
                <TimeSelect
                  id={`quiet-${k}`}
                  value={schedule[k]}
                  onChange={(e) =>
                    e.target.value && setSchedule({ ...schedule, [k]: e.target.value })
                  }
                />
              </label>
            ))}
          </div>
        ) : null}
      </section>

      <section className={box} aria-label="Sounds">
        <h3 className="text-label font-semibold text-text">Sounds</h3>
        <ul className="divide-y divide-border">
          <Row label="Play a sound" hint="Your device’s silent mode always wins.">
            <Switch
              label="Play a sound"
              checked={prefs.sounds}
              onChange={(v) => save({ sounds: v })}
            />
          </Row>
          <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5">
            <label htmlFor="connect-volume" className="text-label text-text">
              Volume
            </label>
            <input
              id="connect-volume"
              type="range"
              min={0}
              max={100}
              step={5}
              value={volume}
              disabled={!prefs.sounds}
              aria-valuetext={`${volume}%`}
              onChange={(e) => setVolume(Number(e.target.value))}
              onPointerUp={keepVolume}
              onKeyUp={keepVolume}
              onBlur={keepVolume}
              className="h-2 min-w-32 flex-1 accent-accent disabled:opacity-50"
            />
            <span className="w-11 text-end text-meta tabular-nums text-text-muted">{volume}%</span>
          </li>
        </ul>
      </section>

      <section className={box} aria-label="What you hear about">
        <h3 className="text-label font-semibold text-text">What you hear about</h3>
        <p className="mt-0.5 text-meta text-text-muted">
          News about the safety of your account always reaches you. New posts, jobs, rewards and
          streaks make a sound only a few times a day and never at night. Likes, followers,
          birthdays and results wait in the bell.
        </p>
        <ul className="mt-1 divide-y divide-border">
          {kinds.map(({ id, label }) => {
            const c = prefs.categories[id];
            const on = c.inApp || c.push;
            const tone = NOTIFICATION_TONES.some((t) => t.id === c.sound) ? c.sound : 'none';
            const change = (p: Partial<typeof c>) =>
              save({ categories: { [id]: p }, activeSoundProfile: null });
            return (
              <li
                key={id}
                data-testid={`kind-${id}`}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-3.5 sm:grid-cols-[minmax(0,1fr)_auto_auto]"
              >
                <span className="min-w-0 break-words text-label text-text">{label}</span>
                <span className="order-last col-span-2 flex min-w-0 items-center gap-2 sm:order-none sm:col-span-1">
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    disabled={tone === 'none' || !on || !prefs.sounds}
                    aria-label={
                      preview.playing === tone
                        ? `Stop the sound for ${label}`
                        : `Hear the sound for ${label}`
                    }
                    onClick={() => hear(tone)}
                  >
                    {preview.playing === tone ? <Pause /> : <Play />}
                  </Button>
                  <select
                    aria-label={`Sound for ${label}`}
                    className={cn(select, 'flex-1 sm:w-36 sm:flex-none')}
                    value={tone}
                    disabled={!on || !prefs.sounds}
                    onChange={(e) => {
                      change({ sound: e.target.value as typeof c.sound });
                      preview.play(e.target.value, prefs.volume);
                    }}
                  >
                    <option value="none">No sound</option>
                    {NOTIFICATION_TONES.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </span>
                <Switch
                  label={label}
                  checked={on}
                  onChange={(v) =>
                    change({ inApp: v, push: v && !notificationCategoryInfo(id).pushOffByDefault })
                  }
                />
              </li>
            );
          })}
        </ul>
      </section>
      <Button variant="secondary" className="self-start" onClick={restore} data-testid="restore">
        <RotateCcw /> Restore default
      </Button>
    </div>
  );
}

const MODES = [
  { id: 'light', label: 'Light', icon: <Sun className="size-4" aria-hidden /> },
  { id: 'dark', label: 'Dark', icon: <Moon className="size-4" aria-hidden /> },
  { id: 'system', label: 'As my device', icon: <Monitor className="size-4" aria-hidden /> },
] as const;
/** Every colour theme of SampConnect; the first ones are the calmest. */
const COLOURS = Object.keys(PALETTES) as PaletteId[];
const SIZES = { small: 'Small', medium: 'Normal', large: 'Large', xlarge: 'Very large' };

/** Colours, light or dark, the logo, the icons and the size of the text. `menu`: the sections of this person; teens have none. */
export function LookPage({ menu, onIcons }: { menu?: string[]; onIcons?: () => void }) {
  const { appearance: a, choose } = useAppearance();
  const { toast } = useToast();
  const dark = a.mode === 'dark';
  return (
    <div className="flex flex-col gap-4" data-testid="connect-look">
      <section className={box} aria-label="Light or dark">
        <h3 className="mb-3 text-label font-semibold text-text">Light or dark</h3>
        <Segmented
          label="Light or dark"
          value={a.mode}
          options={[...MODES]}
          onChange={(mode) => choose({ mode, schedule: null })}
        />
      </section>
      <section className={box} aria-label="Colours">
        <h3 className="mb-3 text-label font-semibold text-text">Colours</h3>
        <div
          role="radiogroup"
          aria-label="Colours"
          className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-6 2xl:grid-cols-8"
        >
          {COLOURS.map((id) => {
            const on = a.palette === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => choose({ palette: id, presetId: null })}
                className={cn(
                  'min-w-0 rounded-xl border-2 p-1 text-start',
                  on ? 'border-accent' : 'border-transparent hover:border-border-strong',
                )}
              >
                <AppMock c={THEMES[paletteTheme(id, dark ? 'dark' : 'light')].colors} />
                <span className="flex items-center gap-1 px-1 pt-1.5 text-meta text-text">
                  <span className="truncate">{PALETTES[id].name}</span>
                  {on ? <Check className="size-3.5 shrink-0 text-accent" aria-hidden /> : null}
                </span>
              </button>
            );
          })}
        </div>
      </section>
      {menu ? (
        <>
          <section className={cn(box, 'flex flex-wrap items-center gap-4')} aria-label="Chats">
            <span className="min-w-0 flex-1 basis-60">
              <span className="block text-label font-semibold text-text">
                Chats and the whole app
              </span>
              <span className="block text-meta text-text-muted">
                Backgrounds, colours and your own themes, for all chats or for one, and a look of
                its own for every part of the screen.
              </span>
            </span>
            <span className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                onClick={() => openAppearanceStudio({ section: 'chat' })}
                data-testid="open-chat-themes"
              >
                <MessagesSquare /> Chat themes
              </Button>
              <Button
                variant="secondary"
                onClick={() => openAppearanceStudio({ section: 'zones' })}
                data-testid="open-app-look"
              >
                <Palette /> Theme Studio
              </Button>
            </span>
          </section>
          <LogoColours />
          {onIcons ? (
            <section className={cn(box, 'flex flex-wrap items-center gap-4')} aria-label="Icons">
              <span className="min-w-0 flex-1 basis-60">
                <span className="block text-label font-semibold text-text">Icons</span>
                <span className="block text-meta text-text-muted">
                  Themes, shapes, colours and movement of every icon, in the Iconverse Studio.
                </span>
              </span>
              <Button variant="secondary" onClick={onIcons} data-testid="open-studio">
                <Sparkles /> Open Iconverse Studio
              </Button>
            </section>
          ) : null}
        </>
      ) : null}
      <section className={cn(box, 'flex flex-wrap items-center gap-4')} aria-label="Font">
        <span className="min-w-0 flex-1 basis-60">
          <span className="block text-label font-semibold text-text">Font</span>
          <span className="block text-meta text-text-muted">
            Now {appFont(a.font).name}. Choose from {APP_FONTS.length} for the whole app.
          </span>
        </span>
        <Button
          variant="secondary"
          onClick={() => openAppearanceStudio({ section: 'app', tab: 'font' })}
          data-testid="open-fonts"
        >
          <CaseSensitive /> Choose a font
        </Button>
      </section>
      <section className={box} aria-label="Text size">
        <h3 className="mb-3 text-label font-semibold text-text">Text size</h3>
        <Segmented
          label="Text size"
          value={a.fontSize ?? APPEARANCE_DEFAULTS.fontSize}
          options={APPEARANCE_FONT_SIZES.map((id) => ({ id, label: SIZES[id] }))}
          onChange={(fontSize) => choose({ fontSize })}
        />
      </section>
      <Button
        variant="secondary"
        className="self-start"
        data-testid="restore"
        onClick={() => {
          choose({
            palette: DEFAULT_APPEARANCE.palette,
            mode: 'system',
            schedule: null,
            presetId: null,
            fontSize: null,
            font: null,
            appIcon: null,
            icons: null,
          });
          toast({ title: 'The look is back to how it was at the start', tone: 'success' });
        }}
      >
        <RotateCcw /> Restore default
      </Button>
    </div>
  );
}
