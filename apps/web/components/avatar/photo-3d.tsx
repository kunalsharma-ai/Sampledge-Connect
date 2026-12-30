'use client';
import * as React from 'react';
import {
  Download,
  Image as ImageIcon,
  ImagePlus,
  Pause,
  Play,
  Trash2,
  UserRound,
} from 'lucide-react';
import { move3d, movesFor, withBody3d, type AvatarSpec } from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { Button, cn, useToast } from '@sampledge/ui';
import { downloadFile } from '@/lib/avatar';
import { EFFECTS, effect, paint } from '@/lib/avatar3d/effects';
import type { Focus, LiveAvatar } from '@/lib/avatar3d/live';
import { coverBlob } from '@/lib/look/render';
import { useProfileViewer } from '../profile/profile-viewer';
import { Pill } from './studio-parts';

/** The photo studio of the 3D avatar (docs/avatar-studio.md → Photos). */
export type Shape = 'photo' | 'cover' | 'tall';
const SHAPES: Record<Shape, { name: string; size: [number, number]; focus: Focus }> = {
  photo: { name: 'Profile photo', size: [1080, 1080], focus: 'top' },
  cover: { name: 'Cover', size: [1500, 500], focus: 'top' },
  tall: { name: 'Full picture', size: [1080, 1440], focus: 'body' },
};
export interface PhotoSet {
  shape: Shape;
  effect: string;
  blur: boolean;
  clear: boolean;
  aside: number;
  own: HTMLImageElement | null;
  playing: boolean;
}
export const NEW_PHOTO: PhotoSet = {
  shape: 'photo',
  effect: 'none',
  blur: false,
  clear: false,
  aside: 0,
  own: null,
  playing: false,
};
export const shapeOf = (s: Shape) => ({ aspect: SHAPES[s].size[0] / SHAPES[s].size[1], round: s === 'photo' }); // prettier-ignore

const ANGLES: [string, number, number][] = [
  ['Front', 0, 0],
  ['Turned left', -35, 0],
  ['Turned right', 35, 0],
  ['Side', 80, 0],
  ['Back', 180, 0],
  ['From above', 0, 28],
  ['From below', 0, -12],
  ['Heroic', 28, -10],
];
const SIZES: [string, Focus][] = [
  ['Face', 'face'],
  ['Half', 'top'],
  ['Whole body', 'body'],
];

type Set = (p: Partial<PhotoSet>) => void;
interface Props {
  photo: PhotoSet;
  set: Set;
  live: LiveAvatar | null;
}

function Choice({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-2 text-label font-semibold">{label}</h3>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
        {children}
      </div>
    </div>
  );
}

/** Shape, camera and pose. */
export function PhotoCamera({
  photo,
  set,
  live,
  spec,
  onChange,
}: Props & { spec: AvatarSpec; onChange: (s: AvatarSpec) => void }) {
  const t = useT();
  const b = spec.body3d!;
  const pose = (id: string | null) => {
    const { move: _, ...rest } = b;
    const m = move3d(id);
    const next = withBody3d(spec, m ? { ...rest, move: m.id } : rest);
    onChange(m ? { ...next, expression: m.face as AvatarSpec['expression'] } : next);
  };
  return (
    <>
      <Choice label={t('What is it for?')}>
        {(Object.keys(SHAPES) as Shape[]).map((s) => (
          <Pill
            key={s}
            on={photo.shape === s}
            onClick={() => {
              set({ shape: s, aside: s === 'cover' ? 0.24 : 0 });
              live?.focus(SHAPES[s].focus);
            }}
          >
            {t(SHAPES[s].name)}
          </Pill>
        ))}
      </Choice>
      <Choice label={t('How much of you')}>
        {SIZES.map(([name, f]) => (
          <Pill key={f} onClick={() => live?.focus(f)}>
            {t(name)}
          </Pill>
        ))}
      </Choice>
      <Choice label={t('Camera')}>
        {ANGLES.map(([name, yaw, tilt]) => (
          <Pill key={name} onClick={() => live?.angle({ yaw, tilt })}>
            {t(name)}
          </Pill>
        ))}
      </Choice>
      <Choice label={t('Where you stand')}>
        {(
          [
            ['Left', -0.24],
            ['Middle', 0],
            ['Right', 0.24],
          ] as const
        ).map(([name, aside]) => (
          <Pill key={name} on={photo.aside === aside} onClick={() => set({ aside })}>
            {t(name)}
          </Pill>
        ))}
      </Choice>
      <p className="text-meta text-text-muted">
        {t('You can also turn and zoom the avatar with your finger or mouse.')}
      </p>
      <Choice label={t('Pose')}>
        <Pill on={!b.move} onClick={() => pose(null)}>
          {t('My pose')}
        </Pill>
        {movesFor(b).map((m) => (
          <Pill key={m.id} on={b.move === m.id} onClick={() => pose(m.id)}>
            <span aria-hidden>{m.emoji}</span> {t(m.name)}
          </Pill>
        ))}
      </Choice>
      <Button
        variant="secondary"
        size="sm"
        className="self-start"
        aria-pressed={photo.playing}
        onClick={() => set({ playing: !photo.playing })}
      >
        {photo.playing ? <Pause aria-hidden /> : <Play aria-hidden />}
        {photo.playing ? t('Hold still') : t('Move, and catch the best moment')}
      </Button>
    </>
  );
}

const MAX_PICTURE = 10 * 1024 * 1024;

