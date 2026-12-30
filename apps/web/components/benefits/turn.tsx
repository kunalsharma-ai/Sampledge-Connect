'use client';
import * as React from 'react';
import type { BenefitGame, BenefitPlay } from '@sampledge/contracts';
import { Button, Dialog, DialogContent, cn } from '@sampledge/ui';
import { prefersReducedMotion } from '@/lib/motion-pref';
import { benefitPicture, benefitReason, useOnce, type BenefitsApi } from '@/lib/benefits';
import { Confetti } from '../games/celebrate';
import { pts } from './parts';

/**
 * One turn at a wheel or a scratch card (docs/rewards-benefits.md → Spin and scratch). The server
 * has drawn before anything moves; the wheel stops where it says and the card shows what it says.
 */
type Part = BenefitGame['parts'][number];

export function TurnDialog({
  game: g,
  card,
  closedPlaces,
  api,
  onClose,
  onDone,
  onOrder,
}: {
  game: BenefitGame | null;
  /** A scratch card taken before and not scratched yet. */
  card: BenefitPlay | null;
  closedPlaces: string[];
  api: BenefitsApi;
  onClose: () => void;
  onDone: () => void;
  onOrder: (orderId: string) => void;
}) {
  const [play, setPlay] = React.useState<BenefitPlay | null>(card);
  const [phase, setPhase] = React.useState<'ready' | 'asking' | 'moving' | 'over'>(
    card ? 'moving' : 'ready',
  );
  const [ok, setOk] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const once = useOnce();
  const wheel = (g ?? card)!.kind === 'wheel';
  const title = (g ?? card)!.title;
  // The wheel stays as it was when it was opened: the list may change while it turns.
  const [parts] = React.useState<Part[]>(g?.parts ?? []);
  const go = async () => {
    if (!g) return;
    setPhase('asking');
    setError(null);
    try {
      const p = await api.play(g.gameId, once.id(), ok);
      once.settle();
      setPlay(p);
      const seen = !wheel || parts.some((x) => x.id === p.partId);
      setPhase(seen && !(wheel && prefersReducedMotion()) ? 'moving' : 'over');
      onDone();
    } catch (e) {
      once.settle(e);
      setError((e as Error).message);
      setPhase('ready');
      if (benefitReason(e)) onDone();
    }
  };
  const over = (p?: BenefitPlay) => {
    if (p) setPlay(p);
    setPhase('over');
    onDone();
  };
  const ask = closedPlaces.length > 0 && !card;
  return (
    <Dialog open onOpenChange={(o) => !o && phase !== 'asking' && onClose()}>
      <DialogContent title={title} className="max-w-lg" data-testid="benefit-turn">
        {phase === 'over' && play?.won ? <Confetti /> : null}
        <div className="flex flex-col items-center gap-4">
          {wheel ? (
            <Wheel
              parts={parts}
              to={play?.partId ?? null}
              moving={phase === 'moving'}
              stopped={phase === 'over'}
              onStop={() => over()}
            />
          ) : play ? (
            <ScratchCard
              key={play.playId}
              play={play}
              open={phase === 'over'}
              scratch={() => api.scratch(play.playId)}
              onOpen={over}
            />
          ) : (
            <Foil colors={g!.colors} emoji={g!.emoji} pictureId={g!.pictureId} />
          )}

          <div aria-live="polite" className="w-full text-center">
            {phase === 'over' && play ? (
              <div data-testid="benefit-result">
                <p className="font-display text-h2 font-black text-text">
                  {play.won ? `You got ${play.label}!` : (play.label ?? 'Nothing this time')}
                </p>
                <p className="mt-1 text-label font-normal text-text-muted">
                  {play.won
                    ? 'It is in My Rewards now.'
                    : 'Nothing won this time. Your points are still yours.'}
                </p>
              </div>
            ) : null}
            {error ? (
              <p role="alert" className="text-label text-danger">
                {error}
              </p>
            ) : null}
          </div>

          {phase === 'over' ? (
            <div className="flex w-full gap-2">
              <Button variant="secondary" className="flex-1" onClick={onClose}>
                Close
              </Button>
              {play?.orderId ? (
                <Button className="flex-1" onClick={() => onOrder(play.orderId!)}>
                  See my reward
                </Button>
              ) : null}
            </div>
          ) : !play && g ? (
            <>
              {ask ? (
                <label className="flex items-start gap-2.5 rounded-xl border border-border p-3 text-label text-text">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 accent-[var(--sc-accent)]"
                    checked={ok}
                    onChange={(e) => setOk(e.target.checked)}
                  />
                  I don’t live in {closedPlaces.join(', ')}. The law there doesn’t allow this.
                </label>
              ) : null}
              <Button
                size="lg"
                className="w-full"
                data-testid="benefit-go"
                loading={phase === 'asking'}
                disabled={!!g.blocked || (ask && !ok)}
                onClick={() => void go()}
              >
                {wheel ? 'Spin the wheel' : 'Get the card'}
                {g.turn === 'points' ? ` for ${pts(g.points)}` : ''}
              </Button>
              <p className="text-center text-meta text-text-muted">
                {g.blocked
                  ? g.blocked.text
                  : g.turn === 'points'
                    ? 'The points are taken whatever comes up.'
                    : 'No points are taken for this.'}
              </p>
            </>
          ) : null}
          {parts.length ? <Chances parts={parts} terms={g?.terms ?? ''} /> : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** The real chances, before anybody plays. */
export function Chances({ parts, terms }: { parts: Part[]; terms: string }) {
  return (
    <details className="w-full rounded-xl border border-border p-3" data-testid="benefit-chances">
      <summary className="cursor-pointer text-label font-bold text-text">
        What can come up, and how likely
      </summary>
      <ul className="mt-2 grid gap-1.5">
        {parts.map((p) => (
          <li key={p.id} className="flex items-center gap-2 text-label text-text">
            <span
              aria-hidden
              className="size-3 shrink-0 rounded-full"
              style={{ background: p.color }}
            />
            <span aria-hidden>{p.emoji}</span>
            <span className="min-w-0 flex-1">
              {p.label}
              {p.prize ? null : <span className="text-text-muted"> (nothing won)</span>}
            </span>
            <b className="tabular-nums">{p.percent}%</b>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-meta text-text-muted">
        Our server draws the result. A result that has run out can’t come up, and the chances here
        change with it.
      </p>
      {terms ? <p className="mt-2 whitespace-pre-line text-meta text-text-muted">{terms}</p> : null}
    </details>
  );
}

const at = (deg: number, r: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [100 + r * Math.cos(a), 100 + r * Math.sin(a)] as const;
};
export function Wheel({
  parts,
  to,
  moving,
  stopped,
  onStop,
  size = 280,
}: {
  parts: Part[];
  to: string | null;
  moving: boolean;
  stopped: boolean;
  onStop?: () => void;
  size?: number;
}) {
  const n = Math.max(1, parts.length);
  const each = 360 / n;
  const i = Math.max(
    0,
    parts.findIndex((p) => p.id === to),
  );
  const [turn, setTurn] = React.useState(0);
  const stop = React.useRef(onStop);
  stop.current = onStop;
  React.useEffect(() => {
    if (!moving && !stopped) return;
    // The middle of its slice under the pointer, after six rounds.
    setTurn((stopped ? 0 : 6 * 360) + 360 - (i + 0.5) * each);
    if (!moving) return;
    // The end of the movement may never be told (a hidden tab): the clock says it.
    const t = setTimeout(() => stop.current?.(), 4700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moving]);
  return (
    <div
      className="relative"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`Wheel with ${n} results`}
    >
      <svg viewBox="0 0 200 200" className="size-full drop-shadow-xl">
        <circle cx="100" cy="100" r="99" fill="#1E1B4B" />
        <g
          style={{
            transform: `rotate(${turn}deg)`,
            transformOrigin: '100px 100px',
            transition: moving ? 'transform 4.5s cubic-bezier(0.12, 0.8, 0.12, 1)' : undefined,
          }}
        >
          {parts.map((p, k) => {
            const [x1, y1] = at(k * each, 92);
            const [x2, y2] = at((k + 1) * each, 92);
            const [tx, ty] = at((k + 0.5) * each, 62);
            return (
              <g key={p.id}>
                {n === 1 ? (
                  <circle cx="100" cy="100" r="92" fill={p.color} />
                ) : (
                  <path
                    d={`M100 100L${x1} ${y1}A92 92 0 ${each > 180 ? 1 : 0} 1 ${x2} ${y2}Z`}
                    fill={p.color}
                    stroke="#fff"
                    strokeWidth="1.5"
                  />
                )}
                <text
                  x={tx}
                  y={ty}
                  fontSize={n > 10 ? 14 : 22}
                  textAnchor="middle"
                  dominantBaseline="central"
                  transform={`rotate(${(k + 0.5) * each} ${tx} ${ty})`}
                >
                  {p.emoji}
                </text>
              </g>
            );
          })}
        </g>
        {Array.from({ length: 24 }, (_, k) => {
          const [x, y] = at(k * 15, 95.5);
          return <circle key={k} cx={x} cy={y} r="1.6" fill={k % 2 ? '#FDE047' : '#fff'} />;
        })}
        <circle cx="100" cy="100" r="17" fill="#fff" />
        <circle cx="100" cy="100" r="12" fill="#F59E0B" />
        <path d="M90 0h20l-10 22z" fill="#fff" stroke="#1E1B4B" strokeWidth="1.5" />
      </svg>
    </div>
  );
}

const CARD = 'relative h-44 w-full max-w-sm overflow-hidden rounded-2xl shadow-lg';
function Foil({
  colors,
  emoji,
  pictureId,
}: {
  colors: [string, string];
  emoji: string;
  pictureId: string | null;
}) {
  const picture = benefitPicture(pictureId);
  return (
    <div
      aria-hidden
      className={cn(CARD, 'grid place-items-center text-6xl')}
      style={{ background: `linear-gradient(125deg, ${colors[0]}, ${colors[1]})` }}
    >
      {picture ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={picture} alt="" className="absolute inset-0 size-full object-cover" />
      ) : (
        <span className="sc-trophy">{emoji}</span>
      )}
    </div>
  );
}

/** The result under a foil. It is asked for at the first touch, so nobody can read it before. */
function ScratchCard({
  play,
  open,
  scratch,
  onOpen,
}: {
  play: BenefitPlay;
  open: boolean;
  scratch: () => Promise<BenefitPlay>;
  onOpen: (p: BenefitPlay) => void;
}) {
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const [shown, setShown] = React.useState<BenefitPlay | null>(play.sealed ? null : play);
  const [error, setError] = React.useState<string | null>(null);
  const asked = React.useRef<Promise<BenefitPlay | null> | null>(null);
  const last = React.useRef<{ x: number; y: number } | null>(null);
  const ended = React.useRef(false);
  const [c1, c2] = play.colors;
  React.useEffect(() => {
    const el = canvas.current;
    const x = el?.getContext('2d');
    if (!el || !x) return;
    const r = Math.min(2, devicePixelRatio || 1);
    el.width = el.clientWidth * r;
    el.height = el.clientHeight * r;
    x.scale(r, r);
    const [w, h] = [el.clientWidth, el.clientHeight];
    const g = x.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, c1);
    g.addColorStop(1, c2);
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
    x.fillStyle = 'rgba(255,255,255,.14)';
    for (let i = -h; i < w; i += 26) {
      x.beginPath();
      x.moveTo(i, h);
      x.lineTo(i + h, 0);
      x.lineTo(i + h + 11, 0);
      x.lineTo(i + 11, h);
      x.fill();
    }
    x.fillStyle = 'rgba(0,0,0,.4)';
    x.fillRect(w / 2 - 78, h / 2 - 17, 156, 34);
    x.fillStyle = '#fff';
    x.font = '700 16px system-ui, sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText('✨ Scratch here', w / 2, h / 2);
  }, [c1, c2]);
  const ask = () =>
    (asked.current ??= scratch().then(
      (p) => {
        setShown(p);
        setError(null);
        return p;
      },
      (e) => {
        // Nothing is lost: the card waits, and the next touch asks again.
        asked.current = null;
        setError((e as Error).message);
        return null;
      },
    ));
  const finish = async () => {
    if (ended.current) return;
    ended.current = true;
    const p = await ask();
    if (p) onOpen(p);
    else ended.current = false;
  };
  const rub = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const el = canvas.current;
    const x = el?.getContext('2d');
    if (!el || !x) return;
    const b = el.getBoundingClientRect();
    const p = { x: e.clientX - b.left, y: e.clientY - b.top };
    x.globalCompositeOperation = 'destination-out';
    x.lineWidth = 38;
    x.lineCap = 'round';
    x.beginPath();
    x.moveTo((last.current ?? p).x, (last.current ?? p).y);
    x.lineTo(p.x + 0.1, p.y);
    x.stroke();
    last.current = p;
  };
  const enough = () => {
    const el = canvas.current;
    const x = el?.getContext('2d');
    if (!el || !x) return;
    const d = x.getImageData(0, 0, el.width, el.height).data;
    let clear = 0;
    let all = 0;
    for (let i = 3; i < d.length; i += 4 * 97) {
      all++;
      if (d[i]! < 40) clear++;
    }
    if (clear / all > 0.45) void finish();
  };
  return (
    <>
      <div className={cn(CARD, 'bg-[#FFFBEB]')}>
        <div className="absolute inset-0 grid place-items-center p-4 text-center text-[#451A03]">
          {shown ? (
            <span>
              <span aria-hidden className="block text-5xl">
                {shown.won ? '🎁' : '🍀'}
              </span>
              <b className="mt-1 block font-display text-h3 font-black">{shown.label}</b>
            </span>
          ) : (
            <span className="text-label">One moment…</span>
          )}
        </div>
        <canvas
          ref={canvas}
          aria-hidden
          data-testid="benefit-foil"
          className={cn(
            'absolute inset-0 size-full cursor-grab touch-none transition-opacity duration-500',
            open && 'pointer-events-none opacity-0',
          )}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            last.current = null;
            void ask();
            rub(e);
          }}
          onPointerMove={(e) => (e.buttons || e.pointerType === 'touch') && last.current && rub(e)}
          onPointerUp={() => {
            last.current = null;
            enough();
          }}
        />
      </div>
      {open ? null : (
        <>
          <p className="text-meta text-text-muted">Rub with your finger or the mouse.</p>
          <Button
            variant="secondary"
            size="sm"
            data-testid="benefit-reveal"
            onClick={() => void finish()}
          >
            Show it without scratching
          </Button>
        </>
      )}
      {error && !shown ? (
        <p role="alert" className="text-label text-danger">
          {error}
        </p>
      ) : null}
    </>
  );
}
