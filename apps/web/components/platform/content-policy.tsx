'use client';
import * as React from 'react';
import { motion } from 'motion/react';
import {
  CalendarClock,
  FileType2,
  Hourglass,
  LayoutGrid,
  RotateCcw,
  Ruler,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_CONTENT_POLICY,
  POST_CAPS,
  POST_FILE_KINDS,
  POST_FILE_KIND_LABEL,
  POST_FILE_TYPES,
  POST_FORMATS,
  POST_FORMAT_LABEL,
  durationLabel,
  platformCan,
  type ContentPolicy,
  type ContentPolicyView,
  type PlatformMe,
} from '@sampledge/contracts';
import { Badge, Button, Input, StateView, cn, useToast } from '@sampledge/ui';
import { Switch } from '../network/profile';
import { FORMAT_ICON } from '../posts/composer';
import { errorText, usePlatformApi, usePlatformChange } from './api';
import { when } from './console';

const KEEP = [
  { label: 'Keep', days: null },
  { label: '30 days', days: 30 },
  { label: '90 days', days: 90 },
  { label: '6 months', days: 180 },
  { label: '1 year', days: 365 },
  { label: '2 years', days: 730 },
] as const;

const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Console → Content: the Content Studio rules for everyone on SampConnect Network
 * (docs/posts.md → Admin controls). Stored in the database and enforced by the API; open
 * studios pick up changes live.
 */
