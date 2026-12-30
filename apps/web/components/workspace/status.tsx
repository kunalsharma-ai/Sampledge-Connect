'use client';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bookmark,
  Check,
  ChevronDown,
  LifeBuoy,
  LogOut,
  Moon,
  Pencil,
  QrCode,
  RotateCcw,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  AVAILABILITIES,
  PRESENCE_AUDIENCES,
  PRESENCE_AUDIENCE_LABEL,
  PRESENCE_LABEL,
  type Availability,
  type DndSchedule,
  type PresenceStatus,
} from '@sampledge/contracts';
import {
  Switch,
  Avatar,
  PresenceBadge,
  Button,
  Card,
  Dialog,
  DialogContent,
  Field,
  Input,
  Tooltip,
  cn,
  useToast,
  TimeSelect,
} from '@sampledge/ui';
import {
  AVAILABILITY_LABEL,
  CLEAR_AFTER,
  clearAfterToDate,
  useMyStatus,
  type ClearAfter,
} from '@/lib/status';
import { FeatureHelp } from '../feature-help';
import { useProfileViewer } from '../profile/profile-viewer';
import { usePresence, usePresenceLine, usePresenceSettings } from '@/lib/presence';
import { useAuth } from '@/lib/auth';
import { isConnect } from '@/lib/connect-mode';
import { SectionIcon } from '../section/section-identity';

/** The badge each choice shows (automatic shows what you are right now). */
const BADGE: Record<Exclude<Availability, 'auto'>, PresenceStatus> = {
  available: 'available',
  busy: 'busy',
  dnd: 'dnd',
  brb: 'brb',
  away: 'away',
  offline: 'offline',
};
const HINT: Record<Availability, string> = {
  auto: 'Follows what you do: Available when you use SampConnect, Away when you don’t',
  available: 'Shown as available even when you step away',
  busy: 'Shown as busy. Notifications still arrive',
  dnd: 'No push notifications. Everything still lands here',
  brb: 'Shown as be right back',
  away: 'Shown as away while you’re connected',
  offline: 'Others see you as offline; your last seen stays put',
};
/** Teams order for the menu. */
const MENU_ORDER: Exclude<Availability, 'auto'>[] = [
  'available',
  'busy',
  'dnd',
  'brb',
  'away',
  'offline',
];
const DURATIONS = [
  { id: 'never', label: 'Until I change it' },
  { id: '30m', label: '30 minutes' },
  { id: '1h', label: '1 hour' },
  { id: '2h', label: '2 hours' },
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This week' },
] as const;
type Duration = (typeof DURATIONS)[number]['id'];
const durationToDate = (d: Duration): string | null =>
  d === '2h' ? new Date(Date.now() + 2 * 3600_000).toISOString() : clearAfterToDate(d);

const PRESETS: { emoji: string; text: string; clear: ClearAfter; availability?: Availability }[] = [
  { emoji: '📅', text: 'In a meeting', clear: '1h', availability: 'busy' },
  { emoji: '🎯', text: 'Focusing', clear: '4h', availability: 'dnd' },
  { emoji: '🚗', text: 'Commuting', clear: '30m' },
  { emoji: '🤒', text: 'Out sick', clear: 'today', availability: 'away' },
  { emoji: '🌴', text: 'On vacation', clear: 'week', availability: 'away' },
  { emoji: '🏠', text: 'Working remotely', clear: 'today' },
];

/** In a panel people are here as themselves, not at work. */
const CONNECT_PRESETS: typeof PRESETS = [
  { emoji: '😊', text: 'Happy to chat', clear: 'today', availability: 'available' },
  { emoji: '🎯', text: 'Busy right now', clear: '1h', availability: 'busy' },
  { emoji: '🎮', text: 'Playing games', clear: '1h' },
  { emoji: '📚', text: 'Learning', clear: '4h' },
  { emoji: '🌴', text: 'On holiday', clear: 'week', availability: 'away' },
  { emoji: '🎉', text: 'Celebrating', clear: 'today' },
];

const EMOJIS = ['💬', '📅', '🎯', '🚗', '🍽️', '🤒', '🌴', '🏠', '✈️', '🎧', '📞', '☕'];

