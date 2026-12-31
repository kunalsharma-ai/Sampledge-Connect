'use client';
import * as React from 'react';
import { Check, Clock, Monitor, Moon, RotateCcw, Sun } from 'lucide-react';
import {
  APPEARANCE_DEFAULTS,
  APPEARANCE_PRESETS,
  chatDisplayOf,
  type AppearancePreset,
} from '@sampledge/contracts';
import {
  PALETTES,
  PALETTE_IDS,
  THEMES,
  createBrandTheme,
  paletteTheme,
  type ThemeColors,
} from '@sampledge/design-tokens';
import { useT } from '@sampledge/i18n/react';
import { Button, cn, useTheme, useToast, type AppearanceChoice, TimeSelect } from '@sampledge/ui';
import { useAppearance } from '@/lib/appearance';
import { Block, ColorField, Segmented } from './controls';
import { FontTab } from './font-tab';
import { SeasonsTab } from './seasons-tab';

export type AppTab =
  | 'mode'
  | 'presets'
  | 'schemes'
  | 'custom'
  | 'font'
  | 'interface'
  | 'motion'
  | 'access'
  | 'seasons';

/** A tiny picture of the app in some colours: sidebar, list, chat bubbles. */
export function AppMock({ c, className }: { c: ThemeColors; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('flex h-24 overflow-hidden rounded-lg border border-black/10', className)}
      style={{ background: `linear-gradient(135deg, ${c.bg} 40%, ${c.bgGradientTo}), ${c.bg}` }}
    >
      <span className="flex w-1/4 flex-col gap-1 p-1.5" style={{ background: c.surface }}>
        <span className="h-2 w-2/3 rounded-full" style={{ background: c.accent }} />
        {[0, 1, 2].map((i) => (
          <span key={i} className="h-1.5 rounded-full" style={{ background: c.border }} />
        ))}
      </span>
      <span className="flex flex-1 flex-col justify-end gap-1 p-2">
        <span className="h-2.5 w-3/5 rounded-md" style={{ background: c.bubbleOther }} />
        <span className="ml-auto h-2.5 w-1/2 rounded-md" style={{ background: c.bubbleOwn }} />
        <span className="h-2.5 w-2/5 rounded-md" style={{ background: c.bubbleOther }} />
        <span
          className="mt-1 h-3 rounded-full border"
          style={{ borderColor: c.border, background: c.surface }}
        />
      </span>
    </span>
  );
}

export function AppAppearanceSection({ tab }: { tab: AppTab }) {
  const { appearance, choose, locked } = useAppearance();
  const { toast } = useToast();
  const a = appearance;
  const set = (patch: Partial<AppearanceChoice>) => choose(patch);
  const colorsLocked = locked;
  return (
    <div className="max-w-3xl">
      {colorsLocked ? (
        <p className="mb-4 rounded-xl border border-border bg-surface-sunken px-3 py-2 text-meta text-text-muted">
          Your organization sets the colours for everyone. Text size, density, bubbles and motion
          are still yours to change.
        </p>
      ) : null}
      {tab === 'mode' ? <ModeTab a={a} set={set} locked={colorsLocked} /> : null}
      {tab === 'presets' ? <PresetsTab a={a} set={set} locked={colorsLocked} /> : null}
      {tab === 'schemes' ? <SchemesTab a={a} set={set} locked={colorsLocked} /> : null}
      {tab === 'custom' ? <CustomTab a={a} set={set} locked={colorsLocked} /> : null}
      {tab === 'font' ? <FontTab a={a} set={set} /> : null}
      {tab === 'interface' ? <InterfaceTab a={a} set={set} /> : null}
      {tab === 'motion' ? <MotionTab a={a} set={set} /> : null}
      {tab === 'access' ? <AccessTab a={a} set={set} /> : null}
      {tab === 'seasons' ? <SeasonsTab a={a} set={set} /> : null}
      <div className="mt-2 border-t border-border pt-4">
        <Button
          variant="ghost"
          data-testid="reset-appearance"
          onClick={() => {
            set({
              palette: 'sapphire',
              mode: 'dark',
              schedule: null,
              custom: null,
              density: undefined,
              fontSize: undefined,
              font: null,
              bubbleStyle: undefined,
              corners: undefined,
              motion: undefined,
              sidebar: undefined,
              effects: undefined,
              sectionColors: undefined,
              chat: undefined,
              season: undefined,
              launchGreeting: undefined,
              presetId: null,
            });
            toast({ title: 'Appearance reset to SampConnect Original' });
          }}
        >
          <RotateCcw className="size-4" aria-hidden /> Reset app appearance to default
        </Button>
      </div>
    </div>
  );
}

