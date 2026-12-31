'use client';
import * as React from 'react';
import {
  Ban,
  Camera,
  Check,
  Glasses,
  Image as ImageIcon,
  PersonStanding,
  Scissors,
  Shirt,
  Shuffle,
  Smile,
  Sparkles,
  WandSparkles,
  type LucideIcon,
} from 'lucide-react';
import {
  AVATAR_ANIMATIONS,
  AVATAR_BG_COLORS,
  AVATAR_BACKGROUNDS,
  AVATAR_COLORS,
  AVATAR_EXPRESSIONS,
  AVATAR_FESTIVALS,
  AVATAR_FRAMES,
  AVATAR_NAMEPLATE_MAX,
  AVATAR_POSES,
  BEARDS_3D,
  BODY_SLIDERS,
  BROWS_3D,
  CLOTH_COLORS_3D,
  DEFAULT_AVATAR,
  EYE_COLORS_3D,
  FANTASY_SKIN_3D,
  GEAR_3D,
  HAIR_3D,
  HAIR_COLORS_3D,
  HEROES_3D,
  LASHES_3D,
  LIGHTS_3D,
  LIP_COLORS_3D,
  OUTFITS_3D,
  PEOPLE_3D,
  PRINTS_3D,
  PRINT_SLOTS,
  SHADOW_COLORS_3D,
  SKIN_TONES_3D,
  STAGES_3D,
  WARDROBE,
  WEAR_STYLES,
  gearItem,
  move3d,
  movesFor,
  putGear,
  putOn,
  putOnOutfit,
  randomAvatar3d,
  wearItem,
  withBody3d,
  worn,
  type Avatar3dSpec,
  type AvatarAnimation,
  type AvatarSpec,
  type GearSlot,
  type Person3d,
  type WearSlot,
  type WearStyle,
  type Worn,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { Button, Input, cn } from '@sampledge/ui';
import { AvatarImage } from '@/lib/avatar';
import { effect } from '@/lib/avatar3d/effects';
import type { Focus, LiveAvatar } from '@/lib/avatar3d/live';
import { assetUrl } from '@/lib/avatar3d/pack';
import {
  EffectFilters,
  NEW_PHOTO,
  PhotoBackground,
  PhotoButtons,
  PhotoCamera,
  PhotoEffects,
  shapeOf,
  type PhotoSet,
} from './photo-3d';
import { Stage3d } from './stage-3d';
import { Pill } from './studio-parts';

const ASSETS = '/avatar3d';
const thumb = (id: string) => assetUrl(`${ASSETS}/thumbs/${id}.webp`);

type Tab = { id: string; label: string; focus: Focus };
const GROUPS: { id: string; label: string; icon: LucideIcon; tabs: Tab[] }[] = [
  {
    id: 'person',
    label: 'Person',
    icon: PersonStanding,
    tabs: [
      { id: 'people', label: 'People', focus: 'body' },
      { id: 'heroes', label: 'Characters', focus: 'body' },
      { id: 'skin', label: 'Skin', focus: 'top' },
      { id: 'build', label: 'Body', focus: 'body' },
      { id: 'shape', label: 'Fine details', focus: 'body' },
    ],
  },
  {
    id: 'face',
    label: 'Face',
    icon: Smile,
    tabs: [
      { id: 'face', label: 'Shape', focus: 'face' },
      { id: 'eyes', label: 'Eyes', focus: 'face' },
      { id: 'nose', label: 'Nose', focus: 'face' },
      { id: 'mouth', label: 'Mouth', focus: 'face' },
      { id: 'ears', label: 'Ears', focus: 'face' },
      { id: 'makeup', label: 'Make-up', focus: 'face' },
    ],
  },
  {
    id: 'hair',
    label: 'Hair',
    icon: Scissors,
    tabs: [
      { id: 'hair', label: 'Hairstyle', focus: 'face' },
      { id: 'beard', label: 'Beard', focus: 'face' },
      { id: 'brows', label: 'Brows and lashes', focus: 'face' },
    ],
  },
  {
    id: 'clothes',
    label: 'Clothes',
    icon: Shirt,
    tabs: [
      { id: 'outfits', label: 'Outfits', focus: 'body' },
      { id: 'w:top', label: 'Tops', focus: 'top' },
      { id: 'w:bottom', label: 'Trousers and skirts', focus: 'body' },
      { id: 'w:dress', label: 'Dresses and sarees', focus: 'body' },
      { id: 'w:outer', label: 'Jackets', focus: 'top' },
      { id: 'w:shoes', label: 'Shoes', focus: 'feet' },
    ],
  },
  {
    id: 'extras',
    label: 'Extras',
    icon: Glasses,
    tabs: [
      { id: 'w:head', label: 'Hats and turbans', focus: 'face' },
      { id: 'w:eyes', label: 'Glasses', focus: 'face' },
      { id: 'w:ears', label: 'Earrings', focus: 'face' },
      { id: 'w:neck', label: 'Neck', focus: 'top' },
      { id: 'w:wrist', label: 'Wrist', focus: 'body' },
      { id: 'w:back', label: 'Back', focus: 'body' },
    ],
  },
  {
    id: 'powers',
    label: 'Powers',
    icon: WandSparkles,
    tabs: [
      { id: 'g:wings', label: 'Wings', focus: 'body' },
      { id: 'g:head', label: 'Halo, horns and ears', focus: 'top' },
      { id: 'g:hand', label: 'In the hand', focus: 'body' },
      { id: 'g:aura', label: 'Magic around you', focus: 'body' },
    ],
  },
  {
    id: 'moves',
    label: 'Moves',
    icon: Sparkles,
    tabs: [
      { id: 'moves', label: 'Moves', focus: 'body' },
      { id: 'expressions', label: 'Expressions', focus: 'face' },
    ],
  },
  {
    id: 'scene',
    label: 'Scene',
    icon: ImageIcon,
    tabs: [
      { id: 'places', label: 'Places', focus: 'body' },
      { id: 'picture', label: 'Profile picture', focus: 'top' },
      { id: 'festival', label: 'Festivals', focus: 'top' },
    ],
  },
  {
    id: 'photo',
    label: 'Photo',
    icon: Camera,
    tabs: [
      { id: 'camera', label: 'Camera and pose', focus: 'top' },
      { id: 'backdrop', label: 'Background', focus: 'top' },
      { id: 'effects', label: 'Effects', focus: 'top' },
    ],
  },
];
const TABS = GROUPS.flatMap((g) => g.tabs);

/** One-tap moves: a pose, a face and a motion that belong together. */
const MOVES: { name: string; emoji: string; pose: AvatarSpec['pose']; face: AvatarSpec['expression']; motion: AvatarAnimation }[] = [
  { name: 'Stand', emoji: '🧍', pose: 'portrait', face: 'happy', motion: 'idle' },
  { name: 'Wave', emoji: '👋', pose: 'wave', face: 'happy', motion: 'wave' },
  { name: 'Namaste', emoji: '🙏', pose: 'namaste', face: 'relaxed', motion: 'idle' },
  { name: 'Dance', emoji: '💃', pose: 'dance', face: 'laughing', motion: 'sway' },
  { name: 'Celebrate', emoji: '🎉', pose: 'celebrate', face: 'excited', motion: 'jump' },
  { name: 'Clap', emoji: '👏', pose: 'clap', face: 'happy', motion: 'bounce' },
  { name: 'Blow a kiss', emoji: '😘', pose: 'blow-kiss', face: 'kiss', motion: 'nod' },
  { name: 'Hug', emoji: '🤗', pose: 'hug', face: 'happy', motion: 'sway' },
  { name: 'Thumbs up', emoji: '👍', pose: 'thumbs', face: 'wink', motion: 'nod' },
  { name: 'Heart hands', emoji: '🫶', pose: 'heart', face: 'happy', motion: 'sway' },
  { name: 'Victory', emoji: '✌️', pose: 'peace', face: 'confident', motion: 'bounce' },
  { name: 'No way', emoji: '🙅', pose: 'stop', face: 'surprised', motion: 'shake' },
]; // prettier-ignore

/** The 3D person changed, with the drawn version kept beside it (devices without 3D). */
type Change = (b: Avatar3dSpec) => void;

/** Everything about the 3D avatar in one place: the live person beside shelves of choices. */
export function Editor3d({
  spec,
  onChange,
  tab,
  setTab,
  moving,
  onFail,
  actions,
  inWindow,
}: {
  spec: AvatarSpec;
  onChange: (s: AvatarSpec) => void;
  tab: string;
  setTab: (t: string) => void;
  moving: boolean;
  onFail: () => void;
  /** Save, undo and the like, under the stage. */
  actions: React.ReactNode;
  /** Inside a window: it has no page header above it, so there is more room. */
  inWindow?: boolean;
}) {
  const t = useT();
  const b = spec.body3d!;
  const [motion, setMotion] = React.useState<AvatarAnimation>('idle');
  const now = TABS.find((x) => x.id === tab) ?? TABS[0]!;
  const group = GROUPS.find((g) => g.tabs.includes(now))!;
  const set: Change = (next) => onChange(withBody3d(spec, next));
  const slot = tab.startsWith('w:') ? (tab.slice(2) as WearSlot) : null;
  const sliders = BODY_SLIDERS.find((g) => g.id === tab);
  const playing = group.id === 'moves' ? motion : 'idle';
  const gearSlot = tab.startsWith('g:') ? (tab.slice(2) as GearSlot) : null;
  // The chosen move goes on wherever the whole person is in view, and stops for a close look.
  const whole = now.focus === 'body' || ['moves', 'photo', 'scene'].includes(group.id);
  const move = whole ? movesFor(b).find((m) => m.id === b.move)?.id : null;
  const [live, setLive] = React.useState<LiveAvatar | null>(null);
  const [photo, setPhoto] = React.useState<PhotoSet>(NEW_PHOTO);
  const change = (p: Partial<PhotoSet>) => setPhoto((x) => ({ ...x, ...p }));
  const taking = group.id === 'photo';
  // The open tab is never hidden at the edge of its row on a phone.
  const tabs = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    for (const x of tabs.current?.querySelectorAll<HTMLElement>('[aria-selected=true]') ?? []) {
      const row = x.parentElement!;
      row.scrollTo({ left: x.offsetLeft - (row.clientWidth - x.offsetWidth) / 2 });
    }
  }, [tab]);
  React.useEffect(
    () => live?.setFraming(taking ? { aside: photo.aside, clear: photo.clear } : { aside: 0, clear: false }), // prettier-ignore
    [live, taking, photo.aside, photo.clear],
  );
  // The camera stays where it was put while going through the photo tabs.
  const focus = taking ? (photo.shape === 'tall' ? 'body' : 'top') : now.focus;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(380px,460px)] lg:items-start">
      <div className="sticky top-0 z-20 -mx-4 flex flex-col gap-3 bg-bg px-4 pb-2 sm:-mx-6 sm:px-6 lg:top-4 lg:mx-0 lg:bg-transparent lg:p-0">
        <Stage3d
          spec={spec}
          act={{ pose: spec.pose, expression: spec.expression, motion: playing, move }}
          focus={focus}
          moving={moving}
          paused={taking && !photo.playing}
          onLive={setLive}
          own={taking ? photo.own : null}
          blur={taking && photo.blur}
          clear={taking && photo.clear}
          effect={taking && effect(photo.effect).matrix ? `url(#fx-${photo.effect})` : undefined}
          frame={taking ? shapeOf(photo.shape) : undefined}
          onFail={onFail}
          className={cn(
            'h-[max(36svh,15rem)] w-full',
            inWindow
              ? 'lg:h-[calc(min(880px,100svh-2rem)-9.5rem)]'
              : 'lg:h-[calc(100svh-24rem)] lg:min-h-[440px]',
          )}
        />
        {actions}
      </div>
      <section className="flex min-w-0 flex-col gap-3 rounded-3xl border border-border bg-surface p-3 sm:p-4">
        {/* On phones the tabs stay under the avatar while the shelf scrolls. */}
        <div
          ref={tabs}
          className="sticky top-[calc(max(36svh,15rem)+3.25rem)] z-10 -mx-3 -mt-3 flex flex-col gap-2 rounded-t-3xl bg-surface px-3 pb-1 pt-3 sm:-mx-4 sm:-mt-4 sm:px-4 lg:static lg:m-0 lg:gap-3 lg:p-0"
        >
          <div
            className="scroll-fade-x -mx-1 flex gap-1 overflow-x-auto px-1 sm:mx-0 sm:grid sm:grid-cols-9 sm:px-0"
            role="tablist"
            aria-label={t('What to change')}
          >
            {GROUPS.map((g) => (
              <button
                key={g.id}
                type="button"
                role="tab"
                aria-selected={group.id === g.id}
                onClick={() => setTab(g.tabs[0]!.id)}
                className={cn(
                  'flex w-[3.6rem] shrink-0 flex-col items-center gap-1 rounded-2xl px-0 py-2 sm:w-auto sm:min-w-0 text-meta font-semibold transition-colors',
                  group.id === g.id
                    ? 'bg-accent text-accent-fg shadow-sm'
                    : 'text-text-muted hover:bg-surface-raised hover:text-text',
                )}
              >
                <g.icon className="size-5" aria-hidden />
                <span className="max-w-full truncate text-[10px] leading-tight sm:text-[11px]">
                  {t(g.label)}
                </span>
              </button>
            ))}
          </div>
          <div className="scroll-fade-x flex gap-1.5 overflow-x-auto pb-0.5" role="tablist">
            {group.tabs.map((x) => (
              <Pill key={x.id} role="tab" on={x.id === tab} onClick={() => setTab(x.id)}>
                {t(x.label)}
              </Pill>
            ))}
          </div>
        </div>
        <div
          className={cn(
            'flex flex-col gap-5 lg:overflow-y-auto lg:pe-1',
            inWindow
              ? 'lg:h-[calc(min(880px,100svh-2rem)-15rem)]'
              : 'lg:max-h-[calc(100svh-28rem)] lg:min-h-[380px]',
          )}
          role="tabpanel"
          data-testid={`avatar-tab-${tab}`}
        >
          {taking ? (
            <>
              <EffectFilters />
              <PhotoButtons photo={photo} live={live} />
            </>
          ) : null}
          {tab === 'camera' ? (
            <PhotoCamera photo={photo} set={change} live={live} spec={spec} onChange={onChange} />
          ) : null}
          {tab === 'backdrop' ? (
            <>
              <PhotoBackground photo={photo} set={change} />
              {photo.own || photo.clear ? null : (
                <Places spec={spec} onChange={onChange} set={set} />
              )}
            </>
          ) : null}
          {tab === 'effects' ? <PhotoEffects photo={photo} set={change} /> : null}
          {tab === 'people' ? <People b={b} set={set} /> : null}
          {tab === 'heroes' ? <Heroes spec={spec} onChange={onChange} /> : null}
          {gearSlot ? <GearShelf key={gearSlot} slot={gearSlot} b={b} set={set} /> : null}
          {tab === 'skin' ? <Skin b={b} set={set} /> : null}
          {tab === 'build' ? <Build b={b} set={set} /> : null}
          {tab === 'eyes' ? (
            <Colours
              label={t('Eye colour')}
              colours={EYE_COLORS_3D}
              value={b.face.eyes}
              onPick={(eyes) => set({ ...b, face: { ...b.face, eyes: eyes! } })}
            />
          ) : null}
          {sliders ? <Details group={sliders} b={b} set={set} /> : null}
          {tab === 'makeup' ? <MakeUp b={b} set={set} /> : null}
          {tab === 'hair' ? <Hair b={b} set={set} /> : null}
          {tab === 'beard' ? <Beard b={b} set={set} /> : null}
          {tab === 'brows' ? <Brows b={b} set={set} /> : null}
          {tab === 'outfits' ? <Outfits b={b} set={set} /> : null}
          {slot ? <Shelf key={slot} slot={slot} b={b} set={set} /> : null}
          {tab === 'moves' ? (
            <Moves spec={spec} onChange={onChange} motion={motion} setMotion={setMotion} />
          ) : null}
          {tab === 'expressions' ? (
            <Grid label={t('Expression')} cols="grid-cols-3 sm:grid-cols-4">
              {AVATAR_EXPRESSIONS.map((e) => (
                <Card
                  key={e.id}
                  name={t(e.name)}
                  on={spec.expression === e.id}
                  onClick={() => onChange({ ...spec, expression: e.id })}
                >
                  <AvatarImage
                    spec={spec}
                    pose="portrait"
                    expression={e.id}
                    alt=""
                    size={120}
                    className="aspect-square h-auto w-full scale-125"
                  />
                </Card>
              ))}
            </Grid>
          ) : null}
          {tab === 'places' ? <Places spec={spec} onChange={onChange} set={set} /> : null}
          {tab === 'picture' ? <Picture spec={spec} onChange={onChange} /> : null}
          {tab === 'festival' ? (
            <Grid label={t('Festival decorations')} cols="grid-cols-3">
              {AVATAR_FESTIVALS.map((f) => (
                <Card
                  key={f.id}
                  name={t(f.name)}
                  on={spec.festival === f.id}
                  onClick={() => onChange({ ...spec, festival: f.id })}
                >
                  <AvatarImage
                    spec={{ ...spec, festival: f.id }}
                    alt=""
                    size={120}
                    className="aspect-square h-auto w-full"
                  />
                </Card>
              ))}
            </Grid>
          ) : null}
        </div>
      </section>
    </div>
  );
}