function untilLabel(iso: string | null) {
  if (!iso) return null;
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return `until ${d.toLocaleString([], sameDay ? { hour: 'numeric', minute: '2-digit' } : { weekday: 'short', hour: 'numeric', minute: '2-digit' })}`;
}

/** One plain row of the account menu. */
function MenuRow({
  icon: Icon,
  label,
  hint,
  onClick,
  testId,
  tone,
  trailing,
  section,
}: {
  icon: React.ComponentType<{ className?: string }>;
  /** Draws the icon as that section's 3D tile (same look as the side bar). */
  section?: string;
  label: string;
  hint?: string;
  onClick: () => void;
  testId?: string;
  tone?: 'danger';
  trailing?: React.ReactNode;
}) {
  return (
    <button
      role="menuitem"
      data-testid={testId}
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left hover:bg-surface-raised',
        tone === 'danger' ? 'text-danger' : 'text-text',
      )}
    >
      {section ? (
        <SectionIcon section={section} icon={Icon as LucideIcon} size={24} />
      ) : (
        <Icon className={cn('size-4 shrink-0', tone === 'danger' ? '' : 'text-text-muted')} />
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-label">{label}</span>
        {hint ? <span className="block truncate text-meta text-text-subtle">{hint}</span> : null}
      </span>
      {trailing}
    </button>
  );
}

/**
 * Your account at the bottom of the side bar (photo, name and availability). One click opens
 * the account menu: your profile, Scan Profile, status message, availability, Saved, Settings,
 * Help and Sign out. This is the only place for them: there are no Profile or Scan Profile items
 * in the menu, in Work or Network (docs/navigation.md). Every status change works offline
 * (queued) and reaches your other devices and everyone else live.
 */