type TabProps = {
  a: AppearanceChoice;
  set: (p: Partial<AppearanceChoice>) => void;
  locked?: boolean;
};

function ModeTab({ a, set, locked }: TabProps) {
  const current = a.schedule ? 'schedule' : a.mode;
  const options = [
    { id: 'light', label: 'Light', hint: 'Bright and crisp', Icon: Sun },
    { id: 'dark', label: 'Dark', hint: 'Easy on the eyes at night', Icon: Moon },
    { id: 'system', label: 'System default', hint: 'Follows your device', Icon: Monitor },
    { id: 'schedule', label: 'Automatic', hint: 'Light by day, dark at night', Icon: Clock },
  ] as const;
  const palette = a.palette === 'brand' || a.palette === 'custom' ? 'sapphire' : a.palette;
  return (
    <>
      <Block title="Theme mode" hint="Light, dark, your device’s setting, or switch by the clock.">
        <div
          className="grid grid-cols-2 gap-3 sm:grid-cols-4"
          role="radiogroup"
          aria-label="Theme mode"
        >
          {options.map((o) => {
            const on = current === o.id;
            const preview =
              o.id === 'schedule'
                ? null
                : THEMES[paletteTheme(palette, o.id === 'system' ? 'dark' : o.id)].colors;
            return (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={locked}
                data-testid={`mode-${o.id}`}
                onClick={() =>
                  o.id === 'schedule'
                    ? set({ schedule: a.schedule ?? { light: '07:00', dark: '19:00' } })
                    : set({ mode: o.id, schedule: null })
                }
                className={cn(
                  'rounded-xl border-2 p-2 text-left transition-[border-color,transform] hover:-translate-y-0.5 disabled:opacity-50',
                  on ? 'border-accent' : 'border-border',
                )}
              >
                {preview ? (
                  o.id === 'system' ? (
                    <span className="relative block">
                      <AppMock c={THEMES[paletteTheme(palette, 'light')].colors} />
                      <span className="absolute inset-0 [clip-path:polygon(55%_0,100%_0,100%_100%,45%_100%)]">
                        <AppMock c={preview} />
                      </span>
                    </span>
                  ) : (
                    <AppMock c={preview} />
                  )
                ) : (
                  <span className="flex h-24 items-center justify-center gap-2 rounded-lg border border-black/10 bg-gradient-to-r from-[#FDE68A] via-[#93C5FD] to-[#1E1B4B]">
                    <Sun className="size-6 text-[#B45309]" aria-hidden />
                    <Moon className="size-6 text-white" aria-hidden />
                  </span>
                )}
                <span className="mt-2 flex items-center gap-1.5 text-label text-text">
                  <o.Icon className="size-4" aria-hidden />
                  {o.label}
                  {on ? <Check className="ml-auto size-4 text-accent" aria-hidden /> : null}
                </span>
                <span className="block text-meta text-text-subtle">{o.hint}</span>
              </button>
            );
          })}
        </div>
      </Block>
      {a.schedule ? (
        <Block title="Schedule" hint="Times on this device’s clock.">
          <div className="flex flex-wrap items-center gap-4" data-testid="schedule">
            <label className="flex items-center gap-2 text-label text-text">
              <Sun className="size-4 text-warning" aria-hidden /> Light from
              <TimeSelect
                value={a.schedule.light}
                onChange={(e) =>
                  e.target.value && set({ schedule: { ...a.schedule!, light: e.target.value } })
                }
                className="h-9 rounded-lg border border-border bg-surface-sunken px-2 text-label text-text"
              />
            </label>
            <label className="flex items-center gap-2 text-label text-text">
              <Moon className="size-4 text-info" aria-hidden /> Dark from
              <TimeSelect
                value={a.schedule.dark}
                onChange={(e) =>
                  e.target.value && set({ schedule: { ...a.schedule!, dark: e.target.value } })
                }
                className="h-9 rounded-lg border border-border bg-surface-sunken px-2 text-label text-text"
              />
            </label>
          </div>
        </Block>
      ) : null}
    </>
  );
}

