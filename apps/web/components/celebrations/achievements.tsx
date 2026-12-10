'use client';
import * as React from 'react';
import { Award, Globe, ImagePlus, Lock, Pencil, Plus, Trash2, Users, X } from 'lucide-react';
import {
  ACHIEVEMENT_VISIBILITIES,
  categoryInfo,
  offeredCategories,
  uuidv7,
  type Achievement,
  type AchievementList,
  type AchievementVisibility,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Input, Textarea, cn, useToast } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { toApiUrl } from '@/lib/config';
import {
  fileToDataUrl,
  useCelebrationActions,
  useCelebrationImage,
  useCelebrationState,
  useCelebrations,
} from '@/lib/celebrations';

const VIS: Record<AchievementVisibility, { label: string; icon: typeof Globe }> = {
  public: { label: 'Public', icon: Globe },
  connections: { label: 'Connections', icon: Users },
  private: { label: 'Only me', icon: Lock },
};

const fmtDate = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** A badge: the emoji in a glowing medal in the category colour. */
export function AchievementBadge({ a, size = 48 }: { a: Achievement; size?: number }) {
  const { policy } = useCelebrationState();
  const c = categoryInfo(policy, a.category);
  const color = a.kind === 'birthday' ? '#ec4899' : a.kind === 'milestone' ? '#f59e0b' : c.color;
  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center rounded-full shadow-md"
      style={{
        width: size,
        height: size,
        background: `radial-gradient(circle at 30% 25%, #ffffff66, transparent 45%), linear-gradient(135deg, ${color}, ${color}aa)`,
        boxShadow: `0 6px 18px ${color}55`,
        fontSize: size * 0.5,
      }}
      aria-hidden
    >
      {a.emoji}
      {a.kind !== 'user' ? (
        <span className="absolute -bottom-1 -right-1 rounded-full bg-amber-400 px-1 text-[9px] font-bold text-black shadow">
          {a.kind === 'birthday' ? '🎂' : '★'}
        </span>
      ) : null}
    </span>
  );
}

