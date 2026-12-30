'use client';
import * as React from 'react';
import {
  Check,
  ChevronDown,
  Columns2,
  Globe,
  Layers,
  LayoutGrid,
  List,
  Orbit,
  Route,
  Rows3,
  Star,
  UserRoundCog,
  type LucideIcon,
} from 'lucide-react';
import type { NetworkPerson, NetworkView } from '@sampledge/contracts';
import { Avatar, Button, Dialog, DialogContent, cn, useTheme } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';

/**
 * "Pick your look" (docs/discovery.md → Looks): every member decides how their Network looks. Each
 * look has a name, one line that says what it does and one colour of its own; everything else in
 * it stays plain, so the people are what catches the eye.
 */

interface Look {
  id: NetworkView;
  name: string;
  line: string;
  icon: LucideIcon;
  /** The one colour with the words on it, on light and on dark. */
  light: [string, string];
  dark: [string, string];
}
export const LOOKS: Look[] = [
  {
    id: 'spotlight',
    name: 'Spotlight',
    line: 'One person at a time, up close',
    icon: Star,
    light: ['#c22f4e', '#ffffff'],
    dark: ['#ff8a78', '#33100b'],
  },
  {
    id: 'gallery',
    name: 'Gallery',
    line: 'Big photos, nothing else',
    icon: LayoutGrid,
    light: ['#111827', '#ffffff'],
    dark: ['#f3f4f6', '#111827'],
  },
  {
    id: 'split',
    name: 'Side by Side',
    line: 'List and profile together',
    icon: Columns2,
    light: ['#0f6b5c', '#ffffff'],
    dark: ['#5fd0b8', '#06251f'],
  },
  {
    id: 'classic',
    name: 'Classic',
    line: 'Sections you already know',
    icon: Rows3,
    light: ['#1f4fd8', '#ffffff'],
    dark: ['#8fb0ff', '#0a1a45'],
  },
  {
    id: 'orbit',
    name: 'Orbit',
    line: 'You in the middle, people around you',
    icon: Orbit,
    light: ['#6b3fa0', '#ffffff'],
    dark: ['#c3a5f0', '#26103f'],
  },
  {
    id: 'deck',
    name: 'Deck',
    line: 'One card, then the next',
    icon: Layers,
    light: ['#b0430d', '#ffffff'],
    dark: ['#ffa574', '#391402'],
  },
  {
    id: 'world',
    name: 'World',
    line: 'Spin the globe, meet people',
    icon: Globe,
    light: ['#16325c', '#ffffff'],
    dark: ['#a9c8ff', '#0b1c38'],
  },
  {
    id: 'story',
    name: 'Story',
    line: 'How your network grew',
    icon: Route,
    light: ['#7a5a00', '#ffffff'],
    dark: ['#e9c55a', '#2b2000'],
  },
  {
    id: 'quick',
    name: 'Quick List',
    line: 'The most people on one screen',
    icon: List,
    light: ['#0b6584', '#ffffff'],
    dark: ['#7cc7e2', '#06222d'],
  },
];
export const lookOf = (id: NetworkView) => LOOKS.find((l) => l.id === id) ?? LOOKS[0]!;

/** The look's colour in place of the theme's accent, for everything inside. */
export function useLookStyle(view: NetworkView): React.CSSProperties {
  const dark = useTheme().theme.mode === 'dark';
  return React.useMemo(() => {
    const [c, on] = lookOf(view)[dark ? 'dark' : 'light'];
    const soft = `color-mix(in srgb, ${c} ${dark ? 15 : 10}%, var(--sc-color-surface))`;
    const hover = `color-mix(in oklab, ${c} 88%, ${dark ? '#fff' : '#000'})`;
    return {
      '--sc-color-accent': c,
      '--sc-color-accent-fg': on,
      '--sc-color-accent-hover': hover,
      '--sc-color-accent-soft': soft,
      '--sc-color-accent-2': c,
      '--sc-color-accent-2-soft': soft,
      '--sc-color-button': c,
      '--sc-color-button-fg': on,
      '--sc-color-button-hover': hover,
      '--sc-color-badge': c,
      '--sc-color-badge-fg': on,
      '--sc-color-ring': c,
    } as React.CSSProperties;
  }, [view, dark]);
}

