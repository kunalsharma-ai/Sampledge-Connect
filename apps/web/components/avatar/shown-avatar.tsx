'use client';
import * as React from 'react';
import { Volume2 } from 'lucide-react';
import type { AvatarParts, Character } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { characterSvg } from '@/lib/look/character';
import { backdropCss, backdropUrl } from '@/lib/look/character-draw';
import { paletteCss, svgUrl } from '@/lib/look/render';
import { playUiSound } from '@/lib/notification-sounds';
import { figure3d, placeUrl } from '@/lib/shown-avatars';

/** The whole avatar in its scene, head to toe (docs/avatar-cover-studio.md → Showing your avatars). */
export function ShownPicture({ parts, className }: { parts: AvatarParts; className?: string }) {
  return (
    <span className={cn('relative block aspect-[3/4] w-full overflow-hidden', className)}>
      {parts.kind === '2d' ? <Flat look={parts.look} /> : <Solid parts={parts} />}
    </span>
  );
}

const Flat = React.memo(function Flat({ look }: { look: Character }) {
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
        className="absolute inset-[4%] size-[92%] object-contain"
      />
    </span>
  );
});

function Solid({ parts }: { parts: AvatarParts & { kind: '3d' } }) {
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
          () => on && setFailed(true),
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
          className="absolute inset-[3%] size-[94%] object-contain"
        />
      ) : failed ? (
        <span className="absolute inset-x-3 top-1/2 -translate-y-1/2 rounded-xl bg-black/55 p-2 text-center text-meta text-white">
          This device can’t show 3D avatars
        </span>
      ) : (
        <span className="absolute inset-[22%] animate-pulse rounded-full bg-white/25" aria-hidden />
      )}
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
      className={cn(
        'grid size-10 place-items-center rounded-full bg-black/55 text-white hover:bg-black/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent [&>svg]:size-5',
        className,
      )}
    >
      <Volume2 aria-hidden />
    </button>
  );
}
