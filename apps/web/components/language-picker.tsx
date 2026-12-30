'use client';
import * as React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, Languages, Search, Smartphone } from 'lucide-react';
import { LANGUAGES, languageInfo, type LanguageCode, type AppLanguage } from '@sampledge/i18n';
import { useI18n, useT } from '@sampledge/i18n/react';
import { Card, Tooltip, cn } from '@sampledge/ui';

/** Short mark for the header button: EN, हि, ع, 中 … */
const MARKS: Partial<Record<string, string>> = { ar: 'ع', ur: 'اُر', fa: 'فا', he: 'עב' };
function shortMark(l: AppLanguage): string {
  const mark = MARKS[l.code];
  if (mark) return mark;
  if (/^[A-Za-zÀ-ž ]+$/.test(l.native)) return l.code.slice(0, 2).toUpperCase();
  return [...l.native][0] ?? l.code;
}

function matches(l: AppLanguage, q: string): boolean {
  if (!q) return true;
  const s = q.toLowerCase();
  return (
    l.name.toLowerCase().includes(s) ||
    l.native.toLowerCase().includes(s) ||
    l.code.toLowerCase().startsWith(s)
  );
}

/** The language list with search; picking one applies it at once everywhere. */
export function LanguageList({ onPicked }: { onPicked?: () => void }) {
  const t = useT();
  const { choice, language, deviceLanguage, setLanguage } = useI18n();
  const [q, setQ] = React.useState('');
  const pick = (c: LanguageCode | null) => {
    setLanguage(c);
    onPicked?.();
  };
  const groups: { title: string; items: AppLanguage[] }[] = [
    { title: t('Indian languages'), items: LANGUAGES.filter((l) => l.region === 'india') },
    { title: t('World languages'), items: LANGUAGES.filter((l) => l.region === 'world') },
  ]
    .map((g) => ({ ...g, items: g.items.filter((l) => matches(l, q.trim())) }))
    .filter((g) => g.items.length);
  const device = languageInfo(deviceLanguage);

  return (
    <div className="flex min-h-0 flex-col">
      <label className="relative block">
        <Search
          aria-hidden
          className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle"
        />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('Search languages')}
          aria-label={t('Search languages')}
          data-testid="language-search"
          className="h-9 w-full rounded-lg border border-border bg-surface-sunken ps-9 pe-3 text-body text-text placeholder:text-text-subtle focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </label>
      <div
        role="radiogroup"
        aria-label={t('Language')}
        className="-mx-1 mt-2 max-h-[min(420px,55dvh)] overflow-y-auto px-1 pb-1"
      >
        {!q.trim() ? (
          <Row
            on={choice === null}
            onClick={() => pick(null)}
            testId="language-device"
            title={t('Device language')}
            subtitle={`${device.native} · ${t('follows this device')}`}
            icon={<Smartphone className="size-4" />}
          />
        ) : null}
        {groups.map((g) => (
          <div key={g.title} className="mt-2">
            <p className="px-2 pb-1 text-overline uppercase text-text-subtle">{g.title}</p>
            {g.items.map((l) => (
              <Row
                key={l.code}
                on={choice === l.code}
                current={language === l.code}
                onClick={() => pick(l.code)}
                testId={`language-${l.code}`}
                title={l.native}
                subtitle={l.name}
                lang={l.code}
                dir={l.dir}
                badge={l.dir === 'rtl' ? t('Right to left') : undefined}
              />
            ))}
          </div>
        ))}
        {!groups.length ? (
          <p className="px-2 py-6 text-center text-meta text-text-subtle">
            {t('No language matches “{query}”', { query: q.trim() })}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function Row({
  on,
  current,
  onClick,
  testId,
  title,
  subtitle,
  icon,
  lang,
  dir,
  badge,
}: {
  on: boolean;
  current?: boolean;
  onClick: () => void;
  testId: string;
  title: string;
  subtitle: string;
  icon?: React.ReactNode;
  lang?: string;
  dir?: 'ltr' | 'rtl';
  badge?: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      data-testid={testId}
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-3 rounded-lg px-2 py-2 text-start transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        on && 'bg-accent/10',
      )}
    >
      {icon ? (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-sunken text-text-muted">
          {icon}
        </span>
      ) : null}
      <span className="min-w-0 flex-1">
        <span lang={lang} dir={dir} className="block truncate text-label text-text">
          {title}
        </span>
        <span className="block truncate text-meta text-text-subtle">{subtitle}</span>
      </span>
      {badge ? (
        <span className="shrink-0 rounded-full border border-border px-1.5 py-0.5 text-[10px] font-medium text-text-subtle">
          {badge}
        </span>
      ) : null}
      {on || current ? (
        <Check className={cn('size-4 shrink-0', on ? 'text-accent' : 'text-text-subtle')} />
      ) : (
        <span className="size-4 shrink-0" />
      )}
    </button>
  );
}

/**
 * The header's language button (next to light/dark and the colour palettes) and the sign-in
 * page's. `variant="pill"` also shows the language's own name.
 */
export function LanguagePicker({
  variant = 'icon',
  align = 'end',
  className,
}: {
  variant?: 'icon' | 'pill';
  align?: 'start' | 'end';
  className?: string;
}) {
  const t = useT();
  const { language } = useI18n();
  const info = languageInfo(language);
  const [open, setOpen] = React.useState(false);
  const anchor = React.useRef<HTMLButtonElement>(null);
  const panel = React.useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const label = t('Language: {language}', { language: info.native });

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (panel.current?.contains(target) || anchor.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      anchor.current?.focus();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    panel.current?.querySelector<HTMLInputElement>('input')?.focus();
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className={cn('relative', className)}>
      <Tooltip content={t('Language')} side="bottom">
        <button
          ref={anchor}
          type="button"
          data-testid="language-picker"
          // The visible mark (EN, हि …) starts the name, as WCAG 2.5.3 asks.
          aria-label={variant === 'icon' ? `${shortMark(info)}, ${label}` : label}
          aria-expanded={open}
          aria-haspopup="dialog"
          onClick={() => setOpen((o) => !o)}
          className={cn(
            'flex items-center justify-center gap-1.5 text-text-muted transition-colors hover:bg-surface-raised hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            variant === 'icon'
              ? 'h-9 min-w-9 rounded-full px-2'
              : 'h-9 rounded-full border border-border bg-surface/70 px-3 backdrop-blur',
            open && 'bg-surface-raised text-text',
          )}
        >
          <Languages className="size-[18px] shrink-0" />
          {variant === 'pill' ? (
            <span lang={info.code} className="text-meta font-medium text-text">
              {info.native}
            </span>
          ) : (
            <span
              lang={info.code}
              className="text-[11px] sc-lang-mark font-semibold leading-none tracking-wide max-[359px]:hidden"
            >
              {shortMark(info)}
            </span>
          )}
        </button>
      </Tooltip>
      <AnimatePresence>
        {open ? (
          <motion.div
            ref={panel}
            role="dialog"
            aria-label={t('Language')}
            data-testid="language-panel"
            initial={reduce ? false : { opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.16 }}
            className={cn(
              'absolute top-full z-50 mt-2 w-[min(340px,calc(100vw-24px))] rounded-xl border border-border bg-surface-raised p-4 shadow-lg outline-none',
              align === 'end' ? 'end-0' : 'start-0',
              // Phones: across the screen, as the header's other panels (the header is what `fixed`
              // measures from). From its own button it went past the left edge.
              variant === 'icon' && 'max-sm:fixed max-sm:inset-x-3 max-sm:w-auto',
            )}
          >
            <p className="font-display text-h4 text-text">{t('Language')}</p>
            <p className="mb-3 mt-0.5 text-meta text-text-subtle">
              {t('Saved to your account and synced to all your devices.')}
            </p>
            <LanguageList onPicked={() => setOpen(false)} />
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/** Settings card: the same list, inline. */
export function LanguageCard() {
  const t = useT();
  return (
    <Card className="mt-6 p-5" data-testid="language-card">
      <div className="flex items-start gap-3">
        <Languages className="mt-0.5 size-5 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          <h3 className="text-label text-text">{t('Language')}</h3>
          <p className="mt-0.5 text-meta text-text-subtle">
            {t(
              'Menus, buttons, dates and numbers in your language. Saved to your account and synced to all your devices.',
            )}
          </p>
        </div>
      </div>
      <div className="mt-4">
        <LanguageList />
      </div>
    </Card>
  );
}
