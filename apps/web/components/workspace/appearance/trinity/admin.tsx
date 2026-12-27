'use client';
import * as React from 'react';
import { Check, Star, Trash2 } from 'lucide-react';
import {
  ORG_ZONE_THEMES_MAX,
  ZONE_COLLECTIONS,
  ZONE_COLLECTION_IDS,
  type FullZoneSet,
  type SavedZoneTheme,
  type ZoneThemePolicy,
} from '@sampledge/contracts';
import { ZONE_LIBRARY, zoneThemeDef, zonesOfTheme } from '@sampledge/design-tokens';
import { Button, Switch, cn, useToast } from '@sampledge/ui';
import { useZoneLooks, useZoneThemes } from '@/lib/zone-themes';
import { Block } from '../controls';
import { ZoneThumb } from './preview';

const PERSONAL: { id: ZoneThemePolicy['personal']; name: string; hint: string }[] = [
  {
    id: 'full',
    name: 'People design their own',
    hint: 'Ready-made themes, their own colours and saved combinations.',
  },
  {
    id: 'presets',
    name: 'Ready-made themes only',
    hint: 'People choose from the collections below and your organization’s themes.',
  },
  {
    id: 'locked',
    name: 'Same look for everyone',
    hint: 'Everyone sees the default theme you choose below.',
  },
];

/**
 * Organization rules for panel themes: on or off, how much people may change, which collections
 * they see, and the organization's own themes with an optional default. For Super Admins, and
 * Admins who were given Themes (docs/hierarchy.md); the server checks it again.
 */
