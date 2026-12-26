'use client';
import * as React from 'react';
import {
  Bug,
  CheckCircle2,
  CircleDashed,
  CircleDot,
  CloudOff,
  Eye,
  FileText,
  Hammer,
  Heart,
  HelpCircle,
  Hourglass,
  Lightbulb,
  Lock,
  MessageCircleReply,
  Megaphone,
  Paperclip,
  Rocket,
  ScreenShare,
  Square,
  Star,
  TestTube2,
  Trash2,
  X,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import {
  VOICE_FILES_MAX,
  VOICE_STAGES,
  VOICE_STAGE_LABELS,
  VOICE_STATUS_LABELS,
  VOICE_TEXT_MAX,
  clearFormatting,
  insertLink,
  toggleFormatting,
  toggleLines,
  voiceFileRefusal,
  type VoiceFile,
  type VoiceFileRules,
  type VoiceKind,
  type VoiceStage,
  type VoiceStatus,
} from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { recordUnavailableReason, useClipRecorder } from '@/lib/recorder';
import type { VoiceFiles } from '@/lib/voice';
import type { DirectoryEntry } from '@/lib/engine';
import { FormatToolbar, type FormatAction } from '../workspace/format-toolbar';
import { MessageText } from '../workspace/message-parts';
import './voice.css';

/** Each kind's own colours and icon; white on them passes 4.5:1. */
export const KIND_LOOK: Record<VoiceKind, { icon: LucideIcon; from: string; to: string }> = {
  feedback: { icon: Megaphone, from: '#A52C4C', to: '#C2492F' },
  question: { icon: HelpCircle, from: '#1D4ED8', to: '#0E7490' },
  idea: { icon: Lightbulb, from: '#A14A06', to: '#A16207' },
  issue: { icon: Bug, from: '#6D28D9', to: '#A21CAF' },
  kudos: { icon: Heart, from: '#BE185D', to: '#DB2C5F' },
};

export function KindTile({
  kind,
  icon,
  size = 44,
  className,
}: {
  kind: VoiceKind;
  icon?: LucideIcon;
  size?: number;
  className?: string;
}) {
  const look = KIND_LOOK[kind];
  const Icon = icon ?? look.icon;
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-[30%] text-white shadow-md',
        className,
      )}
      style={{
        width: size,
        height: size,
        background: `linear-gradient(145deg, ${look.from}, ${look.to})`,
      }}
    >
      <Icon className="sc-voice-icon" style={{ width: size * 0.5, height: size * 0.5 }} />
    </span>
  );
}

const STATUS_LOOK: Record<VoiceStatus, { icon: LucideIcon; tone: string }> = {
  open: { icon: CircleDot, tone: 'border-accent/40 bg-accent-soft text-accent' },
  in_progress: { icon: Eye, tone: 'border-warning/40 bg-warning/10 text-warning' },
  needs_info: { icon: Hourglass, tone: 'border-danger/40 bg-danger/10 text-danger' },
  answered: { icon: MessageCircleReply, tone: 'border-success/40 bg-success/10 text-success' },
  resolved: { icon: CheckCircle2, tone: 'border-success bg-success/20 text-success' },
  closed: { icon: Lock, tone: 'border-border bg-surface-raised text-text-muted' },
};
const PILL =
  'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-meta font-semibold';

export function StatusPill({ status }: { status: VoiceStatus }) {
  const { icon: Icon, tone } = STATUS_LOOK[status];
  return (
    <span data-testid="voice-status" className={cn(PILL, tone)}>
      <Icon className="size-3" aria-hidden />
      {VOICE_STATUS_LABELS[status]}
    </span>
  );
}

const STAGE_LOOK: Record<VoiceStage, { icon: LucideIcon; tone: string }> = {
  new: { icon: CircleDashed, tone: 'border-border bg-surface-raised text-text-muted' },
  under_review: { icon: Eye, tone: 'border-warning/40 bg-warning/10 text-warning' },
  planned: { icon: CircleDot, tone: 'border-accent/40 bg-accent-soft text-accent' },
  in_development: { icon: Hammer, tone: 'border-accent/40 bg-accent-soft text-accent' },
  testing: { icon: TestTube2, tone: 'border-accent/40 bg-accent-soft text-accent' },
  released: { icon: Rocket, tone: 'border-success bg-success/20 text-success' },
  not_planned: { icon: XCircle, tone: 'border-border bg-surface-raised text-text-muted' },
};
export function StagePill({ stage }: { stage: VoiceStage }) {
  const { icon: Icon, tone } = STAGE_LOOK[stage];
  return (
    <span data-testid="voice-stage" className={cn(PILL, tone)}>
      <Icon className="size-3" aria-hidden />
      {VOICE_STAGE_LABELS[stage]}
    </span>
  );
}