/**
 * A person's photo as large and as square as its place asks for. Without a photo their initials
 * stand on a soft tone of the look, so a page of people never turns into a page of colours.
 */
export function Face({
  person,
  className,
  presence = true,
}: {
  person: Pick<NetworkPerson, 'userId' | 'displayName' | 'avatarUrl'>;
  /** Size, corners and the size of the initials. */
  className?: string;
  presence?: boolean;
}) {
  return (
    // The name always stands beside it.
    <span aria-hidden className="contents">
      <Avatar
        name={person.displayName}
        src={person.avatarUrl ? toApiUrl(person.avatarUrl) : null}
        userId={presence ? person.userId : undefined}
        profile={false}
        size="lg"
        className={cn(
          'size-14 [&>span:first-child]:size-full [&>span:first-child]:rounded-[inherit] [&>span:first-child]:bg-accent-soft [&>span:first-child]:bg-none! [&>span:first-child]:text-[length:inherit] [&>span:first-child]:text-accent',
          className,
        )}
      />
    </span>
  );
}

/** Opens "Pick your look": with its name on a computer, as an icon on a phone. */
export function LookButton({
  view,
  onClick,
  small,
  className,
}: {
  view: NetworkView;
  onClick: () => void;
  small?: boolean;
  className?: string;
}) {
  const look = lookOf(view);
  return (
    <Button
      onClick={onClick}
      aria-haspopup="dialog"
      aria-label={`Change how your Network looks. Now: ${look.name}`}
      title="Pick your look"
      className={cn('shrink-0 rounded-full font-bold', small ? 'size-11 p-0' : 'h-9', className)}
      data-testid={small ? 'look-button-small' : 'look-button'}
    >
      <look.icon aria-hidden />
      {small ? null : (
        <>
          {look.name} <ChevronDown aria-hidden />
        </>
      )}
    </Button>
  );
}

const S = 'rounded-[4px] bg-[color-mix(in_oklab,var(--k)_28%,transparent)]';
const F = 'rounded-[4px] bg-(--k)';
const dot = 'absolute rounded-full bg-(--k) -translate-x-1/2 -translate-y-1/2';
const ring =
  'absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-[color-mix(in_oklab,var(--k)_45%,transparent)]';
const times = (n: number, className: string, first = className) =>
  Array.from({ length: n }, (_, i) => <i key={i} className={i ? className : first} />);

/** A tiny drawing of each look. */
function Mini({ id }: { id: NetworkView }) {
  switch (id) {
    case 'spotlight':
      return (
        <span className="grid size-full grid-rows-[2.4fr_1fr] gap-1.5">
          <i className={F} />
          <span className="grid grid-cols-5 gap-1.5">{times(5, cn(S, 'rounded-full'))}</span>
        </span>
      );
    case 'gallery':
      return <span className="grid size-full grid-cols-3 gap-1.5">{times(6, S, F)}</span>;
    case 'split':
      return (
        <span className="grid size-full grid-cols-[1fr_1.5fr] gap-1.5">
          <span className="grid gap-1.5">{times(4, S, F)}</span>
          <i className={S} />
        </span>
      );
    case 'classic':
      return (
        <span className="grid size-full grid-cols-[1fr_2.4fr] gap-1.5">
          <i className={F} />
          <span className="grid gap-1.5">{times(2, S)}</span>
        </span>
      );
    case 'orbit':
      return (
        <span className="relative block size-full">
          <i className={cn(ring, 'h-[46%] w-[36%]')} />
          <i className={cn(ring, 'h-[92%] w-[78%]')} />
          <i className={cn(dot, 'left-1/2 top-1/2 size-4')} />
          {[
            [33, 42],
            [66, 62],
            [81, 22],
            [18, 74],
          ].map(([x, y]) => (
            <i key={x} className={cn(dot, 'size-2.5')} style={{ left: `${x}%`, top: `${y}%` }} />
          ))}
        </span>
      );
    case 'deck':
      return (
        <span className="relative block size-full">
          {['-rotate-9 -translate-x-3', 'rotate-9 translate-x-3', ''].map((turn, i) => (
            <i
              key={turn}
              className={cn(
                'absolute inset-y-0 left-1/2 -ml-[22px] w-11 rounded-md',
                i === 2
                  ? 'bg-(--k)'
                  : 'bg-[color-mix(in_oklab,var(--k)_28%,var(--sc-color-surface))]',
                turn,
              )}
            />
          ))}
        </span>
      );
    case 'world':
      return (
        <span className="relative mx-auto block aspect-square h-full rounded-full bg-[color-mix(in_oklab,var(--k)_24%,transparent)]">
          {[
            [32, 34],
            [68, 46],
            [46, 74],
          ].map(([x, y], i) => (
            <i
              key={x}
              className={cn(dot, i ? 'size-2.5' : 'size-4')}
              style={{ left: `${x}%`, top: `${y}%` }}
            />
          ))}
        </span>
      );
    case 'story':
      return (
        <span className="relative grid size-full gap-1.5">
          <i className="absolute inset-y-0 left-1/2 w-[3px] -translate-x-1/2 rounded-full bg-(--k)" />
          {[0, 1, 2].map((i) => (
            <i key={i} className={cn(S, 'w-[42%]', i % 2 && 'ml-auto')} />
          ))}
        </span>
      );
    case 'quick':
      return <span className="grid size-full gap-1">{times(6, S, F)}</span>;
  }
}

