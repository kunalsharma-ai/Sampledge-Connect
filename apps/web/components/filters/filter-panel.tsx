'use client';
import * as React from 'react';
import { createPortal } from 'react-dom';
import { BatteryLow, Eraser, Star, Undo2, Video, X } from 'lucide-react';
import {
  DEFAULT_CALL_APPEARANCE,
  FACE_FILTERS,
  FILTER_FAVOURITES_MAX,
  FILTER_SLOTS,
  isNeutralAppearance,
  usesFaceShaping,
  wearsFilters,
  type FaceFilter,
  type FilterSlot,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { AppearancePicker } from '@/components/workspace/call-appearance-picker';
import { BackgroundPicker } from '@/components/workspace/call-background-picker';
import { TrackVideo } from '@/components/workspace/calls';
import type { BackgroundController, EffectsStatus } from '@/lib/call-backgrounds';
import { blurSupported } from '@/lib/call-devices';
import {
  setFilterSaver,
  tapFilter,
  useFilters,
  usePreviewCamera,
  wearFilters,
} from '@/lib/camera-filters';

type Tab = 'favourites' | FilterSlot | 'looks' | 'sliders' | 'background';
const TABS: { id: Tab; name: string }[] = [
  { id: 'favourites', name: 'Favourites' },
  ...FILTER_SLOTS,
  { id: 'looks', name: 'Colours' },
  { id: 'sliders', name: 'Beauty' },
  { id: 'background', name: 'Background' },
];
/** Tabs whose filters follow the face; the others treat the whole picture. */
const FACE_TABS = new Set<Tab>(['favourites', ...FILTER_SLOTS.map((s) => s.id)]);

const STATUS_TEXT: Record<EffectsStatus['face'], string> = {
  off: '',
  loading: 'Getting your filters ready…',
  unavailable: 'Face filters can’t run on this device. Colours and backgrounds still work.',
  searching: 'Looking for your face. Turn towards the camera, with some light on you.',
  found: 'On your face now. Tap again to take one off.',
};

/** Takes everything off at once, and can put it back. */
function useRemoveAll(ctl: BackgroundController) {
  const { worn } = useFilters();
  const [before, setBefore] = React.useState<null | (() => void)>(null);
  const { appearance, effective, locked } = ctl;
  const background = !locked && effective.kind !== 'none';
  const look = !isNeutralAppearance(appearance);
  const any = wearsFilters(worn) || look || background;
  return {
    any,
    remove() {
      wearFilters({});
      if (look) ctl.setAppearance(DEFAULT_CALL_APPEARANCE);
      if (background) void ctl.choose({ kind: 'none' });
      setBefore(() => () => {
        wearFilters(worn);
        if (look) ctl.setAppearance(appearance);
        if (background) void ctl.choose(effective);
        setBefore(null);
      });
    },
    undo: any ? null : before,
  };
}

function FilterTile({
  filter,
  on,
  starred,
  disabled,
  onStar,
}: {
  filter: FaceFilter;
  on: boolean;
  starred: boolean;
  disabled: boolean;
  onStar: () => void;
}) {
  return (
    <div className="relative">
      <button
        type="button"
        aria-pressed={on}
        disabled={disabled}
        onClick={() => tapFilter(filter.id)}
        data-testid={`filter-${filter.id}`}
        className={cn(
          'flex w-full flex-col items-center gap-1 rounded-xl border p-1 pb-1.5 text-[11px] leading-tight transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-40',
          on
            ? 'border-accent bg-accent/25 text-white'
            : 'border-transparent bg-white/5 text-white/80 hover:bg-white/15',
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/filters/${filter.id}.webp`}
          alt=""
          loading="lazy"
          width={88}
          height={88}
          className="aspect-square w-full max-w-22 rounded-lg bg-[radial-gradient(circle_at_50%_30%,#4b5f86,#1b2540)]"
        />
        <span className="w-full truncate text-center">{filter.name}</span>
      </button>
      <button
        type="button"
        aria-label={
          starred ? `Take ${filter.name} out of favourites` : `Add ${filter.name} to favourites`
        }
        aria-pressed={starred}
        onClick={onStar}
        data-testid={`filter-star-${filter.id}`}
        className="absolute right-0 top-0 grid size-7 place-items-center rounded-full text-white/70 hover:text-white focus-visible:outline-2 focus-visible:outline-white"
      >
        <Star
          className={cn('size-3.5 drop-shadow', starred && 'fill-[#F5B83D] text-[#F5B83D]')}
          aria-hidden
        />
      </button>
    </div>
  );
}

/** My own camera, for me alone, while it is off for everyone else. */
function PrivatePreview({
  ctl,
  onStatus,
}: {
  ctl: BackgroundController;
  onStatus: (s: EffectsStatus) => void;
}) {
  const [on, setOn] = React.useState(false);
  const { track, blocked, status } = usePreviewCamera(on, ctl);
  React.useEffect(() => onStatus(status), [status, onStatus]);
  if (!on || blocked)
    return (
      <button
        type="button"
        onClick={() => setOn(true)}
        disabled={blocked}
        data-testid="filter-preview-start"
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/25 px-3 py-2 text-meta text-white/85 hover:bg-white/10"
      >
        <Video className="size-4 shrink-0" aria-hidden />
        {blocked
          ? 'Allow the camera for this site in your browser, then open filters again.'
          : 'Try them on: only you see it'}
      </button>
    );
  return (
    <div
      className="relative mx-auto aspect-video w-full overflow-hidden rounded-xl bg-black max-sm:max-w-56"
      data-testid="filter-preview"
    >
      {track ? <TrackVideo track={track} mirror /> : null}
      <span className="absolute bottom-1.5 left-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] text-white">
        Only you see this
      </span>
      <button
        type="button"
        aria-label="Stop the preview"
        onClick={() => setOn(false)}
        className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}

/**
 * Everything for my camera in one place: face filters, colours, beauty and backgrounds. The
 * screen around it decides where it goes (`FiltersDock` beside a call, `FiltersFloat` elsewhere).
 */
export function FilterPanel({
  ctl,
  camOn,
  status,
  error,
  preview = true,
  onClose,
}: {
  ctl: BackgroundController;
  /** My camera is on, so I see myself on the screen already. */
  camOn: boolean;
  status: EffectsStatus;
  error?: string | null;
  /** Offer the private preview while the camera is off. */
  preview?: boolean;
  onClose: () => void;
}) {
  const { worn, saver } = useFilters();
  const [tab, setTab] = React.useState<Tab>(() =>
    ctl.favourites.length ? 'favourites' : 'glasses',
  );
  const [supported, setSupported] = React.useState<boolean | null>(null);
  const [own, setOwn] = React.useState<string | null>(null);
  const [previewStatus, setPreviewStatus] = React.useState<EffectsStatus | null>(null);
  const all = useRemoveAll(ctl);
  React.useEffect(() => void blurSupported().then(setSupported), []);

  const now = camOn ? status : (previewStatus ?? status);
  const off = supported === false;
  const starred = new Set<string>(ctl.favourites);
  const star = (f: FaceFilter) =>
    ctl.setFavourites(
      starred.has(f.id)
        ? ctl.favourites.filter((id) => id !== f.id)
        : [f.id, ...ctl.favourites].slice(0, FILTER_FAVOURITES_MAX),
    );
  const list =
    tab === 'favourites'
      ? ctl.favourites.flatMap((id) => FACE_FILTERS.filter((f) => f.id === id))
      : FACE_FILTERS.filter((f) => f.slot === tab);
  const message = off
    ? 'This browser can’t run camera filters. Try a current Chrome, Edge, Safari or Firefox.'
    : (error ??
      own ??
      ctl.error ??
      (FACE_TABS.has(tab) && wearsFilters(worn) ? STATUS_TEXT[now.face] : ''));

  return (
    <div className="flex h-full min-h-0 flex-col text-left text-white" data-testid="filter-panel">
      <div className="flex items-center gap-1 px-3 pb-2 pt-3">
        <p className="flex-1 text-label">Filters</p>
        {all.undo ? (
          <button
            type="button"
            onClick={all.undo}
            data-testid="filters-undo"
            className="flex h-9 items-center gap-1.5 rounded-full bg-white/10 px-3 text-meta hover:bg-white/20"
          >
            <Undo2 className="size-3.5" aria-hidden /> Undo
          </button>
        ) : (
          <button
            type="button"
            disabled={!all.any}
            onClick={all.remove}
            data-testid="filters-remove-all"
            className="flex h-9 items-center gap-1.5 rounded-full bg-white/10 px-3 text-meta hover:bg-white/20 disabled:opacity-40"
          >
            <Eraser className="size-3.5" aria-hidden /> Remove all
          </button>
        )}
        <button
          type="button"
          aria-label="Close filters"
          onClick={onClose}
          className="grid size-9 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
      <div
        role="tablist"
        aria-label="Kinds of filters"
        className="relative flex shrink-0 gap-1 overflow-x-auto px-3 pb-2 [scrollbar-width:none]"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={(e) => {
              setTab(t.id);
              // Only this row: scrollIntoView would move the page around it too.
              const at = e.currentTarget;
              const row = at.parentElement!;
              row.scrollTo({
                left: at.offsetLeft - (row.clientWidth - at.offsetWidth) / 2,
                behavior: 'smooth',
              });
            }}
            data-testid={`filters-tab-${t.id}`}
            className={cn(
              'h-9 shrink-0 rounded-full px-3 text-meta font-medium transition-colors',
              tab === t.id
                ? 'bg-white text-[#0b1220]'
                : 'bg-white/10 text-white/80 hover:bg-white/20',
            )}
          >
            {t.name}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 pb-3">
        {!camOn && preview && !off ? (
          <PrivatePreview ctl={ctl} onStatus={setPreviewStatus} />
        ) : null}
        {message ? (
          <p
            role="status"
            className="text-meta text-white/75"
            data-testid="filters-status"
            data-status={now.face}
          >
            {message}
          </p>
        ) : null}
        {FACE_TABS.has(tab) ? (
          list.length ? (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-2">
              {list.map((f) => (
                <FilterTile
                  key={f.id}
                  filter={f}
                  on={worn[f.slot] === f.id}
                  starred={starred.has(f.id)}
                  disabled={off}
                  onStar={() => star(f)}
                />
              ))}
            </div>
          ) : (
            <p className="py-6 text-center text-meta text-white/70">
              Tap the star on a filter and it is here on all your devices.
            </p>
          )
        ) : tab === 'background' ? (
          <BackgroundPicker ctl={ctl} supported={supported} camOn={camOn} onError={setOwn} />
        ) : (
          <AppearancePicker
            part={tab === 'looks' ? 'looks' : 'sliders'}
            face={usesFaceShaping(ctl.appearance) ? now.face : 'off'}
            appearance={ctl.appearance}
            onChange={ctl.setAppearance}
            supported={supported}
            camOn={camOn}
          />
        )}
        {FACE_TABS.has(tab) ? (
          <label className="flex min-h-11 cursor-pointer items-center gap-2 border-t border-white/10 pt-2 text-meta text-white/75">
            <BatteryLow className="size-4 shrink-0" aria-hidden />
            <span className="flex-1">
              Save battery
              {!saver && now.level !== 'full' ? (
                <span className="block text-white/55" data-testid="filters-lighter">
                  Filters are lighter now, to keep your video smooth.
                </span>
              ) : null}
            </span>
            <input
              type="checkbox"
              checked={saver}
              onChange={(e) => setFilterSaver(e.target.checked)}
              className="size-5 accent-accent"
            />
          </label>
        ) : null}
      </div>
    </div>
  );
}

const SURFACE = 'border border-white/15 bg-[#0d1424]/95 shadow-2xl backdrop-blur';

/** Beside the video in a call (below it on a phone): the video makes room, nothing is covered. */
export function FiltersDock({
  className,
  ...props
}: React.ComponentProps<typeof FilterPanel> & { className?: string }) {
  return (
    <aside
      aria-label="Filters"
      className={cn(
        'h-[46%] w-full shrink-0 overflow-hidden rounded-xl sm:h-auto sm:w-80',
        SURFACE,
        className,
      )}
    >
      <FilterPanel {...props} />
    </aside>
  );
}

/** Over a screen that has no room of its own: a card at the side, a low sheet on a phone. */
export function FiltersFloat({
  className,
  ...props
}: React.ComponentProps<typeof FilterPanel> & { className?: string }) {
  const { onClose } = props;
  React.useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    // Before the screen underneath, which may close itself on Escape.
    document.addEventListener('keydown', key, true);
    return () => document.removeEventListener('keydown', key, true);
  }, [onClose]);
  return createPortal(
    <div
      role="dialog"
      aria-label="Filters"
      className={cn(
        'pointer-events-auto fixed inset-x-2 bottom-2 z-[95] h-[42dvh] overflow-hidden rounded-2xl sm:inset-x-auto sm:bottom-24 sm:right-4 sm:h-[min(560px,calc(100dvh-8rem))] sm:w-80',
        SURFACE,
        className,
      )}
    >
      <FilterPanel {...props} />
    </div>,
    document.body,
  );
}