export function StatusMenu({
  userName,
  userAvatar,
  expanded,
  onOpenSettings,
  onOpenProfile,
  onOpenScanProfile,
  onOpenSaved,
  onOpenHelp,
  onSignOut,
}: {
  userName: string;
  userAvatar?: string | null;
  expanded: boolean;
  onOpenSettings: () => void;
  /** Your full profile (where you edit it). */
  onOpenProfile?: () => void;
  /** Your Scan Profile card (a tab of your profile). */
  onOpenScanProfile?: () => void;
  onOpenSaved?: () => void;
  onOpenHelp?: () => void;
  onSignOut?: () => void;
}) {
  const { status, dnd, schedule, setStatus } = useMyStatus();
  const { openProfile } = useProfileViewer();
  const { session } = useAuth();
  const ownId = session?.user.userId;
  const me = session!.user.userId;
  const live = usePresence(me);
  const line = usePresenceLine(me);
  const [open, setOpen] = React.useState(false);
  const [showAvailability, setShowAvailability] = React.useState(false);
  const openMine = () => (onOpenProfile ? onOpenProfile() : openProfile(me));
  const [editing, setEditing] = React.useState(false);
  const [duration, setDuration] = React.useState<Duration>('never');
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return setShowAvailability(false);
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // What others see right now (the server's own view of you), else your choice.
  const dot: PresenceStatus =
    live?.status ??
    (status.availability === 'auto' ? (dnd ? 'dnd' : 'available') : BADGE[status.availability]);
  const label = live?.inCall && dot === 'busy' ? 'In a call' : PRESENCE_LABEL[dot];
  const scheduledQuiet = dnd && status.availability !== 'dnd';
  const custom = status.text || status.emoji;
  const availabilityText = status.availability === 'offline' ? 'Appear offline' : label;
  const wrapTip = (node: React.ReactElement) =>
    expanded ? node : <Tooltip content={`${userName} · ${availabilityText}`}>{node}</Tooltip>;
  const go = (f?: () => void) => () => {
    setOpen(false);
    f?.();
  };

  return (
    <div ref={ref} className="relative min-w-0 flex-1">
      {wrapTip(
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-haspopup="menu"
          // Expanded, the visible name and status are the button's name (WCAG 2.5.3); collapsed,
          // only the photo shows, so the name comes from screen-reader-only text below (not an
          // aria-label, which would not contain the photo's visible initials).
          data-testid="account-button"
          className={cn(
            'group flex w-full min-w-0 items-center rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
            expanded ? 'gap-2.5 px-1.5 py-1 hover:bg-surface-raised' : 'justify-center p-0.5',
            open && 'bg-surface-raised',
          )}
        >
          <span className="relative shrink-0" aria-hidden>
            <Avatar
              name={userName}
              who={ownId}
              src={userAvatar}
              size="sm"
              presence={dot}
              presenceLabel={availabilityText}
            />
          </span>
          {expanded ? null : (
            <span className="sr-only">
              {`${userName}, ${availabilityText}${status.text ? `, ${status.text}` : ''}. Open your account menu`}
            </span>
          )}
          {expanded ? (
            <>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-label text-text" data-testid="my-name">
                  {userName}
                </span>
                <span className="block truncate text-meta text-text-subtle">
                  {custom ? `${status.emoji ?? ''} ${status.text ?? ''}`.trim() : availabilityText}
                </span>
              </span>
              <ChevronDown
                className={cn(
                  'size-3.5 shrink-0 text-text-subtle transition-transform',
                  open && 'rotate-180',
                )}
                aria-hidden
              />
              <span className="sr-only">, open your account menu</span>
            </>
          ) : null}
        </button>,
      )}
      <AnimatePresence>
        {open ? (
          <motion.div
            role="menu"
            aria-label="Your account"
            data-testid="account-menu"
            initial={{ opacity: 0, y: 4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.12 }}
            className="absolute bottom-full left-0 z-50 mb-2 max-h-[calc(100dvh-80px)] w-72 overflow-y-auto rounded-lg border border-border bg-surface p-1 shadow-lg"
          >
            <button
              role="menuitem"
              data-testid="open-my-profile"
              onClick={go(openMine)}
              className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left hover:bg-surface-raised"
            >
              <Avatar name={userName} who={ownId} src={userAvatar} size="md" presence={dot} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-label font-semibold text-text">
                  {userName}
                </span>
                <span className="block text-meta text-accent">View profile</span>
              </span>
            </button>
            {onOpenScanProfile ? (
              <MenuRow
                icon={QrCode}
                section="profile"
                label="Scan Profile"
                hint="Your QR code card to share"
                testId="open-scan-profile"
                onClick={go(onOpenScanProfile)}
              />
            ) : null}
            <div className="my-1 border-t border-border" />
            <button
              role="menuitem"
              onClick={go(() => setEditing(true))}
              data-testid="set-status-message"
              className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left hover:bg-surface-raised"
            >
              <span className="w-4 text-center text-[15px]" aria-hidden>
                {status.emoji ?? '💬'}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-label text-text">
                  {status.text ?? 'Set a status message'}
                </span>
                {status.expiresAt ? (
                  <span className="block text-meta text-text-subtle">
                    Clears {untilLabel(status.expiresAt)?.replace(/^until /, 'at ')}
                  </span>
                ) : null}
              </span>
              <Pencil className="size-3.5 text-text-subtle" aria-hidden />
            </button>
            <button
              role="menuitem"
              aria-expanded={showAvailability}
              data-testid="status-button"
              onClick={() => setShowAvailability((v) => !v)}
              className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left hover:bg-surface-raised"
            >
              <PresenceBadge status={dot} size="md" className="mx-0.5" />
              <span className="min-w-0 flex-1">
                <span className="block text-label text-text">{availabilityText}</span>
                <span className="block truncate text-meta text-text-subtle">
                  {status.availability === 'auto'
                    ? `Automatic · ${line ?? 'Available now'}`
                    : status.expiresAt
                      ? `Availability ${untilLabel(status.expiresAt)}`
                      : 'Availability'}
                </span>
              </span>
              <ChevronDown
                className={cn(
                  'size-3.5 text-text-subtle transition-transform',
                  showAvailability && 'rotate-180',
                )}
                aria-hidden
              />
            </button>
            {showAvailability ? (
              <div className="ms-3 border-s border-border ps-1" data-testid="availability-options">
                <div className="flex items-center justify-end gap-2 px-2.5 py-1">
                  <label className="flex items-center gap-1 text-meta text-text-subtle">
                    Keep it for
                    <select
                      value={duration}
                      onChange={(e) => setDuration(e.target.value as Duration)}
                      aria-label="Keep it for"
                      data-testid="presence-duration"
                      className="rounded-sm border border-border bg-surface px-1 py-0.5 text-meta text-text"
                    >
                      {DURATIONS.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {MENU_ORDER.map((a) => (
                  <button
                    key={a}
                    role="menuitemradio"
                    aria-checked={status.availability === a}
                    data-testid={`presence-${a}`}
                    title={HINT[a]}
                    onClick={go(() =>
                      setStatus({
                        ...status,
                        availability: a,
                        expiresAt: durationToDate(duration),
                      }),
                    )}
                    className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left hover:bg-surface-raised"
                  >
                    <PresenceBadge status={BADGE[a]} size="md" />
                    <span className="min-w-0 flex-1 text-label text-text">
                      {AVAILABILITY_LABEL[a]}
                    </span>
                    {status.availability === a ? (
                      <Check className="size-4 text-accent" aria-hidden />
                    ) : null}
                  </button>
                ))}
                {status.availability !== 'auto' ? (
                  <MenuRow
                    icon={RotateCcw}
                    label="Reset status"
                    testId="presence-reset"
                    hint={
                      status.expiresAt
                        ? `Goes back to automatic ${untilLabel(status.expiresAt)?.replace(/^until /, 'at ')}`
                        : 'Back to automatic'
                    }
                    onClick={go(() =>
                      setStatus({
                        ...status,
                        availability: 'auto',
                        expiresAt: status.text ? status.expiresAt : null,
                      }),
                    )}
                  />
                ) : null}
                <MenuRow
                  icon={Moon}
                  label="Quiet hours, privacy & Away delay"
                  hint={
                    scheduledQuiet
                      ? `On now, until ${schedule.end}`
                      : schedule.enabled
                        ? `${schedule.start}–${schedule.end}, ${dayList(schedule.days)}`
                        : 'Off'
                  }
                  onClick={go(onOpenSettings)}
                />
              </div>
            ) : null}
            {custom || status.availability !== 'auto' ? (
              <MenuRow
                icon={X}
                label="Clear status"
                onClick={go(() =>
                  setStatus({ availability: 'auto', emoji: null, text: null, expiresAt: null }),
                )}
              />
            ) : null}
            <div className="my-1 border-t border-border" />
            {onOpenSaved ? (
              <MenuRow
                icon={Bookmark}
                section="saved"
                label="Saved"
                testId="open-saved"
                onClick={go(onOpenSaved)}
              />
            ) : null}
            <MenuRow
              icon={Settings}
              section="settings"
              label="Settings"
              testId="open-settings"
              onClick={go(onOpenSettings)}
            />
            {onOpenHelp ? (
              <MenuRow
                icon={LifeBuoy}
                section="help"
                label="Help & feedback"
                testId="open-help"
                onClick={go(onOpenHelp)}
              />
            ) : null}
            {onSignOut ? (
              <>
                <div className="my-1 border-t border-border" />
                <MenuRow
                  icon={LogOut}
                  label="Sign out"
                  tone="danger"
                  testId="sign-out"
                  onClick={go(onSignOut)}
                />
              </>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
      <StatusDialog open={editing} onOpenChange={setEditing} />
    </div>
  );
}

const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function dayList(days: number[]) {
  const s = [...days].sort().join(',');
  if (s === '1,2,3,4,5') return 'weekdays';
  if (s === '0,1,2,3,4,5,6') return 'every day';
  if (s === '0,6') return 'weekends';
  return days.length
    ? [...days]
        .sort()
        .map((d) => DAY_SHORT[d])
        .join(', ')
    : 'no days';
}

/** Custom status: emoji, text, availability and when it clears itself. */
export function StatusDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const { status, setStatus } = useMyStatus();
  const [emoji, setEmoji] = React.useState<string | null>(null);
  const [text, setText] = React.useState('');
  const [availability, setAvailability] = React.useState<Availability>('auto');
  const [clear, setClear] = React.useState<ClearAfter>('today');
  React.useEffect(() => {
    if (!open) return;
    setEmoji(status.emoji);
    setText(status.text ?? '');
    setAvailability(status.availability);
    setClear(status.expiresAt ? 'today' : status.text ? 'never' : 'today');
    // Only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Set a status"
        description={
          isConnect()
            ? 'Your connections see it next to your name.'
            : 'People see it next to your name across SampConnect.'
        }
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            setStatus({
              availability,
              emoji: text.trim() || emoji ? (emoji ?? '💬') : null,
              text: text.trim() || null,
              expiresAt: clearAfterToDate(clear),
            });
            onOpenChange(false);
          }}
        >
          <div className="flex items-center gap-2">
            <EmojiPicker value={emoji} onChange={setEmoji} />
            <Input
              aria-label="Status message"
              placeholder="What’s your status?"
              value={text}
              maxLength={100}
              onChange={(e) => setText(e.target.value)}
              autoFocus
            />
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Suggestions">
            {(isConnect() ? CONNECT_PRESETS : PRESETS).map((p) => (
              <button
                key={p.text}
                type="button"
                onClick={() => {
                  setEmoji(p.emoji);
                  setText(p.text);
                  setClear(p.clear);
                  if (p.availability) setAvailability(p.availability);
                }}
                className="rounded-full border border-border px-2.5 py-1 text-meta text-text hover:border-accent hover:bg-accent-soft/40"
              >
                <span aria-hidden>{p.emoji}</span> {p.text}
              </button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Availability" htmlFor="status-availability">
              <select
                id="status-availability"
                value={availability}
                onChange={(e) => setAvailability(e.target.value as Availability)}
                className="h-10 w-full rounded-md border border-border bg-surface px-3 text-body text-text"
              >
                {AVAILABILITIES.map((a) => (
                  <option key={a} value={a}>
                    {AVAILABILITY_LABEL[a]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Clear after" htmlFor="status-clear">
              <select
                id="status-clear"
                value={clear}
                onChange={(e) => setClear(e.target.value as ClearAfter)}
                className="h-10 w-full rounded-md border border-border bg-surface px-3 text-body text-text"
              >
                {CLEAR_AFTER.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">Save status</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EmojiPicker({ value, onChange }: { value: string | null; onChange: (e: string) => void }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Choose an emoji"
        aria-expanded={open}
        className="flex size-10 items-center justify-center rounded-md border border-border text-[18px] hover:bg-surface-raised"
      >
        {value ?? '💬'}
      </button>
      {open ? (
        <div
          role="listbox"
          aria-label="Emoji"
          className="absolute left-0 top-full z-50 mt-1 grid w-48 grid-cols-6 gap-1 rounded-lg border border-border bg-surface p-1.5 shadow-lg"
        >
          {EMOJIS.map((e) => (
            <button
              key={e}
              type="button"
              role="option"
              aria-selected={e === value}
              onClick={() => {
                onChange(e);
                setOpen(false);
              }}
              className={cn(
                'flex size-7 items-center justify-center rounded text-[16px] hover:bg-surface-raised',
                e === value && 'bg-accent-soft',
              )}
            >
              {e}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Settings card: recurring quiet hours in your time zone. */
export function QuietHoursCard() {
  const { schedule, setSchedule, dnd, status } = useMyStatus();
  const { toast } = useToast();
  const [draft, setDraft] = React.useState<DndSchedule>(schedule);
  const key = JSON.stringify(schedule);
  React.useEffect(() => setDraft(schedule), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const zones = React.useMemo(() => {
    try {
      return (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf(
        'timeZone',
      );
    } catch {
      return [schedule.timeZone];
    }
  }, [schedule.timeZone]);
  const changed = JSON.stringify(draft) !== key;
  const quietNow = dnd && status.availability !== 'dnd';

  return (
    <Card className="mt-6 p-5" data-testid="quiet-hours">
      <div className="flex items-start gap-3">
        <Moon className="mt-0.5 size-5 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <h3 className="text-label text-text">Quiet hours</h3>
            {isConnect() ? null : <FeatureHelp id="presence" size="sm" inDialog />}
          </div>
          <p className="mt-0.5 text-meta text-text-subtle">
            Do not disturb on a schedule. No push notifications during these hours; messages,
            mentions and calls still show in the app. Applies on every device.
          </p>
        </div>
        <Switch
          checked={draft.enabled}
          label="Quiet hours"
          onChange={() => setDraft({ ...draft, enabled: !draft.enabled })}
        />
      </div>
      <fieldset
        disabled={!draft.enabled}
        className={cn('mt-4 grid gap-4', !draft.enabled && 'opacity-60')}
      >
        <div role="group" aria-label="Days" className="flex flex-wrap gap-1.5">
          {DAY_SHORT.map((d, i) => {
            const on = draft.days.includes(i);
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                onClick={() =>
                  setDraft({
                    ...draft,
                    days: on
                      ? draft.days.filter((x) => x !== i)
                      : [...draft.days, i].sort((a, b) => a - b),
                  })
                }
                className={cn(
                  'h-8 min-w-11 rounded-full border px-3 text-meta font-medium',
                  on
                    ? 'border-accent bg-accent text-accent-fg'
                    : 'border-border text-text hover:bg-surface-raised',
                )}
              >
                {d}
              </button>
            );
          })}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="From" htmlFor="quiet-start">
            <TimeSelect
              id="quiet-start"
              value={draft.start}
              onChange={(e) => e.target.value && setDraft({ ...draft, start: e.target.value })}
            />
          </Field>
          <Field label="Until" htmlFor="quiet-end">
            <TimeSelect
              id="quiet-end"
              value={draft.end}
              onChange={(e) => e.target.value && setDraft({ ...draft, end: e.target.value })}
            />
          </Field>
          <Field label="Time zone" htmlFor="quiet-zone">
            <select
              id="quiet-zone"
              value={draft.timeZone}
              onChange={(e) => setDraft({ ...draft, timeZone: e.target.value })}
              className="h-10 w-full rounded-md border border-border bg-surface px-3 text-body text-text"
            >
              {(zones.includes(draft.timeZone) ? zones : [draft.timeZone, ...zones]).map((z) => (
                <option key={z} value={z}>
                  {z.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </fieldset>
      <div className="mt-4 flex items-center justify-between gap-3">
        <p className="text-meta text-text-muted" aria-live="polite">
          {quietNow
            ? 'Quiet hours are on right now.'
            : draft.end < draft.start && draft.enabled
              ? 'Runs past midnight.'
              : ''}
        </p>
        <Button
          size="sm"
          disabled={!changed}
          onClick={() => {
            setSchedule(draft);
            toast({ title: 'Quiet hours saved', tone: 'success' });
          }}
        >
          Save quiet hours
        </Button>
      </div>
    </Card>
  );
}

/** Settings card: your status, for screens without the navigation rail (phones). */
export function StatusCard() {
  const { status, dnd, setStatus } = useMyStatus();
  const [editing, setEditing] = React.useState(false);
  const custom = status.text || status.emoji;
  return (
    <Card className="mt-6 flex items-center gap-3 p-5" data-testid="status-card">
      <span className="text-[20px]" aria-hidden>
        {status.emoji ?? '💬'}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="text-label text-text">Status</h3>
          {isConnect() ? null : <FeatureHelp id="presence" size="sm" inDialog />}
        </div>
        <p className="truncate text-meta text-text-subtle">
          {custom ? status.text : 'No status message'} ·{' '}
          {status.availability === 'auto'
            ? dnd
              ? 'Do not disturb'
              : 'Automatic'
            : AVAILABILITY_LABEL[status.availability]}
          {status.expiresAt ? ` · ${untilLabel(status.expiresAt)}` : ''}
        </p>
      </div>
      {custom || status.availability !== 'auto' ? (
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            setStatus({ availability: 'auto', emoji: null, text: null, expiresAt: null })
          }
        >
          Clear
        </Button>
      ) : null}
      <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
        Set status
      </Button>
      <StatusDialog open={editing} onOpenChange={setEditing} />
    </Card>
  );
}

const AUDIENCE_ROWS = [
  {
    key: 'showOnline',
    label: 'Who can see my online status',
    hint: 'The coloured badge on your photo. People you hide it from see no badge at all.',
  },
  {
    key: 'showLastSeen',
    label: 'Who can see my last seen',
    hint: '“Last seen today at 10:45 AM” while you’re offline.',
  },
  {
    key: 'showActive',
    label: 'Who can see when I was last active',
    hint: '“Away · active 12 min ago” while you’re online but not using SampConnect.',
  },
  {
    key: 'showTyping',
    label: 'Who can see when I’m typing',
    hint: 'The animated dots in a chat while you write. Only people in that chat, never blocked people.',
  },
] as const;

const AWAY_CHOICES = [1, 2, 5, 10, 15, 30, 60];

/**
 * Privacy & presence: who sees your badge, last seen and activity, and how long before you
 * show as Away. Enforced by the server; synced to your other devices.
 */
export function PresencePrivacyCard() {
  const { settings, setSettings } = usePresenceSettings();
  return (
    <Card className="mt-6 p-5" data-testid="presence-privacy">
      <div className="flex min-w-0 items-center gap-2">
        <ShieldCheck className="size-4 text-accent" aria-hidden />
        <h3 className="text-label text-text">Privacy & presence</h3>
        {isConnect() ? null : <FeatureHelp id="presence" size="sm" inDialog />}
      </div>
      <p className="mt-1 text-meta text-text-subtle">
        {isConnect()
          ? 'Contacts are people you have a chat with. You always see your own.'
          : 'Connections are your colleagues here (guests aren’t) or your SampConnect Network connections; contacts are people you have a direct chat with. You always see your own.'}
      </p>
      <div className="mt-4 space-y-4">
        {AUDIENCE_ROWS.map((r) => (
          <div key={r.key} className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-center">
            <div className="min-w-0">
              <p className="text-label text-text">{r.label}</p>
              <p className="text-meta text-text-subtle">{r.hint}</p>
            </div>
            <div
              role="radiogroup"
              aria-label={r.label}
              className="flex flex-wrap gap-1 rounded-lg border border-border bg-surface-sunken p-1"
            >
              {PRESENCE_AUDIENCES.map((a) => (
                <button
                  key={a}
                  type="button"
                  role="radio"
                  aria-checked={settings[r.key] === a}
                  onClick={() => setSettings({ ...settings, [r.key]: a })}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-meta transition-colors',
                    settings[r.key] === a
                      ? 'bg-surface text-text shadow-sm'
                      : 'text-text-muted hover:text-text',
                  )}
                >
                  {PRESENCE_AUDIENCE_LABEL[a]}
                </button>
              ))}
            </div>
          </div>
        ))}
        <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-center">
          <div className="min-w-0">
            <p className="text-label text-text">Read receipts</p>
            <p className="text-meta text-text-subtle">
              Off: people see your messages as delivered, not seen, and you don’t see when they read
              yours either. Unread counts and your own devices aren’t affected.
            </p>
          </div>
          <Switch
            checked={settings.readReceipts !== false}
            label="Read receipts"
            onChange={() =>
              setSettings({ ...settings, readReceipts: settings.readReceipts === false })
            }
          />
        </div>
        <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-center">
          <div className="min-w-0">
            <p className="text-label text-text">Show me as Away after</p>
            <p className="text-meta text-text-subtle">
              Without using SampConnect on any device. A hidden tab counts as not using it.
            </p>
          </div>
          <select
            aria-label="Show me as Away after"
            value={settings.awayAfterMinutes}
            onChange={(e) => setSettings({ ...settings, awayAfterMinutes: Number(e.target.value) })}
            className="h-9 rounded-md border border-border bg-surface px-2 text-label text-text"
          >
            {AWAY_CHOICES.map((m) => (
              <option key={m} value={m}>
                {m < 60 ? `${m} minute${m === 1 ? '' : 's'}` : '1 hour'}
              </option>
            ))}
          </select>
        </div>
      </div>
    </Card>
  );
}