// ------------------------------------------------------------------------------- small parts

function Grid({
  label,
  cols = 'grid-cols-3',
  children,
}: {
  label: string;
  cols?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn('grid gap-2', cols)} role="radiogroup" aria-label={label}>
      {children}
    </div>
  );
}

function Card({
  name,
  on,
  onClick,
  src,
  tall,
  children,
}: {
  name: string;
  on: boolean;
  onClick: () => void;
  /** A ready-made picture; otherwise `children` draw it. */
  src?: string;
  tall?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={cn(
        'group relative flex min-w-0 flex-col overflow-hidden rounded-2xl border text-center transition motion-reduce:transition-none',
        on
          ? 'border-accent ring-2 ring-accent/50'
          : 'border-border hover:-translate-y-0.5 hover:border-accent/60 hover:shadow-md motion-reduce:hover:translate-y-0',
      )}
    >
      <span
        className={cn(
          'flex w-full items-center justify-center overflow-hidden bg-gradient-to-b from-[#f3f5f8] to-[#d5dbe4]',
          tall ? 'aspect-[9/13]' : 'aspect-square',
        )}
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt=""
            loading="lazy"
            draggable={false}
            className="size-full object-contain"
          />
        ) : (
          children
        )}
      </span>
      <span
        className={cn(
          'line-clamp-2 flex min-h-8 w-full items-center justify-center bg-surface-raised px-1 py-1 text-[11px] font-semibold leading-tight',
          on ? 'text-accent' : 'text-text',
        )}
      >
        {name}
      </span>
      {on ? (
        <span className="absolute end-1.5 top-1.5 flex size-5 items-center justify-center rounded-full bg-accent text-accent-fg shadow">
          <Check className="size-3.5" aria-hidden />
        </span>
      ) : null}
    </button>
  );
}