function presetColors(p: AppearancePreset) {
  return THEMES[paletteTheme(p.palette as never, p.mode)].colors;
}

function PresetsTab({ a, set, locked }: TabProps) {
  const [sel, setSel] = React.useState<AppearancePreset>(
    APPEARANCE_PRESETS.find((p) => p.id === a.presetId) ?? APPEARANCE_PRESETS[0],
  );
  const { toast } = useToast();
  const apply = (p: AppearancePreset) => {
    set({
      palette: p.palette,
      mode: p.mode,
      schedule: null,
      bubbleStyle: p.bubbleStyle,
      presetId: p.id,
    });
    toast({ title: `${p.name} applied`, tone: 'success' });
  };
  const c = presetColors(sel);
  return (
    <Block
      title="Theme gallery"
      hint="Ready-made looks for the whole app. Preview one, then apply it."
    >
      <div
        className="mb-4 grid gap-4 rounded-2xl border border-border p-4 sm:grid-cols-[1.3fr_1fr]"
        data-testid="preset-preview"
      >
        <AppMock c={c} className="h-40" />
        <div className="flex flex-col">
          <span className="text-h3 text-text">{sel.name}</span>
          <span className="mt-1 text-meta text-text-muted">{sel.description}</span>
          <span className="mt-2 flex items-center gap-1.5">
            {[c.accent, c.accent2, c.surface, c.bg].map((x, i) => (
              <span
                key={i}
                className="size-5 rounded-full border border-black/10"
                style={{ background: x }}
              />
            ))}
            <span className="ml-2 rounded-full border border-border px-2 py-0.5 text-[11px] text-text-subtle">
              {sel.mode === 'dark' ? 'Dark' : 'Light'}
            </span>
          </span>
          <Button
            className="mt-auto"
            onClick={() => apply(sel)}
            disabled={locked}
            data-testid="apply-preset"
          >
            {a.presetId === sel.id ? 'Apply again' : `Apply ${sel.name}`}
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {APPEARANCE_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            data-testid={`preset-${p.id}`}
            aria-pressed={sel.id === p.id}
            onClick={() => setSel(p)}
            className={cn(
              'rounded-xl border-2 p-2 text-left transition-[transform,border-color] hover:-translate-y-0.5',
              sel.id === p.id ? 'border-accent' : 'border-border',
            )}
          >
            <AppMock c={presetColors(p)} />
            <span className="mt-1.5 flex items-center gap-1 text-label text-text">
              <span className="truncate">{p.name}</span>
              {a.presetId === p.id ? (
                <Check className="size-4 shrink-0 text-accent" aria-label="In use" />
              ) : null}
            </span>
            <span className="block text-[11px] text-text-subtle">
              {p.mode === 'dark' ? 'Dark' : 'Light'}
            </span>
          </button>
        ))}
      </div>
    </Block>
  );
}

function SchemesTab({ a, set, locked }: TabProps) {
  const { theme } = useTheme();
  const mode = theme.mode;
  return (
    <Block
      title="Colour schemes"
      hint={`${PALETTE_IDS.length} palettes, each with a light and a dark version. Buttons, menus, cards, chats and notifications all follow it.`}
    >
      <div
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"
        role="radiogroup"
        aria-label="Colour scheme"
      >
        {PALETTE_IDS.map((p) => {
          const on = a.palette === p;
          return (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={locked}
              data-testid={`scheme-${p}`}
              onClick={() => set({ palette: p, presetId: null })}
              className={cn(
                'rounded-xl border-2 p-2 text-left transition-[transform,border-color] hover:-translate-y-0.5 disabled:opacity-50',
                on ? 'border-accent' : 'border-border',
              )}
            >
              <AppMock c={THEMES[paletteTheme(p, mode)].colors} />
              <span className="mt-1.5 flex items-center gap-1 text-label text-text">
                {PALETTES[p].name}
                {on ? <Check className="ml-auto size-4 text-accent" aria-hidden /> : null}
              </span>
            </button>
          );
        })}
      </div>
    </Block>
  );
}

