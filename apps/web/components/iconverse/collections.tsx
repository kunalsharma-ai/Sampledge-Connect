'use client';
import * as React from 'react';
import { Check, Copy, Pencil, Trash2, Users } from 'lucide-react';
import { ICON_REGISTRY, type IconCollection, type IconPrefs } from '@sampledge/contracts';
import { Badge, Button, Card, Input, Switch } from '@sampledge/ui';
import { useT } from '@sampledge/i18n/react';
import { IconPreviewContext, useIconSources, useIconStore } from '@/lib/iconverse';
import { EntryIcon } from './entry-icon';

const SAMPLE = ['nav.messages', 'nav.calls', 'nav.meetings', 'nav.tasks', 'nav.home', 'nav.crm'];
const sample = ICON_REGISTRY.filter((e) => SAMPLE.includes(e.id));

/** A row of icons as another choice would draw them. */
export function IconSample({ prefs, size = 30 }: { prefs: IconPrefs; size?: number }) {
  const sources = useIconSources();
  const value = React.useMemo(
    () => ({ sources: { ...sources, mine: prefs, defaults: null } }),
    [sources, prefs],
  );
  // Icons changed one by one come first, so two collections don't look the same.
  const own = ICON_REGISTRY.filter((e) => prefs.items?.[e.id]).slice(0, 6);
  const list = [...own, ...sample.filter((e) => !own.includes(e))].slice(0, 6);
  return (
    <IconPreviewContext.Provider value={value}>
      <span className="flex items-center gap-2">
        {list.map((e) => (
          <EntryIcon key={e.id} entry={e} size={size} />
        ))}
      </span>
    </IconPreviewContext.Provider>
  );
}

/** My Saved Icon Collections (docs/iconverse.md). */
export function CollectionsTab({
  open,
  onOpen,
  onRename,
  onDuplicate,
  onDelete,
  onShare,
}: {
  /** The collection being edited. */
  open: string | null;
  onOpen: (c: IconCollection) => void;
  onRename: (c: IconCollection, name: string) => void;
  onDuplicate: (c: IconCollection) => void;
  onDelete: (c: IconCollection) => void;
  onShare: (c: IconCollection, shared: boolean) => void;
}) {
  const t = useT();
  const { state } = useIconStore();
  const [naming, setNaming] = React.useState<{ id: string; name: string } | null>(null);
  const [asking, setAsking] = React.useState<string | null>(null);
  const list = state?.collections ?? [];
  if (!list.length)
    return (
      <p className="rounded-xl border border-dashed border-border p-6 text-center text-label font-normal text-text-muted">
        {t(
          'Nothing saved yet. Design some icons, then choose Save as to keep them as a collection you can come back to.',
        )}
      </p>
    );
  return (
    <ul className="grid gap-3 sm:grid-cols-2" data-testid="icon-collections">
      {list.map((c) => {
        const mayEdit = c.mine || (c.shared && !!state?.can.manage);
        return (
          <li key={c.id}>
            <Card className="flex h-full flex-col gap-3 p-4" data-collection={c.id}>
              <div className="flex items-center gap-2">
                {naming?.id === c.id ? (
                  <form
                    className="flex min-w-0 flex-1 gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (naming.name.trim()) onRename(c, naming.name.trim());
                      setNaming(null);
                    }}
                  >
                    <Input
                      autoFocus
                      maxLength={60}
                      value={naming.name}
                      onChange={(e) => setNaming({ id: c.id, name: e.target.value })}
                      aria-label={t('Name') as string}
                      className="h-8"
                    />
                    <Button size="sm" type="submit">
                      {t('Save')}
                    </Button>
                  </form>
                ) : (
                  <h3 className="min-w-0 flex-1 truncate text-label text-text">{c.name}</h3>
                )}
                {c.shared ? (
                  <Badge>
                    <Users className="size-3" aria-hidden /> {t('Everyone')}
                  </Badge>
                ) : null}
                {open === c.id ? <Badge tone="accent">{t('Open')}</Badge> : null}
              </div>
              <IconSample prefs={c.prefs} />
              <div className="mt-auto flex flex-wrap items-center gap-1">
                <Button size="sm" onClick={() => onOpen(c)}>
                  <Check /> {t('Use')}
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`${t('Duplicate')}: ${c.name}`}
                  onClick={() => onDuplicate(c)}
                >
                  <Copy />
                </Button>
                {mayEdit ? (
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`${t('Rename')}: ${c.name}`}
                    onClick={() => setNaming({ id: c.id, name: c.name })}
                  >
                    <Pencil />
                  </Button>
                ) : null}
                {mayEdit ? (
                  asking === c.id ? (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => {
                        setAsking(null);
                        onDelete(c);
                      }}
                    >
                      {t('Delete for good?')}
                    </Button>
                  ) : (
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`${t('Delete')}: ${c.name}`}
                      onClick={() => setAsking(c.id)}
                    >
                      <Trash2 />
                    </Button>
                  )
                ) : null}
                {state?.can.manage ? (
                  <span className="ms-auto flex items-center gap-2 text-meta text-text-muted">
                    {t('For everyone')}
                    <Switch
                      size="sm"
                      checked={c.shared}
                      onChange={(v) => onShare(c, v)}
                      label={`${t('For everyone')}: ${c.name}`}
                    />
                  </span>
                ) : null}
              </div>
            </Card>
          </li>
        );
      })}
    </ul>
  );
}
