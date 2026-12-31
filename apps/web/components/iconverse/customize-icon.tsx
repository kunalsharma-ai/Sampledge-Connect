'use client';
import * as React from 'react';
import { Paintbrush, Shapes } from 'lucide-react';
import { iconEntry, type IconEntry } from '@sampledge/contracts';
import { useToast } from '@sampledge/ui';
import { useT } from '@sampledge/i18n/react';
import { useAppearance } from '@/lib/appearance';
import { ensureGlyphs, previewIcons, useIconStore } from '@/lib/iconverse';
import { IconSync } from './icon-sync';
import dynamic from 'next/dynamic';

const IconEditor = dynamic(() => import('./icon-editor').then((m) => m.IconEditor), { ssr: false });

const EVENT = 'sc:customize-icon';
type Ask = { id: string; at?: { x: number; y: number } };
/**
 * "Customize icon" from anywhere in the app. With a position it first shows the small menu a
 * right-click brings; without one the editor opens at once.
 */
export const customizeIcon = (id: string, at?: { x: number; y: number }) =>
  window.dispatchEvent(new CustomEvent<Ask>(EVENT, { detail: { id, at } }));

/** Mounted once beside the workspace: the icons themselves, the menu and the quick editor. */
export function IconCustomizer({ onOpenStudio }: { onOpenStudio: () => void }) {
  const t = useT();
  const { toast } = useToast();
  const { appearance, choose } = useAppearance();
  const { state } = useIconStore();
  const [menu, setMenu] = React.useState<{ entry: IconEntry; x: number; y: number } | null>(null);
  const [editing, setEditing] = React.useState<IconEntry | null>(null);
  const saved = appearance.icons ?? {};
  const may = state?.can.customize ?? true;

  React.useEffect(() => {
    const on = (e: Event) => {
      const { id, at } = (e as CustomEvent<Ask>).detail;
      const entry = iconEntry(id);
      if (!entry) return;
      if (at) setMenu({ entry, ...at });
      else setEditing(entry);
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  React.useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== 'Escape') return;
      setMenu(null);
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', close);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', close);
      window.removeEventListener('blur', close);
    };
  }, [menu]);
  React.useEffect(() => {
    if (editing) void ensureGlyphs([`lib:${editing.glyph}`, `art:${editing.art}`]);
  }, [editing]);

  const item =
    'flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-start text-label text-text hover:bg-surface-raised disabled:opacity-50';
  return (
    <>
      <IconSync />
      {menu ? (
        <div
          role="menu"
          aria-label={t(menu.entry.label) as string}
          data-testid="icon-menu"
          onPointerDown={(e) => e.stopPropagation()}
          className="fixed z-[80] w-60 rounded-xl border border-border bg-surface p-1 shadow-lg"
          style={{
            left: Math.min(menu.x, window.innerWidth - 248),
            top: Math.min(menu.y, window.innerHeight - 100),
          }}
        >
          <button
            type="button"
            role="menuitem"
            autoFocus
            disabled={!may}
            className={item}
            onClick={() => {
              setEditing(menu.entry);
              setMenu(null);
            }}
          >
            <Paintbrush className="size-4 text-text-muted" aria-hidden /> {t('Customize icon')}
          </button>
          <button
            type="button"
            role="menuitem"
            className={item}
            onClick={() => {
              setMenu(null);
              onOpenStudio();
            }}
          >
            <Shapes className="size-4 text-text-muted" aria-hidden /> {t('Open Iconverse Studio')}
          </button>
        </div>
      ) : null}
      {editing ? (
        <IconEditor
          entries={[editing]}
          prefs={saved}
          favourites={saved.favourites ?? []}
          onFavourite={(ref) => {
            const f = saved.favourites ?? [];
            choose({
              icons: {
                ...saved,
                favourites: f.includes(ref) ? f.filter((x) => x !== ref) : [ref, ...f].slice(0, 80),
              },
            });
          }}
          doneLabel={t('Apply') as string}
          onClose={() => setEditing(null)}
          onTry={(p) => {
            previewIcons({ ...p, favourites: saved.favourites });
            setEditing(null);
          }}
          onDone={(p) => {
            choose({ icons: { ...p, favourites: saved.favourites } });
            setEditing(null);
            toast({ title: t('Your icons are saved') as string, tone: 'success' });
          }}
        />
      ) : null}
    </>
  );
}
