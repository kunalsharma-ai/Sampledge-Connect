'use client';
import * as React from 'react';
import { Pause, Play, Volume2 } from 'lucide-react';
import { avatarDataUrl, type AvatarParts, type Character } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { liveSlots } from '@/lib/live-slots';
import { characterSvg } from '@/lib/look/character';
import { backdropCss, backdropUrl } from '@/lib/look/character-draw';
import { paletteCss, svgUrl } from '@/lib/look/render';
import { playUiSound } from '@/lib/notification-sounds';
import { figure3d, placeUrl } from '@/lib/shown-avatars';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import { WalkingFigure } from '../look/walking-figure';
import { LivePerson } from './live-person';

/**
 * The whole avatar in its scene, head to toe (docs/avatar-cover-studio.md → Showing your avatars).
 * One saved with a move, or in the walking pose, moves by itself once it is in view; every other
 * one walks when somebody taps Play. A few at a time (lib/live-slots.ts).
 */
export function ShownPicture({
  parts,
  auto = true,
  className,
}: {
  parts: AvatarParts;
  /** Whether the viewer lets avatars move by themselves. */
  auto?: boolean;
  className?: string;
}) {
  const ref = React.useRef<HTMLSpanElement>(null);
  const calm = useReducedMotion();
  /** What the button was last set to, and which tap that was: a new tap asks for a turn again. */
  const [chosen, setChosen] = React.useState<{ on: boolean; tap: number } | null>(null);
  const [inView, setInView] = React.useState(false);
  const [turn, setTurn] = React.useState(false);
  const [can, setCan] = React.useState(true);
  const moves = parts.kind === '2d' ? parts.look.pose === 'walk' : !!parts.spec.body3d!.move;
  const plays = can && (chosen?.on ?? (auto && !calm && moves));
  const wants = plays && inView;
  const tapped = chosen?.on ? chosen.tap : 0;
  React.useEffect(() => {
    const seen = new IntersectionObserver((e) => setInView(e.at(-1)!.intersectionRatio >= 0.5), {
      threshold: [0, 0.5],
    });
    if (ref.current) seen.observe(ref.current);
    return () => seen.disconnect();
  }, []);
  React.useEffect(() => {
    if (!wants) return;
    const leave = liveSlots.join({ tapped: tapped > 0, set: setTurn });
    return () => {
      leave();
      setTurn(false);
    };
  }, [wants, tapped]);
  const off = React.useCallback(() => setCan(false), []);
  return (
    <span
      ref={ref}
      className={cn('relative block aspect-[3/4] w-full overflow-hidden', className)}
      data-moving={turn}
    >
      {parts.kind === '2d' ? (
        <Flat look={parts.look} moving={turn} />
      ) : (
        <Solid parts={parts} moving={turn} onNo3d={off} />
      )}
      {can ? (
        <button
          type="button"
          aria-label={turn ? 'Stop the movement' : 'Play the movement'}
          title={turn ? 'Stop the movement' : 'Play the movement'}
          onClick={() => setChosen({ on: !turn, tap: (chosen?.tap ?? 0) + 1 })}
          data-testid="shown-play"
          className={cn(round, 'absolute bottom-2 end-2')}
        >
          {turn ? <Pause aria-hidden /> : <Play aria-hidden />}
        </button>
      ) : null}
    </span>
  );
}
const round =
  'grid size-10 place-items-center rounded-full bg-black/55 text-white hover:bg-black/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent [&>svg]:size-5';

const Flat = React.memo(function Flat({ look, moving }: { look: Character; moving: boolean }) {
  const [walking, setWalking] = React.useState(false);
  React.useEffect(() => (moving ? undefined : setWalking(false)), [moving]);
  const back = React.useMemo(() => backdropUrl(look, true), [look]);
  const src = React.useMemo(() => svgUrl(characterSvg(look)), [look]);
  return (
    <span
      className={cn('absolute inset-0', look.scene === 'none' && 'sc-clear')}
      style={{ background: backdropCss(look) }}
    >
      {back ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={back} alt="" className="absolute inset-0 size-full object-cover" />
      ) : null}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        draggable={false}
        className={cn(
          'absolute inset-[4%] size-[92%] object-contain',
          moving && walking && 'opacity-0',
        )}
      />
      {moving ? (
        <WalkingFigure
          look={look}
          onReady={() => setWalking(true)}
          className="absolute inset-[4%] size-[92%]"
        />
      ) : null}
    </span>
  );
});

function Solid({
  parts,
  moving,
  onNo3d,
}: {
  parts: AvatarParts & { kind: '3d' };
  moving: boolean;
  onNo3d: () => void;
}) {
  const [live, setLive] = React.useState(false);
  React.useEffect(() => (moving ? undefined : setLive(false)), [moving]);
  const ref = React.useRef<HTMLSpanElement>(null);
  const [src, setSrc] = React.useState<string | null>(null);
  const [place, setPlace] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState(false);
  const stage = parts.spec.body3d!.stage;
  const id = JSON.stringify(parts.spec);
  React.useEffect(() => {
    let on = true;
    // Only what is on the screen, or nearly, is drawn.
    const seen = new IntersectionObserver(
      (e) => {
        if (!e.some((x) => x.isIntersecting)) return;
        seen.disconnect();
        if (stage !== 'studio')
          placeUrl(stage).then(
            (u) => on && setPlace(u),
            () => undefined,
          );
        figure3d(parts).then(
          (s) => on && (setSrc(s), setFailed(false)),
          () => on && (setFailed(true), onNo3d()),
        );
      },
      { rootMargin: '200px' },
    );
    if (ref.current) seen.observe(ref.current);
    return () => {
      on = false;
      seen.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  return (
    <span
      ref={ref}
      className="absolute inset-0 bg-cover bg-center"
      style={
        stage !== 'studio' && place
          ? { backgroundImage: `url(${place})` }
          : { background: paletteCss('violet') }
      }
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          draggable={false}
          className={cn(
            'absolute inset-[3%] size-[94%] object-contain',
            moving && live && 'opacity-0',
          )}
        />
      ) : failed ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={avatarDataUrl(parts.spec)}
            alt=""
            draggable={false}
            className="absolute inset-x-[6%] top-[12%] w-[88%] rounded-2xl"
          />
          <span className="absolute inset-x-2 bottom-2 rounded-xl bg-black/55 p-1.5 text-center text-meta text-white">
            Drawn version: 3D is off on this device
          </span>
        </>
      ) : (
        <span className="absolute inset-[22%] animate-pulse rounded-full bg-white/25" aria-hidden />
      )}
      {moving && src ? (
        <LivePerson
          spec={parts.spec}
          onReady={() => setLive(true)}
          onFail={onNo3d}
          className={cn('absolute inset-0 transition-opacity', !live && 'opacity-0')}
        />
      ) : null}
    </span>
  );
}

/** Its greeting sound. Plays only when somebody taps it. */
export function SoundButton({ sound, className }: { sound: string; className?: string }) {
  return (
    <button
      type="button"
      aria-label="Play the greeting sound"
      title="Play the greeting sound"
      onClick={() => playUiSound(sound, 70)}
      data-testid="shown-sound"
      className={cn(round, className)}
    >
      <Volume2 aria-hidden />
    </button>
  );
}
