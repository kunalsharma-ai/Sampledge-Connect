'use client';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bookmark,
  Download,
  Eye,
  EyeOff,
  FileText,
  Flame,
  Hourglass,
  Image as ImageIcon,
  Lock,
  Mic,
  MessageSquare,
  Music,
  Repeat,
  Share2,
  Timer,
  Video,
  X,
} from 'lucide-react';
import {
  TEMPORARY_EXPIRY_PRESETS,
  TEMPORARY_KIND_LABEL,
  TEMPORARY_MAX_VIEWS,
  TEMPORARY_MODE_INFO,
  TEMPORARY_MODES,
  TEMPORARY_VIEW_SECONDS_PRESETS,
  myTemporaryState,
  temporaryOf,
  type Message,
  type TemporaryContentKind,
  type TemporaryInfo,
  type TemporaryMode,
  type TemporaryOptions,
  type TemporaryView,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { Button, Dialog, DialogContent, Tooltip, cn, useToast } from '@sampledge/ui';
import { apiRequest, ApiFailure } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toApiUrl } from '@/lib/config';
import type { DirectoryEntry } from '@/lib/engine';
import { MessageText } from './message-parts';
import { nameOf } from './helpers';

/**
 * Temporary messages (docs/temporary-messages.md): the composer's picker, the sealed bubble and
 * the viewer. The server enforces every limit; this only shows them.
 */

const KIND_ICON: Record<TemporaryContentKind, typeof ImageIcon> = {
  text: MessageSquare,
  image: ImageIcon,
  video: Video,
  audio: Music,
  voice: Mic,
  document: FileText,
};

const MODE_ICON: Record<TemporaryMode, typeof Eye> = {
  once: Eye,
  limited: Repeat,
  timed: Timer,
  expiring: Hourglass,
};

export const DEFAULT_TEMPORARY: Record<TemporaryMode, TemporaryOptions> = {
  once: { mode: 'once' },
  limited: { mode: 'limited', maxViews: 3 },
  timed: { mode: 'timed', viewSeconds: 10 },
  expiring: { mode: 'expiring', expiresInSeconds: 86_400 },
};

/** "View once", "3 views", "10s", "24 hours": what the composer pill says. */
export function temporaryShort(o: TemporaryOptions): string {
  if (o.mode === 'once') return 'View once';
  if (o.mode === 'limited') return `${o.maxViews ?? 2} views`;
  if (o.mode === 'timed') return `${o.viewSeconds ?? 10}s view`;
  const p = TEMPORARY_EXPIRY_PRESETS.find((x) => x.seconds === o.expiresInSeconds);
  return `Expires ${p ? p.label : 'later'}`;
}

// ---------- composer ----------