/** How far an idea has come. "Not planned" has no bar: it isn't on the way anywhere. */
export function StageBar({ stage }: { stage: VoiceStage }) {
  if (stage === 'not_planned') return null;
  const steps = VOICE_STAGES.filter((s) => s !== 'not_planned');
  const at = steps.indexOf(stage);
  return (
    <div
      role="img"
      aria-label={`Step ${at + 1} of ${steps.length}: ${VOICE_STAGE_LABELS[stage]}`}
      className="flex gap-1"
    >
      {steps.map((s, i) => (
        <span
          key={s}
          title={VOICE_STAGE_LABELS[s]}
          className={cn(
            'h-1.5 flex-1 rounded-full transition-colors duration-500',
            i <= at ? 'bg-accent' : 'bg-border',
          )}
        />
      ))}
    </div>
  );
}

const NOBODY = new Map<string, DirectoryEntry>();
export function VoiceText({ text, className }: { text: string; className?: string }) {
  if (!text) return null;
  return (
    <div className={cn('whitespace-pre-wrap break-words text-body text-text', className)}>
      <MessageText text={text} mentions={[]} directory={NOBODY} me="" own={false} />
    </div>
  );
}

/** A text box with the chat's formatting tools and a preview of how it will look. */
export function VoiceEditor({
  value,
  onChange,
  label,
  placeholder,
  rows = 6,
  max = VOICE_TEXT_MAX,
  tools = true,
  id,
  invalid,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  placeholder?: string;
  rows?: number;
  max?: number;
  tools?: boolean;
  id?: string;
  invalid?: boolean;
}) {
  const ref = React.useRef<HTMLTextAreaElement>(null);
  const select = React.useRef<[number, number] | null>(null);
  const [preview, setPreview] = React.useState(false);
  const [open, setOpen] = React.useState(tools);
  React.useLayoutEffect(() => {
    const s = select.current;
    if (!s || !ref.current) return;
    select.current = null;
    ref.current.focus();
    ref.current.setSelectionRange(s[0], s[1]);
  }, [value]);
  const apply = (a: FormatAction) => {
    const start = ref.current?.selectionStart ?? value.length;
    const end = ref.current?.selectionEnd ?? value.length;
    const r =
      a.kind === 'wrap'
        ? toggleFormatting(value, start, end, a.marker)
        : a.kind === 'lines'
          ? toggleLines(value, start, end, a.format)
          : a.kind === 'link'
            ? insertLink(value, start, end, a.url, a.words)
            : a.kind === 'clear'
              ? clearFormatting(value, start, end)
              : {
                  text: `${value.slice(0, start)}\`\`\`\n${value.slice(start, end)}\n\`\`\`${value.slice(end)}`,
                  start: start + 4,
                  end: end + 4,
                };
    if (r.text.length > max) return;
    select.current = [r.start, r.end];
    onChange(r.text);
  };
  return (
    <div
      className={cn(
        'overflow-hidden rounded-xl border bg-surface-sunken focus-within:border-accent focus-within:ring-2 focus-within:ring-ring',
        invalid ? 'border-danger' : 'border-border',
      )}
    >
      {open && !preview ? (
        <FormatToolbar
          onAction={apply}
          selectedText={() => {
            const el = ref.current;
            return el ? value.slice(el.selectionStart, el.selectionEnd) : '';
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
      {preview ? (
        <VoiceText text={value} className="min-h-28 px-3 py-2.5" />
      ) : (
        <textarea
          ref={ref}
          id={id}
          aria-label={label}
          aria-invalid={invalid || undefined}
          value={value}
          rows={rows}
          maxLength={max}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            const marker = { b: '**', i: '_', u: '++' }[e.key.toLowerCase()] as
              '**' | '_' | '++' | undefined;
            if (!(e.ctrlKey || e.metaKey) || !marker) return;
            e.preventDefault();
            apply({ kind: 'wrap', marker });
          }}
          className="block w-full resize-y bg-transparent px-3 py-2.5 text-body text-text placeholder:text-text-subtle focus:outline-none"
        />
      )}
      <div className="flex items-center gap-2 px-2 pb-1.5 text-meta text-text-subtle">
        {!open && !preview ? (
          <button
            type="button"
            aria-label="Show formatting"
            onClick={() => setOpen(true)}
            className="rounded px-1.5 py-1 font-semibold hover:bg-surface hover:text-text"
          >
            Aa
          </button>
        ) : null}
        <button
          type="button"
          aria-pressed={preview}
          disabled={!value}
          onClick={() => setPreview((p) => !p)}
          className="rounded px-1.5 py-1 hover:bg-surface hover:text-text disabled:opacity-40"
        >
          {preview ? 'Keep writing' : 'Preview'}
        </button>
        <span className="ms-auto tabular-nums">
          {value.length}/{max}
        </span>
      </div>
    </div>
  );
}

const size = (b: number) =>
  b < 1024 * 1024
    ? `${Math.max(1, Math.round(b / 1024))} KB`
    : `${(b / 1024 / 1024).toFixed(1)} MB`;

/** Pictures, documents and screen recordings, with previews, uploaded as they are added. */
export function VoiceFilePicker({
  files,
  rules,
  recording = false,
}: {
  files: VoiceFiles;
  rules: VoiceFileRules;
  recording?: boolean;
}) {
  const input = React.useRef<HTMLInputElement>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [over, setOver] = React.useState(false);
  const rec = useClipRecorder('screen');
  const add = (list: Iterable<File>) => {
    setError(null);
    let room = VOICE_FILES_MAX - files.items.length;
    for (const f of list) {
      if (room-- <= 0) return setError(`You can add up to ${VOICE_FILES_MAX} files.`);
      const no = voiceFileRefusal(
        { fileName: f.name, mimeType: f.type || 'application/octet-stream', sizeBytes: f.size },
        rules,
      );
      if (no) setError(no);
      else void files.add(f);
    }
  };
  const addRef = React.useRef(add);
  addRef.current = add;
  const clip = rec.clip;
  const reset = rec.reset;
  React.useEffect(() => {
    if (!clip) return;
    addRef.current([clip.file]);
    reset();
  }, [clip, reset]);
  const live = rec.state === 'recording' || rec.state === 'requesting';
  const canRecord = recording && rules.video && !recordUnavailableReason('screen');
  return (
    <div
      data-testid="voice-files"
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        add(e.dataTransfer.files);
      }}
      onPaste={(e) => {
        if (e.clipboardData.files.length) {
          e.preventDefault();
          add(e.clipboardData.files);
        }
      }}
      className={cn(
        'rounded-xl border border-dashed p-3 transition-colors',
        over ? 'border-accent bg-accent-soft' : 'border-border-strong',
      )}
    >
      <input
        ref={input}
        type="file"
        multiple
        hidden
        aria-label="Add files"
        accept={[
          rules.images && 'image/png,image/jpeg,image/gif,image/webp,image/heic,image/avif',
          rules.video && 'video/mp4,video/webm,video/quicktime',
          rules.documents && '.pdf,.txt,.log,.csv,.doc,.docx,.xls,.xlsx,.pptx',
        ]
          .filter(Boolean)
          .join(',')}
        onChange={(e) => {
          add(e.target.files ?? []);
          e.target.value = '';
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={() => input.current?.click()}>
          <Paperclip aria-hidden /> Add screenshots or files
        </Button>
        {canRecord ? (
          live ? (
            <Button type="button" variant="danger" size="sm" onClick={rec.stop}>
              <Square aria-hidden /> Stop recording ({Math.floor(rec.elapsed / 1000)} s)
            </Button>
          ) : (
            <Button type="button" variant="secondary" size="sm" onClick={() => void rec.start()}>
              <ScreenShare aria-hidden /> Record my screen
            </Button>
          )
        ) : null}
        <span className="text-meta text-text-subtle">
          Up to {VOICE_FILES_MAX} files, {rules.maxMb} MB each. You can also drop or paste here.
        </span>
      </div>
      {error || rec.error ? (
        <p role="alert" className="mt-2 text-meta text-danger">
          {error ?? rec.error}
        </p>
      ) : null}
      {files.items.length ? (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {files.items.map((f) => (
            <li
              key={f.key}
              className="sc-voice-in flex items-center gap-2.5 rounded-lg border border-border bg-surface p-2"
            >
              <Thumb type={f.type} url={f.preview} name={f.name} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-label text-text">{f.name}</span>
                {f.error ? (
                  <span className="block text-meta text-danger">{f.error}</span>
                ) : f.id ? (
                  <span className="block text-meta text-text-subtle">{size(f.size)}</span>
                ) : (
                  <span
                    role="progressbar"
                    aria-label={`Uploading ${f.name}`}
                    aria-valuenow={Math.round(f.progress * 100)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-border"
                  >
                    <span
                      className="block h-full rounded-full bg-accent transition-[width]"
                      style={{ width: `${Math.max(4, f.progress * 100)}%` }}
                    />
                  </span>
                )}
              </span>
              <button
                type="button"
                aria-label={`Remove ${f.name}`}
                onClick={() => files.remove(f.key)}
                className="rounded p-1.5 text-text-muted hover:bg-surface-raised hover:text-danger"
              >
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function Thumb({ type, url, name }: { type: string; url: string | null; name: string }) {
  const box = 'size-12 shrink-0 rounded-md border border-border object-cover';
  if (url && type.startsWith('image/')) return <img src={url} alt={name} className={box} />;
  if (url && type.startsWith('video/'))
    return <video src={url} muted preload="metadata" aria-label={name} className={box} />;
  return (
    <span className={cn(box, 'flex items-center justify-center bg-surface-raised')}>
      <FileText className="size-5 text-text-muted" aria-hidden />
    </span>
  );
}

export function VoiceFileList({ files }: { files: VoiceFile[] }) {
  if (!files.length) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-2">
      {files.map((f) => {
        const url = f.url ? toApiUrl(f.url) : null;
        if (!url)
          return (
            <li
              key={f.attachmentId}
              className="flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-2 text-meta text-text-subtle"
            >
              <Trash2 className="size-3.5" aria-hidden /> {f.fileName} was deleted
            </li>
          );
        if (f.mimeType.startsWith('video/'))
          return (
            <li key={f.attachmentId}>
              <video
                src={url}
                controls
                preload="metadata"
                aria-label={f.fileName}
                className="max-h-56 max-w-full rounded-lg border border-border"
              />
            </li>
          );
        return (
          <li key={f.attachmentId}>
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex max-w-64 items-center gap-2 rounded-lg border border-border bg-surface p-1.5 pe-3 text-label text-text hover:border-accent"
            >
              <Thumb type={f.mimeType} url={url} name={f.fileName} />
              <span className="min-w-0">
                <span className="block truncate">{f.fileName}</span>
                <span className="block text-meta text-text-subtle">{size(f.sizeBytes)}</span>
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

export function Stars({
  value,
  onChange,
  label = 'Rating',
}: {
  value: number;
  onChange?: (n: number) => void;
  label?: string;
}) {
  if (!onChange)
    return (
      <span role="img" aria-label={`${value} of 5 stars`} className="inline-flex">
        {[1, 2, 3, 4, 5].map((n) => (
          <Star
            key={n}
            className={cn(
              'size-4',
              n <= value ? 'fill-warning text-warning' : 'text-border-strong',
            )}
          />
        ))}
      </span>
    );
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} ${n === 1 ? 'star' : 'stars'}`}
          onClick={() => onChange(n)}
          className="rounded-md p-1 transition-transform hover:scale-125 focus-visible:outline-2 focus-visible:outline-accent"
        >
          <Star
            className={cn(
              'size-7',
              n <= value ? 'fill-warning text-warning' : 'text-border-strong',
            )}
          />
        </button>
      ))}
    </div>
  );
}

/** An empty list that says what to do next. */
export function VoiceEmpty({
  kind,
  title,
  text,
  action,
}: {
  kind: VoiceKind;
  title: string;
  text: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="sc-voice-in flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border-strong px-6 py-12 text-center">
      <span className="sc-voice-bob">
        <KindTile kind={kind} size={64} />
      </span>
      <h3 className="text-h3 text-text">{title}</h3>
      <p className="max-w-md text-label font-normal text-text-muted">{text}</p>
      {action}
    </div>
  );
}

export const WaitingToSend = () => (
  <span className="inline-flex items-center gap-1 text-meta text-text-subtle">
    <CloudOff className="size-3" aria-hidden /> Waiting to send
  </span>
);

export const CHIP =
  'shrink-0 rounded-full border px-3 py-1.5 text-label transition-colors focus-visible:outline-2 focus-visible:outline-accent';
export const chip = (on: boolean) =>
  cn(
    CHIP,
    on
      ? 'border-accent bg-accent text-accent-fg'
      : 'border-border bg-surface text-text-muted hover:border-border-strong hover:text-text',
  );
export const SELECT =
  'h-10 w-full rounded-md border border-border bg-surface-sunken px-2.5 text-body text-text focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50';
export const CARD = 'rounded-2xl border border-border bg-surface shadow-sm';

export const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
