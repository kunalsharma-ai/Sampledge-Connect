'use client';
import * as React from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, Lock, Save, Undo2 } from 'lucide-react';
import {
  BUILT_IN_FEATURES,
  type NavSectionSide,
  type SectionLayoutView,
} from '@sampledge/contracts';
import { Badge, Button, Input, StateView, cn, useToast } from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { useEngineChange } from '@/lib/engine';
import { useEntitlementsApi } from './api';
import { DraftNotice, SaveAsDraft, useDraft } from './draft';

const errorText = (e: unknown) =>
  e instanceof ApiFailure ? e.error.message : (e as Error).message;
/** The features of the catalogue a section needs (a key not in the catalogue is always on). */
const sectionFeatures = (keys: string[]) => BUILT_IN_FEATURES.filter((f) => keys.includes(f.key));

type Row = SectionLayoutView['sections'][number];
type Draft = Record<string, { label: string; hidden: boolean }>;

const SIDES: { id: NavSectionSide; label: string; hint: string }[] = [
  { id: 'work', label: 'Work', hint: 'Communication and productivity. Opens on the first one.' },
  { id: 'social', label: 'Connect', hint: 'Engagement and community. Opens on the first one.' },
  {
    id: 'business',
    label: 'Business',
    hint: 'Customer work. Only people with a Business seat see this side.',
  },
];

/**
 * Console → Features & modules → Sections & menus (docs/feature-allocation.md): rename,
 * reorder and hide the app's menu sections for every workspace, web and phone, live. Which
 * workspaces get a section's features stays in the plans and each workspace's allocation.
 */