export function ContentPolicyTab({ me, online }: { me: PlatformMe; online: boolean }) {
  const api = usePlatformApi();
  const { toast } = useToast();
  const [view, setView] = React.useState<ContentPolicyView | null>(null);
  const [draft, setDraft] = React.useState<ContentPolicy | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const canEdit = online && platformCan(me.role, 'content.manage');

  const load = React.useCallback(() => {
    api
      .contentPolicy()
      .then((v) => {
        setView(v);
        setDraft(v.policy);
        setError(null);
      })
      .catch((e) => setError(errorText(e)));
  }, [api]);
  React.useEffect(load, [load]);
  usePlatformChange(['content'], load);

  if (!draft || !view)
    return error ? (
      <StateView
        state="error"
        description={error}
        action={
          <Button size="sm" variant="secondary" onClick={() => void load()}>
            Try again
          </Button>
        }
      />
    ) : (
      <StateView state="loading" title="Loading the Content Studio rules" />
    );

  const dirty = !equal(draft, view.policy);
  const patch = <K extends keyof ContentPolicy>(k: K, v: Partial<ContentPolicy[K]>) =>
    setDraft((d) => (d ? { ...d, [k]: Array.isArray(v) ? v : { ...(d[k] as object), ...v } } : d));
  const save = async () => {
    setSaving(true);
    try {
      const v = await api.setContentPolicy(draft);
      setView(v);
      setDraft(v.policy);
      toast({ title: 'Content Studio rules saved', tone: 'success' });
    } catch (e) {
      toast({ title: 'That didn’t work', description: errorText(e), tone: 'danger' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 pb-20" data-testid="platform-content">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-[260px] flex-1">
          <h2 className="text-h3 text-text">Content Studio rules</h2>
          <p className="mt-1 text-meta text-text-muted">
            What people can post on SampConnect Network, in work and personal accounts. Saved in the
            database and enforced by the server; open studios update straight away. Each
            organization can also turn posting off for its members.
          </p>
        </div>
        <span className="text-meta text-text-subtle">
          {view.updatedAt ? `Last changed ${when(view.updatedAt)}` : 'Using the defaults'}
        </span>
      </div>

      <Section
        icon={LayoutGrid}
        title="Formats"
        detail="Turning a format off keeps existing posts."
      >
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {POST_FORMATS.map((f) => {
            const Icon = FORMAT_ICON[f];
            const on = draft.formats.includes(f);
            return (
              <label
                key={f}
                className={cn(
                  'flex items-center gap-3 rounded-lg border px-3 py-2 transition-colors',
                  on ? 'border-accent/40 bg-accent-soft/40' : 'border-border',
                )}
              >
                <Icon className={cn('size-4', on ? 'text-accent' : 'text-text-subtle')} />
                <span className="flex-1 text-label text-text">{POST_FORMAT_LABEL[f].many}</span>
                <Switch
                  label={POST_FORMAT_LABEL[f].many}
                  checked={on}
                  onChange={(v) =>
                    setDraft((d) =>
                      d
                        ? {
                            ...d,
                            formats: v
                              ? POST_FORMATS.filter((x) => x === f || d.formats.includes(x))
                              : d.formats.filter((x) => x !== f),
                          }
                        : d,
                    )
                  }
                />
              </label>
            );
          })}
        </div>
      </Section>

      <Section icon={Ruler} title="Limits">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <NumberField
            label="Caption length"
            unit="characters"
            value={draft.limits.text}
            min={100}
            max={POST_CAPS.text}
            onChange={(text) => patch('limits', { text })}
          />
          <NumberField
            label="Article length"
            unit="characters"
            value={draft.limits.articleText}
            min={1000}
            max={POST_CAPS.articleText}
            onChange={(articleText) => patch('limits', { articleText })}
          />
          <NumberField
            label="Photos per post"
            unit="files"
            value={draft.limits.media}
            min={2}
            max={POST_CAPS.media}
            onChange={(media) => patch('limits', { media })}
          />
          <NumberField
            label="Hashtags per post"
            unit="tags"
            value={draft.limits.hashtags}
            min={0}
            max={POST_CAPS.hashtags}
            onChange={(hashtags) => patch('limits', { hashtags })}
          />
        </div>
      </Section>

      <Section icon={FileType2} title="File types and sizes">
        <div className="grid gap-3 lg:grid-cols-2">
          {POST_FILE_KINDS.map((k) => (
            <div key={k} className="rounded-lg border border-border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex-1 text-label text-text">{POST_FILE_KIND_LABEL[k]}</span>
                <NumberField
                  inline
                  label={`Largest ${POST_FILE_KIND_LABEL[k].toLowerCase()} file`}
                  unit="MB"
                  value={draft.fileMb[k]}
                  min={1}
                  max={POST_CAPS.fileMb[k]}
                  onChange={(mb) => patch('fileMb', { [k]: mb })}
                />
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {POST_FILE_TYPES[k].map((t) => {
                  const on = draft.fileTypes[k].includes(t.id);
                  return (
                    <button
                      key={t.id}
                      aria-pressed={on}
                      onClick={() =>
                        patch('fileTypes', {
                          [k]: on
                            ? draft.fileTypes[k].filter((x) => x !== t.id)
                            : [...draft.fileTypes[k], t.id],
                        })
                      }
                      className={cn(
                        'h-7 rounded-full border px-3 text-meta transition-colors',
                        on
                          ? 'border-accent bg-accent-soft text-accent'
                          : 'border-border text-text-subtle line-through hover:text-text',
                      )}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section
        icon={Hourglass}
        title="Lengths"
        detail="Longer videos can be trimmed in the studio to fit."
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <NumberField
            label="Reels up to"
            unit="seconds"
            value={draft.durations.reel}
            min={15}
            max={180}
            hint={durationLabel(draft.durations.reel)}
            onChange={(reel) => patch('durations', { reel })}
          />
          <OptionalSeconds
            label="Videos up to"
            value={draft.durations.video}
            onChange={(video) => patch('durations', { video })}
          />
          <OptionalSeconds
            label="Audio up to"
            value={draft.durations.audio}
            onChange={(audio) => patch('durations', { audio })}
          />
        </div>
      </Section>

      <Section icon={CalendarClock} title="Scheduling and stories">
        <div className="flex flex-col divide-y divide-border">
          <Toggle
            title="Scheduled posts"
            detail="People can plan posts on the publishing calendar."
            checked={draft.scheduling.enabled}
            onChange={(enabled) => patch('scheduling', { enabled })}
          />
          {draft.scheduling.enabled ? (
            <div className="grid gap-3 py-3 sm:grid-cols-2">
              <NumberField
                label="Schedule up to"
                unit="days ahead"
                value={draft.scheduling.maxDaysAhead}
                min={1}
                max={POST_CAPS.scheduleDays}
                onChange={(maxDaysAhead) => patch('scheduling', { maxDaysAhead })}
              />
              <NumberField
                label="Scheduled posts per person"
                unit="posts"
                value={draft.scheduling.maxScheduled}
                min={1}
                max={POST_CAPS.scheduled}
                onChange={(maxScheduled) => patch('scheduling', { maxScheduled })}
              />
            </div>
          ) : null}
          <Toggle
            title="Share posts to stories"
            detail="The studio’s “Also share to your story” switch."
            checked={draft.storiesFromPosts}
            onChange={(storiesFromPosts) => setDraft((d) => (d ? { ...d, storiesFromPosts } : d))}
          />
        </div>
      </Section>

      <Section
        icon={Trash2}
        title="Retention"
        detail="Checked every hour. Removed posts take their comments, reactions and files with them."
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <KeepSelect
            label="Remove drafts not edited for"
            value={draft.retention.drafts}
            onChange={(drafts) => patch('retention', { drafts })}
          />
          <KeepSelect
            label="Remove archived posts after"
            value={draft.retention.archived}
            onChange={(archived) => patch('retention', { archived })}
          />
        </div>
      </Section>

      {canEdit ? (
        <motion.div
          initial={false}
          animate={{ y: dirty ? 0 : 80, opacity: dirty ? 1 : 0 }}
          className="pointer-events-none sticky bottom-4 z-10 flex justify-end"
        >
          <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-border bg-surface-raised p-2 shadow-lg">
            <Badge tone="warning">Unsaved changes</Badge>
            <Button variant="ghost" onClick={() => setDraft(view.policy)}>
              Undo
            </Button>
            <Button
              variant="secondary"
              onClick={() => setDraft(DEFAULT_CONTENT_POLICY)}
              disabled={equal(draft, DEFAULT_CONTENT_POLICY)}
            >
              <RotateCcw /> Defaults
            </Button>
            <Button onClick={() => void save()} loading={saving}>
              Save rules
            </Button>
          </div>
        </motion.div>
      ) : (
        <p className="text-meta text-text-subtle">
          Only Console Admins and moderators can change these.
        </p>
      )}
    </div>
  );
}

function Section({
  icon: Icon,
  title,
  detail,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  detail?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-border bg-surface p-4">
      <div className="mb-3 flex items-center gap-2">
        <span className="grid size-8 place-items-center rounded-lg bg-accent-soft text-accent">
          <Icon className="size-4" />
        </span>
        <div>
          <h3 className="text-label font-semibold text-text">{title}</h3>
          {detail ? <p className="text-meta text-text-muted">{detail}</p> : null}
        </div>
      </div>
      {children}
    </section>
  );
}

function Toggle(props: {
  title: string;
  detail: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-3 py-3">
      <div className="flex-1">
        <div className="text-label text-text">{props.title}</div>
        <div className="text-meta text-text-muted">{props.detail}</div>
      </div>
      <Switch label={props.title} checked={props.checked} onChange={props.onChange} />
    </div>
  );
}

function NumberField(props: {
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  hint?: string;
  inline?: boolean;
  onChange: (v: number) => void;
}) {
  const [text, setText] = React.useState(String(props.value));
  React.useEffect(() => setText(String(props.value)), [props.value]);
  const commit = () => {
    const n = Math.round(Number(text));
    const v = Number.isFinite(n) ? Math.min(props.max, Math.max(props.min, n)) : props.value;
    setText(String(v));
    if (v !== props.value) props.onChange(v);
  };
  const input = (
    <span className="flex items-center gap-2">
      <Input
        type="number"
        inputMode="numeric"
        aria-label={props.label}
        value={text}
        min={props.min}
        max={props.max}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
        className={props.inline ? 'h-8 w-24' : 'w-28'}
      />
      <span className="text-meta text-text-muted">{props.unit}</span>
    </span>
  );
  if (props.inline) return input;
  return (
    <label className="flex flex-col gap-1">
      <span className="text-meta text-text-muted">{props.label}</span>
      {input}
      <span className="text-meta text-text-subtle">
        {props.hint ? `${props.hint} · ` : ''}
        {props.min.toLocaleString()} to {props.max.toLocaleString()}
      </span>
    </label>
  );
}

function OptionalSeconds(props: {
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-meta text-text-muted">{props.label}</span>
      <select
        aria-label={props.label}
        className="h-9 rounded-md border border-border bg-surface px-2 text-label text-text"
        value={props.value ?? ''}
        onChange={(e) => props.onChange(e.target.value ? Number(e.target.value) : null)}
      >
        <option value="">No limit</option>
        {[60, 180, 300, 600, 900, 1800, 3600, 7200, 3 * 3600, 6 * 3600].map((s) => (
          <option key={s} value={s}>
            {durationLabel(s)}
          </option>
        ))}
      </select>
    </div>
  );
}

function KeepSelect(props: {
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-meta text-text-muted">{props.label}</span>
      <select
        aria-label={props.label}
        className="h-9 rounded-md border border-border bg-surface px-2 text-label text-text"
        value={props.value ?? ''}
        onChange={(e) => props.onChange(e.target.value ? Number(e.target.value) : null)}
      >
        {KEEP.map((k) => (
          <option key={k.label} value={k.days ?? ''}>
            {k.days ? k.label : 'Never (keep them)'}
          </option>
        ))}
      </select>
    </label>
  );
}
