'use client';
import * as React from 'react';
import {
  ICON_REGISTRY,
  iconEntry,
  isMenuIcon,
  symbolForGlyph,
  type IconEntry,
  type IconSide,
} from '@sampledge/contracts';
import { PALETTES, getTheme, themeToCssVars } from '@sampledge/design-tokens';
import { cn, useTheme } from '@sampledge/ui';
import { useT } from '@sampledge/i18n/react';
import { IconPreviewContext, useIconSources } from '@/lib/iconverse';
import { Segmented } from '../workspace/appearance/controls';
import { EntryIcon } from './entry-icon';
import { useStudioIcons } from './member-icons';

type Side = Exclude<IconSide, 'both'>;
const SIDES: Side[] = ['work', 'connect', 'business'];
const LABEL: Record<Side, string> = { work: 'Work', connect: 'Connect', business: 'Business' };
const menuOf = (side: Side) =>
  ICON_REGISTRY.filter((e) => e.kind === 'module' && e.side === side).slice(0, 9);

function Small({ glyph, on, size = 15 }: { glyph: string; on?: IconEntry | null; size?: number }) {
  const e = symbolForGlyph(glyph);
  if (!e) return null;
  return (
    <span className={cn('inline-flex rounded', on?.id === e.id && 'ring-2 ring-accent')}>
      <EntryIcon entry={e} size={size} current />
    </span>
  );
}

/**
 * A small SampConnect with the icons being designed: the menu, the Work | Connect | Business
 * switch, tabs, a list, a conversation, and the same on a phone, in light and dark.
 */
