'use client';
import * as React from 'react';
import { Volume2, VolumeX, X } from 'lucide-react';
import { partArt, type BenefitGame, type BenefitPlay } from '@sampledge/contracts';
import { Dialog, DialogClose, DialogContent, cn } from '@sampledge/ui';
import { benefitPicture, benefitReason, useOnce, type BenefitsApi } from '@/lib/benefits';
import { Confetti } from '../games/celebrate';
import { Art, Bar, day, moment, num, pts } from './parts';
import { Wheel, useWheelSound, type Part } from './wheel';

/**
 * One turn at a wheel or a scratch card (docs/rewards-benefits.md → Spin and scratch). The server
 * has drawn before anything moves; the wheel stops where it says and the card shows what it says.
 */

/** What stands under a wheel or a card: how many turns wait, or when the next one comes. */
export function turnsText(g: BenefitGame): string {
  if (g.opensAt) return `Opens ${day(g.opensAt)}`;
  if (g.blocked) return g.nextAt ? `Next free turn: ${moment(g.nextAt)}` : g.blocked.text;
  const what = g.kind === 'wheel' ? 'spin' : 'card';
  return `${num(g.turns)} ${g.turns === 1 ? `${what} is` : `${what}s are`} ready for you`;
}
export const canTurn = (g: BenefitGame) => g.turns > 0 && !g.blocked;
/** Something to finish for the next turn; nothing when the wait has another reason. */
export const wayToTurn = (g: BenefitGame) =>
  g.blocked && ['points', 'activity'].includes(g.blocked.why) ? g.progress : null;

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
  const sound = useWheelSound();
  const wheel = (g ?? card)!.kind === 'wheel';
  const title = (g ?? card)!.title;
  // The wheel stays as it was when the turn began: the list may change while it moves.
  const [parts, setParts] = React.useState<Part[]>(g?.parts ?? []);
  const over = (p: BenefitPlay | null) => {
    if (p) setPlay(p);
    setPhase('over');
    if (p?.won) sound.win();
    else sound.over();
    onDone();
  };
  const go = async () => {
    if (!g) return;
    setPhase('asking');
    setError(null);
    try {
      const p = await api.play(g.gameId, once.id(), ok);
      once.settle();
      setPlay(p);
      if (wheel && !parts.some((x) => x.id === p.partId)) over(p);
      else setPhase('moving');
    } catch (e) {
      once.settle(e);
      setError((e as Error).message);
      setPhase('ready');
      if (benefitReason(e)) onDone();
    }
  };
  const again = () => {
    setPlay(null);
    setError(null);
    setPhase('ready');
    if (g) setParts(g.parts);
  };
  const ask = closedPlaces.length > 0 && !card && !ok;
  const [asked, setAsked] = React.useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && phase !== 'asking' && onClose()}>
      <DialogContent
        title={title}
        titleClassName="sr-only"
        bodyClassName="mt-0"
        className={cn(
          'rb-stage w-[min(440px,100vw)] overflow-x-hidden border-0 p-0 text-white max-sm:h-dvh max-sm:max-h-dvh max-sm:rounded-none sm:rounded-[28px]',
          // Its own closing button, readable on the dark stage.
          '[&>button:last-child]:hidden',
        )}
        data-testid="benefit-turn"
      >
        <div className="relative flex min-h-full flex-col items-center overflow-hidden px-4 pb-6 pt-4 text-center max-sm:min-h-dvh">
          <span aria-hidden className="rb-rays" />
          {phase === 'over' && play?.won ? <Confetti /> : null}
          <div className="relative z-20 flex w-full items-center justify-between">
            <DialogClose
              aria-label="Close"
              className="grid size-11 place-items-center rounded-full bg-black/30 text-white hover:bg-black/50"
            >
              <X className="size-5" />
            </DialogClose>
            <button
              type="button"
              aria-label="Sound"
              aria-pressed={sound.on}
              onClick={() => sound.set(!sound.on)}
              className="grid size-11 place-items-center rounded-full bg-black/30 text-white hover:bg-black/50"
            >
              {sound.on ? <Volume2 className="size-5" /> : <VolumeX className="size-5" />}
            </button>
          </div>
          <p
            aria-hidden
            className="relative font-display text-[2.1rem] font-black leading-none [text-shadow:0_3px_0_#1b4535]"
          >
            {title}
          </p>
          {g?.description ? (
            <p className="relative mt-2 text-label text-white">{g.description}</p>
          ) : null}

          <div className="relative mt-4 flex w-full flex-col items-center gap-3">
            {wheel ? (
              <Wheel
                parts={parts}
                to={play?.partId ?? null}
                spinning={phase === 'moving'}
                won={phase === 'over'}
                onTick={sound.tick}
                onStop={() => over(play)}
                className="max-w-[366px]"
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
              <Foil colors={g!.colors} pictureId={g!.pictureId} />
            )}
            {error ? (
              <p
                role="alert"
                className="rounded-xl bg-white px-3 py-2 text-label font-bold text-[#991B1B]"
              >
                {error}
              </p>
            ) : null}
            {g && (phase === 'ready' || phase === 'asking' || wheel) ? (
              <>
                {closedPlaces.length && !card && !asked ? (
                  <label className="flex max-w-sm items-start gap-2.5 rounded-2xl bg-black/35 p-3 text-start text-label text-white">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-5 shrink-0 accent-[#ffc83d]"
                      checked={ok}
                      onChange={(e) => setOk(e.target.checked)}
                    />
                    I don’t live in {closedPlaces.join(', ')}. The law there doesn’t allow this.
                  </label>
                ) : null}
                <button
                  type="button"
                  data-testid="benefit-go"
                  disabled={phase !== 'ready' || !canTurn(g) || ask}
                  onClick={() => {
                    setAsked(true);
                    void go();
                  }}
                  className="rb-gold min-h-14 rounded-full px-12 font-display text-[1.35rem] font-black focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white"
                >
                  {phase === 'moving'
                    ? 'Good luck!'
                    : `${wheel ? 'Spin now' : 'Get the card'}${g.turn === 'points' && !g.blocked ? ` for ${pts(g.points)}` : ''}`}
                </button>
                <p
                  className="rounded-full bg-black/35 px-4 py-2 text-label text-white"
                  data-testid="benefit-left"
                >
                  {turnsText(g)}.
                  {!canTurn(g)
                    ? ''
                    : g.turn === 'points'
                      ? ' The SampCoins are taken whatever comes up.'
                      : ' No SampCoins are taken.'}
                </p>
                {wayToTurn(g) ? (
                  <span className="w-full max-w-xs">
                    <Bar
                      onColour
                      done={wayToTurn(g)!.done}
                      goal={wayToTurn(g)!.goal}
                      label="Towards your next turn"
                    />
                  </span>
                ) : null}
              </>
            ) : null}
            {parts.length ? <Chances parts={parts} terms={g?.terms ?? ''} /> : null}
          </div>
          {phase === 'over' && play ? (
            <Result
              play={play}
              part={parts.find((p) => p.id === play.partId) ?? null}
              more={!!g && canTurn(g)}
              wheel={wheel}
              onAgain={again}
              onClose={onClose}
              onOrder={onOrder}
            />
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** What came up, in front of the wheel. */
function Result({
  play: p,
  part,
  more,
  wheel,
  onAgain,
  onClose,
  onOrder,
}: {
  play: BenefitPlay;
  part: Part | null;
  more: boolean;
  wheel: boolean;
  onAgain: () => void;
  onClose: () => void;
  onOrder: (orderId: string) => void;
}) {
  const box = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    // One moment with the lit part, then the keyboard goes on from here.
    box.current?.scrollIntoView?.({ block: 'nearest' });
    box.current?.focus({ preventScroll: true });
  }, []);
  const art = part ? partArt(part) : p.points ? 'coin' : p.won ? 'gift' : 'luck';
  return (
    <div className="absolute inset-0 z-10 flex justify-center bg-[#00170d]/80 px-4">
      <div
        ref={box}
        tabIndex={-1}
        aria-live="polite"
        data-testid="benefit-result"
        className="rb-pop sticky top-28 mt-36 h-fit w-full max-w-[330px] rounded-[32px] bg-white px-6 pb-6 text-[#022116] outline-none"
      >
        <Art art={art === 'again' ? 'luck' : art} className="mx-auto -mt-16 w-44" />
        <p className="font-display text-[1.8rem] font-black leading-[1.05]">
          {p.won
            ? p.points
              ? `You won ${pts(p.points)}!`
              : `You got ${p.label}!`
            : (p.label ?? 'Nothing this time')}
        </p>
        <p className="mt-2 text-body text-[#6B4F3F]">
          {p.won
            ? p.points
              ? 'They are in your wallet now.'
              : 'It is in My Rewards now.'
            : 'Nothing won this time. Your SampCoins are still yours.'}
        </p>
        <div className="mt-5 grid gap-2">
          {p.orderId ? (
            <button
              type="button"
              className="rb-pink min-h-12 rounded-full px-5 text-body font-bold"
              onClick={() => onOrder(p.orderId!)}
            >
              See my reward
            </button>
          ) : null}
          {more ? (
            <button
              type="button"
              className={cn(
                'min-h-12 rounded-full px-5 text-body font-bold',
                p.orderId ? 'bg-[#f6ebd2]' : 'rb-pink',
              )}
              onClick={onAgain}
            >
              {wheel ? 'Spin again' : 'Take another card'}
            </button>
          ) : null}
          <button
            type="button"
            className={cn(
              'min-h-12 rounded-full px-5 text-body font-bold',
              p.orderId || more ? 'bg-[#f6ebd2]' : 'rb-pink',
            )}
            onClick={onClose}
          >
            {p.won ? 'Great' : 'OK'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** The real chances, before anybody plays. */
export function Chances({ parts, terms }: { parts: Part[]; terms: string }) {
  return (
    <details
      className="w-full max-w-sm rounded-2xl bg-black/35 p-3 text-start text-white"
      data-testid="benefit-chances"
    >
      <summary className="min-h-6 cursor-pointer text-center text-label font-bold">
        See all prizes and chances
      </summary>
      <ul className="mt-3 grid gap-2">
        {parts.map((p) => (
          <li key={p.id} className="flex items-center gap-2.5 text-label">
            <span
              aria-hidden
              className="size-3 shrink-0 rounded-full ring-1 ring-white/60"
              style={{ background: p.color }}
            />
            <Art art={partArt(p)} className="w-6 shrink-0" />
            <span className="min-w-0 flex-1">
              {p.label}
              {p.prize ? null : ' (nothing won)'}
            </span>
            <b className="tabular-nums">{p.percent}%</b>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-meta text-white">
        The parts look the same size; their chances are the ones written here. Our server draws the
        result. A result that has run out can’t come up, and the chances change with it.
      </p>
      {terms ? <p className="mt-2 whitespace-pre-line text-meta text-white">{terms}</p> : null}
    </details>
  );
}

const CARD =
  'relative h-52 w-full max-w-sm overflow-hidden rounded-[24px] shadow-[0_18px_34px_rgb(0_0_0/0.4)]';
/** A card before anybody asked for it. */
function Foil({ colors, pictureId }: { colors: [string, string]; pictureId: string | null }) {
  const picture = benefitPicture(pictureId);
  return (
    <div
      aria-hidden
      className={cn(CARD, 'rb-gloss grid place-items-center')}
      style={{ background: `linear-gradient(130deg, ${colors[0]}, ${colors[1]})` }}
    >
      {picture ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={picture} alt="" className="absolute inset-0 size-full object-cover" />
      ) : (
        <Art art="gift" className="sc-trophy w-32" />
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
              <Art
                art={shown.points ? 'coin' : shown.won ? 'gift' : 'luck'}
                className="mx-auto w-20"
              />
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
          <p className="text-label text-white">Rub with your finger or the mouse.</p>
          <button
            type="button"
            data-testid="benefit-reveal"
            onClick={() => void finish()}
            className="min-h-11 rounded-full bg-black/35 px-5 text-label font-bold text-white hover:bg-black/50"
          >
            Show it without scratching
          </button>
        </>
      )}
      {error && !shown ? (
        <p
          role="alert"
          className="rounded-xl bg-white px-3 py-2 text-label font-bold text-[#991B1B]"
        >
          {error}
        </p>
      ) : null}
    </>
  );
}
