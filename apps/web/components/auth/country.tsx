'use client';
import * as React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, Globe2, Phone, Search } from 'lucide-react';
import {
  checkPhone,
  countryByCode,
  countryFromLocale,
  formatPhoneAsYouType,
  searchCountries,
  type Country,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { useI18n, useT } from '@sampledge/i18n/react';
import { AuthField, type FieldState } from './fields';

/**
 * Country and phone pickers used wherever SampConnect asks for a country or a mobile number.
 * Each row shows the flag, the full name, the ISO code and the calling code. Data and
 * validation come from libphonenumber-js (via @sampledge/contracts), the same as the API.
 */

/** SVG flag served from /flags (Windows doesn't draw emoji flags). */
export function Flag({ code, className }: { code: string; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/flags/${code.toUpperCase()}.svg`}
      alt=""
      width={24}
      height={16}
      loading="lazy"
      decoding="async"
      className={cn(
        'h-4 w-6 shrink-0 rounded-[3px] object-cover shadow-[0_0_0_1px_rgba(0,0,0,0.12)]',
        className,
      )}
    />
  );
}

/** The person's likely country from the browser language, for a sensible first choice. */
export function useDefaultCountry(fallback = 'IN') {
  const [code, setCode] = React.useState(fallback);
  React.useEffect(() => {
    const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
    for (const l of langs) {
      const c = countryFromLocale(l, '');
      if (c) return setCode(c);
    }
  }, []);
  return code;
}

/** Searchable list in a popover anchored to `anchor`. Keyboard: arrows, Enter, Escape. */
/** Country names in the person's language (Intl.DisplayNames), English when unavailable. */
export function useCountryName(): (c: Country) => string {
  const { locale } = useI18n();
  return React.useMemo(() => {
    let names: Intl.DisplayNames | null = null;
    try {
      names = new Intl.DisplayNames([locale], { type: 'region' });
    } catch {
      /* old browser: English names */
    }
    return (c: Country) => {
      try {
        return names?.of(c.code) ?? c.name;
      } catch {
        return c.name;
      }
    };
  }, [locale]);
}

function CountryList({
  open,
  anchor,
  value,
  onPick,
  onClose,
  label,
}: {
  open: boolean;
  anchor: React.RefObject<HTMLElement | null>;
  value: string | null;
  onPick: (c: Country) => void;
  onClose: () => void;
  label: string;
}) {
  const [q, setQ] = React.useState('');
  const [active, setActive] = React.useState(0);
  const [pos, setPos] = React.useState<{
    left: number;
    top: number;
    width: number;
    up: boolean;
  } | null>(null);
  const listRef = React.useRef<HTMLUListElement>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const t = useT();
  const nameOf = useCountryName();
  // Matches English names, codes and calling codes, plus names in the person's language.
  const results = React.useMemo(() => {
    const en = searchCountries(q);
    const lq = q.trim().toLocaleLowerCase();
    if (!lq) return en;
    const seen = new Set(en.map((c) => c.code));
    const local = searchCountries('').filter(
      (c) => !seen.has(c.code) && nameOf(c).toLocaleLowerCase().includes(lq),
    );
    return [...local, ...en];
  }, [q, nameOf]);
  const listId = React.useId();

  React.useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = anchor.current?.getBoundingClientRect();
      if (!r) return;
      const width = Math.max(r.width, 320);
      const left = Math.min(Math.max(8, r.left), window.innerWidth - width - 8);
      const up = r.bottom + 360 > window.innerHeight && r.top > 380;
      setPos({ left, top: up ? r.top - 8 : r.bottom + 8, width, up });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, anchor]);

  React.useEffect(() => {
    if (!open) return;
    setQ('');
    const i = value ? searchCountries('').findIndex((c) => c.code === value) : 0;
    setActive(Math.max(0, i));
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!panelRef.current?.contains(t) && !anchor.current?.contains(t)) onClose();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, value, anchor, onClose]);

  React.useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-i="${active}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [active, results]);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <AnimatePresence>
      {open && pos ? (
        <motion.div
          ref={panelRef}
          initial={{ opacity: 0, y: pos.up ? 6 : -6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, scale: 0.98 }}
          transition={{ duration: 0.16 }}
          style={{
            position: 'fixed',
            left: pos.left,
            width: pos.width,
            ...(pos.up ? { bottom: window.innerHeight - pos.top } : { top: pos.top }),
          }}
          className="z-[100] overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl"
        >
          <div className="flex items-center gap-2 border-b border-border px-3">
            <Search className="size-4 text-text-subtle" aria-hidden />
            <input
              autoFocus
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setActive(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActive((a) => Math.min(results.length - 1, a + 1));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActive((a) => Math.max(0, a - 1));
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  const c = results[active];
                  if (c) onPick(c);
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  onClose();
                }
              }}
              placeholder={t('Search country, code or +dial code')}
              aria-label={`Search ${label.toLowerCase()}`}
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-activedescendant={
                results[active] ? `${listId}-${results[active]!.code}` : undefined
              }
              className="h-11 flex-1 bg-transparent text-body text-text outline-none placeholder:text-text-subtle"
            />
          </div>
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label={label}
            className="max-h-72 overflow-y-auto overscroll-contain p-1.5"
          >
            {results.length === 0 ? (
              <li className="px-3 py-6 text-center text-label font-normal text-text-muted">
                {t('No country matches “{query}”.', { query: q })}
              </li>
            ) : (
              results.map((c, i) => (
                <li
                  key={c.code}
                  id={`${listId}-${c.code}`}
                  data-i={i}
                  role="option"
                  aria-selected={c.code === value}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onPick(c)}
                  className={cn(
                    'flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-label font-normal text-text',
                    i === active && 'bg-accent-soft',
                    c.code === value && 'font-semibold',
                  )}
                >
                  <Flag code={c.code} />
                  <span className="min-w-0 flex-1 truncate">{nameOf(c)}</span>
                  <span className="rounded-md bg-surface-sunken px-1.5 py-0.5 font-mono text-meta text-text-muted">
                    {c.code}
                  </span>
                  <span className="w-14 text-end font-mono text-meta text-text-muted">
                    {c.dialCode}
                  </span>
                </li>
              ))
            )}
          </ul>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}

/** "Country" field: flag, full name, ISO code and calling code. */
export function CountrySelect({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label?: string;
  value: string | null;
  onChange: (code: string) => void;
}) {
  const t = useT();
  const nameOf = useCountryName();
  label ??= t('Country');
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLButtonElement>(null);
  const c = countryByCode(value);
  const close = React.useCallback(() => setOpen(false), []);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-label text-text">
        {label}
      </label>
      <button
        ref={ref}
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'flex h-12 items-center gap-3 rounded-xl border bg-surface-sunken/80 px-3.5 text-start transition-[border-color,box-shadow] duration-200',
          'hover:border-border-strong focus-visible:border-accent focus-visible:shadow-[0_0_0_4px_var(--sc-color-ring)] focus-visible:outline-none',
          c ? 'border-success/60' : 'border-border',
        )}
      >
        {c ? (
          <Flag code={c.code} />
        ) : (
          <Globe2 className="size-[18px] text-text-subtle" aria-hidden />
        )}
        <span className="min-w-0 flex-1 truncate text-body text-text">
          {c ? nameOf(c) : t('Choose your country')}
        </span>
        {c ? (
          <span className="flex items-center gap-1.5 text-meta text-text-muted">
            <span className="rounded-md bg-surface-raised px-1.5 py-0.5 font-mono">{c.code}</span>
            <span className="font-mono">{c.dialCode}</span>
          </span>
        ) : null}
        <ChevronDown
          className={cn('size-4 text-text-subtle transition-transform', open && 'rotate-180')}
          aria-hidden
        />
      </button>
      <CountryList
        open={open}
        anchor={ref}
        value={value}
        label={label}
        onClose={close}
        onPick={(x) => {
          onChange(x.code);
          setOpen(false);
          ref.current?.focus();
        }}
      />
    </div>
  );
}

export interface PhoneValue {
  country: string;
  national: string;
}

/** The current number as the API wants it, or null when empty/invalid. */
export function phoneE164(v: PhoneValue): string | null {
  return checkPhone(v.national, v.country).e164;
}

/**
 * Mobile number with a country button (flag + calling code). Typing "+44 ..." switches the
 * country automatically. A green tick appears only for a real, dialable number.
 */
export function PhoneField({
  id,
  label,
  value,
  onChange,
  required,
  showErrors,
}: {
  id: string;
  label?: string;
  value: PhoneValue;
  onChange: (v: PhoneValue) => void;
  required?: boolean;
  /** Show the error even if the field hasn't been left yet (after a submit attempt). */
  showErrors?: boolean;
}) {
  const t = useT();
  const nameOf = useCountryName();
  label ??= t('Mobile number');
  const [open, setOpen] = React.useState(false);
  const [touched, setTouched] = React.useState(false);
  const btn = React.useRef<HTMLButtonElement>(null);
  const input = React.useRef<HTMLInputElement>(null);
  const c = countryByCode(value.country);
  const check = checkPhone(value.national, value.country);
  const reveal = touched || showErrors;
  const state: FieldState = check.valid
    ? 'valid'
    : (reveal && !check.empty) || (showErrors && required && check.empty)
      ? 'invalid'
      : 'idle';
  const close = React.useCallback(() => setOpen(false), []);
  return (
    <>
      <AuthField
        ref={input}
        id={id}
        label={label}
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        placeholder={c ? (EXAMPLES[c.code] ?? t('Mobile number')) : t('Phone number')}
        value={value.national}
        state={state}
        error={
          check.empty
            ? t('Enter your mobile number.')
            : c
              ? t('That isn’t a valid {country} number. Check the digits and the country.', {
                  country: nameOf(c),
                })
              : t('That isn’t a valid number. Check the digits and the country.')
        }
        success={check.valid ? `${check.international}` : null}
        onBlur={() => setTouched(true)}
        onChange={(e) => {
          const raw = e.target.value;
          const typed = raw.trim().startsWith('+') ? checkPhone(raw, value.country).country : null;
          const country = typed ?? value.country;
          const formatted =
            raw.length < value.national.length ? raw : formatPhoneAsYouType(raw, country);
          onChange({ country, national: formatted });
        }}
        leading={
          <button
            ref={btn}
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-label={
              c
                ? t('Country code: {country}', { country: `${nameOf(c)} ${c.dialCode}` })
                : t('Country code: choose')
            }
            className="ms-1.5 flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 text-label text-text transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {c ? <Flag code={c.code} /> : <Phone className="size-4" aria-hidden />}
            <span className="font-mono text-label">{c?.dialCode ?? '+'}</span>
            <ChevronDown
              className={cn('size-3.5 text-text-subtle transition-transform', open && 'rotate-180')}
              aria-hidden
            />
            <span className="ms-0.5 h-5 w-px bg-border" aria-hidden />
          </button>
        }
      />
      <CountryList
        open={open}
        anchor={btn}
        value={value.country}
        label={t('Country calling code')}
        onClose={close}
        onPick={(x) => {
          onChange({ country: x.code, national: value.national.replace(/^\+\d+\s*/, '') });
          setOpen(false);
          input.current?.focus();
        }}
      />
    </>
  );
}

const EXAMPLES: Record<string, string> = {
  IN: '98765 43210',
  US: '(201) 555-0123',
  CA: '(506) 234-5678',
  GB: '07400 123456',
  AE: '050 123 4567',
  AU: '0412 345 678',
  SG: '8123 4567',
};