/** An own picture behind the avatar, no background at all, or a soft one. */
export function PhotoBackground({ photo, set }: Omit<Props, 'live'>) {
  const t = useT();
  const { toast } = useToast();
  const file = React.useRef<HTMLInputElement>(null);
  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!/^image\/(png|jpeg|webp)$/.test(f.type) || f.size > MAX_PICTURE)
      return toast({ title: t('Choose a JPG, PNG or WebP picture up to 10 MB'), tone: 'danger' });
    const url = URL.createObjectURL(f);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      set({ own: img, clear: false });
    } catch {
      URL.revokeObjectURL(url);
      toast({ title: t('That picture could not be opened'), tone: 'danger' });
    }
  };
  return (
    <>
      <Choice label={t('Background')}>
        <Pill on={!photo.clear} onClick={() => set({ clear: false })}>
          {t('With background')}
        </Pill>
        <Pill on={photo.clear} onClick={() => set({ clear: true })}>
          {t('No background')}
        </Pill>
        <Pill
          on={photo.blur}
          disabled={photo.clear}
          onClick={() => set({ blur: !photo.blur })}
          className="disabled:opacity-50"
        >
          {t('Blur it')}
        </Pill>
      </Choice>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => file.current?.click()}>
          <ImagePlus aria-hidden /> {t('Use my own picture')}
        </Button>
        {photo.own ? (
          <Button variant="ghost" size="sm" onClick={() => set({ own: null })}>
            <Trash2 aria-hidden /> {t('Remove my picture')}
          </Button>
        ) : null}
        <input
          ref={file}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          aria-label={t('Background picture')}
          onChange={(e) => void pick(e)}
        />
        <p className="basis-full text-meta text-text-muted">
          {t('Your picture stays on this device. Only the finished photo is sent when you use it.')}
        </p>
      </div>
    </>
  );
}

export function PhotoEffects({ photo, set }: Omit<Props, 'live'>) {
  const t = useT();
  return (
    <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={t('Effects')}>
      {EFFECTS.map((e) => (
        <button
          key={e.id}
          type="button"
          role="radio"
          aria-checked={photo.effect === e.id}
          onClick={() => set({ effect: e.id })}
          className={cn(
            'overflow-hidden rounded-2xl border text-center text-small font-semibold',
            photo.effect === e.id
              ? 'border-accent text-accent ring-2 ring-accent/50'
              : 'border-border hover:border-accent/60',
          )}
        >
          <span
            className="block h-14"
            style={{
              background: 'linear-gradient(100deg,#F6D3B8,#E5484D 28%,#2E6BE6 62%,#1F8A70)',
              filter: e.matrix ? `url(#fx-${e.id})` : undefined,
            }}
          />
          <span className="block bg-surface-raised px-1 py-1.5">{t(e.name)}</span>
        </button>
      ))}
    </div>
  );
}

/** The effects as filters the page can point at. */
export const EffectFilters = () => (
  <svg width="0" height="0" className="absolute" aria-hidden>
    {EFFECTS.map((e) =>
      e.matrix ? (
        <filter key={e.id} id={`fx-${e.id}`} colorInterpolationFilters="sRGB">
          <feColorMatrix type="matrix" values={e.matrix.join(' ')} />
        </filter>
      ) : null,
    )}
  </svg>
);

/** What to do with the photo. It goes through the Avatar & Cover Studio, so it is seen before it is applied. */
export function PhotoButtons({ photo, live }: Omit<Props, 'set'>) {
  const t = useT();
  const { toast } = useToast();
  const { available, openArt } = useProfileViewer();
  const [busy, setBusy] = React.useState(false);
  const take = (shape: Shape) => paint(live!.shoot(...SHAPES[shape].size), effect(photo.effect));
  const run = (f: () => Promise<void> | void) => async () => {
    if (!live) return;
    setBusy(true);
    try {
      await f();
    } catch (e) {
      toast({ title: t('That didn’t work'), description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  /** A see-through picture still needs something behind it on a profile. */
  const filled = (c: HTMLCanvasElement) => {
    if (!photo.clear) return c;
    const g = c.getContext('2d')!;
    g.globalCompositeOperation = 'destination-over';
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, c.width, c.height);
    return c;
  };
  const download = run(() => {
    const url = take(photo.shape).toDataURL('image/png');
    downloadFile(`my-avatar-${photo.shape}.png`, url);
  });
  const use = run(async () => {
    const c = filled(take(photo.shape));
    openArt(
      photo.shape === 'cover'
        ? { kind: 'cover', blob: await coverBlob(c) }
        : { kind: 'photo', src: c.toDataURL('image/png'), palette: 'blue' },
    );
  });
  return (
    <div className="flex flex-wrap gap-2 rounded-2xl bg-surface-raised p-3">
      {available && photo.shape !== 'tall' ? (
        <Button
          className="flex-1 basis-44"
          disabled={!live}
          loading={busy}
          onClick={() => void use()}
        >
          {photo.shape === 'cover' ? <ImageIcon aria-hidden /> : <UserRound aria-hidden />}
          {photo.shape === 'cover' ? t('Use as my cover') : t('Use as my profile photo')}
        </Button>
      ) : null}
      <Button
        variant="secondary"
        className="flex-1 basis-36"
        disabled={!live || busy}
        onClick={() => void download()}
      >
        <Download aria-hidden /> {t('Download PNG')}
      </Button>
    </div>
  );
}
