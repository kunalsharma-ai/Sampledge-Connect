'use client';
import * as React from 'react';
import { Crown, MicOff, MonitorUp } from 'lucide-react';
import type { Track } from 'livekit-client';
import type { LiveView, NetworkPerson } from '@sampledge/contracts';
import { Avatar, cn } from '@sampledge/ui';
import type { LivePersonTracks, LiveTracks } from '@/lib/live-tracks';
import { CameraOffAvatar } from '../avatar/camera-off';
import { SelfView } from './live-self';

/** One picture. LiveKit sends only as much of it as this element needs. */
function Picture({
  track,
  className,
  ...rest
}: { track: Track } & React.VideoHTMLAttributes<HTMLVideoElement>) {
  const el = React.useRef<HTMLVideoElement>(null);
  React.useEffect(() => {
    const v = el.current!;
    track.attach(v);
    return () => void track.detach(v);
  }, [track]);
  return <video ref={el} autoPlay playsInline muted className={className} {...rest} />;
}

interface Tile {
  person: NetworkPerson;
  isHost: boolean;
  cohost: boolean;
  until: string | null;
  media: LivePersonTracks;
  self: boolean;
}

function Face({
  tile,
  alone,
  big,
  small,
}: {
  tile: Tile;
  /** The only one on screen: the whole picture, without a name on it. */
  alone?: boolean;
  big?: boolean;
  small?: boolean;
}) {
  const { person, media, self } = tile;
  // On a phone the comments lie over the lower half: a wide picture sits above them.
  const fit = cn(
    alone || big ? 'object-contain' : 'object-cover',
    alone && 'max-lg:portrait:object-[50%_22%]',
  );
  return (
    <div
      className={cn(
        'relative min-h-0 min-w-0 overflow-hidden bg-[#0b1020]',
        !alone && 'rounded-xl ring-1 ring-white/10',
      )}
      data-testid="live-tile"
      data-person={person.userId}
    >
      {media.camera && self ? (
        <SelfView className={cn('size-full', fit)} />
      ) : media.camera ? (
        <Picture
          track={media.camera}
          className={cn('size-full', fit)}
          data-testid="live-video"
          {...(alone || big ? { 'data-live-main': '' } : {})}
        />
      ) : (
        <div className="absolute inset-0 grid place-items-center bg-gradient-to-br from-[#2a0f3d] to-[#0b1020]">
          <CameraOffAvatar userId={person.userId} name={person.displayName}>
            <Avatar
              name={person.displayName}
              who={person.userId}
              src={person.avatarUrl}
              size={small ? 'md' : 'lg'}
              profile={false}
            />
          </CameraOffAvatar>
        </div>
      )}
      {alone ? null : (
        <p className="absolute inset-x-0 bottom-0 flex items-center gap-1.5 bg-gradient-to-t from-black/75 to-transparent px-2.5 pb-1.5 pt-5 text-[12px] font-semibold text-white">
          {media.mic ? null : <MicOff className="size-3.5 shrink-0" aria-label="Microphone off" />}
          <span className="truncate">{self ? 'You' : person.displayName}</span>
          {tile.isHost || tile.cohost ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded bg-white/20 px-1 text-[10px] uppercase">
              {tile.isHost ? <Crown className="size-2.5" aria-hidden /> : null}
              {tile.isHost ? 'Host' : 'Co-host'}
            </span>
          ) : null}
          {tile.until ? <Left until={tile.until} /> : null}
        </p>
      )}
    </div>
  );
}

function Left({ until }: { until: string }) {
  const s = useLeft(until);
  return (
    <span className="ms-auto shrink-0 rounded bg-[#F9A825] px-1 tabular-nums text-[#1b1200]">
      {s} s
    </span>
  );
}
/** Whole seconds until `iso`, ticking down to 0. */
export function useLeft(iso: string | null): number {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    if (!iso) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [iso]);
  return iso ? Math.max(0, Math.ceil((Date.parse(iso) - now) / 1000)) : 0;
}

/**
 * Everyone on screen: one alone fills it, two to four share it, and a shared screen or the person
 * the host chose is large with the others beside it.
 */
export function LiveGrid({
  live,
  tracks,
  me,
}: {
  live: LiveView;
  tracks: LiveTracks;
  /** Your own part, when you are on screen from this device. */
  me?: { userId: string; media: LivePersonTracks };
}) {
  const media = (id: string) => (me?.userId === id ? me.media : (tracks[id] ?? {}));
  const tiles: Tile[] = [
    {
      person: live.host,
      isHost: true,
      cohost: false,
      until: null,
      media: media(live.host.userId),
      self: me?.userId === live.host.userId,
    },
    ...live.stage.map((s) => ({
      person: s.person,
      isHost: false,
      cohost: s.cohost,
      until: s.until,
      media: media(s.person.userId),
      self: me?.userId === s.person.userId,
    })),
  ];
  const sharing = tiles.find((t) => t.media.screen);
  const focus =
    live.layout === 'focus' && tiles.length > 1
      ? (tiles.find((t) => t.person.userId === (live.focusUserId ?? live.host.userId)) ?? tiles[0]!)
      : null;
  if (!sharing && tiles.length === 1)
    return (
      <div className="absolute inset-0 grid [&>*]:h-full">
        <Face tile={tiles[0]!} alone />
      </div>
    );
  if (sharing || focus) {
    const rest = tiles.filter((t) => sharing || t !== focus);
    return (
      <div
        className="absolute inset-0 flex flex-col-reverse gap-2 p-2 pt-28 sm:pt-16 lg:flex-row"
        data-layout={sharing ? 'screen' : 'focus'}
      >
        <div className="relative grid min-h-0 min-w-0 flex-1 [&>*]:h-full">
          {sharing ? (
            <div className="relative overflow-hidden rounded-xl bg-black">
              <Picture
                track={sharing.media.screen!}
                className="size-full object-contain"
                data-testid="live-screen-share"
                data-live-main=""
              />
              <p className="absolute start-2 top-2 inline-flex items-center gap-1.5 rounded-md bg-black/65 px-2 py-1 text-[12px] font-semibold text-white">
                <MonitorUp className="size-3.5" aria-hidden />
                {sharing.self
                  ? 'Everyone sees your screen'
                  : `${sharing.person.displayName} shares their screen`}
              </p>
            </div>
          ) : (
            <Face tile={focus!} big />
          )}
        </div>
        <div className="flex shrink-0 gap-2 lg:w-44 lg:flex-col [&>*]:h-24 [&>*]:flex-1 lg:[&>*]:aspect-video lg:[&>*]:h-auto lg:[&>*]:flex-none">
          {rest.map((t) => (
            <Face key={t.person.userId} tile={t} small />
          ))}
        </div>
      </div>
    );
  }
  return (
    <div
      className={cn(
        'absolute inset-0 grid gap-2 p-2 pt-28 max-lg:pb-[42dvh] sm:pt-16',
        tiles.length === 2
          ? 'grid-rows-2 sm:grid-cols-2 sm:grid-rows-1'
          : tiles.length <= 4
            ? 'grid-cols-2 grid-rows-2'
            : 'grid-cols-2 grid-rows-3 lg:grid-cols-3',
        tiles.length === 3 &&
          '[&>*:first-child]:col-span-2 lg:[&>*:first-child]:col-span-1 lg:grid-cols-3 lg:grid-rows-1',
      )}
      data-layout={`grid-${tiles.length}`}
    >
      {tiles.map((t) => (
        <Face key={t.person.userId} tile={t} />
      ))}
    </div>
  );
}
