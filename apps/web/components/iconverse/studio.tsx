'use client';
import * as React from 'react';
import { Check, Copy, CopyPlus, Eye, Pencil, RotateCcw, Save, Search, Undo2 } from 'lucide-react';
import {
  ICON_FAVOURITES_MAX,
  ICON_REGISTRY,
  iconEntry,
  isMenuIcon,
  type IconCollection,
  type IconEntry,
  type IconMatch,
  type IconPolicy,
  type IconPrefs,
  type IconStudioState,
} from '@sampledge/contracts';
import { themeToCssVars } from '@sampledge/design-tokens';
import {
  Button,
  Card,
  Dialog,
  DialogContent,
  Input,
  Switch,
  cn,
  useTheme,
  useToast,
} from '@sampledge/ui';
import { useT } from '@sampledge/i18n/react';
import { useAppearance } from '@/lib/appearance';
import {
  IconPreviewContext,
  ensureGlyphs,
  previewIcons,
  useIconApi,
  useIconSources,
  useIconStore,
} from '@/lib/iconverse';
import {
  applyIconPack,
  changeIconLook,
  changedIconsInScope,
  ownIconColorCount,
  restoreIcons,
  type IconPackScope,
} from '@sampledge/contracts';
import { CollectionsTab } from './collections';
import { EntryIcon } from './entry-icon';
import { IconEditor } from './icon-editor';
import { LibraryBrowser, type Choice } from './library-browser';
import { IconLooks } from './icon-looks';
import { LivePreview } from './live-preview';
import { useStudioIcons } from './member-icons';
import { PacksTab } from './packs';
import { UploadIconDialog } from './upload-dialog';
import { WorkspaceRules } from './workspace-rules';

type Tab =
  | 'all'
  | 'main'
  | 'work'
  | 'connect'
  | 'business'
  | 'modules'
  | 'actions'
  | 'status'
  | 'animated'
  | 'collections'
  | 'packs'
  | 'rules';

/** The icons each section of the studio lists. */
const LISTS: Partial<Record<Tab, IconEntry[]>> = {
  main: ICON_REGISTRY.filter((e) => e.kind === 'side' || e.kind === 'module'),
  work: ICON_REGISTRY.filter((e) => e.side === 'work'),
  connect: ICON_REGISTRY.filter((e) => e.side === 'connect'),
  business: ICON_REGISTRY.filter((e) => e.side === 'business'),
  modules: ICON_REGISTRY.filter(
    (e) => e.kind === 'submodule' || (e.kind === 'module' && e.side === 'both'),
  ),
  actions: ICON_REGISTRY.filter((e) => e.kind === 'action' || e.kind === 'symbol'),
  status: ICON_REGISTRY.filter((e) => e.kind === 'status' || e.id === 'nav.notifications'),
};

