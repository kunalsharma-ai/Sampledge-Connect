'use client';
import * as React from 'react';
import {
  ICON_PACKS,
  ICON_REGISTRY,
  ORIGINAL_PACK,
  isMenuIcon,
  type IconPrefs,
} from '@sampledge/contracts';
import { Button, Card, cn } from '@sampledge/ui';
import { useT } from '@sampledge/i18n/react';
import { useIconStore } from '@/lib/iconverse';
import type { IconPackScope } from '@sampledge/contracts';
import { IconSample } from './collections';
import { EntryIcon } from './entry-icon';
import { useStudioIcons } from './member-icons';

type Where = 'app' | 'work' | 'connect' | 'business' | 'some';

/** Complete Icon Theme Packs: for the whole app, one side of it, or the sections you tick. */
export function PacksTab({
  prefs,
  onApply,
}: {
  prefs: IconPrefs;
  onApply: (packId: string, scope: IconPackScope) => void;
}) {
  const t = useT();
  const { state } = useIconStore();
  const [where, setWhere] = React.useState<Where>('app');
  const [ids, setIds] = React.useState<string[]>([]);
  const allowed = state?.policy.packs;
  const packs = ICON_PACKS.filter((p) => !allowed || allowed.includes(p.id));
  const scope: IconPackScope = where === 'some' ? { ids } : where;
  const { menu, member } = useStudioIcons();
  const using = (id: string) =>
    where === 'app'
      ? prefs.pack === id && !Object.values(prefs.sides ?? {}).some(Boolean)
      : where !== 'some' && prefs.sides?.[where] === id;
  const places: [Where, string][] = [
    ['app', t('Whole app')],
    ...(member
      ? []
      : ([
          ['work', t('Work')],
          ['connect', t('Connect')],
          ['business', t('Business')],
        ] as [Where, string][])),
    ['some', t('Sections I choose')],
  ];
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        <span className="me-1 text-label font-normal text-text-muted">{t('Use a pack for')}</span>
        {places.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={where === id}
            onClick={() => setWhere(id)}
            data-testid={`pack-scope-${id}`}
            className={cn(
              'h-8 rounded-full border px-3 text-meta',
              where === id
                ? 'border-accent bg-accent text-accent-fg'
                : 'border-border text-text-muted hover:text-text',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {where === 'some' ? (
        <div className="mb-4 flex max-h-44 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-border bg-surface-sunken p-3">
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
                  on
                    ? 'border-accent bg-accent/15 text-text'
                    : 'border-border bg-surface text-text-muted',
                )}
              >
                <EntryIcon entry={e} size={18} /> {t(e.label)}
              </button>
            );
          })}
        </div>
      ) : null}
      <ul className="grid gap-3 sm:grid-cols-2" data-testid="icon-packs">
        {[
          {
            id: ORIGINAL_PACK,
            name: t('SampConnect original'),
            description: t('The icons SampConnect comes with.'),
          },
          ...packs.map((p) => ({ id: p.id, name: p.name, description: t(p.description) })),
        ].map((p) => (
          <li key={p.id}>
            <Card
              className={cn('flex h-full flex-col gap-3 p-4', using(p.id) && 'border-accent')}
              data-pack={p.id}
            >
              <div>
                <h3 className="text-label text-text">{p.name}</h3>
                <p className="mt-0.5 text-meta text-text-subtle">{p.description}</p>
              </div>
              <PackSample id={p.id} />
              <Button
                size="sm"
                variant={using(p.id) ? 'primary' : 'secondary'}
                className="mt-auto self-start"
                disabled={where === 'some' && !ids.length}
                onClick={() => onApply(p.id, scope)}
                data-testid={`pack-use-${p.id}`}
              >
                {using(p.id) ? t('In use') : t('Use this pack')}
              </Button>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}

const PackSample = React.memo(function PackSample({ id }: { id: string }) {
  const prefs = React.useMemo(() => ({ pack: id }), [id]);
  return <IconSample prefs={prefs} size={34} />;
});