function Colours({
  label,
  colours,
  value,
  onPick,
  none,
  line,
}: {
  label: string;
  /** One line that scrolls sideways, to leave room for the shelf below. */
  line?: boolean;
  colours: readonly string[];
  value: string | null;
  onPick: (c: string | null) => void;
  /** Label of a "no colour" choice. */
  none?: string;
}) {
  const t = useT();
  const custom = !!value && !colours.some((c) => c.toLowerCase() === value.toLowerCase());
  return (
    <div>
      <h3 className="mb-2 text-label font-semibold">{label}</h3>
      <div
        className={cn(
          'flex items-center gap-2',
          line ? 'scroll-fade-x -mx-1 overflow-x-auto px-1 py-1 *:shrink-0' : 'flex-wrap',
        )}
        role="radiogroup"
        aria-label={label}
      >
        {none ? (
          <Pill role="radio" on={value === null} onClick={() => onPick(null)}>
            {none}
          </Pill>
        ) : null}
        {colours.map((c) => {
          const on = value?.toLowerCase() === c.toLowerCase();
          return (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={c}
              onClick={() => onPick(c)}
              className={cn(
                'size-8 rounded-full border border-black/15 ring-offset-2 ring-offset-surface transition hover:scale-110 motion-reduce:transition-none',
                on && 'ring-2 ring-accent',
              )}
              style={{ background: c }}
            />
          );
        })}
        <label
          className={cn(
            'relative size-8 cursor-pointer overflow-hidden rounded-full ring-offset-2 ring-offset-surface',
            custom && 'ring-2 ring-accent',
          )}
          title={t('Any colour')}
          style={{ background: 'conic-gradient(red,yellow,lime,cyan,blue,magenta,red)' }}
        >
          <span className="sr-only">
            {label}: {t('Any colour')}
          </span>
          <input
            type="color"
            value={value ?? '#888888'}
            onChange={(e) => onPick(e.target.value)}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
        </label>
      </div>
    </div>
  );
}

