'use client';
import * as React from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Columns2,
  GalleryHorizontalEnd,
  Globe,
  IdCard,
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
import { personStyle } from './person-style';

/**
 * "Pick your look" (docs/discovery.md → Looks): every member decides how their Network looks. Each
 * look has a name, one line that says what it does, a stage and a colour for its buttons and tabs. The
 * people in it bring their own colours (person-style.tsx), the same in every look.
 */

interface Look {
  id: NetworkView;
  name: string;
  line: string;
  icon: LucideIcon;
  /** The one colour with the words on it, on light and on dark. */
  light: [string, string];
  dark: [string, string];
  /** Names and headings on light: a deep tone of the colour, softer than near-black. */
  ink: string;
  /** Behind its name and its drawing: white words stand on it. */
  paint: string;
}
export const LOOKS: Look[] = [
  {
    id: 'spotlight',
    name: 'Spotlight',
    line: 'One person at a time, up close',
    icon: Star,
    light: ['#c22f4e', '#ffffff'],
    dark: ['#ff8a78', '#33100b'],
    ink: '#6d1f38',
    paint: 'linear-gradient(135deg, #8a1848, #d23f63)',
  },
  {
    id: 'gallery',
    name: 'Gallery',
    line: 'Big photos, nothing else',
    icon: LayoutGrid,
    light: ['#111827', '#ffffff'],
    dark: ['#f3f4f6', '#111827'],
    ink: '#3b4458',
    paint: 'linear-gradient(135deg, #1b2140, #5a3fb0)',
  },
  {
    id: 'split',
    name: 'Side by Side',
    line: 'List and profile together',
    icon: Columns2,
    light: ['#0f6b5c', '#ffffff'],
    dark: ['#5fd0b8', '#06251f'],
    ink: '#0f5a4e',
    paint: 'linear-gradient(135deg, #0a5a4e, #11858a)',
  },
  {
    id: 'classic',
    name: 'Classic',
    line: 'Sections you already know',
    icon: Rows3,
    light: ['#1f4fd8', '#ffffff'],
    dark: ['#8fb0ff', '#0a1a45'],
    ink: '#243f8f',
    paint: 'linear-gradient(135deg, #1c35c4, #3f74ea)',
  },
  {
    id: 'orbit',
    name: 'Orbit',
    line: 'You in the middle, people around you',
    icon: Orbit,
    light: ['#6b3fa0', '#ffffff'],
    dark: ['#c3a5f0', '#26103f'],
    ink: '#4f2f7c',
    paint: 'linear-gradient(135deg, #23115c, #7a3fd0)',
  },
  {
    id: 'deck',
    name: 'Deck',
    line: 'One card, then the next',
    icon: Layers,
    light: ['#b0430d', '#ffffff'],
    dark: ['#ffa574', '#391402'],
    ink: '#7a3310',
    paint: 'linear-gradient(135deg, #a03a0a, #cf4f3a)',
  },
  {
    id: 'world',
    name: 'World',
    line: 'Spin the globe, meet people',
    icon: Globe,
    light: ['#16325c', '#ffffff'],
    dark: ['#a9c8ff', '#0b1c38'],
    ink: '#234a80',
    paint: 'linear-gradient(135deg, #0a2456, #1667b8)',
  },
  {
    id: 'story',
    name: 'Story',
    line: 'How your network grew',
    icon: Route,
    light: ['#7a5a00', '#ffffff'],
    dark: ['#e9c55a', '#2b2000'],
    ink: '#5c4608',
    paint: 'linear-gradient(135deg, #8f4a06, #c23a72)',
  },
  {
    id: 'quick',
    name: 'Quick List',
    line: 'The most people on one screen',
    icon: List,
    light: ['#0b6584', '#ffffff'],
    dark: ['#7cc7e2', '#06222d'],
    ink: '#0d4f66',
    paint: 'linear-gradient(135deg, #0a5470, #0f8296)',
  },
  {
    id: 'carousel',
    name: 'Carousel',
    line: 'A 3D row that turns',
    icon: GalleryHorizontalEnd,
    light: ['#7a2391', '#ffffff'],
    dark: ['#eaa6f7', '#33083e'],
    ink: '#5b1f70',
    paint: 'linear-gradient(135deg, #1b2468, #8c2f94)',
  },
  {
    id: 'passport',
    name: 'Passport',
    line: 'Everyone on a card of their country',
    icon: IdCard,
    light: ['#0a6b43', '#ffffff'],
    dark: ['#7fdcae', '#05281a'],
    ink: '#17543c',
    paint: 'linear-gradient(135deg, #0a5a3c, #7b6a10)',
  },
  {
    id: 'bubbles',
    name: 'Bubbles',
    line: 'The more you share, the bigger',
    icon: CircleDot,
    light: ['#4a3cc8', '#ffffff'],
    dark: ['#b9b3ff', '#160f4d'],
    ink: '#3a3490',
    paint: 'linear-gradient(135deg, #2f55c8, #a3399f)',
  },
];
export const lookOf = (id: NetworkView) => LOOKS.find((l) => l.id === id) ?? LOOKS[0]!;