/** The timer button in the composer: picks a mode and what recipients may do. */
export function TemporaryPicker({
  value,
  onChange,
  disabled,
}: {
  value: TemporaryOptions | null;
  onChange: (v: TemporaryOptions | null) => void;
  disabled?: string | null;
}) {
  const t = useT();
  const [open, setOpen] = React.useState(false);
  const box = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  const set = (p: Partial<TemporaryOptions>) => value && onChange({ ...value, ...p });

  return (
    <div className="relative" ref={box}>
      <Tooltip content={disabled ?? t('Temporary message')} side="top">
        <span>
          <button
            type="button"
            aria-label={t('Temporary message')}
            aria-expanded={open}
            data-testid="temporary-button"
            disabled={!!disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setOpen((o) => !o)}
            className={cn(
              'relative flex size-8 items-center justify-center rounded-sm text-text-muted hover:bg-surface hover:text-text disabled:opacity-40 disabled:hover:bg-transparent',
              value &&
                'bg-gradient-to-br from-fuchsia-500 to-orange-400 text-white hover:text-white',
            )}
          >
            <Flame className="size-4" />
          </button>
        </span>
      </Tooltip>
      <AnimatePresence>
        {open ? (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.16 }}
            role="dialog"
            aria-label={t('Temporary message')}
            data-testid="temporary-picker"
            className="absolute bottom-10 left-0 z-30 w-[min(340px,calc(100vw-2rem))] overflow-hidden rounded-xl border border-border bg-surface shadow-lg"
          >
            <div className="bg-gradient-to-br from-fuchsia-500/15 via-orange-400/10 to-transparent px-4 pb-3 pt-3.5">
              <p className="flex items-center gap-2 text-label font-semibold text-text">
                <Flame className="size-4 text-orange-500" /> {t('Temporary message')}
              </p>
              <p className="mt-0.5 text-meta text-text-muted">
                {t('Text, photos, videos, audio and files. The server enforces the limits.')}
              </p>
            </div>
            <div className="flex flex-col gap-1 p-2" role="radiogroup">
              <ModeRow
                active={!value}
                icon={MessageSquare}
                label={t('Standard')}
                description={t('Stays like any other message.')}
                onPick={() => onChange(null)}
              />
              {TEMPORARY_MODES.map((m) => (
                <ModeRow
                  key={m}
                  active={value?.mode === m}
                  icon={MODE_ICON[m]}
                  label={t(TEMPORARY_MODE_INFO[m].label)}
                  description={t(TEMPORARY_MODE_INFO[m].description)}
                  onPick={() =>
                    onChange(
                      value?.mode === m
                        ? value
                        : {
                            ...DEFAULT_TEMPORARY[m],
                            allowReplay: value?.allowReplay,
                            allowDownload: value?.allowDownload,
                            allowForward: value?.allowForward,
                            allowSave: value?.allowSave,
                          },
                    )
                  }
                />
              ))}
            </div>
            {value ? (
              <div className="flex flex-col gap-3 border-t border-border px-4 py-3">
                {value.mode === 'limited' ? (
                  <Stepper
                    label={t('Views')}
                    value={value.maxViews ?? 2}
                    min={2}
                    max={TEMPORARY_MAX_VIEWS}
                    onChange={(n) => set({ maxViews: n })}
                  />
                ) : null}
                {value.mode === 'timed' ? (
                  <Chips
                    label={t('Seconds per view')}
                    options={TEMPORARY_VIEW_SECONDS_PRESETS.map((s) => ({
                      value: s,
                      label: `${s}s`,
                    }))}
                    value={value.viewSeconds ?? 10}
                    onChange={(s) => set({ viewSeconds: s })}
                  />
                ) : null}
                <Chips
                  label={
                    value.mode === 'expiring'
                      ? t('Expires after')
                      : t('If not opened, expires after')
                  }
                  options={TEMPORARY_EXPIRY_PRESETS.map((p) => ({
                    value: p.seconds,
                    label: t(p.label),
                  }))}
                  value={
                    value.expiresInSeconds ?? (value.mode === 'expiring' ? 86_400 : 30 * 86_400)
                  }
                  onChange={(s) => set({ expiresInSeconds: s })}
                />
                <div className="grid grid-cols-2 gap-1.5">
                  {value.mode !== 'expiring' ? (
                    <Toggle
                      icon={Repeat}
                      label={t('Allow replay')}
                      on={!!value.allowReplay}
                      onChange={(v) => set({ allowReplay: v })}
                    />
                  ) : null}
                  <Toggle
                    icon={Download}
                    label={t('Allow download')}
                    on={!!value.allowDownload}
                    onChange={(v) => set({ allowDownload: v })}
                  />
                  <Toggle
                    icon={Share2}
                    label={t('Allow forwarding')}
                    on={!!value.allowForward}
                    onChange={(v) => set({ allowForward: v })}
                  />
                  <Toggle
                    icon={Bookmark}
                    label={t('Allow keeping')}
                    on={!!value.allowSave}
                    onChange={(v) => set({ allowSave: v })}
                  />
                </div>
                <p className="flex items-start gap-1.5 text-meta text-text-subtle">
                  <Lock className="mt-0.5 size-3 shrink-0" />
                  {t(
                    'Screenshots and screen recordings can’t be blocked on every device. Only send what you’re comfortable with.',
                  )}
                </p>
              </div>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function ModeRow({
  active,
  icon: Icon,
  label,
  description,
  onPick,
}: {
  active: boolean;
  icon: typeof Eye;
  label: string;
  description: string;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onPick}
      className={cn(
        'flex items-center gap-3 rounded-lg px-2.5 py-2 text-start transition-colors hover:bg-surface-raised',
        active && 'bg-accent-soft',
      )}
    >
      <span
        className={cn(
          'flex size-8 shrink-0 items-center justify-center rounded-full',
          active
            ? 'bg-gradient-to-br from-fuchsia-500 to-orange-400 text-white'
            : 'bg-surface-raised text-text-muted',
        )}
      >
        <Icon className="size-4" />
      </span>
      <span className="min-w-0">
        <span className="block text-label text-text">{label}</span>
        <span className="block truncate text-meta text-text-muted">{description}</span>
      </span>
    </button>
  );
}

function Stepper(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-label text-text">{props.label}</span>
      <span className="flex items-center gap-2">
        <button
          type="button"
          aria-label="Fewer"
          disabled={props.value <= props.min}
          onClick={() => props.onChange(props.value - 1)}
          className="size-7 rounded-full border border-border text-text hover:bg-surface-raised disabled:opacity-40"
        >
          −
        </button>
        <span className="w-6 text-center text-label tabular-nums text-text" aria-live="polite">
          {props.value}
        </span>
        <button
          type="button"
          aria-label="More"
          disabled={props.value >= props.max}
          onClick={() => props.onChange(props.value + 1)}
          className="size-7 rounded-full border border-border text-text hover:bg-surface-raised disabled:opacity-40"
        >
          +
        </button>
      </span>
    </div>
  );
}

function Chips<T extends number>(props: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div>
      <p className="mb-1.5 text-meta font-medium text-text-muted">{props.label}</p>
      <div className="flex flex-wrap gap-1.5">
        {props.options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={props.value === o.value}
            onClick={() => props.onChange(o.value)}
            className={cn(
              'rounded-full border px-2.5 py-1 text-meta transition-colors',
              props.value === o.value
                ? 'border-transparent bg-accent text-accent-fg'
                : 'border-border text-text hover:bg-surface-raised',
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Toggle(props: {
  icon: typeof Eye;
  label: string;
  on: boolean;
  onChange: (v: boolean) => void;
}) {
  const Icon = props.icon;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.on}
      onClick={() => props.onChange(!props.on)}
      className={cn(
        'flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-meta transition-colors',
        props.on
          ? 'border-accent bg-accent-soft text-accent'
          : 'border-border text-text-muted hover:bg-surface-raised',
      )}
    >
      <Icon className="size-3.5 shrink-0" />
      <span className="truncate">{props.label}</span>
    </button>
  );
}

/** The pill above the composer while a temporary mode is on. */
export function TemporaryPill({
  value,
  onClear,
}: {
  value: TemporaryOptions;
  onClear: () => void;
}) {
  const t = useT();
  const Icon = MODE_ICON[value.mode];
  return (
    <div
      className="mx-3 mt-2 inline-flex w-fit items-center gap-1.5 rounded-full bg-gradient-to-r from-fuchsia-500 to-orange-400 py-0.5 pe-1 ps-2.5 text-meta font-semibold text-white shadow-sm"
      data-testid="temporary-pill"
    >
      <Icon className="size-3.5" />
      {t(temporaryShort(value))}
      <button
        type="button"
        aria-label={t('Turn off temporary message')}
        onClick={onClear}
        className="ms-0.5 flex size-5 items-center justify-center rounded-full hover:bg-white/20"
      >
        <X className="size-3" />
      </button>
    </div>
  );
}

// ---------- bubble ----------

function useTemporaryApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const post = async <T,>(path: string) =>
      apiRequest<T>('POST', path, { token: await getAccessToken() });
    return {
      view: (id: string) => post<TemporaryView>(`/v1/messages/${id}/view`),
      close: (id: string) => post<{ closed: boolean }>(`/v1/messages/${id}/view/close`),
      keep: (id: string) => post<Message>(`/v1/messages/${id}/keep`),
    };
  }, [getAccessToken]);
}

function remainingLabel(expiresAt: unknown): string | null {
  if (typeof expiresAt !== 'string') return null;
  const ms = Date.parse(expiresAt) - Date.now();
  if (ms <= 0) return 'expiring now';
  if (ms > 86_400_000) return `${Math.ceil(ms / 86_400_000)}d left`;
  if (ms > 3_600_000) return `${Math.ceil(ms / 3_600_000)}h left`;
  return `${Math.max(1, Math.ceil(ms / 60_000))}m left`;
}

/** What the sender sees under their own temporary message. */
function senderStatus(info: TemporaryInfo, directory: Map<string, DirectoryEntry>, me: string) {
  const opened = info.viewers.filter((v) => v.userId !== me);
  if (!opened.length) return 'Not opened yet';
  const kept = opened.filter((v) => v.kept);
  const names = opened.slice(0, 2).map((v) => nameOf(v.userId, directory));
  const more = opened.length > 2 ? ` +${opened.length - 2}` : '';
  return `${kept.length ? 'Kept' : 'Opened'} by ${names.join(', ')}${more}`;
}

/** The sealed bubble of a temporary message: tap to open, or its state once used. */
export function TemporaryBubble({
  message,
  me,
  own,
  directory,
  offline,
}: {
  message: Pick<Message, 'metadata' | 'deletedAt' | 'senderId'> & { messageId: string | null };
  me: string;
  own: boolean;
  directory: Map<string, DirectoryEntry>;
  offline: boolean;
}) {
  const t = useT();
  const info = temporaryOf(message)!;
  const [viewing, setViewing] = React.useState(false);
  const [, tick] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);
  const Icon = KIND_ICON[info.kind];
  const state = myTemporaryState(info, me);
  const ended = info.ended ?? (message.deletedAt ? { reason: 'expired' as const, at: '' } : null);
  const pending = !message.messageId;
  const used = !own && !ended && state.left === 0;
  const canOpen = !ended && !pending && !used && !offline;
  const kind = t(TEMPORARY_KIND_LABEL[info.kind]);
  const title = ended
    ? ended.reason === 'viewed'
      ? t('Opened')
      : t('Expired')
    : used
      ? t('Opened')
      : own
        ? kind
        : info.mode === 'once'
          ? t('View once {kind}', { kind: kind.toLowerCase() })
          : t('Tap to view {kind}', { kind: kind.toLowerCase() });
  const sub = ended
    ? ended.reason === 'viewed'
      ? t('Everyone has seen it. It’s gone now.')
      : t('This temporary {kind} expired.', { kind: kind.toLowerCase() })
    : pending
      ? t('Sending…')
      : own
        ? t(senderStatus(info, directory, me))
        : used
          ? t('No views left')
          : state.kept
            ? t('Kept in chat')
            : state.left === null
              ? t('Open as often as you like')
              : t('{n, plural, one {# view left} other {# views left}}', { n: state.left });
  const modeText =
    info.mode === 'timed'
      ? `${info.viewSeconds}s`
      : info.mode === 'once'
        ? '1×'
        : info.mode === 'limited'
          ? `${info.views}×`
          : null;
  const left = ended ? null : remainingLabel(message.metadata?.expiresAt);

  return (
    <>
      <motion.button
        type="button"
        layout
        data-testid="temporary-bubble"
        data-state={ended ? ended.reason : used ? 'used' : 'ready'}
        disabled={!canOpen}
        onClick={() => setViewing(true)}
        whileHover={canOpen ? { scale: 1.02 } : undefined}
        whileTap={canOpen ? { scale: 0.98 } : undefined}
        className={cn(
          'group/temp flex min-w-[220px] max-w-[300px] items-center gap-3 rounded-2xl border px-3 py-2.5 text-start shadow-sm transition-colors',
          ended || used
            ? 'border-border bg-surface text-text-muted'
            : own
              ? 'border-transparent bg-gradient-to-br from-fuchsia-500/90 to-orange-400/90 text-white'
              : 'border-fuchsia-400/40 bg-gradient-to-br from-fuchsia-500/10 to-orange-400/10 text-text',
          canOpen && 'cursor-pointer',
        )}
      >
        <span
          className={cn(
            'relative flex size-10 shrink-0 items-center justify-center rounded-full',
            ended || used
              ? 'border-2 border-dashed border-border'
              : own
                ? 'bg-white/20'
                : 'bg-gradient-to-br from-fuchsia-500 to-orange-400 text-white shadow-[0_0_0_3px_rgba(217,70,239,0.18)]',
          )}
        >
          {ended || used ? <EyeOff className="size-4" /> : <Icon className="size-4" />}
          {!ended && !used && !own ? (
            <span className="absolute inset-0 animate-ping rounded-full bg-fuchsia-400/30 [animation-duration:2.4s]" />
          ) : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-label font-semibold">
            {title}
            {modeText && !ended ? (
              <span
                className={cn(
                  'rounded-full px-1.5 text-[10px] font-bold',
                  own ? 'bg-white/25' : 'bg-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-300',
                )}
              >
                {modeText}
              </span>
            ) : null}
          </span>
          <span
            className={cn(
              'block truncate text-meta',
              own && !ended ? 'text-white/85' : 'opacity-80',
            )}
          >
            {sub}
          </span>
          {left ? (
            <span
              className={cn(
                'mt-0.5 flex items-center gap-1 text-[10px] font-medium',
                own ? 'text-white/75' : 'text-text-subtle',
              )}
            >
              <Hourglass className="size-2.5" /> {t(left)}
            </span>
          ) : null}
        </span>
      </motion.button>
      {viewing && message.messageId ? (
        <TemporaryViewer
          messageId={message.messageId}
          senderId={message.senderId}
          own={own}
          info={info}
          directory={directory}
          me={me}
          onClose={() => setViewing(false)}
        />
      ) : null}
    </>
  );
}

// ---------- viewer ----------

/** Viewers that just closed, waiting to tell the server (see TemporaryViewer). */
const closing = new Map<string, ReturnType<typeof setTimeout>>();

function TemporaryViewer({
  messageId,
  senderId,
  own,
  info,
  directory,
  me,
  onClose,
}: {
  messageId: string;
  senderId: string;
  own: boolean;
  info: TemporaryInfo;
  directory: Map<string, DirectoryEntry>;
  me: string;
  onClose: () => void;
}) {
  const t = useT();
  const api = useTemporaryApi();
  const { toast } = useToast();
  const [view, setView] = React.useState<TemporaryView | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [kept, setKept] = React.useState(false);
  const [now, setNow] = React.useState(Date.now());
  const started = React.useRef(Date.now());

  React.useEffect(() => {
    let live = true;
    // A remount right after closing (React's development double-mount, a quick re-render) must
    // not spend another view: cancel the pending close and reuse the open session.
    const pending = closing.get(messageId);
    if (pending) {
      clearTimeout(pending);
      closing.delete(messageId);
    }
    api.view(messageId).then(
      (v) => {
        if (!live) return;
        started.current = Date.now();
        setView(v);
        setKept(v.kept);
      },
      (e: unknown) => live && setError(e instanceof ApiFailure ? e.message : t('Couldn’t open it')),
    );
    return () => {
      live = false;
      // Closing ends the session on the server: its file links stop working.
      closing.set(
        messageId,
        setTimeout(() => {
          closing.delete(messageId);
          void api.close(messageId).catch(() => undefined);
        }, 400),
      );
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messageId]);

  // Countdown for timed views; every view closes when the server's session ends.
  React.useEffect(() => {
    if (!view) return;
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [view]);
  const total = view?.viewSeconds && !own && !kept ? view.viewSeconds * 1000 : null;
  const elapsed = now - started.current;
  const left = total ? Math.max(0, total - elapsed) : null;
  const sessionLeft = view ? Date.parse(view.sessionEndsAt) - now : 1;
  React.useEffect(() => {
    if (view && ((left !== null && left <= 0) || sessionLeft <= 0)) onClose();
  }, [left, sessionLeft, view, onClose]);

  const keep = async () => {
    try {
      await api.keep(messageId);
      setKept(true);
      toast({ title: t('Kept in the chat'), tone: 'success' });
    } catch (e) {
      toast({ title: e instanceof ApiFailure ? e.message : t('Couldn’t keep it'), tone: 'danger' });
    }
  };

  const sender = nameOf(senderId, directory);
  const R = 18;
  const C = 2 * Math.PI * R;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={own ? t('Your temporary message') : t('From {name}', { name: sender })}
        className="w-[min(640px,calc(100vw-2rem))] border-0 bg-neutral-950 p-0 text-white"
        titleClassName="px-5 pt-4 text-white"
        bodyClassName="flex flex-col"
        onContextMenu={(e) => e.preventDefault()}
        data-testid="temporary-viewer"
      >
        <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-1 text-meta text-white/70">
          <span className="flex items-center gap-1.5">
            <Flame className="size-3.5 text-orange-400" />
            {t(TEMPORARY_MODE_INFO[info.mode].label)}
            {view && !own && view.left !== null
              ? ` · ${t('{n, plural, one {# view left} other {# views left}}', { n: view.left })}`
              : ''}
            {kept ? ` · ${t('Kept')}` : ''}
          </span>
          {left !== null && total ? (
            <span
              className="relative flex size-11 items-center justify-center"
              role="timer"
              aria-label={t('{n} seconds left', { n: Math.ceil(left / 1000) })}
            >
              <svg className="absolute inset-0 -rotate-90" viewBox="0 0 44 44">
                <circle
                  cx="22"
                  cy="22"
                  r={R}
                  fill="none"
                  stroke="rgba(255,255,255,.15)"
                  strokeWidth="3"
                />
                <circle
                  cx="22"
                  cy="22"
                  r={R}
                  fill="none"
                  stroke="url(#temp-ring)"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeDasharray={C}
                  strokeDashoffset={C * (1 - left / total)}
                />
                <defs>
                  <linearGradient id="temp-ring" x1="0" x2="1">
                    <stop offset="0" stopColor="#d946ef" />
                    <stop offset="1" stopColor="#fb923c" />
                  </linearGradient>
                </defs>
              </svg>
              <span className="text-label font-bold tabular-nums">{Math.ceil(left / 1000)}</span>
            </span>
          ) : null}
        </div>
        <div className="relative min-h-[220px] select-none px-5 pb-4">
          {error ? (
            <div className="flex min-h-[200px] flex-col items-center justify-center gap-2 text-center">
              <EyeOff className="size-8 text-white/50" />
              <p className="text-label">{error}</p>
            </div>
          ) : !view ? (
            <div className="flex min-h-[200px] items-center justify-center">
              <span className="size-8 animate-spin rounded-full border-2 border-white/20 border-t-orange-400" />
            </div>
          ) : (
            <motion.div
              initial={{ opacity: 0, scale: 0.97, filter: 'blur(8px)' }}
              animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
              transition={{ duration: 0.3 }}
              className="flex flex-col gap-3"
            >
              {view.files.map((f) => (
                <TemporaryFileView key={f.attachmentId} file={f} />
              ))}
              {view.text ? (
                <div className="rounded-xl bg-white/10 px-4 py-3 text-message text-white">
                  <MessageText
                    text={view.text}
                    mentions={view.mentions}
                    directory={directory}
                    me={me}
                    own={false}
                  />
                </div>
              ) : null}
            </motion.div>
          )}
        </div>
        {view ? (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/10 px-5 py-3">
            <p className="me-auto flex items-center gap-1.5 text-meta text-white/50">
              <Lock className="size-3" /> {t('Screenshots can’t be blocked on every device.')}
            </p>
            {view.canKeep && !kept ? (
              <Button size="sm" variant="secondary" onClick={() => void keep()}>
                <Bookmark className="size-4" /> {t('Keep in chat')}
              </Button>
            ) : null}
            {view.files.some((f) => f.downloadUrl) ? (
              <Button size="sm" variant="secondary" asChild>
                <a href={toApiUrl(view.files.find((f) => f.downloadUrl)!.downloadUrl!)}>
                  <Download className="size-4" /> {t('Download')}
                </a>
              </Button>
            ) : null}
            <Button size="sm" onClick={onClose}>
              {t('Close')}
            </Button>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function TemporaryFileView({ file }: { file: TemporaryView['files'][number] }) {
  const url = toApiUrl(file.url);
  const block = (e: React.SyntheticEvent) => e.preventDefault();
  if (file.mimeType.startsWith('image/'))
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt={file.fileName}
        draggable={false}
        onContextMenu={block}
        className="max-h-[60vh] w-full rounded-xl object-contain"
      />
    );
  if (file.mimeType.startsWith('video/'))
    return (
      <video
        src={url}
        autoPlay
        playsInline
        controls
        controlsList="nodownload noremoteplayback"
        disablePictureInPicture
        onContextMenu={block}
        className="max-h-[60vh] w-full rounded-xl bg-black"
      />
    );
  if (file.mimeType.startsWith('audio/'))
    return (
      <div className="flex items-center gap-3 rounded-xl bg-white/10 p-3">
        {file.recording === 'voice' ? <Mic className="size-5" /> : <Music className="size-5" />}
        <audio
          src={url}
          autoPlay
          controls
          controlsList="nodownload"
          onContextMenu={block}
          className="w-full"
        />
      </div>
    );
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="flex items-center gap-3 rounded-xl bg-white/10 p-3 hover:bg-white/15"
    >
      <FileText className="size-6 shrink-0" />
      <span className="min-w-0">
        <span className="block truncate text-label">{file.fileName}</span>
        <span className="block text-meta text-white/60">{file.mimeType}</span>
      </span>
    </a>
  );
}
