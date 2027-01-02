'use client';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { Check, Monitor, Moon, Palette, Sun } from 'lucide-react';
import {
  APPEARANCE_PRESETS,
  APPEARANCE_UNSYNCED_KEY,
  SIGN_IN_PRESET_IDS,
} from '@sampledge/contracts';
import { THEMES, createBrandTheme, paletteTheme } from '@sampledge/design-tokens';
import {
  Button,
  Dialog,
  DialogContent,
  DialogTrigger,
  cn,
  useTheme,
  type AppearanceChoice,
} from '@sampledge/ui';
import { AppMock } from './app-section';
import { ColorField, Segmented } from './controls';

const PRESETS = SIGN_IN_PRESET_IDS.map((id) => APPEARANCE_PRESETS.find((p) => p.id === id)!);

/**
 * Colour theme picker for the sign-in and sign-up screens: Light / Dark / System, the seven
 * named themes with previews, and your own primary and secondary colours. Works before
 * sign-in: the look applies at once and is kept on this device, then saved to the account at
 * sign-in (`useAppearance` sends it when it sees APPEARANCE_UNSYNCED_KEY).
 */
export function SignInThemePicker({ className }: { className?: string }) {
  const t = useT();
  const { appearance, setAppearance, theme } = useTheme();
  const [open, setOpen] = React.useState(false);
  const [primary, setPrimary] = React.useState(appearance.custom?.primary ?? '#2563EB');
  const [secondary, setSecondary] = React.useState(appearance.custom?.secondary ?? '#0D9488');
  const set = (patch: Partial<AppearanceChoice>) => {
    setAppearance({ ...appearance, schedule: null, ...patch } as AppearanceChoice);
    try {
      localStorage.setItem(APPEARANCE_UNSYNCED_KEY, '1');
    } catch {
      /* private mode: the look still applies for this visit */
    }
  };
  const mode = appearance.schedule || appearance.mode === 'system' ? 'system' : theme.mode;
  const darkNow = mode === 'dark';
  const customPreview = createBrandTheme({
    primary,
    secondary,
    mode: darkNow ? 'dark' : 'light',
  }).colors;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label={t('Colour theme')}
          data-testid="sign-in-theme"
          className={cn(
            'inline-flex h-9 items-center gap-2 rounded-full border border-border bg-surface/80 px-3 text-label text-text backdrop-blur hover:bg-surface-raised',
            className,
          )}
        >
          <Palette className="size-4 text-accent" aria-hidden />
          {t('Theme')}
        </button>
      </DialogTrigger>
      <DialogContent
        title={t('Colour theme')}
        description={t(
          'Pick a look. It applies now and is saved to your account when you sign in.',
        )}
        className="w-[min(640px,calc(100vw-2rem))]"
      >
        <Segmented
          label={t('Light or dark')}
          value={mode}
          onChange={(m) => set({ mode: m })}
          options={[
            { id: 'light', label: t('Light'), icon: <Sun className="size-4" aria-hidden /> },
            { id: 'dark', label: t('Dark'), icon: <Moon className="size-4" aria-hidden /> },
            { id: 'system', label: t('System'), icon: <Monitor className="size-4" aria-hidden /> },
          ]}
        />
        <div
          className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3"
          role="radiogroup"
          aria-label={t('Colour themes')}
        >
          {PRESETS.map((p) => {
            const on = appearance.presetId === p.id && appearance.palette === p.palette;
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={on}
                data-testid={`sign-in-preset-${p.id}`}
                onClick={() =>
                  set({
                    palette: p.palette,
                    mode: p.mode,
                    bubbleStyle: p.bubbleStyle,
                    presetId: p.id,
                    custom: null,
                  })
                }
                className={cn(
                  'rounded-xl border-2 p-2 text-start transition-[border-color,transform] hover:-translate-y-0.5',
                  on ? 'border-accent' : 'border-border',
                )}
              >
                <AppMock c={THEMES[paletteTheme(p.palette, p.mode)].colors} className="h-20" />
                <span className="mt-1.5 flex items-center gap-1 text-meta font-medium text-text">
                  {t(p.name)}
                  {on ? <Check className="ms-auto size-4 text-accent" aria-hidden /> : null}
                </span>
              </button>
            );
          })}
        </div>
        <div className="mt-5 grid gap-3 rounded-xl border border-border p-3 sm:grid-cols-[1fr_180px]">
          <div className="space-y-3">
            <p className="text-label font-semibold text-text">{t('Your own colours')}</p>
            <ColorField
              label={t('Primary')}
              value={primary}
              onChange={setPrimary}
              testId="sign-in-primary"
              swatches={['#2563EB', '#7C3AED', '#0F6B4F', '#E11D48', '#EA580C', '#0891B2']}
            />
            <ColorField
              label={t('Secondary')}
              value={secondary}
              onChange={setSecondary}
              swatches={['#0D9488', '#F5B83D', '#EC4899', '#8B5CF6', '#22C55E', '#64748B']}
            />
          </div>
          <div className="flex flex-col">
            <AppMock c={customPreview} className="h-28" />
            <Button
              className="mt-2"
              data-testid="sign-in-apply-custom"
              onClick={() =>
                set({
                  palette: 'custom',
                  mode: mode === 'system' ? 'system' : darkNow ? 'dark' : 'light',
                  custom: { primary, secondary },
                  presetId: null,
                })
              }
            >
              {t('Use my colours')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