function CustomTab({ a, set, locked }: TabProps) {
  const [primary, setPrimary] = React.useState(a.custom?.primary ?? '#2563EB');
  const [secondary, setSecondary] = React.useState(a.custom?.secondary ?? '#0D9488');
  const [mode, setMode] = React.useState<'light' | 'dark' | 'system'>(
    a.palette === 'custom' ? a.mode : 'dark',
  );
  const previewMode = mode === 'system' ? 'dark' : mode;
  const preview = createBrandTheme({ primary, secondary, mode: previewMode }).colors;
  const active = a.palette === 'custom';
  return (
    <Block
      title="Your own colours"
      hint="Choose the main and second colours. Contrast is checked and adjusted so everything stays readable."
    >
      <div className="grid gap-4 md:grid-cols-[1fr_260px]">
        <div className="space-y-3">
          <ColorField
            label="Primary (buttons, highlights, your messages)"
            value={primary}
            onChange={setPrimary}
            testId="custom-primary"
            swatches={[
              '#2563EB',
              '#7C3AED',
              '#059669',
              '#E11D48',
              '#EA580C',
              '#0891B2',
              '#CA8A04',
              '#111827',
            ]}
          />
          <ColorField
            label="Secondary (accents)"
            value={secondary}
            onChange={setSecondary}
            swatches={['#0D9488', '#F59E0B', '#EC4899', '#8B5CF6', '#22C55E', '#64748B']}
          />
          <Segmented
            label="Light or dark"
            value={mode}
            onChange={setMode}
            options={[
              { id: 'light', label: 'Light' },
              { id: 'dark', label: 'Dark' },
              { id: 'system', label: 'System' },
            ]}
          />
        </div>
        <div>
          <AppMock c={preview} className="h-40" />
          <Button
            className="mt-3 w-full"
            disabled={locked}
            data-testid="apply-custom-colours"
            onClick={() =>
              set({
                palette: 'custom',
                mode,
                custom: { primary, secondary },
                schedule: null,
                presetId: null,
              })
            }
          >
            {active ? 'Update my colours' : 'Use my colours'}
          </Button>
        </div>
      </div>
    </Block>
  );
}

