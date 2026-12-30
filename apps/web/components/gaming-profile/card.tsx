'use client';
import * as React from 'react';
import { Copy, Download } from 'lucide-react';
import {
  RANK_SYSTEM_TITLE,
  cardLook,
  rankEmblem,
  sc,
  type PlayerCardView,
  type RankSystem,
} from '@sampledge/contracts';
import { Button, cn, useToast } from '@sampledge/ui';
import { SampCoin } from '../coin/coin';
import { PlayerFace } from '../games/match/player-face';
import { Counting } from '../rankings/kit';
import { Emblem } from '../ranks/emblem';
import './profile.css';

/** An emblem that turns a little to both sides. */
export const Emblem3D = (p: React.ComponentProps<typeof Emblem>) => (
  <span className="sc-emblem-3d inline-block">
    <Emblem {...p} />
  </span>
);

/** The player card (docs/gaming-profile.md → The card): yours, or what others see of theirs. */
export function PlayerCard({
  card,
  status,
  actions,
  className,
}: {
  card: PlayerCardView;
  /** Next to the Player ID. */
  status?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  const { toast } = useToast();
  const [a, b] = cardLook(card.look).colors;
  const rank = (system: RankSystem) => (
    <div className="flex min-w-0 flex-1 basis-40 items-center gap-3 rounded-2xl bg-black/25 p-3">
      <Emblem3D system={system} art={card[system].art} size={64} />
      <div className="min-w-0">
        <div className="text-meta text-white/85">{RANK_SYSTEM_TITLE[system]}</div>
        <div className="break-words text-title font-black leading-tight">{card[system].title}</div>
        <div className="text-meta text-white/85">{card[system].rank} of 10</div>
      </div>
    </div>
  );
  return (
    <section
      className={cn(
        'sc-player-card flex flex-col gap-4 rounded-3xl p-5 shadow-lg sm:p-6',
        className,
      )}
      style={{ ['--look-a' as string]: a, ['--look-b' as string]: b }}
      data-testid="player-card"
      aria-label="Player card"
    >
      <div className="flex flex-wrap items-center gap-4">
        <PlayerFace avatar={card.avatar} name={card.name} size={92} />
        <div className="min-w-0 flex-1 basis-48">
          <h2
            className="break-words text-headline font-black leading-tight"
            data-testid="card-name"
          >
            {card.name}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-label font-semibold">
            <button
              type="button"
              className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-black/25 px-3 tabular-nums hover:bg-black/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
              onClick={() =>
                void navigator.clipboard
                  .writeText(card.playerId)
                  .then(() => toast({ title: 'Player ID copied', tone: 'success' }))
                  .catch(() => undefined)
              }
              aria-label={`Copy Player ID ${card.playerId}`}
              data-testid="player-id"
            >
              {card.playerId} <Copy className="size-3.5" aria-hidden />
            </button>
            {status}
          </div>
        </div>
        {card.coins !== null ? (
          <div className="flex items-center gap-2.5 rounded-2xl bg-black/25 px-4 py-2.5">
            <SampCoin turn className="text-[2.2rem]" />
            <div>
              <div className="text-headline font-black leading-none">
                <Counting n={card.coins} /> SC
              </div>
              <div className="text-meta text-white/85">SampCoins</div>
            </div>
          </div>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-3">
        {rank('games')}
        {rank('brain')}
        {card.streak ? (
          <div className="flex min-w-0 flex-1 basis-40 items-center gap-3 rounded-2xl bg-black/25 p-3">
            <Emblem3D system="streak" art={card.streak.art} size={64} />
            <div className="min-w-0">
              <div className="text-meta text-white/85">Streak</div>
              <div className="break-words text-title font-black leading-tight">
                {card.streak.title}
              </div>
              <div className="text-meta text-white/85">
                {card.streak.days} day{card.streak.days === 1 ? '' : 's'} in a row
              </div>
            </div>
          </div>
        ) : null}
      </div>
      {card.achievements || actions ? (
        <div className="flex flex-wrap items-center gap-2">
          {card.achievements ? (
            <span className="me-auto text-label font-semibold">
              {card.achievements.best.map((x) => (
                <span key={x.title} title={x.title} className="me-1 text-xl" aria-hidden>
                  {x.emoji}
                </span>
              ))}
              {card.achievements.earned} of {card.achievements.of} achievements
            </span>
          ) : null}
          {actions}
        </div>
      ) : null}
    </section>
  );
}

const W = 1200;
const H = 630;
const picture = (src: string) =>
  new Promise<HTMLImageElement>((ok, no) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = no;
    i.src = src;
  });
const emblemPicture = (system: RankSystem | 'streak', art: number) => {
  const svg = new DOMParser().parseFromString(rankEmblem(system, art, `p${system}`), 'text/html')
    .body.firstElementChild as SVGElement;
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  svg.setAttribute('width', '220');
  svg.setAttribute('height', '220');
  return picture(
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`,
  );
};

/** The card as a picture to share anywhere: made on this device, nothing is uploaded. */
export async function drawCard(card: PlayerCardView): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const [a, b] = cardLook(card.look).colors;
  const back = g.createLinearGradient(0, 0, W, H);
  back.addColorStop(0, a);
  back.addColorStop(1, b);
  g.fillStyle = back;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(255,255,255,0.06)';
  g.lineWidth = 2;
  for (let x = -H; x < W; x += 28) {
    g.beginPath();
    g.moveTo(x, H);
    g.lineTo(x + H / 2, 0);
    g.stroke();
  }
  const font = (size: number, weight = 800) => {
    g.font = `${weight} ${size}px system-ui, "Segoe UI", Roboto, "Noto Sans", sans-serif`;
  };
  const text = (t: string, x: number, y: number, size: number, max: number, weight = 800) => {
    let s = size;
    font(s, weight);
    while (g.measureText(t).width > max && s > 14) font((s -= 2), weight);
    g.fillText(t, x, y);
  };
  g.fillStyle = '#fff';
  text(card.name, 64, 128, 76, W - 128);
  g.fillStyle = 'rgba(255,255,255,0.88)';
  text(
    [
      `Player ID ${card.playerId}`,
      ...(card.coins === null ? [] : [sc(card.coins)]),
      ...(card.achievements ? [`${card.achievements.earned} achievements`] : []),
    ].join('  ·  '),
    64,
    184,
    32,
    W - 128,
    600,
  );
  const boxes: [RankSystem | 'streak', string, string, number, string][] = [
    ['games', 'Games Rank', card.games.title, card.games.art, `${card.games.rank} of 10`],
    ['brain', 'Brain Arena Rank', card.brain.title, card.brain.art, `${card.brain.rank} of 10`],
  ];
  if (card.streak)
    boxes.push([
      'streak',
      'Streak',
      card.streak.title,
      card.streak.art,
      `${card.streak.days} days in a row`,
    ]);
  const gap = 24;
  const w = (W - 128 - gap * (boxes.length - 1)) / boxes.length;
  for (const [i, [system, label, title, art, sub]] of boxes.entries()) {
    const x = 64 + i * (w + gap);
    g.fillStyle = 'rgba(0,0,0,0.26)';
    g.beginPath();
    g.roundRect(x, 228, w, 306, 28);
    g.fill();
    g.drawImage(await emblemPicture(system, art), x + w / 2 - 78, 240, 156, 156);
    g.textAlign = 'center';
    g.fillStyle = 'rgba(255,255,255,0.86)';
    text(label, x + w / 2, 430, 24, w - 32, 600);
    g.fillStyle = '#fff';
    text(title, x + w / 2, 472, 36, w - 32);
    g.fillStyle = 'rgba(255,255,255,0.86)';
    text(sub, x + w / 2, 508, 24, w - 32, 600);
    g.textAlign = 'left';
  }
  g.fillStyle = 'rgba(255,255,255,0.9)';
  text('SampConnect', 64, 590, 30, 400);
  return new Promise((ok, no) =>
    c.toBlob((x) => (x ? ok(x) : no(new Error('The picture could not be made'))), 'image/png'),
  );
}

export function SavePicture({ card }: { card: PlayerCardView }) {
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const url = URL.createObjectURL(await drawCard(card));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'sampconnect-player-card.png';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast({ title: 'Your card is saved as a picture', tone: 'success' });
    } catch {
      toast({ title: 'The picture could not be made on this device', tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button size="sm" variant="secondary" loading={busy} onClick={() => void save()}>
      <Download /> Save as picture
    </Button>
  );
}
