'use client';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Moon, Palette, Sun } from 'lucide-react';
import { DEFAULT_LIGHT_THEME, DEFAULT_THEME, THEMES, type ThemeId } from '@sampledge/design-tokens';
import { cn, useTheme } from '@sampledge/ui';

const LAST_DARK = 'sampledge.theme.lastDark';
const LAST_LIGHT = 'sampledge.theme.lastLight';
const remember = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* storage blocked */
  }
};
const recall = (k: string) => {
  try {
    return localStorage.getItem(k) as ThemeId | null;
  } catch {
    return null;
  }
};

/**
 * Light/dark switch and colour theme menu for the sign-in pages (before anyone is signed in).
 * Uses the app's own theme store (useTheme), so the choice carries into the app and is kept on
 * this device; once signed in, the header theme switcher takes over and syncs to the account.
 */
export function AppearancePicker({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  const [open, setOpen] = React.useState(false);
  const wrap = React.useRef<HTMLDivElement>(null);
  const dark = theme.mode === 'dark';
  const themes = Object.values(THEMES);

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const pick = (id: ThemeId) => {
    const t = THEMES[id as keyof typeof THEMES];
    if (t) remember(t.mode === 'dark' ? LAST_DARK : LAST_LIGHT, id);
    setTheme(id);
  };
  const flip = () => {
    if (dark) pick(recall(LAST_LIGHT) ?? DEFAULT_LIGHT_THEME);
    else pick(recall(LAST_DARK) ?? DEFAULT_THEME);
  };

  return (
    <div
      ref={wrap}
      className={cn(
        'relative flex items-center gap-1 rounded-full border border-border bg-surface-glass p-1 shadow-sm backdrop-blur-xl',
        className,
      )}
    >
      <button
        type="button"
        onClick={flip}
        aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
        className="relative flex size-9 items-center justify-center overflow-hidden rounded-full text-text transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={dark ? 'moon' : 'sun'}
            initial={{ y: 14, rotate: -60, opacity: 0 }}
            animate={{ y: 0, rotate: 0, opacity: 1 }}
            exit={{ y: -14, rotate: 60, opacity: 0 }}
            transition={{ duration: 0.22 }}
          >
            {dark ? <Moon className="size-[18px]" /> : <Sun className="size-[18px] text-warning" />}
          </motion.span>
        </AnimatePresence>
      </button>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Colour theme"
        className="flex h-9 items-center gap-2 rounded-full px-2.5 text-label text-text transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex -space-x-1.5" aria-hidden>
          {[theme.colors.accent, theme.colors.accent2].map((c, i) => (
            <span
              key={i}
              className="size-4 rounded-full ring-2 ring-surface"
              style={{ background: c }}
            />
          ))}
        </span>
        <Palette className="size-4 text-text-muted" aria-hidden />
      </button>
      <AnimatePresence>
        {open ? (
          <motion.div
            role="menu"
            aria-label="Colour themes"
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.16 }}
            className="absolute right-0 top-full z-50 mt-2 w-64 rounded-2xl border border-border bg-surface p-2 shadow-2xl"
          >
            <p className="px-2 pb-1.5 pt-1 text-overline uppercase text-text-subtle">Theme</p>
            {themes.map((t) => {
              const on = t.id === theme.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={on}
                  onClick={() => {
                    pick(t.id);
                    setOpen(false);
                  }}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    on && 'bg-accent-soft',
                  )}
                >
                  <span
                    className="relative size-9 shrink-0 overflow-hidden rounded-lg border border-border"
                    style={{
                      background: `linear-gradient(135deg, ${t.colors.bg} 45%, ${t.colors.accent} 45%, ${t.colors.accent} 72%, ${t.colors.accent2} 72%)`,
                    }}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-label text-text">{t.name}</span>
                    <span className="flex items-center gap-1 text-meta text-text-subtle">
                      {t.mode === 'dark' ? (
                        <Moon className="size-3" aria-hidden />
                      ) : (
                        <Sun className="size-3" aria-hidden />
                      )}
                      {t.mode === 'dark' ? 'Dark' : 'Light'}
                    </span>
                  </span>
                  {on ? <Check className="size-4 text-accent" aria-hidden /> : null}
                </button>
              );
            })}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
