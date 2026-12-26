'use client';
import * as React from 'react';
import { Check, Eye, RotateCcw } from 'lucide-react';
import {
  ICON_ANIMATIONS,
  ICON_CONTAINERS,
  ICON_STYLES,
  ICON_STYLE_GROUPS,
  isMenuIcon,
  resolveIcon,
  type IconColors,
  type IconEntry,
  type IconLook,
  type IconPrefs,
  type IconStateId,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, cn } from '@sampledge/ui';
import { useT } from '@sampledge/i18n/react';
import type { ColorTextFormat } from '@sampledge/design-tokens';
import { IconPreviewContext, useIconSources, useIconStore } from '@/lib/iconverse';
import { changeIconLook, restoreIcons, usesIconPack } from '@sampledge/contracts';
import { SYMBOL_ANIMATIONS } from '@/lib/iconverse-symbols';
import { Segmented } from '../workspace/appearance/controls';
import { IconColorField } from './color-field';
import { EntryIcon } from './entry-icon';
import { defaultRadius, type ShownState } from './icon-view';
import { LibraryBrowser } from './library-browser';
import { LivePreview } from './live-preview';

type Part = 'icon' | 'style' | 'colors' | 'background' | 'motion';
const STATES: [ShownState, string][] = [
  [null, 'Normal'],
  ['hover', 'Pointed at'],
  ['active', 'Pressed'],
  ['selected', 'Selected'],
  ['disabled', 'Off'],
  ['notification', 'Something new'],
];
const COLOR_FIELDS: [keyof IconColors, string][] = [
  ['primary', 'Main colour'],
  ['secondary', 'Second colour'],
  ['accent', 'Accent'],
  ['container', 'Background'],
  ['background', 'Background, second tone'],
  ['border', 'Border'],
  ['glow', 'Glow and shadow'],
];

function Range({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (n: number) => void;
}) {
  return (
    <label className="block">
      <span className="flex justify-between text-meta text-text-muted">
        <span>{label}</span>
        <span className="tabular-nums text-text">
          {unit === '%' && max <= 2 ? Math.round(value * 100) : value}
          {unit}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1 w-full accent-[var(--sc-color-accent)]"
      />
    </label>
  );
}

/**
 * "Customize icon" (docs/iconverse.md): the drawing, style, colours for every state, background
 * and movement of one icon, or of several at once, with a preview that changes as you choose.
 * Nothing is saved until the person says so.
 */
