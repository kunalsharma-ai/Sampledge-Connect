'use client';
import * as React from 'react';
import { Check, X } from 'lucide-react';
import { ICON_REGISTRY, isMenuIcon } from '@sampledge/contracts';
import { Button } from '@sampledge/ui';
import { useT } from '@sampledge/i18n/react';
import { useAppearance } from '@/lib/appearance';
import {
  ensureGlyphs,
  keepGlyphs,
  previewIcons,
  refsInUse,
  useIconSources,
  useIconStore,
  useIconSync,
} from '@/lib/iconverse';
import { changedSymbols, symbolSheet } from '@/lib/iconverse-symbols';
import { useIconTheme } from '@/lib/iconverse';
import { themeBase } from './icon-view';

const MENU_IDS = ICON_REGISTRY.filter(isMenuIcon).map((e) => e.id);

/**
 * Keeps customized icons working everywhere in the app: follows the account and the workspace,
 * loads the shapes in use, writes the style sheet of small symbols, and shows the Apply bar while
 * new icons are being tried on. Mounted once, beside the workspace.
 */
export function IconSync() {
  useIconSync();
  const t = useT();
  const sources = useIconSources();
  const theme = useIconTheme();
  const { glyphs, draft, state } = useIconStore();
  const { choose } = useAppearance();

  React.useEffect(() => {
    const refs = refsInUse(sources, [...MENU_IDS, ...changedSymbols(sources).map((e) => e.id)]);
    let live = true;
    ensureGlyphs(refs)
      // A draft is not what the app opens with next time.
      .then(() => live && !draft && keepGlyphs(refs))
      .catch(() => undefined);
    return () => void (live = false);
    // `state` carries uploads, which bring their own shapes.
  }, [sources, draft, state]);

  const css = React.useMemo(
    () => symbolSheet(sources, glyphs, themeBase(theme)),
    [sources, glyphs, theme],
  );
  return (
    <>
      {css ? <style data-iconverse="" dangerouslySetInnerHTML={{ __html: css }} /> : null}
      {draft ? (
        <div
          role="status"
          data-testid="icon-preview-bar"
          className="fixed inset-x-3 bottom-20 z-[70] mx-auto flex max-w-xl flex-wrap items-center gap-2 rounded-2xl border border-accent bg-surface p-3 shadow-lg md:bottom-6"
        >
          <p className="min-w-0 flex-1 basis-52 text-label text-text">
            {t('You’re trying out new icons. Look around, then keep them or go back.')}
          </p>
          <Button size="sm" variant="ghost" onClick={() => previewIcons(null)}>
            <X /> {t('Go back')}
          </Button>
          <Button
            size="sm"
            data-testid="icon-preview-apply"
            onClick={() => {
              choose({ icons: draft });
              previewIcons(null);
            }}
          >
            <Check /> {t('Keep these icons')}
          </Button>
        </div>
      ) : null}
    </>
  );
}