/** The look's colour in place of the theme's accent, for everything inside. */
export function useLookStyle(view: NetworkView): React.CSSProperties {
  const dark = useTheme().theme.mode === 'dark';
  return React.useMemo(() => {
    const look = lookOf(view);
    const ink = look.ink;
    const [c, on] = look[dark ? 'dark' : 'light'];
    const quiet = `color-mix(in srgb, ${ink} 40%, #5f6675)`;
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
      ...(dark
        ? {}
        : {
            '--sc-color-text': ink,
            '--sc-color-text-muted': quiet,
            '--sc-color-text-subtle': quiet,
          }),
    } as React.CSSProperties;
  }, [view, dark]);
}

/**
 * A person's photo as large and as square as its place asks for. Without one it is their initials
 * in their own colours (docs/profiles.md → Without a photo).
 */
export function Face({
  person,
  className,
  presence = true,
  box,
  mark,
}: {
  person: Pick<NetworkPerson, 'userId' | 'displayName' | 'avatarUrl'>;
  /** Size and corners. */
  className?: string;
  presence?: boolean;
  /** Not round: the small logo stands inside the corner. */
  box?: boolean;
  mark?: boolean;
}) {
  return (
    // The name always stands beside it.
    <span aria-hidden className="contents">
      <Avatar
        name={person.displayName}
        src={person.avatarUrl ? toApiUrl(person.avatarUrl) : null}
        who={person.userId}
        userId={presence ? person.userId : undefined}
        profile={false}
        size="lg"
        box={box}
        mark={mark}
        className={cn(
          'size-14 rounded-full [&>span:first-child]:size-full [&>span:first-child]:rounded-[inherit]',
          className,
        )}
      />
    </span>
  );
}