export function ZoneThemesAdmin({ draft }: { draft?: FullZoneSet }) {
  const lib = useZoneThemes();
  const { toast } = useToast();
  const { policy } = lib;
  const [busy, setBusy] = React.useState(false);
  const [name, setName] = React.useState('');
  const [from, setFrom] = React.useState(draft ? 'draft' : ZONE_LIBRARY[0]!.id);
  const run = async (what: () => Promise<void>, done: string) => {
    setBusy(true);
    try {
      await what();
      toast({ title: done, tone: 'success' });
    } catch (e) {
      toast({
        title: 'That didn’t save',
        description: e instanceof Error ? e.message : 'Try again.',
        tone: 'danger',
      });
    } finally {
      setBusy(false);
    }
  };
  const set = (patch: Partial<ZoneThemePolicy>, done = 'Saved for everyone') =>
    run(() => lib.savePolicy({ ...policy, ...patch }), done);
  const allowed = policy.collections ?? [...ZONE_COLLECTION_IDS];
  const zonesFrom = (): FullZoneSet | null => {
    if (from === 'draft') return draft ?? null;
    if (from.startsWith('my:')) return lib.mine.find((t) => `my:${t.id}` === from)?.zones ?? null;
    const def = zoneThemeDef(from);
    return def ? (zonesOfTheme(def) as FullZoneSet) : null;
  };
  const add = () => {
    const zones = zonesFrom();
    if (!zones || !name.trim()) return;
    const plain = (z: keyof FullZoneSet) => ({ ...zones[z], source: null });
    void run(async () => {
      await lib.saveOrg(name.trim(), {
        nav: plain('nav'),
        list: plain('list'),
        main: plain('main'),
      });
      setName('');
    }, `“${name.trim()}” is ready for everyone`);
  };
  const field =
    'h-9 rounded-md border border-input-border bg-input px-2.5 text-label font-normal text-text';
  if (!lib.canManage)
    return (
      <p className="text-body text-text-muted">
        Super Admins, and Admins who were given Themes, can change these rules.
      </p>
    );
  return (
    <div data-testid="zone-themes-admin" aria-busy={busy}>
      <Block title="Panel themes" hint="The left, middle and right panel each with their own look.">
        <label className="flex items-center justify-between gap-4 rounded-xl border border-border p-3">
          <span>
            <span className="block text-label text-text">Let people theme their panels</span>
            <span className="block text-meta text-text-subtle">
              Off: everyone sees SampConnect’s own look. What people saved is kept.
            </span>
          </span>
          <Switch
            checked={policy.enabled}
            disabled={busy || !lib.online}
            onChange={(enabled: boolean) => void set({ enabled })}
            label="Let people theme their panels"
          />
        </label>
      </Block>
      <Block title="What people may change">
        <div role="radiogroup" aria-label="What people may change" className="flex flex-col gap-2">
          {PERSONAL.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={policy.personal === p.id}
              disabled={busy || !lib.online}
              onClick={() => void set({ personal: p.id })}
              data-testid={`zone-policy-${p.id}`}
              className={cn(
                'flex items-start gap-3 rounded-xl border p-3 text-left disabled:opacity-60',
                policy.personal === p.id ? 'border-accent bg-accent-soft' : 'border-border',
              )}
            >
              <span
                aria-hidden
                className={cn(
                  'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border',
                  policy.personal === p.id
                    ? 'border-accent bg-accent text-accent-fg'
                    : 'border-border-strong',
                )}
              >
                {policy.personal === p.id ? <Check className="size-3" /> : null}
              </span>
              <span>
                <span className="block text-label text-text">{p.name}</span>
                <span className="block text-meta text-text-muted">{p.hint}</span>
              </span>
            </button>
          ))}
        </div>
        {policy.personal === 'locked' && !policy.defaultThemeId ? (
          <p className="mt-2 text-meta text-warning">
            No default theme is chosen yet, so everyone sees SampConnect’s own look.
          </p>
        ) : null}
      </Block>
      <Block title="Collections people see">
        <div className="grid gap-2 sm:grid-cols-2">
          {ZONE_COLLECTIONS.map((c) => {
            const on = allowed.includes(c.id);
            return (
              <label
                key={c.id}
                className="flex items-center gap-2.5 rounded-lg border border-border px-3 py-2 text-label font-normal text-text"
              >
                <input
                  type="checkbox"
                  checked={on}
                  disabled={busy || !lib.online}
                  onChange={() => {
                    const next = on ? allowed.filter((x) => x !== c.id) : [...allowed, c.id];
                    void set({
                      collections: next.length === ZONE_COLLECTION_IDS.length ? null : next,
                    });
                  }}
                  className="size-4 accent-[var(--sc-color-accent)]"
                />
                {c.name}
                <span className="ml-auto text-meta text-text-subtle">
                  {ZONE_LIBRARY.filter((t) => t.collection === c.id).length}
                </span>
              </label>
            );
          })}
        </div>
      </Block>
      <Block
        title="Organization themes"
        hint="Approved combinations everyone finds under Organization. The default shows for people who haven’t chosen."
      >
        <ul className="mb-3 flex flex-col gap-2">
          {lib.org.map((t) => (
            <OrgRow
              key={t.id}
              theme={t}
              isDefault={policy.defaultThemeId === t.id}
              busy={busy || !lib.online}
              onDefault={() =>
                void set({ defaultThemeId: policy.defaultThemeId === t.id ? null : t.id })
              }
              onDelete={() => void run(() => lib.deleteOrg(t.id), `“${t.name}” removed`)}
            />
          ))}
        </ul>
        {lib.org.length < ORG_ZONE_THEMES_MAX ? (
          <form
            className="flex flex-wrap gap-2 rounded-xl border border-border p-3"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <input
              value={name}
              maxLength={40}
              onChange={(e) => setName(e.target.value)}
              placeholder="Name, like “Company blue”"
              aria-label="Name of the organization theme"
              className={cn(field, 'min-w-44 flex-1')}
              data-testid="org-theme-name"
            />
            <select
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              aria-label="Start from"
              className={cn(field, 'min-w-44')}
              data-testid="org-theme-from"
            >
              {draft ? <option value="draft">The design in the studio</option> : null}
              {lib.mine.length ? (
                <optgroup label="My Themes">
                  {lib.mine.map((t) => (
                    <option key={t.id} value={`my:${t.id}`}>
                      {t.name}
                    </option>
                  ))}
                </optgroup>
              ) : null}
              {ZONE_COLLECTIONS.map((c) => (
                <optgroup key={c.id} label={c.name}>
                  {ZONE_LIBRARY.filter((t) => t.collection === c.id).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <Button type="submit" size="sm" disabled={busy || !name.trim() || !lib.online}>
              Add for everyone
            </Button>
          </form>
        ) : null}
        {lib.online ? null : (
          <p className="mt-2 text-meta text-text-subtle">
            Changing these needs a connection. You are offline.
          </p>
        )}
      </Block>
      <p className="text-meta text-text-subtle">
        Super Admins can change these rules. To let an Admin do it too, turn on “Set panel theme,
        chat theme and greeting card rules” for them in Administration, Users.
      </p>
    </div>
  );
}

function OrgRow({
  theme,
  isDefault,
  busy,
  onDefault,
  onDelete,
}: {
  theme: SavedZoneTheme;
  isDefault: boolean;
  busy: boolean;
  onDefault: () => void;
  onDelete: () => void;
}) {
  const looks = useZoneLooks(theme.zones);
  const [sure, setSure] = React.useState(false);
  return (
    <li className="flex items-center gap-3 rounded-xl border border-border p-2.5">
      <ZoneThumb looks={looks} className="h-16 w-28 shrink-0 border border-border" />
      <span className="min-w-0 flex-1 truncate text-label text-text">{theme.name}</span>
      <Button
        size="sm"
        variant={isDefault ? 'secondary' : 'ghost'}
        aria-pressed={isDefault}
        disabled={busy}
        onClick={onDefault}
      >
        <Star className={cn(isDefault && 'fill-current')} />
        {isDefault ? 'Default' : 'Make default'}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={busy}
        aria-label={`Delete ${theme.name}`}
        onClick={() => (sure ? onDelete() : setSure(true))}
        onBlur={() => setSure(false)}
      >
        {sure ? 'Delete?' : <Trash2 />}
      </Button>
    </li>
  );
}