function InterfaceTab({ a, set }: TabProps) {
  return (
    <>
      <Block title="Text size" hint="Makes text bigger or smaller everywhere.">
        <Segmented
          label="Text size"
          testId="font-size"
          value={a.fontSize ?? APPEARANCE_DEFAULTS.fontSize}
          onChange={(v) => set({ fontSize: v })}
          options={[
            { id: 'small', label: 'Small', icon: <span className="text-[11px]">A</span> },
            { id: 'medium', label: 'Medium', icon: <span className="text-[13px]">A</span> },
            { id: 'large', label: 'Large', icon: <span className="text-[16px]">A</span> },
            { id: 'xlarge', label: 'Extra large', icon: <span className="text-[19px]">A</span> },
          ]}
        />
      </Block>
      <Block title="Interface density" hint="Compact fits more on screen.">
        <Segmented
          label="Density"
          testId="density"
          value={a.density ?? APPEARANCE_DEFAULTS.density}
          onChange={(v) => set({ density: v })}
          options={[
            { id: 'comfortable', label: 'Comfortable' },
            { id: 'compact', label: 'Compact' },
          ]}
        />
      </Block>
      <Block title="Message bubbles" hint="The shape of messages in every chat.">
        <div
          className="grid grid-cols-2 gap-3 sm:grid-cols-4"
          role="radiogroup"
          aria-label="Message bubbles"
        >
          {(
            [
              ['classic', 'Classic', 'rounded-xl rounded-tr-sm', 'rounded-xl rounded-tl-sm'],
              ['rounded', 'Rounded', 'rounded-[1.25rem]', 'rounded-[1.25rem]'],
              ['soft', 'Soft shadow', 'rounded-[0.9rem] shadow-md', 'rounded-[0.9rem] shadow-md'],
              ['square', 'Square', 'rounded-[0.25rem]', 'rounded-[0.25rem]'],
            ] as const
          ).map(([id, label, own, other]) => {
            const on = (a.bubbleStyle ?? 'classic') === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={on}
                data-testid={`bubbles-${id}`}
                onClick={() => set({ bubbleStyle: id })}
                className={cn(
                  'rounded-xl border-2 p-3 text-left',
                  on ? 'border-accent' : 'border-border',
                )}
              >
                <span className="flex flex-col gap-1.5">
                  <span
                    className={cn(
                      'w-4/5 border border-border bg-bubble-other px-2 py-1 text-[11px] text-bubble-other-fg',
                      other,
                    )}
                  >
                    Hi there
                  </span>
                  <span
                    className={cn(
                      'ml-auto w-3/5 bg-bubble-own px-2 py-1 text-[11px] text-bubble-own-fg',
                      own,
                    )}
                  >
                    Hello!
                  </span>
                </span>
                <span className="mt-2 block text-label text-text">{label}</span>
              </button>
            );
          })}
        </div>
      </Block>
      <Block title="Corners" hint="How round cards, buttons and menus are.">
        <Segmented
          label="Corners"
          testId="corners"
          value={a.corners ?? APPEARANCE_DEFAULTS.corners}
          onChange={(v) => set({ corners: v })}
          options={[
            { id: 'sharp', label: 'Sharp' },
            { id: 'standard', label: 'Standard' },
            { id: 'round', label: 'Round' },
          ]}
        />
      </Block>
      <Block title="Sidebar" hint="How the conversation list looks.">
        <Segmented
          label="Sidebar"
          testId="sidebar"
          value={a.sidebar ?? APPEARANCE_DEFAULTS.sidebar}
          onChange={(v) => set({ sidebar: v })}
          options={[
            { id: 'glass', label: 'Glass' },
            { id: 'solid', label: 'Solid' },
            { id: 'tinted', label: 'Tinted' },
          ]}
        />
      </Block>
      <ChatDisplayBlocks a={a} set={set} />
    </>
  );
}

const AUTO = 'auto' as const;
/** The choice with "Automatic" first; automatic clears the setting. */
function RegionBlock<T extends string>({
  title,
  hint,
  testId,
  value,
  options,
  onChange,
}: {
  title: string;
  hint: string;
  testId: string;
  value: T | null | undefined;
  options: { id: T; label: string }[];
  onChange: (v: T | undefined) => void;
}) {
  const t = useT();
  return (
    <Block title={title} hint={hint}>
      <Segmented<T | typeof AUTO>
        label={title}
        testId={testId}
        value={value ?? AUTO}
        onChange={(v) => onChange(v === AUTO ? undefined : v)}
        options={[{ id: AUTO, label: t('Automatic') }, ...options]}
      />
    </Block>
  );
}