const same = (a: IconPrefs, b: IconPrefs) => {
  const bare = (p: IconPrefs) => {
    const { favourites: _f, ...rest } = p;
    return JSON.stringify(rest);
  };
  return bare(a) === bare(b);
};
const newId = () =>
  [...crypto.getRandomValues(new Uint8Array(12))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
const message = (e: unknown) =>
  (e as { error?: { message?: string } })?.error?.message ?? (e as Error)?.message ?? '';

/**
 * Iconverse Studio, "Design Your Own SampConnect Experience" (docs/iconverse.md). Everything is
 * tried here first: the live preview follows every change, "Preview" wears it in the whole app,
 * and only "Apply" saves it to the account.
 */
export function IconStudio() {
  const t = useT();
  const { toast } = useToast();
  const { appearance, choose } = useAppearance();
  const { state, draft } = useIconStore();
  const api = useIconApi();
  const live = useIconSources();
  const saved = React.useMemo(() => appearance.icons ?? {}, [appearance.icons]);
  // Coming back from "Preview in the app", the design being tried is still here.
  const [prefs, setPrefs] = React.useState<IconPrefs>(draft ?? saved);
  const icons = useStudioIcons();
  const [tab, setTab] = React.useState<Tab>('all');
  const [q, setQ] = React.useState('');
  const [many, setMany] = React.useState(false);
  const [picked, setPicked] = React.useState<string[]>([]);
  const [editing, setEditing] = React.useState<IconEntry[] | null>(null);
  const [assigning, setAssigning] = React.useState<Choice | null>(null);
  // What to do with the icon being uploaded.
  const [uploading, setUploading] = React.useState<{ use: (ref: string) => void } | null>(null);
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [naming, setNaming] = React.useState<string | null>(null);
  const [matching, setMatching] = React.useState(false);
  const [pack, setPack] = React.useState<{
    id: string;
    scope: IconPackScope;
    count: number;
  } | null>(null);
  const [busy, setBusy] = React.useState(false);

  // Another device changed the icons: follow it, unless something is being designed here.
  const before = React.useRef(saved);
  React.useEffect(() => {
    const old = before.current;
    before.current = saved;
    setPrefs((p) => (same(p, old) ? saved : p));
  }, [saved]);
  React.useEffect(() => {
    void ensureGlyphs(ICON_REGISTRY.map((e) => `lib:${e.glyph}`));
  }, []);

  const may = state?.can ?? { customize: true, upload: false, manage: false };
  // A member of a panel makes icons of their own; files and other people's icons are not for them.
  const can = icons.member ? { ...may, upload: false, manage: false } : may;
  const dirty = !same(prefs, saved);
  const favourites = saved.favourites ?? prefs.favourites ?? [];
  const sources = React.useMemo(() => ({ ...live, mine: prefs }), [live, prefs]);
  // Drawings chosen here or in a collection load as soon as they are needed.
  React.useEffect(() => {
    const refs = [prefs, ...(state?.collections ?? []).map((c) => c.prefs), state?.defaults]
      .flatMap((p) => Object.values(p?.items ?? {}).map((l) => l.icon))
      .filter((r): r is string => !!r);
    void ensureGlyphs(refs);
  }, [prefs, state]);
  React.useEffect(() => {
    void ensureGlyphs(ICON_REGISTRY.flatMap((e) => (e.art ? [`art:${e.art}`] : [])));
  }, []);

  const favourite = (ref: string) => {
    const next = favourites.includes(ref)
      ? favourites.filter((x) => x !== ref)
      : [ref, ...favourites].slice(0, ICON_FAVOURITES_MAX);
    // Hearts save at once and leave the icons in use alone.
    choose({ icons: { ...saved, favourites: next } });
    setPrefs((p) => ({ ...p, favourites: next }));
  };
  const apply = (p: IconPrefs) => {
    const next = { ...p, favourites };
    choose({ icons: next });
    setPrefs(next);
    previewIcons(null);
    toast({
      title: t('Your icons are saved') as string,
      description: t('They follow you on every device you sign in on.') as string,
      tone: 'success',
    });
  };
  const run = async (fn: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try {
      await fn();
      if (done) toast({ title: done, tone: 'success' });
      return true;
    } catch (e) {
      toast({
        title: t('That didn’t work') as string,
        description: message(e) || undefined,
        tone: 'danger',
      });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const keep = (id: string, name: string, p: IconPrefs, shared: boolean, done: string) => {
    const { favourites: _f, ...rest } = p;
    return run(
      () => api('PUT', `/v1/me/icons/collections/${id}`, { name, prefs: rest, shared }),
      done,
    );
  };
  const open = state?.collections.find((c) => c.id === openId) ?? null;
  const mayWrite = !!open && (open.mine || can.manage);
  const save = () => {
    if (open && mayWrite)
      void keep(open.id, open.name, prefs, open.shared, t('Collection saved') as string);
    else setNaming('');
  };
  const duplicate = (c: IconCollection) =>
    void keep(
      newId(),
      `${c.name.slice(0, 50)} (${t('copy')})`,
      c.prefs,
      false,
      t('Copied') as string,
    );

  const usePack = (id: string, scope: IconPackScope) => {
    const mine = changedIconsInScope(prefs, scope, ICON_REGISTRY);
    if (mine.length) setPack({ id, scope, count: mine.length });
    else setPrefs((p) => applyIconPack(p, id, scope, ICON_REGISTRY, 'keep'));
  };
  const match = (m: IconMatch) => {
    setMatching(false);
    setPrefs((p) => ({ ...p, match: m }));
  };
  const { theme } = useTheme();
  const appColors = React.useMemo(() => themeToCssVars(theme) as React.CSSProperties, [theme]);
  const matched = !!prefs.match && prefs.match !== 'off';

  const tabs: [Tab, string][] = [
    ['all', 'All icons at once'],
    ['main', icons.member ? 'My menu' : 'Main navigation'],
    ...(icons.member
      ? []
      : ([
          ['work', 'Work'],
          ['connect', 'Connect'],
          ['business', 'Business'],
        ] as [Tab, string][])),
    ...(icons.member ? [] : ([['modules', 'Modules and submodules']] as [Tab, string][])),
    ['actions', 'Actions and functions'],
    ['status', 'Notifications and status'],
    ['animated', 'Animated icons'],
    ['collections', 'My saved collections'],
    ['packs', 'Theme packs'],
    ...(can.manage && !icons.member ? ([['rules', 'Workspace rules']] as [Tab, string][]) : []),
  ];
  const list = tab === 'main' && icons.member ? icons.menu : LISTS[tab]?.filter(icons.fits);
  const needle = q.trim().toLowerCase();
  const shown = list?.filter(
    (e) => !needle || `${t(e.label)} ${e.label} ${e.glyph}`.toLowerCase().includes(needle),
  );

  if (!can.customize)
    return (
      <Card className="mt-6 p-5" data-testid="icon-studio-locked">
        <h2 className="text-label text-text">{t('Your workspace sets the icons for everyone')}</h2>
        <p className="mt-1 text-meta text-text-subtle">
          {t('Ask a workspace admin if you would like to choose your own.')}
        </p>
      </Card>
    );

  return (
    <IconPreviewContext.Provider value={{ sources }}>
      <div data-testid="icon-studio">
        <div className="sticky top-0 z-10 -mx-1 mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface/95 p-2 shadow-sm backdrop-blur">
          <Button
            size="sm"
            disabled={!dirty}
            onClick={() => apply(prefs)}
            data-testid="studio-apply"
          >
            <Check /> {t('Apply')}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => previewIcons(prefs)}
            disabled={!dirty}
            data-testid="studio-preview"
          >
            <Eye /> {t('Preview')}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={save}
            loading={busy}
            data-testid="studio-save"
          >
            <Save /> {t('Save')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setNaming(open ? `${open.name.slice(0, 50)} 2` : '')}
            data-testid="studio-save-as"
          >
            <CopyPlus /> {t('Save as')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={!open}
            onClick={() => open && duplicate(open)}
            data-testid="studio-duplicate"
          >
            <Copy /> {t('Duplicate')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setPrefs({ favourites });
              setOpenId(null);
            }}
            data-testid="studio-reset"
          >
            <RotateCcw /> {t('Reset all')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={!dirty}
            onClick={() => {
              setPrefs(saved);
              previewIcons(null);
            }}
            data-testid="studio-cancel"
          >
            <Undo2 /> {t('Cancel')}
          </Button>
          <span className="ms-auto text-meta text-text-subtle" aria-live="polite">
            {open ? `${open.name} · ` : ''}
            {dirty ? t('Not applied yet') : t('In use now')}
          </span>
        </div>

        <Card className="mt-3 flex flex-wrap items-center gap-3 p-4">
          <Switch
            checked={matched}
            onChange={(on) =>
              on ? (ownIconColorCount(prefs) ? setMatching(true) : match('theme')) : match('off')
            }
            label={t('Automatically match icons with selected theme') as string}
            data-testid="studio-match"
          />
          <div className="min-w-0 flex-1 basis-60">
            <p className="text-label text-text">
              {t('Automatically match icons with selected theme')}
            </p>
            <p className="text-meta text-text-subtle">
              {prefs.match === 'all'
                ? t('Every icon takes the theme’s colours. Your own colours are kept for later.')
                : matched
                  ? t('Icons take the theme’s colours. Icons you coloured yourself keep theirs.')
                  : t('Your icon colours stay the same when the theme changes.')}
            </p>
          </div>
        </Card>

        <div className="mt-4 flex flex-col gap-5 xl:flex-row">
          <div className="min-w-0 flex-1">
            <div
              role="tablist"
              aria-label={t('Iconverse Studio') as string}
              className="flex gap-1.5 overflow-x-auto pb-2 scroll-fade-x"
            >
              {tabs.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  onClick={() => {
                    setTab(id);
                    setPicked([]);
                  }}
                  data-testid={`studio-tab-${id}`}
                  className={cn(
                    'h-9 shrink-0 rounded-full border px-3 text-label font-normal transition-colors',
                    tab === id
                      ? 'border-accent bg-accent text-accent-fg'
                      : 'border-border text-text-muted hover:text-text',
                  )}
                >
                  {t(label)}
                </button>
              ))}
            </div>
            <div className="mt-2" role="tabpanel">
              {tab === 'all' ? (
                <IconLooks
                  sections={icons.own.map((e) => e.id.slice(4))}
                  prefs={prefs}
                  onChange={setPrefs}
                  onEdit={(e) => setEditing([e])}
                />
              ) : shown ? (
                <>
                  <div className="mb-3 flex flex-wrap items-center gap-2">
                    <div className="relative min-w-0 flex-1 basis-48">
                      <Search
                        className="pointer-events-none absolute start-2.5 top-2.5 size-4 text-text-subtle"
                        aria-hidden
                      />
                      <Input
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                        placeholder={t('Find a section or button') as string}
                        aria-label={t('Find a section or button') as string}
                        className="h-9 ps-8"
                        data-testid="studio-find"
                      />
                    </div>
                    <Button
                      size="sm"
                      variant={many ? 'primary' : 'secondary'}
                      aria-pressed={many}
                      onClick={() => {
                        setMany(!many);
                        setPicked([]);
                      }}
                      data-testid="studio-many"
                    >
                      {t('Change several')}
                    </Button>
                    {many ? (
                      <>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setPicked(shown.map((e) => e.id))}
                        >
                          {t('Select all')}
                        </Button>
                        <Button
                          size="sm"
                          disabled={!picked.length}
                          onClick={() =>
                            setEditing(
                              picked.map((id) => iconEntry(id)).filter((e): e is IconEntry => !!e),
                            )
                          }
                          data-testid="studio-edit-many"
                        >
                          <Pencil /> {t('Customize {count}', { count: picked.length })}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={!picked.length}
                          onClick={() => setPrefs((p) => restoreIcons(p, picked, 'original'))}
                        >
                          <RotateCcw /> {t('Restore')}
                        </Button>
                      </>
                    ) : null}
                  </div>
                  <ul
                    // The menu's own colours, not those of this settings page.
                    style={appColors}
                    className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-2"
                  >
                    {shown.map((e) => {
                      const on = picked.includes(e.id);
                      return (
                        <li
                          key={e.id}
                          className="[contain-intrinsic-size:104px] [content-visibility:auto]"
                        >
                          <button
                            type="button"
                            aria-pressed={many ? on : undefined}
                            onClick={() =>
                              many
                                ? setPicked((x) =>
                                    on ? x.filter((i) => i !== e.id) : [...x, e.id],
                                  )
                                : setEditing([e])
                            }
                            aria-label={`${t('Customize icon')}: ${t(e.label)}`}
                            data-icon-entry={e.id}
                            className={cn(
                              'relative flex h-26 w-full flex-col items-center justify-center gap-2 rounded-xl border px-1.5 text-center transition-colors',
                              on
                                ? 'border-accent bg-accent/10'
                                : 'border-border bg-surface hover:border-accent',
                            )}
                          >
                            <EntryIcon entry={e} size={isMenuIcon(e) ? 36 : 24} />
                            <span className="line-clamp-2 text-[11px] leading-tight text-text-muted">
                              {t(e.label)}
                            </span>
                            {prefs.items?.[e.id] ? (
                              <span
                                className="absolute end-1.5 top-1.5 size-2 rounded-full bg-accent"
                                title={t('Changed by you') as string}
                              />
                            ) : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  {!shown.length ? (
                    <p className="py-6 text-center text-label font-normal text-text-muted">
                      {t('Nothing matches that.')}
                    </p>
                  ) : null}
                </>
              ) : tab === 'animated' ? (
                <>
                  <p className="mb-3 text-label font-normal text-text-muted">
                    {t(
                      'Drawn for SampConnect, each with a movement of its own. Choose one, then the sections it is for.',
                    )}
                  </p>
                  <LibraryBrowser
                    animatedOnly
                    favourites={favourites}
                    onFavourite={favourite}
                    styles={state?.policy.styles ?? null}
                    onPick={(c) => setAssigning(c)}
                  />
                </>
              ) : tab === 'collections' ? (
                <CollectionsTab
                  open={openId}
                  onOpen={(c) => {
                    setPrefs({ ...c.prefs, favourites });
                    setOpenId(c.id);
                  }}
                  onRename={(c, name) =>
                    void keep(c.id, name, c.prefs, c.shared, t('Renamed') as string)
                  }
                  onDuplicate={duplicate}
                  onShare={(c, shared) =>
                    void keep(c.id, c.name, c.prefs, shared, t('Saved') as string)
                  }
                  onDelete={(c) =>
                    void run(
                      () => api('DELETE', `/v1/me/icons/collections/${c.id}`),
                      t('Deleted') as string,
                    )
                  }
                />
              ) : tab === 'packs' ? (
                <PacksTab prefs={prefs} onApply={usePack} />
              ) : (
                <WorkspaceRules
                  prefs={prefs}
                  busy={busy}
                  onPolicy={(p: IconPolicy) =>
                    void run(
                      () => api('PUT', '/v1/admin/icons/policy', p) as Promise<IconStudioState>,
                      t('Rules saved') as string,
                    )
                  }
                  onDefaults={(p) => {
                    const { favourites: _f, ...rest } = p ?? {};
                    void run(
                      () => api('PUT', '/v1/admin/icons/defaults', { defaults: p ? rest : null }),
                      t('Workspace icons saved') as string,
                    );
                  }}
                />
              )}
            </div>
          </div>
          <aside className="shrink-0 xl:w-[430px]">
            <div className="xl:sticky xl:top-20">
              <h2 className="mb-2 text-label text-text">{t('Live preview')}</h2>
              <LivePreview />
            </div>
          </aside>
        </div>

        {editing ? (
          <IconEditor
            entries={editing}
            prefs={prefs}
            favourites={favourites}
            onFavourite={favourite}
            onUpload={(use) => setUploading({ use })}
            doneLabel={t('Done') as string}
            onClose={() => setEditing(null)}
            onTry={(p) => {
              setPrefs(p);
              setEditing(null);
              previewIcons(p);
            }}
            onDone={(p) => {
              setPrefs(p);
              setEditing(null);
            }}
          />
        ) : null}
        {uploading ? (
          <UploadIconDialog
            onClose={() => setUploading(null)}
            onAdded={(icon) => {
              setUploading(null);
              void ensureGlyphs([`my:${icon.id}`]);
              uploading.use(`my:${icon.id}`);
              toast({ title: t('Icon added') as string, tone: 'success' });
            }}
          />
        ) : null}
        {assigning ? (
          <AssignDialog
            choice={assigning}
            onClose={() => setAssigning(null)}
            onDone={(ids) => {
              setPrefs((p) =>
                changeIconLook(p, ids, {
                  icon: assigning.ref,
                  animation: 'signature',
                  trigger: 'always',
                }),
              );
              void ensureGlyphs([assigning.ref]);
              setAssigning(null);
            }}
          />
        ) : null}
        {naming !== null ? (
          <Dialog open onOpenChange={(o) => !o && setNaming(null)}>
            <DialogContent
              title={t('Save as a collection') as string}
              description={t('Keep these icons to use again later.') as string}
            >
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const id = newId();
                  const name = naming.trim();
                  if (!name) return;
                  void keep(id, name, prefs, false, t('Collection saved') as string).then((ok) => {
                    if (!ok) return;
                    setOpenId(id);
                    setNaming(null);
                  });
                }}
              >
                <Input
                  autoFocus
                  value={naming}
                  maxLength={60}
                  onChange={(e) => setNaming(e.target.value)}
                  placeholder={t('Name') as string}
                  aria-label={t('Name') as string}
                  data-testid="studio-name"
                />
                <Button type="submit" loading={busy} disabled={!naming.trim()}>
                  {t('Save')}
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        ) : null}
        {matching ? (
          <Ask
            title={
              t('Some icons have colours you chose ({count})', {
                count: ownIconColorCount(prefs),
              }) as string
            }
            text={t('Should those follow the theme too?') as string}
            onClose={() => setMatching(false)}
            choices={[
              {
                label: t('Keep my colours') as string,
                testId: 'match-keep',
                onClick: () => match('theme'),
              },
              {
                label: t('Change every icon') as string,
                testId: 'match-all',
                onClick: () => match('all'),
              },
            ]}
          />
        ) : null}
        {pack ? (
          <Ask
            title={
              t('Some of these icons were changed by you ({count})', {
                count: pack.count,
              }) as string
            }
            text={t('Keep your own icons, or use the pack for all of them?') as string}
            onClose={() => setPack(null)}
            choices={(['keep', 'replace'] as const).map((own) => ({
              label: (own === 'keep' ? t('Keep mine') : t('Replace them')) as string,
              testId: `pack-${own}`,
              onClick: () => {
                setPrefs((p) => applyIconPack(p, pack.id, pack.scope, ICON_REGISTRY, own));
                setPack(null);
              },
            }))}
          />
        ) : null}
      </div>
    </IconPreviewContext.Provider>
  );
}

/** Asks before anything would replace what somebody chose by hand. */
function Ask({
  title,
  text,
  choices,
  onClose,
}: {
  title: string;
  text: string;
  /** The first keeps things as they are, and is the main button. */
  choices: { label: string; testId: string; onClick: () => void }[];
  onClose: () => void;
}) {
  const t = useT();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={title} description={text}>
        <div className="flex flex-wrap justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={onClose}>
            {t('Cancel')}
          </Button>
          {[...choices].reverse().map((c) => (
            <Button
              key={c.testId}
              size="sm"
              variant={c === choices[0] ? 'primary' : 'secondary'}
              onClick={c.onClick}
              data-testid={c.testId}
            >
              {c.label}
            </Button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function AssignDialog({
  choice,
  onClose,
  onDone,
}: {
  choice: Choice;
  onClose: () => void;
  onDone: (ids: string[]) => void;
}) {
  const t = useT();
  const { menu } = useStudioIcons();
  const [ids, setIds] = React.useState<string[]>(() =>
    menu
      .filter((e) => `art:${e.art}` === choice.ref)
      .slice(0, 1)
      .map((e) => e.id),
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={`${t('Use')}: ${choice.name}`}
        description={t('Which sections is it for?') as string}
        className="w-[min(640px,calc(100vw-2rem))]"
      >
        <div className="flex max-h-[50dvh] flex-wrap gap-1.5 overflow-y-auto">
          {menu.map((e) => {
            const on = ids.includes(e.id);
            return (
              <button
                key={e.id}
                type="button"
                aria-pressed={on}
                onClick={() => setIds((x) => (on ? x.filter((i) => i !== e.id) : [...x, e.id]))}
                className={cn(
                  'flex items-center gap-1.5 rounded-full border py-1 pe-2.5 ps-1.5 text-meta',
                  on ? 'border-accent bg-accent/15 text-text' : 'border-border text-text-muted',
                )}
              >
                <EntryIcon entry={e} size={18} /> {t(e.label)}
              </button>
            );
          })}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button
            size="sm"
            disabled={!ids.length}
            onClick={() => onDone(ids)}
            data-testid="assign-done"
          >
            <Check /> {t('Use this icon')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