function Slide({
  label,
  value,
  onChange,
  min = 0,
  max = 1,
  step = 0.01,
  ends,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  ends?: [string, string];
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="flex items-baseline justify-between text-small font-medium">
        {label}
        {step === 1 ? <span className="tabular-nums text-text-muted">{value}</span> : null}
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => {
          const v = Number(e.target.value);
          // Two-way sliders settle in the middle, so "as before" is easy to find again.
          onChange(min < 0 && Math.abs(v) < 0.05 ? 0 : v);
        }}
        className="h-6 w-full cursor-pointer accent-[var(--sc-accent)]"
      />
      {ends ? (
        <span className="flex justify-between text-meta text-text-muted">
          <span>{ends[0]}</span>
          <span>{ends[1]}</span>
        </span>
      ) : null}
    </label>
  );
}

// ------------------------------------------------------------------------------- the shelves

type Panel = { b: Avatar3dSpec; set: Change };

function People({ b, set }: Panel) {
  const t = useT();
  const same = (p: Avatar3dSpec) =>
    JSON.stringify([p.body, p.skin, p.face, p.hair]) ===
    JSON.stringify([b.body, b.skin, b.face, b.hair]);
  return (
    <>
      <p className="text-small text-text-muted">
        {t('Pick someone close to you, then change anything you like.')}
      </p>
      <Grid label={t('People')} cols="grid-cols-3 sm:grid-cols-4 lg:grid-cols-3">
        {PEOPLE_3D.map((p) => (
          <Card
            key={p.id}
            name={p.name}
            tall
            src={thumb(`person-${p.id}`)}
            on={same(p.spec)}
            onClick={() => set(p.spec)}
          />
        ))}
      </Grid>
    </>
  );
}

/** A character with its own look, move and place, on top of the drawn avatar you had. */
const asHero = (spec: AvatarSpec, p: Person3d): AvatarSpec => {
  const m = move3d(p.spec.move);
  const next = withBody3d(spec, p.spec);
  return m ? { ...next, pose: m.pose as AvatarSpec['pose'], expression: m.face as AvatarSpec['expression'] } : next; // prettier-ignore
};

function Heroes({ spec, onChange }: { spec: AvatarSpec; onChange: (s: AvatarSpec) => void }) {
  const t = useT();
  return (
    <>
      <p className="text-small text-text-muted">
        {t('Our own characters, ready to use. Change the face, clothes and powers as you like.')}
      </p>
      <Grid label={t('Characters')} cols="grid-cols-3 sm:grid-cols-4 lg:grid-cols-3">
        {HEROES_3D.map((p) => (
          <Card
            key={p.id}
            name={p.name}
            tall
            src={thumb(`person-${p.id}`)}
            on={JSON.stringify(p.spec) === JSON.stringify(spec.body3d)}
            onClick={() => onChange(asHero(spec, p))}
          />
        ))}
      </Grid>
    </>
  );
}

