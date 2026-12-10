'use client';
import * as React from 'react';
import { Check, CheckCheck, Heart, Lock, Mic, Play, Reply, Star } from 'lucide-react';
import { parseHex, toHex } from '@sampledge/design-tokens';
import { cn } from '@sampledge/ui';
import type { ChatLook } from '@/lib/chat-theme';
import { ChatBackdrop } from '../chat-background';

/** A row of choices that behaves like radio buttons. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
  testId,
}: {
  label: string;
  value: T;
  options: { id: T; label: string; hint?: string; icon?: React.ReactNode }[];
  onChange: (v: T) => void;
  disabled?: boolean;
  testId?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      data-testid={testId}
      className="grid gap-1 rounded-xl border border-border bg-surface-sunken p-1"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((o) => {
        const on = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            title={o.hint}
            onClick={() => onChange(o.id)}
            className={cn(
              'flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-meta font-medium transition-colors disabled:opacity-50',
              on ? 'bg-accent text-accent-fg shadow-sm' : 'text-text-muted hover:text-text',
            )}
          >
            {o.icon}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n || 0)));

/** A colour by swatch, HEX or RGB. Calls onChange with #RRGGBB. */
export function ColorField({
  label,
  value,
  onChange,
  swatches,
  testId,
  allowClear,
  onClear,
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
  swatches?: string[];
  testId?: string;
  allowClear?: boolean;
  onClear?: () => void;
}) {
  const [hex, setHex] = React.useState(value);
  React.useEffect(() => setHex(value), [value]);
  const rgb = (() => {
    try {
      return parseHex(value);
    } catch {
      return { r: 0, g: 0, b: 0 };
    }
  })();
  const id = React.useId();
  const setRgb = (k: 'r' | 'g' | 'b', v: string) =>
    onChange(toHex({ ...rgb, [k]: clamp(Number(v)) }));
  return (
    <div className="rounded-xl border border-border p-3" data-testid={testId}>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={`${id}-hex`} className="text-label text-text">
          {label}
        </label>
        {allowClear ? (
          <button
            type="button"
            onClick={onClear}
            className="text-meta text-text-subtle hover:text-text"
          >
            Automatic
          </button>
        ) : null}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          type="color"
          aria-label={`${label}: pick a colour`}
          value={/^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : '#000000'}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="size-9 cursor-pointer rounded-md border border-border bg-transparent p-0.5"
        />
        <input
          id={`${id}-hex`}
          value={hex}
          aria-label={`${label} HEX`}
          onChange={(e) => {
            setHex(e.target.value);
            const v = e.target.value.trim();
            if (/^#?[0-9a-f]{6}$/i.test(v)) onChange(`#${v.replace('#', '').toUpperCase()}`);
          }}
          className="h-9 w-24 rounded-md border border-border bg-surface-sunken px-2 font-mono text-meta uppercase text-text"
        />
        {(['r', 'g', 'b'] as const).map((k) => (
          <label key={k} className="flex items-center gap-1 text-meta text-text-subtle">
            {k.toUpperCase()}
            <input
              type="number"
              min={0}
              max={255}
              value={rgb[k]}
              aria-label={`${label} ${k.toUpperCase()}`}
              onChange={(e) => setRgb(k, e.target.value)}
              className="h-9 w-14 rounded-md border border-border bg-surface-sunken px-1.5 text-meta text-text"
            />
          </label>
        ))}
      </div>
      {swatches ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {swatches.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Use ${c}`}
              onClick={() => onChange(c)}
              className={cn(
                'size-6 rounded-full border border-black/10 transition-transform hover:scale-110',
                c.toUpperCase() === value.toUpperCase() &&
                  'ring-2 ring-accent ring-offset-2 ring-offset-surface',
              )}
              style={{ background: c }}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

export const SWATCHES = [
  '#FFFFFF',
  '#0B0B0F',
  '#9CA3AF',
  '#3B82F6',
  '#1E2A4A',
  '#22C55E',
  '#0F766E',
  '#EF4444',
  '#EC4899',
  '#8B5CF6',
  '#FACC15',
  '#F97316',
  '#E9DCC6',
  '#6F4E37',
];

/** The area a chat theme paints: background, art, picture and bubble colours. */
export function ChatSurface({
  look,
  className,
  children,
  scale = 1,
  testId,
}: {
  look: ChatLook;
  className?: string;
  children?: React.ReactNode;
  /** Picture blur scale for small previews. */
  scale?: number;
  testId?: string;
}) {
  return (
    <div
      className={cn('relative overflow-hidden', className)}
      style={look.css}
      data-chat-picture={look.picture || look.style.rich ? 'on' : undefined}
      data-chat-animated={look.style.animated}
      data-testid={testId}
    >
      {look.picture ? (
        <ChatBackdrop url={look.picture.url} adjust={look.picture.adjust} scale={scale} />
      ) : null}
      <div className="relative">{children}</div>
    </div>
  );
}

/** A theme tile for the galleries: a tiny chat in the theme, its name and badges. */
export function ThemeTile({
  look,
  name,
  selected,
  favourite,
  locked,
  inUse,
  onSelect,
  onFavourite,
  testId,
}: {
  look: ChatLook;
  name: string;
  selected: boolean;
  favourite?: boolean;
  locked?: boolean;
  inUse?: boolean;
  onSelect: () => void;
  onFavourite?: () => void;
  testId?: string;
}) {
  return (
    <div className="group relative">
      <button
        type="button"
        onClick={onSelect}
        disabled={locked}
        aria-pressed={selected}
        data-testid={testId}
        aria-label={`${name}${inUse ? ', in use' : ''}${locked ? ', not offered by your organization' : ''}`}
        className={cn(
          'block w-full overflow-hidden rounded-xl border-2 text-left transition-[transform,border-color,box-shadow] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
          selected
            ? 'border-accent shadow-md'
            : 'border-transparent hover:-translate-y-0.5 hover:shadow-md',
        )}
      >
        <ChatSurface look={look} className="h-28 rounded-[10px]" scale={0.15}>
          <div className="flex flex-col gap-1 p-2">
            <span className="w-[68%] rounded-lg rounded-tl-sm border border-border/60 bg-bubble-other px-1.5 py-1 text-[10px] leading-tight text-bubble-other-fg">
              Hey! 👋
            </span>
            <span className="ml-auto w-[56%] rounded-lg rounded-tr-sm bg-bubble-own px-1.5 py-1 text-right text-[10px] leading-tight text-bubble-own-fg">
              Looks great
            </span>
          </div>
        </ChatSurface>
        <span className="flex items-center gap-1 px-1 pt-1.5 text-meta text-text">
          <span className="truncate">{name}</span>
          {inUse ? <Check className="size-3.5 shrink-0 text-accent" aria-hidden /> : null}
          {locked ? <Lock className="size-3 shrink-0 text-text-subtle" aria-hidden /> : null}
        </span>
      </button>
      {onFavourite ? (
        <button
          type="button"
          onClick={onFavourite}
          aria-pressed={favourite}
          aria-label={favourite ? `Remove ${name} from favourites` : `Add ${name} to favourites`}
          className={cn(
            'absolute right-1.5 top-1.5 flex size-7 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur transition-opacity',
            favourite
              ? 'opacity-100'
              : 'opacity-0 focus-visible:opacity-100 group-hover:opacity-100',
          )}
        >
          <Star className={cn('size-3.5', favourite && 'fill-[#FBBF24] text-[#FBBF24]')} />
        </button>
      ) : null}
    </div>
  );
}

/**
 * A live preview of a conversation in a theme: incoming and outgoing messages, times, read
 * ticks, a reply, reactions, a photo and a voice message.
 */
export function ChatPreview({ look, title = 'Preview' }: { look: ChatLook; title?: string }) {
  return (
    <figure
      className="overflow-hidden rounded-2xl border border-border shadow-md"
      data-testid="chat-preview"
    >
      <figcaption className="flex items-center gap-2 border-b border-border bg-surface px-3 py-2">
        <span className="flex size-8 items-center justify-center rounded-full bg-accent-soft text-meta font-semibold text-accent">
          AK
        </span>
        <span className="min-w-0">
          <span className="block truncate text-label text-text">Aarav Kapoor</span>
          <span className="block text-[11px] text-success">online</span>
        </span>
        <span className="ml-auto text-[11px] text-text-subtle">{title}</span>
      </figcaption>
      <ChatSurface look={look} className="h-[420px]" scale={0.4}>
        <div
          className="flex flex-col gap-2 p-3 text-[13px]"
          role="log"
          aria-label="Preview messages"
        >
          <div className="mx-auto rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11px] text-text-subtle">
            Today
          </div>
          <div className="sc-bubble max-w-[78%] rounded-xl rounded-tl-sm border border-border bg-bubble-other px-3 py-2 text-bubble-other-fg shadow-sm">
            Did you see the new chat themes? 🎨
            <span className="ml-2 text-[10px] opacity-70">10:41</span>
          </div>
          <div className="sc-bubble ml-auto max-w-[78%] rounded-xl rounded-tr-sm bg-bubble-own px-3 py-2 text-bubble-own-fg shadow-sm">
            <span className="mb-1 block rounded-md border-l-2 border-current/60 bg-black/10 px-2 py-1 text-[11px] opacity-90">
              <Reply className="mr-1 inline size-3" aria-hidden />
              Aarav: Did you see the new chat themes?
            </span>
            Yes! Setting one for every chat 😍
            <span className="ml-2 inline-flex items-center gap-0.5 text-[10px] opacity-80">
              10:42 <CheckCheck className="size-3.5" aria-label="Read" />
            </span>
          </div>
          <div className="ml-auto -mt-1 flex gap-1">
            <span className="rounded-full border border-border bg-surface px-1.5 text-[11px]">
              ❤️ 2
            </span>
            <span className="rounded-full border border-border bg-surface px-1.5 text-[11px]">
              🔥 1
            </span>
          </div>
          <div className="sc-bubble max-w-[62%] overflow-hidden rounded-xl rounded-tl-sm border border-border bg-bubble-other p-1 text-bubble-other-fg shadow-sm">
            <div
              className="h-24 rounded-lg"
              style={{
                background: 'linear-gradient(160deg,#8EC5FC 0%,#E0C3FC 55%,#FBC2EB 100%)',
              }}
              role="img"
              aria-label="Photo"
            />
            <span className="block px-2 py-1 text-[12px]">
              Team offsite 📸 <span className="text-[10px] opacity-70">10:44</span>
            </span>
          </div>
          <div className="sc-bubble ml-auto flex w-[62%] items-center gap-2 rounded-xl rounded-tr-sm bg-bubble-own px-3 py-2 text-bubble-own-fg shadow-sm">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-black/15">
              <Play className="size-3.5" aria-hidden />
            </span>
            <span
              className="flex h-6 flex-1 items-center gap-[2px]"
              aria-label="Voice message, 0:14"
            >
              {[5, 9, 14, 8, 16, 11, 6, 13, 18, 9, 5, 12, 7, 10, 4].map((h, i) => (
                <span
                  key={i}
                  className="w-[3px] rounded-full bg-current opacity-80"
                  style={{ height: h }}
                />
              ))}
            </span>
            <span className="text-[10px] opacity-80">0:14</span>
            <Mic className="size-3.5 opacity-80" aria-hidden />
          </div>
          <div className="sc-bubble max-w-[78%] rounded-xl rounded-tl-sm border border-border bg-bubble-other px-3 py-2 text-bubble-other-fg shadow-sm">
            Love it <Heart className="inline size-3.5 fill-current" aria-hidden /> see you at 3
            <span className="ml-2 text-[10px] opacity-70">10:45</span>
          </div>
          <span className="text-[11px] text-text-subtle">Aarav is typing…</span>
        </div>
      </ChatSurface>
    </figure>
  );
}

/** A labelled settings block. */
export function Block({
  title,
  hint,
  children,
  action,
  id,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  id?: string;
}) {
  return (
    <section className="mb-6" aria-labelledby={id}>
      <div className="mb-2 flex items-end justify-between gap-3">
        <div>
          <h3 id={id} className="text-h4 text-text">
            {title}
          </h3>
          {hint ? <p className="mt-0.5 text-meta text-text-subtle">{hint}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