export function LivePreview({
  compact = false,
  focus = null,
}: {
  /** Only the menu and a few buttons (beside the icon editor). */
  compact?: boolean;
  /** The icon being changed: its side is shown and it is the selected one. */
  focus?: IconEntry | null;
}) {
  const t = useT();
  const { theme, appearance } = useTheme();
  const sources = useIconSources();
  const [side, setSide] = React.useState<Side>(
    focus && focus.side !== 'both' ? focus.side : 'work',
  );
  const [device, setDevice] = React.useState<'desktop' | 'phone'>('desktop');
  const [mode, setMode] = React.useState<'light' | 'dark'>(theme.mode);
  const [picked, setPicked] = React.useState<string | null>(null);
  const shownTheme = React.useMemo(() => {
    if (mode === theme.mode) return theme;
    const p = PALETTES[appearance.palette as keyof typeof PALETTES] ?? PALETTES.sapphire;
    return getTheme(p[mode]);
  }, [mode, theme, appearance.palette]);

  const icons = useStudioIcons();
  let menu = icons.member ? icons.own.slice(0, 9) : menuOf(side);
  if (focus && isMenuIcon(focus) && focus.kind !== 'side' && !menu.includes(focus))
    menu = [focus, ...menu.slice(0, 8)];
  const current =
    menu.find((e) => e.id === picked) ?? menu.find((e) => e.id === focus?.id) ?? menu[0]!;
  const tabs = (icons.member ? ['nav.messages', 'nav.people'] : ['nav.content', 'nav.saved'])
    .map((id) => iconEntry(id))
    .filter((e): e is IconEntry => !!e);
  const people = icons.member
    ? ['Asha Rao', 'Vikram Shah', 'Meera Nair', 'Daniel Costa']
    : ['Asha Rao', 'Design team', 'Vikram Shah', 'Launch plan'];

  const switcher = icons.member ? null : (
    <div className="grid grid-cols-3 gap-0.5 rounded-lg border border-border bg-surface p-0.5">
      {SIDES.map((s) => (
        <button
          key={s}
          type="button"
          onClick={() => setSide(s)}
          aria-pressed={side === s}
          className={cn(
            'flex min-w-0 flex-col items-center gap-0.5 rounded-md py-1 text-[9px] font-semibold',
            side === s ? 'bg-accent text-accent-fg' : 'text-text-muted',
          )}
        >
          <EntryIcon entry={iconEntry(`side.${s}`)!} size={15} inline current={side === s} />
          <span className="max-w-full truncate px-0.5">{t(LABEL[s])}</span>
        </button>
      ))}
    </div>
  );
  const actions = (
    <span className="flex items-center gap-2 text-text-muted">
      {(icons.member
        ? ['search', 'ellipsis']
        : compact
          ? ['phone', 'video', 'search', 'ellipsis']
          : ['phone', 'video', 'ellipsis']
      ).map((g) => (
        <Small key={g} glyph={g} on={focus} />
      ))}
    </span>
  );
  const chat = (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-border px-2.5 py-2">
        <EntryIcon entry={current} size={24} />
        <span className="min-w-0 flex-1 truncate text-[11px] font-semibold">
          {t(current.label)}
        </span>
        {actions}
      </div>
      <div className="flex gap-2 overflow-hidden border-b border-border px-2.5 text-[10px] text-text-muted">
        {tabs.map((e, i) => (
          <span
            key={e.id}
            className={cn(
              'flex shrink-0 items-center gap-1 py-1.5',
              !i && 'border-b-2 border-accent text-text',
            )}
          >
            <EntryIcon entry={e} size={13} inline /> {t(e.label)}
          </span>
        ))}
      </div>
      <div className="flex flex-1 flex-col justify-end gap-1.5 bg-surface-sunken p-2.5 text-[10px]">
        <span className="w-fit max-w-[85%] rounded-lg bg-surface px-2 py-1.5">
          {t('The new icons look great')}
        </span>
        <span className="flex w-fit max-w-[85%] items-center gap-1 self-end rounded-lg bg-accent px-2 py-1.5 text-accent-fg">
          {t('Thank you!')} <Small glyph="check-check" on={focus} size={12} />
        </span>
      </div>
      <div className="flex items-center gap-2 border-t border-border px-2.5 py-2 text-text-muted">
        <Small glyph="plus" on={focus} />
        <span className="flex-1 truncate rounded-full bg-surface-sunken px-2 py-1 text-[10px] text-text-subtle">
          {t('Message')}
        </span>
        {icons.member ? null : (
          <>
            <Small glyph="paperclip" on={focus} />
            <Small glyph="mic" on={focus} />
          </>
        )}
        <Small glyph="send" on={focus} />
      </div>
    </div>
  );
  const row = (e: IconEntry) => (
    <button
      key={e.id}
      type="button"
      onClick={() => setPicked(e.id)}
      data-active={current.id === e.id ? '' : undefined}
      className={cn(
        'flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-start text-[11px]',
        current.id === e.id ? 'bg-accent-soft font-semibold text-text' : 'text-text-muted',
      )}
    >
      <EntryIcon entry={e} size={22} />
      <span className="min-w-0 flex-1 truncate">{t(e.label)}</span>
    </button>
  );

  return (
    <div data-testid="icon-live-preview">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        {compact ? (
          <p className="flex-1 text-meta font-medium text-text-muted">{t('In the app')}</p>
        ) : (
          <div className="min-w-40 flex-1">
            <Segmented
              label={t('Device') as string}
              value={device}
              onChange={setDevice}
              options={[
                { id: 'desktop', label: t('Desktop') as string },
                { id: 'phone', label: t('Phone') as string },
              ]}
              testId="icon-preview-device"
            />
          </div>
        )}
        <div className={compact ? 'w-32' : 'min-w-36 flex-1'}>
          <Segmented
            label={t('Light or dark') as string}
            value={mode}
            onChange={setMode}
            options={[
              { id: 'light', label: t('Light') as string },
              { id: 'dark', label: t('Dark') as string },
            ]}
            testId="icon-preview-mode"
          />
        </div>
      </div>
      <IconPreviewContext.Provider value={{ sources, theme: shownTheme }}>
        <div
          style={themeToCssVars(shownTheme) as React.CSSProperties}
          className="overflow-hidden rounded-xl border border-border bg-bg text-text shadow-sm"
        >
          {compact ? (
            <div className="flex flex-col gap-2 p-2">
              {switcher}
              <div className="flex flex-col gap-0.5">{menu.slice(0, 6).map(row)}</div>
              <div className="flex items-center justify-between border-t border-border pt-2">
                {focus && !isMenuIcon(focus) ? (
                  <span className="flex items-center gap-1.5 text-[11px] text-text-muted">
                    <Small glyph={focus.glyph} on={focus} size={18} /> {t(focus.label)}
                  </span>
                ) : (
                  <span />
                )}
                {actions}
              </div>
            </div>
          ) : device === 'desktop' ? (
            <div className="flex h-[400px]">
              <div className="flex w-[142px] shrink-0 flex-col gap-2 border-e border-border bg-surface p-2">
                {switcher}
                <div className="flex flex-1 flex-col gap-0.5 overflow-hidden">{menu.map(row)}</div>
              </div>
              <div className="hidden w-[112px] shrink-0 flex-col gap-1 border-e border-border bg-surface p-2 sm:flex">
                <span className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold">
                  <span className="flex-1 truncate">{t(current.label)}</span>
                  <Small glyph="list-filter" on={focus} />
                  <Small glyph="pencil" on={focus} />
                </span>
                {people.map((p, i) => (
                  <span
                    key={p}
                    className={cn(
                      'flex items-center gap-1.5 rounded-md px-1.5 py-1.5 text-[10px]',
                      !i && 'bg-accent-soft',
                    )}
                  >
                    <span className="size-5 shrink-0 rounded-full bg-accent-2/30" />
                    <span className="min-w-0 flex-1 truncate">{p}</span>
                    <Small glyph={['pin', 'bell-off', 'check', 'star'][i]!} on={focus} size={11} />
                  </span>
                ))}
              </div>
              {chat}
            </div>
          ) : (
            <div className="flex justify-center bg-surface-sunken p-4">
              <div className="flex h-[440px] w-[230px] flex-col overflow-hidden rounded-[26px] border-4 border-border-strong bg-bg">
                <div className="p-2">{switcher}</div>
                {chat}
                <div className="flex border-t border-border bg-surface">
                  {menu.slice(0, 5).map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => setPicked(e.id)}
                      data-active={current.id === e.id ? '' : undefined}
                      className="flex min-w-0 flex-1 flex-col items-center gap-0.5 py-1.5 text-[8px]"
                    >
                      <EntryIcon entry={e} size={22} />
                      <span className="max-w-full truncate px-0.5">{t(e.label)}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </IconPreviewContext.Provider>
    </div>
  );
}