/** Wings, things for the hand and the like, with a colour for what is worn. */
function GearShelf({ slot, b, set }: Panel & { slot: GearSlot }) {
  const t = useT();
  const on = b.gear?.[slot] ?? null;
  const item = on ? gearItem(slot, on.id) : null;
  return (
    <>
      {on && item ? (
        <div className="flex flex-col gap-3 rounded-2xl bg-surface-raised p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-label font-semibold">{t(item.name)}</span>
            <Button variant="ghost" size="sm" onClick={() => set(putGear(b, slot, null))}>
              <Ban aria-hidden /> {t('Take off')}
            </Button>
          </div>
          <Colours
            line
            label={t('Colour')}
            colours={CLOTH_COLORS_3D}
            value={on.color ?? item.color}
            onPick={(color) => set(putGear(b, slot, { ...on, color }))}
          />
        </div>
      ) : null}
      <Grid label={t('Powers')}>
        {GEAR_3D[slot].map((g) => (
          <Card
            key={g.id}
            name={t(g.name)}
            src={thumb(`gear-${g.id}`)}
            on={on?.id === g.id}
            onClick={() =>
              set(putGear(b, slot, on?.id === g.id ? null : { id: g.id, color: null }))
            }
          />
        ))}
      </Grid>
    </>
  );
}

function Skin({ b, set }: Panel) {
  const t = useT();
  const skin = (p: Partial<Avatar3dSpec['skin']>) => set({ ...b, skin: { ...b.skin, ...p } });
  return (
    <>
      <Colours
        label={t('Skin tone')}
        colours={SKIN_TONES_3D}
        value={b.skin.tone}
        onPick={(tone) => skin({ tone: tone! })}
      />
      <Colours
        label={t('Fantasy skin')}
        colours={FANTASY_SKIN_3D}
        value={b.skin.tone}
        onPick={(tone) => skin({ tone: tone! })}
      />
      <Slide
        label={t('Freckles')}
        value={b.skin.freckles}
        onChange={(freckles) => skin({ freckles })}
      />
      <Slide
        label={t('Beard shadow')}
        value={b.skin.stubble}
        onChange={(stubble) => skin({ stubble })}
      />
    </>
  );
}

function Build({ b, set }: Panel) {
  const t = useT();
  const body = (p: Partial<Avatar3dSpec['body']>) => set({ ...b, body: { ...b.body, ...p } });
  const x = b.body;
  const presets: [string, Partial<Avatar3dSpec['body']>][] = [
    ['Slim', { weight: 0.28, muscle: 0.4 }],
    ['Average', { weight: 0.45, muscle: 0.5 }],
    ['Athletic', { weight: 0.45, muscle: 0.85 }],
    ['Curvy', { weight: 0.66, muscle: 0.45 }],
    ['Broad', { weight: 0.7, muscle: 0.8 }],
    ['Plus size', { weight: 0.88, muscle: 0.45 }],
  ];
  const mix = (i: 0 | 1 | 2, v: number) => {
    const h = [...x.heritage] as [number, number, number];
    h[i] = v;
    // Some of every mix is needed: an empty one would have no face at all.
    if (h[0] + h[1] + h[2] < 0.05) return;
    body({ heritage: h });
  };
  return (
    <>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('Build')}>
        {presets.map(([name, p]) => (
          <Pill
            key={name}
            role="radio"
            on={x.weight === p.weight && x.muscle === p.muscle}
            onClick={() => body(p)}
          >
            {t(name)}
          </Pill>
        ))}
      </div>
      <Slide
        label={t('Figure')}
        value={x.frame}
        onChange={(frame) => body({ frame })}
        ends={[t('Masculine'), t('Feminine')]}
      />
      <Slide
        label={t('Height')}
        value={x.height}
        onChange={(height) => body({ height })}
        ends={[t('Short'), t('Tall')]}
      />
      <Slide
        label={t('Weight')}
        value={x.weight}
        onChange={(weight) => body({ weight })}
        ends={[t('Light'), t('Heavy')]}
      />
      <Slide label={t('Muscle')} value={x.muscle} onChange={(muscle) => body({ muscle })} />
      <Slide label={t('Chest')} value={x.chest} onChange={(chest) => body({ chest })} />
      <Slide
        label={t('Age')}
        value={x.age}
        min={18}
        max={80}
        step={1}
        onChange={(age) => body({ age })}
      />
      <div className="flex flex-col gap-3 rounded-2xl bg-surface-raised p-3">
        <h3 className="text-label font-semibold">{t('Face blend')}</h3>
        <p className="text-meta text-text-muted">
          {t('Three face types mixed together. Move them until the face feels like you.')}
        </p>
        <Slide label={t('Face A')} value={x.heritage[0]} onChange={(v) => mix(0, v)} />
        <Slide label={t('Face B')} value={x.heritage[1]} onChange={(v) => mix(1, v)} />
        <Slide label={t('Face C')} value={x.heritage[2]} onChange={(v) => mix(2, v)} />
      </div>
    </>
  );
}

function Details({ group, b, set }: Panel & { group: (typeof BODY_SLIDERS)[number] }) {
  const t = useT();
  const d = b.body.details;
  const put = (details: Record<string, number>) => set({ ...b, body: { ...b.body, details } });
  const ids = group.sliders.map(([id]) => id as string);
  const touched = ids.some((id) => d[id]);
  return (
    <>
      {group.sliders.map(([id, name]) => (
        <Slide
          key={id}
          label={t(name)}
          min={-1}
          value={d[id] ?? 0}
          onChange={(v) => put({ ...d, [id]: v })}
        />
      ))}
      <Button
        variant="ghost"
        size="sm"
        className="self-start"
        disabled={!touched}
        onClick={() => put(Object.fromEntries(Object.entries(d).filter(([k]) => !ids.includes(k))))}
      >
        {t('Back to the middle')}
      </Button>
    </>
  );
}