/** All nine looks with a drawing of each: a sheet from below on a phone. */
export function LookChooser({
  view,
  onPick,
  onClose,
  onMore,
}: {
  view: NetworkView;
  onPick: (v: NetworkView) => void;
  onClose: () => void;
  /** To the other choices about the Network. */
  onMore?: () => void;
}) {
  const dark = useTheme().theme.mode === 'dark';
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Pick your look"
        description="Your people stay the same. Change it any time."
        titleClassName="font-display font-extrabold"
        className="max-h-[90dvh] w-[min(720px,calc(100vw-2rem))] rounded-3xl max-sm:bottom-0 max-sm:left-0 max-sm:top-auto max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:p-4 max-sm:pb-6 max-sm:data-[state=open]:animate-[sc-fade-in_180ms_ease-out]"
        data-testid="look-chooser"
      >
        <div role="group" aria-label="Looks" className="grid grid-cols-3 gap-2 sm:gap-3.5">
          {LOOKS.map((l) => {
            const on = l.id === view;
            const [k, fg] = l[dark ? 'dark' : 'light'];
            return (
              <button
                key={l.id}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  onPick(l.id);
                  onClose();
                }}
                data-testid={`look-${l.id}`}
                style={{ '--k': k } as React.CSSProperties}
                className={cn(
                  'relative flex min-w-0 flex-col justify-start rounded-2xl border-2 bg-surface-sunken p-2 text-start transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--k) motion-reduce:hover:translate-y-0 sm:p-3',
                  on ? 'border-(--k)' : 'border-transparent',
                )}
              >
                <span
                  aria-hidden
                  className="block h-[74px] w-full shrink-0 overflow-hidden rounded-xl bg-surface p-2 sm:h-[100px] sm:p-2.5"
                >
                  <Mini id={l.id} />
                </span>
                <span className="mt-2 flex items-center gap-1.5 font-display text-meta font-extrabold text-text sm:text-label">
                  <l.icon className="hidden size-4 shrink-0 text-(--k) sm:block" aria-hidden />
                  <span className="min-w-0 truncate">{l.name}</span>
                  {on ? (
                    <span
                      className="absolute end-1 top-1 grid size-5 shrink-0 place-items-center rounded-full bg-(--k) sm:static sm:ms-auto"
                      style={{ color: fg }}
                    >
                      <Check className="size-3.5" aria-hidden />
                    </span>
                  ) : null}
                </span>
                <span className="mt-0.5 hidden text-[13px] leading-4 text-text-muted sm:block">
                  {l.line}
                </span>
              </button>
            );
          })}
        </div>
        {onMore ? (
          <Button
            variant="ghost"
            className="mt-3 h-11 w-full rounded-full"
            onClick={() => {
              onClose();
              onMore();
            }}
            data-testid="look-more"
          >
            <UserRoundCog /> What you see and who finds you
          </Button>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