/** Where to go from here: back, and who is next with their face and name. */
export function NextPerson({
  next,
  place,
  onBack,
  onNext,
  className,
  testId,
}: {
  /** Null when nobody follows (any more). */
  next: Pick<NetworkPerson, 'userId' | 'displayName' | 'avatarUrl'> | null;
  /** "2 of 12". */
  place?: string;
  /** Null at the first one. */
  onBack: (() => void) | null;
  onNext: () => void;
  className?: string;
  testId: string;
}) {
  // White on any stage, light or dark; the arrow has the colours of who comes.
  const press =
    'bg-white text-[#1c2447] shadow-[0_10px_24px_-14px_#0b1030] transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 active:scale-[0.97] motion-reduce:hover:translate-y-0 motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#ffc94d] focus-visible:ring-offset-2 focus-visible:ring-offset-[#1c2447]';
  return (
    <div className={cn('flex w-full min-w-0 items-center gap-2.5', className)}>
      <button
        type="button"
        aria-label="Back"
        title="Back"
        disabled={!onBack}
        onClick={() => onBack?.()}
        className={cn(
          'grid size-14 shrink-0 place-items-center rounded-full disabled:pointer-events-none disabled:opacity-45',
          press,
        )}
      >
        <ChevronLeft className="size-6 stroke-[2.6] rtl:-scale-x-100" aria-hidden />
      </button>
      <button
        type="button"
        onClick={onNext}
        data-testid={testId}
        className={cn(
          'group flex h-16 min-w-0 flex-1 items-center gap-3 rounded-full p-1.5 text-start',
          press,
        )}
      >
        {next ? <Face person={next} presence={false} className="size-13" /> : null}
        <span className={cn('min-w-0 flex-1', !next && 'ps-4')}>
          <span className="block truncate text-meta text-[#4d5679]">
            {place ? `Next, ${place}` : 'Next'}
          </span>
          <span
            data-testid="next-name"
            className="block truncate font-display text-body font-bold leading-tight"
          >
            {next ? next.displayName : 'See what comes'}
          </span>
        </span>
        <span
          style={(next ? personStyle(next.userId, false) : undefined) as React.CSSProperties}
          className="grid size-13 shrink-0 place-items-center rounded-full bg-[#1c2447] bg-(image:--p-button) text-white transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:group-hover:translate-x-0 rtl:group-hover:-translate-x-0.5"
        >
          <ChevronRight className="size-6 stroke-[2.6] rtl:-scale-x-100" aria-hidden />
        </span>
      </button>
    </div>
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
      style={{ backgroundImage: look.paint }}
      className={cn(
        'shrink-0 rounded-full font-bold text-white',
        small ? 'size-11 p-0' : 'h-9',
        className,
      )}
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

const S = 'rounded-[4px] bg-white/35';
const F = 'rounded-[4px] bg-white';
const dot = 'absolute rounded-full bg-white -translate-x-1/2 -translate-y-1/2';
const ring =
  'absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-white/50';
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
                i === 2 ? 'bg-white' : 'bg-[#f0b6a4]',
                turn,
              )}
            />
          ))}
        </span>
      );
    case 'world':
      return (
        <span className="relative mx-auto block aspect-square h-full rounded-full bg-white/25">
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
          <i className="absolute inset-y-0 left-1/2 w-[3px] -translate-x-1/2 rounded-full bg-white" />
          {[0, 1, 2].map((i) => (
            <i key={i} className={cn(S, 'w-[42%]', i % 2 && 'ml-auto')} />
          ))}
        </span>
      );
    case 'quick':
      return <span className="grid size-full grid-cols-2 gap-1">{times(12, S, F)}</span>;
    case 'carousel':
      return (
        <span className="flex size-full items-center justify-center gap-1">
          {[42, 66, 96, 66, 42].map((h, i) => (
            <i
              key={i}
              className={cn(i === 2 ? F : S, i === 2 ? 'w-[30%]' : 'w-[13%]')}
              style={{ height: `${h}%` }}
            />
          ))}
        </span>
      );
    case 'passport':
      return (
        <span className="grid size-full grid-cols-2 gap-1.5">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={cn(S, 'relative overflow-hidden')}>
              <i className="absolute inset-x-0 top-0 h-[30%] bg-white" />
              <i className="absolute bottom-[14%] start-[10%] h-[42%] w-[28%] rounded-[2px] bg-white/80" />
            </span>
          ))}
        </span>
      );
    case 'bubbles':
      return (
        <span className="relative block size-full">
          {[
            [20, 34, 30],
            [50, 46, 42],
            [80, 30, 24],
            [30, 80, 20],
            [76, 76, 32],
          ].map(([x, y, d], i) => (
            <i
              key={x}
              className={cn(dot, i !== 1 && 'opacity-55')}
              style={{ left: `${x}%`, top: `${y}%`, height: `${d}px`, width: `${d}px` }}
            />
          ))}
        </span>
      );
  }
}

/** All looks with a drawing of each: a sheet from below on a phone. */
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
        className="net-type max-h-[90dvh] w-[min(860px,calc(100vw-2rem))] rounded-3xl max-sm:bottom-0 max-sm:left-0 max-sm:top-auto max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:p-4 max-sm:pb-6 max-sm:data-[state=open]:animate-[sc-fade-in_180ms_ease-out]"
        data-testid="look-chooser"
      >
        <div
          role="group"
          aria-label="Looks"
          className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3"
        >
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
                  style={{ backgroundImage: l.paint }}
                  className="block h-[74px] w-full shrink-0 overflow-hidden rounded-xl p-2.5 sm:h-[96px] sm:p-3"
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
                <span className="mt-0.5 hidden text-meta text-text-muted sm:block">{l.line}</span>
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