function MakeUp({ b, set }: Panel) {
  const t = useT();
  const skin = (p: Partial<Avatar3dSpec['skin']>) => set({ ...b, skin: { ...b.skin, ...p } });
  return (
    <>
      <Colours
        label={t('Lipstick')}
        colours={LIP_COLORS_3D}
        value={b.skin.lips}
        none={t('None')}
        onPick={(lips) => skin({ lips })}
      />
      <Colours
        label={t('Eye shadow')}
        colours={SHADOW_COLORS_3D}
        value={b.skin.shadow}
        none={t('None')}
        onPick={(shadow) => skin({ shadow })}
      />
      <Slide label={t('Eyeliner')} value={b.skin.liner} onChange={(liner) => skin({ liner })} />
      <Slide label={t('Blush')} value={b.skin.blush} onChange={(blush) => skin({ blush })} />
      <Colours
        label={t('Bindi')}
        colours={['#A0244A', '#C4161C', '#15171C', '#C9A227', '#1F6E5C', '#2E6BE6']}
        value={b.skin.bindi}
        none={t('None')}
        onPick={(bindi) => skin({ bindi })}
      />
    </>
  );
}

function Hair({ b, set }: Panel) {
  const t = useT();
  const hair = (p: Partial<Avatar3dSpec['hair']>) => set({ ...b, hair: { ...b.hair, ...p } });
  const covered = b.outfit.head && /hijab|turban/.test(b.outfit.head.id);
  return (
    <>
      {covered ? (
        <p className="rounded-xl bg-surface-raised p-3 text-small text-text-muted">
          {t('The {name} covers the hair. Take it off under Extras to see your hairstyle.', {
            name: t(wearItem(b.outfit.head!.id)!.name).toLowerCase(),
          })}
        </p>
      ) : null}
      <Colours
        label={t('Hair colour')}
        colours={HAIR_COLORS_3D}
        value={b.hair.color}
        onPick={(color) => hair({ color: color! })}
      />
      <Colours
        label={t('Colour at the tips')}
        colours={HAIR_COLORS_3D}
        value={b.hair.tips}
        none={t('None')}
        onPick={(tips) => hair({ tips })}
      />
      <Grid label={t('Hairstyle')}>
        {HAIR_3D.map((h) => (
          <Card
            key={h.id}
            name={t(h.name)}
            src={thumb(`hair-${h.id}`)}
            on={b.hair.id === h.id}
            onClick={() => hair({ id: h.id })}
          />
        ))}
      </Grid>
    </>
  );
}

function Beard({ b, set }: Panel) {
  const t = useT();
  const face = (p: Partial<Avatar3dSpec['face']>) => set({ ...b, face: { ...b.face, ...p } });
  return (
    <>
      <Grid label={t('Beard')}>
        {BEARDS_3D.map((h) => (
          <Card
            key={h.id}
            name={t(h.name)}
            src={thumb(`beard-${h.id}`)}
            on={b.face.beard === h.id}
            onClick={() => face({ beard: h.id })}
          />
        ))}
      </Grid>
      <Slide
        label={t('Beard shadow')}
        value={b.skin.stubble}
        onChange={(stubble) => set({ ...b, skin: { ...b.skin, stubble } })}
      />
      <Colours
        label={t('Beard colour')}
        colours={HAIR_COLORS_3D}
        value={b.face.beardColor}
        none={t('Like the hair')}
        onPick={(beardColor) => face({ beardColor })}
      />
    </>
  );
}

function Brows({ b, set }: Panel) {
  const t = useT();
  const face = (p: Partial<Avatar3dSpec['face']>) => set({ ...b, face: { ...b.face, ...p } });
  const row = (
    label: string,
    list: readonly string[],
    value: string,
    pick: (v: string) => void,
  ) => (
    <div>
      <h3 className="mb-2 text-label font-semibold">{label}</h3>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
        {list.map((v) => (
          <Pill key={v} role="radio" on={value === v} onClick={() => pick(v)}>
            {v}
          </Pill>
        ))}
      </div>
    </div>
  );
  return (
    <>
      {row(t('Eyebrows'), BROWS_3D, b.face.brows, (brows) => face({ brows }))}
      <Colours
        label={t('Eyebrow colour')}
        colours={HAIR_COLORS_3D}
        value={b.face.browColor}
        none={t('Like the hair')}
        onPick={(browColor) => face({ browColor })}
      />
      {row(t('Eyelashes'), LASHES_3D, b.face.lashes, (lashes) => face({ lashes }))}
    </>
  );
}

function StyleFilter({
  styles,
  value,
  onPick,
}: {
  styles: readonly WearStyle[];
  value: WearStyle | null;
  onPick: (s: WearStyle | null) => void;
}) {
  const t = useT();
  if (styles.length < 2) return null;
  return (
    <div className="scroll-fade-x flex shrink-0 gap-1.5 overflow-x-auto pb-0.5">
      <Pill on={!value} onClick={() => onPick(null)}>
        {t('All')}
      </Pill>
      {WEAR_STYLES.filter((s) => styles.includes(s.id)).map((s) => (
        <Pill key={s.id} on={value === s.id} onClick={() => onPick(s.id)}>
          {t(s.name)}
        </Pill>
      ))}
    </div>
  );
}

function Outfits({ b, set }: Panel) {
  const t = useT();
  const [style, setStyle] = React.useState<WearStyle | null>(null);
  const on = (o: (typeof OUTFITS_3D)[number]) =>
    JSON.stringify(putOnOutfit(b, o.outfit).outfit) === JSON.stringify(b.outfit);
  return (
    <>
      <StyleFilter styles={WEAR_STYLES.map((s) => s.id)} value={style} onPick={setStyle} />
      <Grid label={t('Outfits')} cols="grid-cols-3 sm:grid-cols-4 lg:grid-cols-3">
        {OUTFITS_3D.filter((o) => !style || o.style === style).map((o) => (
          <Card
            key={o.id}
            name={t(o.name)}
            tall
            src={thumb(`outfit-${o.id}`)}
            on={on(o)}
            onClick={() => set(putOnOutfit(b, o.outfit))}
          />
        ))}
      </Grid>
    </>
  );
}

const MUST_WEAR: readonly WearSlot[] = ['top', 'bottom', 'dress'];