function AchievementCard({
  a,
  editable,
  onEdit,
  onDelete,
}: {
  a: Achievement;
  editable: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { policy } = useCelebrationState();
  const c = categoryInfo(policy, a.category);
  const V = VIS[a.visibility];
  return (
    <article className="sc-pop-in group relative flex gap-3 rounded-2xl border border-border bg-surface-glass p-3 shadow-sm backdrop-blur-xl transition-all hover:-translate-y-0.5 hover:shadow-md">
      <AchievementBadge a={a} />
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <h4 className="min-w-0 flex-1 text-label text-text">{a.title}</h4>
          {editable ? (
            <span className="flex opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
              <Button size="icon-sm" variant="ghost" aria-label="Edit" onClick={onEdit}>
                <Pencil />
              </Button>
              <Button size="icon-sm" variant="ghost" aria-label="Remove" onClick={onDelete}>
                <Trash2 />
              </Button>
            </span>
          ) : null}
        </div>
        <p className="text-meta text-text-subtle">
          <span style={{ color: c.color }} className="font-semibold">
            {a.kind === 'milestone' ? 'Milestone' : a.kind === 'birthday' ? 'Birthday' : c.name}
          </span>{' '}
          · {fmtDate(a.date)}
          {editable ? (
            <span className="ml-1 inline-flex items-center gap-0.5">
              · <V.icon className="size-3" /> {V.label}
            </span>
          ) : null}
        </p>
        {a.description ? (
          <p className="mt-1 text-label font-normal text-text-muted">{a.description}</p>
        ) : null}
        {a.imageUrl ? (
          <a href={toApiUrl(a.imageUrl)} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={toApiUrl(a.imageUrl)}
              alt=""
              className="mt-2 max-h-40 rounded-lg border border-border object-cover"
            />
          </a>
        ) : null}
      </div>
    </article>
  );
}

/** Add or edit an achievement. Saved through the offline queue. */
export function AchievementEditor({
  open,
  onOpenChange,
  editing,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  editing: Achievement | null;
}) {
  const { policy } = useCelebrationState();
  const cats = offeredCategories(policy);
  const actions = useCelebrationActions();
  const upload = useCelebrationImage();
  const { toast } = useToast();
  const own = !editing || editing.kind === 'user';
  const [f, setF] = React.useState(() => ({
    title: editing?.title ?? '',
    description: editing?.description ?? '',
    date: editing?.date ?? new Date().toISOString().slice(0, 10),
    category: editing?.category ?? cats[0]?.id ?? 'other',
    imageUrl: editing?.imageUrl ?? null,
    visibility: editing?.visibility ?? ('public' as AchievementVisibility),
  }));
  const [uploading, setUploading] = React.useState(false);
  const file = React.useRef<HTMLInputElement>(null);
  const save = () => {
    if (editing)
      void actions.act(
        'PATCH',
        `/v1/celebrations/achievements/${editing.id}`,
        'Edit achievement',
        own ? f : { visibility: f.visibility },
      );
    else
      void actions.act('POST', '/v1/celebrations/achievements', 'Add achievement', {
        ...f,
        clientId: uuidv7(),
      });
    toast({ title: editing ? 'Achievement updated' : 'Achievement added 🏆', tone: 'success' });
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={editing ? 'Edit achievement' : 'Add an achievement'}
        description="A promotion, a certificate, an award, a personal milestone…"
      >
        <div className="flex flex-col gap-3">
          {own ? (
            <>
              <label className="flex flex-col gap-1 text-label text-text">
                Title
                <Input
                  value={f.title}
                  maxLength={120}
                  onChange={(e) => setF({ ...f, title: e.target.value })}
                  placeholder="Promoted to Senior Analyst"
                />
              </label>
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Category">
                {cats.map((c) => (
                  <button
                    key={c.id}
                    role="radio"
                    aria-checked={f.category === c.id}
                    onClick={() => setF({ ...f, category: c.id })}
                    className={cn(
                      'flex items-center gap-1 rounded-full border px-2.5 py-1 text-meta',
                      f.category === c.id
                        ? 'text-white'
                        : 'border-border text-text-muted hover:text-text',
                    )}
                    style={
                      f.category === c.id
                        ? { background: c.color, borderColor: c.color }
                        : undefined
                    }
                  >
                    {c.emoji} {c.name}
                  </button>
                ))}
              </div>
              <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
                <label className="flex flex-col gap-1 text-label text-text">
                  Date
                  <Input
                    type="date"
                    value={f.date}
                    onChange={(e) => setF({ ...f, date: e.target.value })}
                  />
                </label>
                <div className="flex flex-col gap-1 text-label text-text">
                  Picture or certificate
                  <input
                    ref={file}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={async (e) => {
                      const x = e.target.files?.[0];
                      e.target.value = '';
                      if (!x) return;
                      setUploading(true);
                      try {
                        setF((p) => ({ ...p, imageUrl: null }));
                        const url = await upload(await fileToDataUrl(x, 1400));
                        setF((p) => ({ ...p, imageUrl: url }));
                      } catch (err) {
                        toast({ title: (err as Error).message, tone: 'danger' });
                      } finally {
                        setUploading(false);
                      }
                    }}
                  />
                  {f.imageUrl ? (
                    <span className="flex items-center gap-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={toApiUrl(f.imageUrl)}
                        alt=""
                        className="h-10 rounded border border-border"
                      />
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setF({ ...f, imageUrl: null })}
                      >
                        <X /> Remove
                      </Button>
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={uploading}
                      onClick={() => file.current?.click()}
                    >
                      <ImagePlus /> Upload
                    </Button>
                  )}
                </div>
              </div>
              <label className="flex flex-col gap-1 text-label text-text">
                Description
                <Textarea
                  rows={3}
                  maxLength={1000}
                  value={f.description}
                  onChange={(e) => setF({ ...f, description: e.target.value })}
                />
              </label>
            </>
          ) : (
            <p className="text-label font-normal text-text-muted">
              {editing?.title} was recognised by SampConnect. You can choose who sees it.
            </p>
          )}
          <div className="flex gap-1" role="radiogroup" aria-label="Who can see it">
            {ACHIEVEMENT_VISIBILITIES.map((v) => {
              const V = VIS[v];
              return (
                <button
                  key={v}
                  role="radio"
                  aria-checked={f.visibility === v}
                  onClick={() => setF({ ...f, visibility: v })}
                  className={cn(
                    'flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-meta',
                    f.visibility === v
                      ? 'border-accent bg-accent-soft text-text'
                      : 'border-border text-text-muted',
                  )}
                >
                  <V.icon className="size-3.5" /> {V.label}
                </button>
              );
            })}
          </div>
          <Button onClick={save} disabled={(own && (!f.title.trim() || !f.date)) || uploading}>
            {editing ? 'Save' : 'Add achievement'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Achievements as a timeline, grouped by year. Yours are editable. */
export function AchievementsTimeline({ userId, compact }: { userId: string; compact?: boolean }) {
  const { session } = useAuth();
  const self = userId === session!.user.userId;
  const { policy } = useCelebrationState();
  const path = self
    ? '/v1/celebrations/achievements'
    : `/v1/celebrations/achievements/user/${userId}`;
  const { data } = useCelebrations<AchievementList>(path, ['achievements'], { userId });
  const actions = useCelebrationActions();
  const [editing, setEditing] = React.useState<Achievement | null | 'new'>(null);
  const [filter, setFilter] = React.useState<'all' | 'user' | 'milestone'>('all');
  if (!policy.achievementsEnabled) return null;
  const items = (data?.items ?? []).filter((a) =>
    filter === 'all' ? true : filter === 'user' ? a.kind === 'user' : a.kind !== 'user',
  );
  const years = new Map<string, Achievement[]>();
  for (const a of items) {
    const y = a.date.slice(0, 4);
    years.set(y, [...(years.get(y) ?? []), a]);
  }
  return (
    <section aria-label="Achievements" data-testid="achievements">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 font-display text-h3 text-text">
          <Award className="size-5 text-amber-500" /> Achievements
        </h2>
        {!compact ? (
          <div className="flex rounded-md border border-border bg-surface p-0.5" role="tablist">
            {(['all', 'user', 'milestone'] as const).map((x) => (
              <button
                key={x}
                role="tab"
                aria-selected={filter === x}
                onClick={() => setFilter(x)}
                className={cn(
                  'rounded-sm px-2.5 py-1 text-meta',
                  filter === x ? 'bg-accent-soft text-text' : 'text-text-muted',
                )}
              >
                {x === 'all' ? 'All' : x === 'user' ? 'Added' : 'Badges'}
              </button>
            ))}
          </div>
        ) : null}
        {self ? (
          <Button size="sm" className="ml-auto" onClick={() => setEditing('new')}>
            <Plus /> Add
          </Button>
        ) : null}
      </div>
      {self && data?.profileCompletion != null && data.profileCompletion < 100 ? (
        <div className="mb-3 rounded-xl border border-border bg-surface/60 px-3 py-2">
          <div className="flex justify-between text-meta text-text-muted">
            <span>Profile completion</span>
            <span>{data.profileCompletion}%</span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-border">
            <div
              className="h-full rounded-full bg-gradient-to-r from-pink-500 via-fuchsia-500 to-amber-400"
              style={{ width: `${data.profileCompletion}%` }}
            />
          </div>
        </div>
      ) : null}
      {!items.length ? (
        <p className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-label font-normal text-text-subtle">
          {self
            ? 'Add your first achievement: a promotion, a certificate, an award…'
            : 'No achievements to show yet.'}
          {!self && data?.hiddenCount ? ` ${data.hiddenCount} more are private.` : ''}
        </p>
      ) : (
        <ol className="relative flex flex-col gap-4 border-l-2 border-dashed border-border pl-5">
          {[...years.entries()].map(([y, list]) => (
            <li key={y} className="relative">
              <span className="absolute -left-[31px] top-0.5 size-4 rounded-full bg-gradient-to-br from-amber-400 to-pink-500 ring-4 ring-bg" />
              <h3 className="mb-2 font-display text-label text-text-muted">{y}</h3>
              <div className={cn('grid gap-2', !compact && 'md:grid-cols-2')}>
                {(compact ? list.slice(0, 4) : list).map((a) => (
                  <AchievementCard
                    key={a.id}
                    a={a}
                    editable={self}
                    onEdit={() => setEditing(a)}
                    onDelete={() =>
                      void actions.act(
                        'DELETE',
                        `/v1/celebrations/achievements/${a.id}`,
                        'Remove achievement',
                      )
                    }
                  />
                ))}
              </div>
            </li>
          ))}
          {!self && data?.hiddenCount ? (
            <li className="text-meta text-text-subtle">{data.hiddenCount} more are private.</li>
          ) : null}
        </ol>
      )}
      {editing ? (
        <AchievementEditor
          key={editing === 'new' ? 'new' : editing.id}
          open
          onOpenChange={(v) => !v && setEditing(null)}
          editing={editing === 'new' ? null : editing}
        />
      ) : null}
    </section>
  );
}