export function IconEditor({
  entries,
  prefs: given,
  favourites,
  onFavourite,
  onUpload,
  onTry,
  onDone,
  onClose,
  doneLabel,
}: {
  entries: IconEntry[];
  prefs: IconPrefs;
  favourites: readonly string[];
  onFavourite: (ref: string) => void;
  /** Asks for a file; the new icon is chosen at once. */
  onUpload?: (use: (ref: string) => void) => void;
  /** Wears the icons in the app for a moment. */
  onTry: (p: IconPrefs) => void;
  onDone: (p: IconPrefs) => void;
  onClose: () => void;
  doneLabel: string;
}) {
  const t = useT();
  const sources = useIconSources();
  const { state } = useIconStore();
  const [prefs, setPrefs] = React.useState(given);
  const [part, setPart] = React.useState<Part>('icon');
  const [shown, setShown] = React.useState<ShownState>(null);
  const [format, setFormat] = React.useState<ColorTextFormat>('hex');
  const first = entries[0]!;
  const ids = entries.map((e) => e.id);
  const small = !isMenuIcon(first);
  const mine = React.useMemo(() => ({ ...sources, mine: prefs }), [sources, prefs]);
  const look: IconLook = resolveIcon(first.id, mine) ?? {};
  const own = prefs.items?.[first.id];
  const policy = state?.policy;
  const patch = (p: IconLook) => setPrefs((x) => changeIconLook(x, ids, p));

  const styles = ICON_STYLES.filter((s) => !policy?.styles || policy.styles.includes(s.id));
  const motions = ICON_ANIMATIONS.filter(
    (a) => !small || a.id === 'none' || SYMBOL_ANIMATIONS[a.id],
  );
  const parts: [Part, string][] = [
    ['icon', t('Icon')],
    ['style', t('Style')],
    ['colors', t('Colours')],
    ...(small ? [] : ([['background', t('Background')]] as [Part, string][])),
    ...(policy && !policy.animations ? [] : ([['motion', t('Movement')]] as [Part, string][])),
  ];
  const stateId = shown as IconStateId | null;
  const colors: IconColors = (stateId ? look.states?.[stateId] : look.colors) ?? {};
  const setColor = (k: keyof IconColors, v: string | null) =>
    patch(stateId ? { states: { [stateId]: { [k]: v } } } : { colors: { [k]: v } });
  const packed = !small && (usesIconPack(prefs) || !!sources.defaults);
  const choice =
    'flex flex-col items-center gap-2 rounded-xl border p-2.5 text-meta transition-colors';
  const on = 'border-accent bg-accent/10 text-text';
  const off = 'border-border text-text-muted hover:border-border-strong hover:text-text';
  // Tiles show what this icon would look like with one thing changed.
  const variant = (l: IconLook): IconLook => ({ ...look, icon: look.icon, ...l });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={
          entries.length > 1
            ? (t('Customize {count} icons', { count: entries.length }) as string)
            : `${t('Customize icon')}: ${t(first.label)}`
        }
        className="flex h-[min(860px,calc(100dvh-2rem))] w-[min(1040px,calc(100vw-1rem))] flex-col overflow-hidden p-0"
        titleClassName="px-5 pt-5"
        bodyClassName="mt-3 flex min-h-0 flex-1 flex-col"
        data-testid="icon-editor"
      >
        <IconPreviewContext.Provider value={{ sources: mine }}>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
            <aside className="flex shrink-0 flex-col gap-3 border-b border-border bg-surface-sunken p-4 md:w-[300px] md:overflow-y-auto md:border-b-0 md:border-e">
              <div className="flex items-center justify-center gap-5 rounded-xl border border-border bg-surface py-5">
                <EntryIcon entry={first} size={small ? 56 : 84} state={shown} />
                <span className="flex flex-col items-center gap-2">
                  <EntryIcon entry={first} size={small ? 24 : 40} state={shown} />
                  <EntryIcon entry={first} size={small ? 16 : 28} state={shown} />
                </span>
              </div>
              <div role="group" aria-label={t('State') as string} className="flex flex-wrap gap-1">
                {STATES.filter(([id]) => !small || id !== 'notification').map(([id, label]) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={shown === id}
                    onClick={() => setShown(id)}
                    data-testid={`icon-state-${id ?? 'normal'}`}
                    className={cn(
                      'rounded-full border px-2.5 py-1 text-meta',
                      shown === id ? on : off,
                    )}
                  >
                    {t(label)}
                  </button>
                ))}
              </div>
              <div className="hidden md:block">
                <LivePreview compact focus={first} />
              </div>
            </aside>
            <div className="flex min-w-0 flex-1 flex-col md:overflow-hidden">
              <div className="shrink-0 px-4 pt-3">
                <Segmented
                  label={t('What to change') as string}
                  value={part}
                  onChange={setPart}
                  options={parts.map(([id, label]) => ({ id, label: label as string }))}
                  testId="icon-editor-parts"
                />
              </div>
              <div className="min-h-0 flex-1 p-4 md:overflow-y-auto">
                {part === 'icon' ? (
                  <LibraryBrowser
                    selected={look.icon ?? `lib:${first.glyph}`}
                    look={look}
                    favourites={favourites}
                    onFavourite={onFavourite}
                    styles={policy?.styles ?? null}
                    onUpload={
                      state?.can.upload && onUpload
                        ? () => onUpload((icon) => patch({ icon }))
                        : undefined
                    }
                    onPick={(c, as) =>
                      patch({
                        icon: c.ref,
                        ...(as.style ? { style: as.style } : {}),
                        ...(as.color ? { colors: { primary: as.color } } : {}),
                        ...(c.animated && !small && !look.animation && policy?.animations !== false
                          ? { animation: 'signature', trigger: 'always' }
                          : {}),
                      })
                    }
                  />
                ) : part === 'style' ? (
                  <div className="space-y-4">
                    {ICON_STYLE_GROUPS.map((g) => {
                      const list = styles.filter((s) => s.group === g.id);
                      return list.length ? (
                        <section key={g.id}>
                          <h3 className="mb-2 text-label text-text">{t(g.label)}</h3>
                          <div className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-2">
                            {list.map((s) => (
                              <button
                                key={s.id}
                                type="button"
                                aria-pressed={(look.style ?? 'outline') === s.id}
                                onClick={() => patch({ style: s.id })}
                                data-testid={`icon-style-${s.id}`}
                                className={cn(
                                  choice,
                                  (look.style ?? 'outline') === s.id ? on : off,
                                )}
                              >
                                <EntryIcon
                                  entry={first}
                                  size={small ? 26 : 40}
                                  look={variant({ style: s.id, animation: null })}
                                />
                                {t(s.label)}
                              </button>
                            ))}
                          </div>
                        </section>
                      ) : null;
                    })}
                    <div className="grid gap-4 sm:grid-cols-3">
                      <Range
                        label={t('Size') as string}
                        value={look.size ?? 1}
                        min={0.6}
                        max={1.3}
                        step={0.05}
                        unit="%"
                        onChange={(size) => patch({ size })}
                      />
                      <Range
                        label={t('Line thickness') as string}
                        value={look.stroke ?? 2}
                        min={0.75}
                        max={3.5}
                        step={0.25}
                        onChange={(stroke) => patch({ stroke })}
                      />
                      <Range
                        label={t('Solid or see-through') as string}
                        value={look.opacity ?? 1}
                        min={0.2}
                        max={1}
                        step={0.05}
                        unit="%"
                        onChange={(opacity) => patch({ opacity })}
                      />
                    </div>
                  </div>
                ) : part === 'colors' ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-label font-normal text-text-muted">
                        {shown
                          ? t('Colours while the icon is in this state: {state}', {
                              state: t(STATES.find(([s]) => s === shown)![1]) as string,
                            })
                          : t('Leave a colour empty and it is chosen for you, always readable.')}
                      </p>
                      <Segmented
                        label={t('How colours are written') as string}
                        value={format}
                        onChange={setFormat}
                        options={(['hex', 'rgb', 'hsl'] as const).map((f) => ({
                          id: f,
                          label: f.toUpperCase(),
                        }))}
                        testId="icon-color-format"
                      />
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {COLOR_FIELDS.filter(
                        ([k]) =>
                          (!small || ['primary', 'secondary', 'accent'].includes(k)) &&
                          (!shown || ['primary', 'secondary', 'container'].includes(k)),
                      ).map(([k, label]) => (
                        <IconColorField
                          key={k}
                          label={t(label) as string}
                          value={colors[k]}
                          format={format}
                          onChange={(v) => setColor(k, v)}
                          testId={`icon-color-${k}`}
                        />
                      ))}
                    </div>
                    {shown ? null : (
                      <Range
                        label={t('Gradient direction') as string}
                        value={look.angle ?? 0}
                        min={0}
                        max={360}
                        step={15}
                        unit="°"
                        onChange={(angle) => patch({ angle })}
                      />
                    )}
                  </div>
                ) : part === 'background' ? (
                  <div className="space-y-4">
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-2">
                      {ICON_CONTAINERS.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          aria-pressed={(look.container ?? 'none') === c.id}
                          onClick={() => patch({ container: c.id, radius: defaultRadius(c.id) })}
                          data-testid={`icon-container-${c.id}`}
                          className={cn(choice, (look.container ?? 'none') === c.id ? on : off)}
                        >
                          <EntryIcon
                            entry={first}
                            size={40}
                            look={variant({
                              container: c.id,
                              radius: defaultRadius(c.id),
                              animation: null,
                            })}
                          />
                          {t(c.label)}
                        </button>
                      ))}
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Range
                        label={t('Rounded corners') as string}
                        value={look.radius ?? 28}
                        min={0}
                        max={50}
                        step={1}
                        unit="%"
                        onChange={(radius) => patch({ radius })}
                      />
                      <Range
                        label={t('Shadow') as string}
                        value={look.shadow ?? 0.35}
                        min={0}
                        max={1}
                        step={0.05}
                        unit="%"
                        onChange={(shadow) => patch({ shadow })}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-2">
                      {motions.map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          aria-pressed={(look.animation ?? 'none') === a.id}
                          onClick={() => patch({ animation: a.id })}
                          data-testid={`icon-motion-${a.id}`}
                          className={cn(choice, (look.animation ?? 'none') === a.id ? on : off)}
                        >
                          <EntryIcon
                            entry={first}
                            size={small ? 26 : 40}
                            look={variant({ animation: a.id, trigger: 'always' })}
                          />
                          {t(a.label)}
                        </button>
                      ))}
                    </div>
                    <Segmented
                      label={t('When it moves') as string}
                      value={
                        small && look.trigger !== 'selected' ? 'hover' : (look.trigger ?? 'always')
                      }
                      onChange={(trigger) => patch({ trigger })}
                      options={[
                        ...(small ? [] : [{ id: 'always' as const, label: t('Always') as string }]),
                        { id: 'hover' as const, label: t('When pointed at') as string },
                        { id: 'selected' as const, label: t('When selected') as string },
                      ]}
                      testId="icon-trigger"
                    />
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Range
                        label={t('Speed') as string}
                        value={look.speed ?? 1}
                        min={0.25}
                        max={3}
                        step={0.25}
                        unit="×"
                        onChange={(speed) => patch({ speed })}
                      />
                      <Range
                        label={t('Strength') as string}
                        value={look.intensity ?? 1}
                        min={0.2}
                        max={2}
                        step={0.1}
                        unit="×"
                        onChange={(intensity) => patch({ intensity })}
                      />
                    </div>
                    <p className="text-meta text-text-subtle">
                      {t(
                        'Icons only move while they are on screen, and stay still when you ask for less motion.',
                      )}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
          <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-border p-3">
            <Button
              size="sm"
              variant="ghost"
              data-testid="icon-restore"
              onClick={() => setPrefs((p) => restoreIcons(p, ids, 'original'))}
            >
              <RotateCcw /> {t('Restore default icon')}
            </Button>
            {packed && own ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setPrefs((p) => restoreIcons(p, ids, 'pack'))}
              >
                {t('Follow the theme pack')}
              </Button>
            ) : null}
            <span className="flex-1" />
            <Button size="sm" variant="ghost" onClick={onClose}>
              {t('Cancel')}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onTry(prefs)}
              data-testid="icon-try"
            >
              <Eye /> {t('Preview in the app')}
            </Button>
            <Button size="sm" onClick={() => onDone(prefs)} data-testid="icon-done">
              <Check /> {doneLabel}
            </Button>
          </footer>
        </IconPreviewContext.Provider>
      </DialogContent>
    </Dialog>
  );
}