/** One shelf of the wardrobe, with the colours and prints of what is worn from it. */
function Shelf({ slot, b, set }: Panel & { slot: WearSlot }) {
  const t = useT();
  const [style, setStyle] = React.useState<WearStyle | null>(null);
  const on = b.outfit[slot];
  const item = on ? wearItem(on.id) : null;
  const change = (p: Partial<Worn>) => on && set(putOn(b, slot, { ...on, ...p }));
  const all = WARDROBE[slot];
  const styles = [...new Set(all.flatMap((w) => w.styles))];
  const list = all.filter((w) => !style || w.styles.includes(style));
  const printable = PRINT_SLOTS.includes(slot) && !!item?.color;
  return (
    <>
      <StyleFilter styles={styles} value={style} onPick={setStyle} />
      {on && item ? (
        <div className="flex flex-col gap-3 rounded-2xl bg-surface-raised p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-label font-semibold">{t(item.name)}</span>
            {MUST_WEAR.includes(slot) ? null : (
              <Button variant="ghost" size="sm" onClick={() => set(putOn(b, slot, null))}>
                <Ban aria-hidden /> {t('Take off')}
              </Button>
            )}
          </div>
          <Colours
            line
            label={t('Colour')}
            colours={CLOTH_COLORS_3D}
            value={on.color}
            none={item.color ? undefined : t('As made')}
            onPick={(color) => change({ color })}
          />
          {item.color2 || on.print ? (
            <Colours
              line
              label={on.print ? t('Print colour') : t('Second colour')}
              colours={CLOTH_COLORS_3D}
              value={on.color2}
              onPick={(color2) => change({ color2 })}
            />
          ) : null}
          {printable ? (
            <div>
              <h3 className="mb-2 text-label font-semibold">{t('Print')}</h3>
              <div
                className="scroll-fade-x -mx-1 flex items-center gap-2 overflow-x-auto px-1 py-1 *:shrink-0"
                role="radiogroup"
                aria-label={t('Print')}
              >
                <Pill role="radio" on={!on.print} onClick={() => change({ print: null })}>
                  {t('Plain')}
                </Pill>
                {PRINTS_3D.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={on.print === p.id}
                    aria-label={t(p.name)}
                    title={t(p.name)}
                    onClick={() => change({ print: p.id, color2: on.color2 ?? '#FFFFFF' })}
                    className={cn(
                      'size-9 overflow-hidden rounded-lg border border-black/15 ring-offset-2 ring-offset-surface-raised',
                      on.print === p.id && 'ring-2 ring-accent',
                    )}
                    style={{
                      background: `url(${assetUrl(`${ASSETS}/t/print-${p.id}.webp`)}) center/64px`,
                    }}
                  />
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
      <Grid label={t('Wardrobe')}>
        {list.map((w) => (
          <Card
            key={w.id}
            name={t(w.name)}
            src={thumb(w.id)}
            tall={slot === 'dress'}
            on={on?.id === w.id}
            onClick={() =>
              set(putOn(b, slot, on?.id === w.id && !MUST_WEAR.includes(slot) ? null : worn(w.id)))
            }
          />
        ))}
      </Grid>
    </>
  );
}

function MoveCard({
  emoji,
  name,
  on,
  onClick,
}: {
  emoji: string;
  name: string;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        'flex flex-col items-center gap-1 rounded-2xl border bg-surface-raised px-2 py-3 text-small font-semibold transition motion-reduce:transition-none',
        on
          ? 'border-accent text-accent ring-2 ring-accent/40'
          : 'border-border hover:border-accent/60',
      )}
    >
      <span className="text-2xl" aria-hidden>
        {emoji}
      </span>
      {name}
    </button>
  );
}

function Moves({
  spec,
  onChange,
  motion,
  setMotion,
}: {
  spec: AvatarSpec;
  onChange: (s: AvatarSpec) => void;
  motion: AvatarAnimation;
  setMotion: (m: AvatarAnimation) => void;
}) {
  const t = useT();
  const b = spec.body3d!;
  /** The avatar standing in a plain pose again, without a whole-body move. */
  const { move: _, ...still } = b;
  const posed = (p: Partial<AvatarSpec>) => onChange({ ...withBody3d(spec, still), ...p });
  return (
    <>
      {[...new Set(movesFor(b).map((m) => m.group))].map((g) => (
        <div key={g}>
          <h3 className="mb-2 text-label font-semibold">{t(g)}</h3>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-3">
            {g === 'Everyday'
              ? MOVES.map((m) => (
                  <MoveCard
                    key={m.name}
                    emoji={m.emoji}
                    name={t(m.name)}
                    on={!b.move && spec.pose === m.pose && motion === m.motion}
                    onClick={() => {
                      posed({ pose: m.pose, expression: m.face });
                      setMotion(m.motion);
                    }}
                  />
                ))
              : null}
            {movesFor(b)
              .filter((m) => m.group === g)
              .map((m) => (
                <MoveCard
                  key={m.id}
                  emoji={m.emoji}
                  name={t(m.name)}
                  on={b.move === m.id}
                  onClick={() =>
                    onChange({
                      ...withBody3d(spec, { ...b, move: m.id }),
                      pose: m.pose as AvatarSpec['pose'],
                      expression: m.face as AvatarSpec['expression'],
                    })
                  }
                />
              ))}
          </div>
        </div>
      ))}
      <div>
        <h3 className="mb-2 text-label font-semibold">{t('All poses')}</h3>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('Pose')}>
          {AVATAR_POSES.map((p) => (
            <Pill
              key={p.id}
              role="radio"
              on={!b.move && spec.pose === p.id}
              onClick={() => posed({ pose: p.id })}
            >
              {t(p.name)}
            </Pill>
          ))}
        </div>
      </div>
      <div>
        <h3 className="mb-2 text-label font-semibold">{t('Motion')}</h3>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('Motion')}>
          {AVATAR_ANIMATIONS.map((a) => (
            <Pill
              key={a.id}
              role="radio"
              on={!b.move && motion === a.id}
              onClick={() => {
                if (b.move) posed({});
                setMotion(a.id);
              }}
            >
              {t(a.name)}
            </Pill>
          ))}
        </div>
        <p className="mt-2 text-meta text-text-muted">
          {t('Use the share button on the picture to record this as a 5 second clip.')}
        </p>
      </div>
    </>
  );
}

function Places({
  spec,
  onChange,
  set,
}: {
  spec: AvatarSpec;
  onChange: (s: AvatarSpec) => void;
  set: Change;
}) {
  const t = useT();
  const b = spec.body3d!;
  return (
    <>
      <Grid label={t('Places')}>
        {STAGES_3D.map((p) => (
          <Card
            key={p.id}
            name={t(p.name)}
            src={p.id === 'studio' ? undefined : thumb(`place-${p.id}`)}
            on={b.stage === p.id}
            onClick={() => set({ ...b, stage: p.id })}
          >
            <span
              className="size-full"
              style={{ background: `linear-gradient(${spec.bg2}, ${spec.bg1})` }}
            />
          </Card>
        ))}
      </Grid>
      {b.stage === 'studio' ? <StudioColours spec={spec} onChange={onChange} /> : null}
      <div>
        <h3 className="mb-2 text-label font-semibold">{t('Light')}</h3>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('Light')}>
          {LIGHTS_3D.map((l) => (
            <Pill
              key={l.id}
              role="radio"
              on={b.light === l.id}
              onClick={() => set({ ...b, light: l.id })}
            >
              {t(l.name)}
            </Pill>
          ))}
        </div>
      </div>
    </>
  );
}