export function SectionsEditor({
  canEdit,
  tenantId,
  onOpenDraft,
}: {
  canEdit: boolean;
  onOpenDraft?: () => void;
  /** One client's own menu, on top of the menu for everyone. */
  tenantId?: string;
}) {
  const api = useEntitlementsApi();
  const { toast } = useToast();
  const [view, setView] = React.useState<SectionLayoutView | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [order, setOrder] = React.useState<Record<NavSectionSide, string[]>>({
    work: [],
    social: [],
    business: [],
  });
  const [draft, setDraft] = React.useState<Draft>({});
  const [saving, setSaving] = React.useState(false);
  const drafted = useDraft(canEdit && !tenantId);
  const waiting = drafted.items.find((i) => i.part === 'menus');

  const reset = React.useCallback((v: SectionLayoutView) => {
    const sorted = (side: NavSectionSide) =>
      v.sections
        .map((s, i) => ({ s, i }))
        .filter(({ s }) => s.side === side)
        .sort((a, b) => (a.s.order ?? 1000 + a.i) - (b.s.order ?? 1000 + b.i))
        .map(({ s }) => s.id);
    setOrder({ work: sorted('work'), social: sorted('social'), business: sorted('business') });
    setDraft(
      Object.fromEntries(
        v.sections.map((s) => [s.id, { label: s.customLabel ?? '', hidden: s.hidden }]),
      ),
    );
  }, []);
  const load = React.useCallback(() => {
    api
      .sections(tenantId)
      .then((v) => {
        setView(v);
        reset(v);
        setError(null);
      })
      .catch((e) => setError(errorText(e)));
  }, [api, reset, tenantId]);
  React.useEffect(load, [load]);
  useEngineChange(['entitlements'], (e) => {
    if (e.type === 'entitlements' && e.reason === 'usage') return;
    if (!saving) load();
  });

  if (!view)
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
      <StateView state="loading" title="Loading sections" />
    );

  const byId = new Map(view.sections.map((s) => [s.id, s]));
  const builtInOrder = (side: NavSectionSide) =>
    view.sections.filter((s) => s.side === side).map((s) => s.id);
  const orderChanged = (side: NavSectionSide) =>
    order[side].join() !==
    view.sections
      .map((s, i) => ({ s, i }))
      .filter(({ s }) => s.side === side)
      .sort((a, b) => (a.s.order ?? 1000 + a.i) - (b.s.order ?? 1000 + b.i))
      .map(({ s }) => s.id)
      .join();
  const dirty =
    orderChanged('work') ||
    orderChanged('social') ||
    orderChanged('business') ||
    view.sections.some(
      (s) =>
        (draft[s.id]?.label.trim() || null) !== s.customLabel || !!draft[s.id]?.hidden !== s.hidden,
    );

  const move = (side: NavSectionSide, id: string, by: -1 | 1) =>
    setOrder((o) => {
      const list = [...o[side]];
      const i = list.indexOf(id);
      const j = i + by;
      if (j < 0 || j >= list.length) return o;
      [list[i], list[j]] = [list[j]!, list[i]!];
      return { ...o, [side]: list };
    });

  const rows = () =>
    (['work', 'social', 'business'] as const).flatMap((side) => {
      const custom = order[side].join() !== builtInOrder(side).join();
      return order[side].map((id, i) => ({
        id,
        label: draft[id]?.label.trim() || null,
        order: custom ? i + 1 : null,
        hidden: !!draft[id]?.hidden,
      }));
    });
  const save = async () => {
    setSaving(true);
    try {
      const v = await api.saveSections({ sections: rows() }, tenantId);
      setView(v);
      reset(v);
      toast({
        title: 'Menus saved',
        description: tenantId
          ? 'This client gets its new menu on web and phone straight away.'
          : 'Every workspace gets the new menu on web and phone straight away.',
        tone: 'success',
      });
    } catch (e) {
      toast({ title: 'That didn’t save', description: errorText(e), tone: 'danger' });
    } finally {
      setSaving(false);
    }
  };

  const restoreBuiltIn = () => {
    setOrder({
      work: builtInOrder('work'),
      social: builtInOrder('social'),
      business: builtInOrder('business'),
    });
    setDraft(Object.fromEntries(view.sections.map((s) => [s.id, { label: '', hidden: false }])));
  };

  return (
    <div className="flex flex-col gap-5 pb-20" data-testid="sections-editor">
      <section className="rounded-2xl border border-border bg-surface p-5">
        <h2 className="font-display text-h3 text-text">Sections & menus</h2>
        <p className="mt-1 max-w-3xl text-label font-normal text-text-muted">
          {tenantId
            ? 'Rename, reorder and hide menu sections for this client only, on web and phone. Everything else follows the menu for everyone.'
            : 'Rename, reorder and hide the sections of the SampConnect menu for every workspace, on web and phone.'}{' '}
          A section also follows its features: when a plan or a workspace’s allocation turns them
          all off it disappears, and when they are locked it shows a lock. Each side’s first section
          can be renamed and moved but not hidden.
        </p>
        {view.updatedAt ? (
          <p className="mt-2 text-meta text-text-subtle">
            Last changed {new Date(view.updatedAt).toLocaleString()}
            {view.updatedByName ? ` by ${view.updatedByName}` : ''}.
          </p>
        ) : null}
      </section>

      <DraftNotice
        items={waiting ? [waiting] : []}
        onOpen={onOpenDraft}
        onEdit={() => {
          const by = new Map(waiting!.menu!.map((r) => [r.id, r]));
          reset({
            ...view,
            sections: view.sections.map((s) => {
              const r = by.get(s.id);
              return r ? { ...s, customLabel: r.label, order: r.order, hidden: r.hidden } : s;
            }),
          });
        }}
      />

      <div className="grid gap-5 xl:grid-cols-2 2xl:grid-cols-3">
        {SIDES.map((side) => (
          <section
            key={side.id}
            className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-surface p-4"
            aria-label={`${side.label} menu`}
          >
            <div>
              <h3 className="text-label text-text">{side.label} menu</h3>
              <p className="text-meta text-text-subtle">{side.hint}</p>
            </div>
            <ol className="flex flex-col gap-2">
              {order[side.id].map((id, i) => {
                const s = byId.get(id) as Row;
                const d = draft[id] ?? { label: '', hidden: false };
                return (
                  <li
                    key={id}
                    data-section={id}
                    className={cn(
                      'flex flex-wrap items-center gap-2 rounded-xl border bg-bg/40 p-3',
                      d.hidden ? 'border-dashed border-border opacity-60' : 'border-border',
                    )}
                  >
                    <span className="w-6 shrink-0 text-center text-meta text-text-subtle">
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1 basis-48">
                      <Input
                        value={d.label}
                        placeholder={s.label}
                        maxLength={40}
                        disabled={!canEdit}
                        aria-label={`Name for ${s.label}`}
                        onChange={(e) =>
                          setDraft((x) => ({ ...x, [id]: { ...d, label: e.target.value } }))
                        }
                      />
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        {sectionFeatures(s.features).length ? (
                          sectionFeatures(s.features).map((f) => (
                            <Badge key={f.key} tone="neutral" className="text-[10px]">
                              {f.label}
                            </Badge>
                          ))
                        ) : (
                          <span className="text-meta text-text-subtle">Always available</span>
                        )}
                        {s.own ? (
                          <Badge tone="accent" className="text-[10px]">
                            Set for this client
                          </Badge>
                        ) : null}
                        {s.planned ? (
                          <Badge
                            tone="warning"
                            className="text-[10px]"
                            title="Being built. Its name, place and features can be set already; it joins the menu when it is ready."
                          >
                            Coming
                          </Badge>
                        ) : null}
                        {s.required ? (
                          <Badge tone="accent" className="text-[10px]">
                            <Lock className="size-3" aria-hidden /> Opens this side
                          </Badge>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={!canEdit || i === 0}
                        onClick={() => move(side.id, id, -1)}
                        aria-label={`Move ${s.label} up`}
                      >
                        <ArrowUp />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={!canEdit || i === order[side.id].length - 1}
                        onClick={() => move(side.id, id, 1)}
                        aria-label={`Move ${s.label} down`}
                      >
                        <ArrowDown />
                      </Button>
                      <Button
                        variant={d.hidden ? 'secondary' : 'ghost'}
                        size="sm"
                        disabled={!canEdit || !!s.required}
                        onClick={() =>
                          setDraft((x) => ({ ...x, [id]: { ...d, hidden: !d.hidden } }))
                        }
                        aria-pressed={d.hidden}
                        aria-label={`${d.hidden ? 'Show' : 'Hide'} ${s.label}`}
                      >
                        {d.hidden ? <EyeOff /> : <Eye />}
                        {d.hidden ? 'Hidden' : 'Shown'}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>

      {canEdit ? (
        <div
          className={cn(
            'sticky bottom-3 z-10 flex flex-wrap items-center gap-3 rounded-xl border border-accent/40 bg-surface-raised px-4 py-3 shadow-lg transition',
            dirty ? 'opacity-100' : 'pointer-events-none opacity-0',
          )}
        >
          <span className="min-w-0 flex-1 text-label text-text">Unsaved menu changes</span>
          <Button variant="ghost" size="sm" onClick={() => reset(view)}>
            <Undo2 /> Discard
          </Button>
          {tenantId ? null : (
            <SaveAsDraft
              change={() => ({ kind: 'menus', body: { sections: rows() } })}
              onSaved={() => (reset(view), drafted.load())}
            />
          )}
          <Button size="sm" onClick={() => void save()} loading={saving} disabled={!dirty}>
            <Save /> {tenantId ? 'Save for this client' : 'Save for everyone'}
          </Button>
        </div>
      ) : null}
      {canEdit && !tenantId ? (
        <Button variant="ghost" size="sm" className="self-start" onClick={restoreBuiltIn}>
          <Undo2 /> Back to SampConnect’s names and order
        </Button>
      ) : null}
    </div>
  );
}