/** Contrast, and how times, dates and numbers are written (docs/appearance.md). */
function AccessTab({ a, set }: TabProps) {
  const t = useT();
  const now = new Date();
  return (
    <>
      <Block
        title={t('Contrast')}
        hint={t('Stronger text and outlines and solid panels, in the theme you already use.')}
      >
        <Segmented
          label={t('Contrast')}
          testId="contrast"
          value={a.contrast ?? APPEARANCE_DEFAULTS.contrast}
          onChange={(v) => set({ contrast: v })}
          options={[
            { id: 'system', label: t('Follow device') },
            { id: 'more', label: t('High') },
            { id: 'standard', label: t('Standard') },
          ]}
        />
      </Block>
      <RegionBlock
        title={t('Clock')}
        hint={t('How times are written everywhere. Automatic follows your language and device.')}
        testId="clock"
        value={a.clock}
        onChange={(v) => set({ clock: v })}
        options={[
          { id: '12h', label: t('12-hour') },
          { id: '24h', label: t('24-hour') },
        ]}
      />
      <RegionBlock
        title={t('Date order')}
        hint={t('For dates written in numbers. Dates with a month name follow your language.')}
        testId="date-order"
        value={a.dateOrder}
        onChange={(v) => set({ dateOrder: v })}
        options={[
          { id: 'dmy', label: '31/12/2026' },
          { id: 'mdy', label: '12/31/2026' },
          { id: 'ymd', label: '2026-12-31' },
        ]}
      />
      <RegionBlock
        title={t('Numbers')}
        hint={t('How thousands and decimals are separated.')}
        testId="numbers"
        value={a.numbers}
        onChange={(v) => set({ numbers: v })}
        options={[
          { id: 'comma', label: '1,234,567.89' },
          { id: 'indian', label: '12,34,567.89' },
          { id: 'dot', label: '1.234.567,89' },
          { id: 'space', label: '1 234 567,89' },
        ]}
      />
      <p
        className="text-label font-normal text-text-muted"
        data-testid="region-sample"
        role="status"
      >
        {t('Now: {sample}', {
          sample: `${now.toLocaleString()} · ${(1234567.89).toLocaleString()}`,
        })}
      </p>
    </>
  );
}

function MotionTab({ a, set }: TabProps) {
  return (
    <>
      <Block
        title="Animations"
        hint="Reduced motion turns off moving effects and animated chat themes."
      >
        <Segmented
          label="Animations"
          testId="motion"
          value={a.motion ?? APPEARANCE_DEFAULTS.motion}
          onChange={(v) => set({ motion: v })}
          options={[
            { id: 'system', label: 'Follow device' },
            { id: 'full', label: 'Full' },
            { id: 'reduced', label: 'Reduced' },
          ]}
        />
      </Block>
      <Block title="Background effects" hint="Soft colour glows and texture behind the app.">
        <Segmented
          label="Background effects"
          testId="effects"
          value={a.effects === false ? 'off' : 'on'}
          onChange={(v) => set({ effects: v === 'on' ? undefined : false })}
          options={[
            { id: 'on', label: 'On' },
            { id: 'off', label: 'Off' },
          ]}
        />
      </Block>
      <Block
        title="Section colours"
        hint="Every section has its own colours, icons and motion. Turn off to use your palette's colour everywhere."
      >
        <Segmented
          label="Section colours"
          testId="section-colors"
          value={a.sectionColors === false ? 'off' : 'on'}
          onChange={(v) => set({ sectionColors: v === 'on' ? undefined : false })}
          options={[
            { id: 'on', label: 'On' },
            { id: 'off', label: 'Off' },
          ]}
        />
      </Block>
    </>
  );
}

/**
 * Chat display (docs/chat-display.md): the same settings as the "…" Display option menu on a
 * code snippet, plus the message language label. Synced with the rest of your appearance.
 */
function ChatDisplayBlocks({ a, set }: TabProps) {
  const d = chatDisplayOf(a.chat);
  const onOff = (key: keyof typeof d, title: string, hint: string, testId: string) => (
    <Block title={title} hint={hint}>
      <Segmented
        label={title}
        testId={testId}
        value={d[key] ? 'on' : 'off'}
        onChange={(v) => set({ chat: { ...d, [key]: v === 'on' } })}
        options={[
          { id: 'on', label: 'On' },
          { id: 'off', label: 'Off' },
        ]}
      />
    </Block>
  );
  return (
    <>
      {onOff(
        'wrapText',
        'Wrap text',
        'Long lines in code snippets wrap. Off: they scroll sideways inside the snippet. Long messages and links always stay inside the chat.',
        'chat-wrap-text',
      )}
      {onOff(
        'autoDetectCode',
        'Auto-detect snippet language',
        'A code snippet takes the language it looks like until you pick one.',
        'chat-auto-detect-code',
      )}
    </>
  );
}