function StudioColours({
  spec,
  onChange,
}: {
  spec: AvatarSpec;
  onChange: (s: AvatarSpec) => void;
}) {
  const t = useT();
  return (
    <div>
      <h3 className="mb-2 text-label font-semibold">{t('Studio colours')}</h3>
      <div className="flex flex-wrap gap-2">
        {AVATAR_BG_COLORS.map(([x, y]) => (
          <button
            key={x + y}
            type="button"
            aria-label={`${x} ${y}`}
            aria-pressed={spec.bg1 === x && spec.bg2 === y}
            onClick={() => onChange({ ...spec, bg1: x, bg2: y })}
            className={cn(
              'size-9 rounded-full ring-offset-2 ring-offset-surface',
              spec.bg1 === x && spec.bg2 === y && 'ring-2 ring-accent',
            )}
            style={{ background: `linear-gradient(135deg,${x},${y})` }}
          />
        ))}
      </div>
    </div>
  );
}

/** How the avatar looks as a picture: profile photo, lists, chats. */
function Picture({ spec, onChange }: { spec: AvatarSpec; onChange: (s: AvatarSpec) => void }) {
  const t = useT();
  const set = (p: Partial<AvatarSpec>) => onChange({ ...spec, ...p });
  return (
    <>
      <div className="flex items-center gap-4 rounded-2xl bg-surface-raised p-3">
        <AvatarImage
          spec={spec}
          size={112}
          alt={t('Your profile picture')}
          className="rounded-full"
        />
        <p className="text-small text-text-muted">
          {t(
            'This is how you look in chats, lists and on your profile. It uses your place, pose and expression.',
          )}
        </p>
      </div>
      {spec.body3d!.stage === 'studio' ? (
        <>
          <Grid label={t('Background')} cols="grid-cols-4">
            {AVATAR_BACKGROUNDS.map((x) => (
              <Card
                key={x.id}
                name={t(x.name)}
                on={spec.background === x.id}
                onClick={() => set({ background: x.id })}
              >
                <AvatarImage
                  spec={{ ...spec, background: x.id }}
                  size={90}
                  alt=""
                  className="aspect-square h-auto w-full"
                />
              </Card>
            ))}
          </Grid>
          <StudioColours spec={spec} onChange={onChange} />
        </>
      ) : null}
      <div>
        <h3 className="mb-2 text-label font-semibold">{t('Frame')}</h3>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('Frame')}>
          {AVATAR_FRAMES.map((f) => (
            <Pill
              key={f.id}
              role="radio"
              on={spec.frame === f.id}
              onClick={() => set({ frame: f.id })}
            >
              {t(f.name)}
            </Pill>
          ))}
        </div>
      </div>
      {spec.frame !== 'none' ? (
        <Colours
          label={t('Frame colour')}
          colours={AVATAR_COLORS}
          value={spec.frameColor}
          onPick={(c) => set({ frameColor: c! })}
        />
      ) : null}
      <label className="flex flex-col gap-1.5">
        <span className="text-label font-semibold">{t('Nameplate')}</span>
        <Input
          value={spec.nameplate ?? ''}
          maxLength={AVATAR_NAMEPLATE_MAX}
          placeholder={t('A name or a few words')}
          onChange={(e) => set({ nameplate: e.target.value || null })}
        />
      </label>
    </>
  );
}

/** First visit: pick a person to start from. */
export function Create3d({ onPick }: { onPick: (s: AvatarSpec) => void }) {
  const t = useT();
  return (
    <section className="rounded-3xl border border-border bg-surface p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-title font-bold">{t('Who are you today?')}</h2>
          <p className="mt-1 text-small text-text-muted">
            {t(
              'Pick a starting point. Face, body, hair and every piece of clothing can be changed next.',
            )}
          </p>
        </div>
        <Button
          variant="secondary"
          onClick={() => onPick(withBody3d(DEFAULT_AVATAR, randomAvatar3d()))}
        >
          <Shuffle aria-hidden /> {t('Surprise me')}
        </Button>
      </div>
      <div
        className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8"
        role="radiogroup"
        aria-label={t('People')}
      >
        {PEOPLE_3D.map((p) => (
          <Card
            key={p.id}
            name={p.name}
            tall
            src={thumb(`person-${p.id}`)}
            on={false}
            onClick={() => onPick(withBody3d(DEFAULT_AVATAR, p.spec))}
          />
        ))}
      </div>
      <h3 className="mt-6 font-display text-h3 font-extrabold">{t('Or become a character')}</h3>
      <div
        className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6"
        role="radiogroup"
        aria-label={t('Characters')}
      >
        {HEROES_3D.map((p) => (
          <Card
            key={p.id}
            name={p.name}
            tall
            src={thumb(`person-${p.id}`)}
            on={false}
            onClick={() => onPick(asHero(DEFAULT_AVATAR, p))}
          />
        ))}
      </div>
    </section>
  );
}
