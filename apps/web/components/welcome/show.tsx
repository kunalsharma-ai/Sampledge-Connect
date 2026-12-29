'use client';
import './welcome.css';
import * as React from 'react';
import {
  CalendarDays,
  Flame,
  Gamepad2,
  Globe2,
  Image as ImageIcon,
  LayoutGrid,
  MessageCircle,
  SkipForward,
  UsersRound,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  WELCOME_CALM_MS,
  WELCOME_NODES,
  WELCOME_SKIP_MS,
  WELCOME_TIMELINES,
  canSplitLetters,
  welcomeHello,
  welcomeLink,
  welcomeStage,
  type SeasonDef,
  type WelcomeNodeId,
  type WelcomePlan,
} from '@sampledge/contracts';
import { LOGO_GEOMETRY, logoVariant } from '@sampledge/design-tokens';
import { Avatar } from '@sampledge/ui';
import { rich, useT } from '@sampledge/i18n/react';
import { SeasonScene } from '../seasons/season-layer';

/**
 * The welcome animation (docs/occasion-themes.md → Welcome animation), as a reusable picture:
 * it knows nothing about sign-in or settings (welcome-greeting.tsx decides when and what).
 *
 * A gold light flies in, draws the official logo and lands as its dot; the brand and the
 * person's name appear; the parts of SampConnect fly out of the logo; then everything is drawn
 * back in and the app opens through it. Movement is CSS transform and opacity, so it stays
 * smooth while the app loads behind it.
 */
const ICONS: Record<WelcomeNodeId, typeof Video> = {
  messages: MessageCircle,
  calls: Video,
  posts: ImageIcon,
  people: UsersRound,
  communities: Globe2,
  calendar: CalendarDays,
  games: Gamepad2,
  streaks: Flame,
  apps: LayoutGrid,
};
/** What floats up when a part arrives. */
const SPARKS = ['•••', '📞', '❤️', '👋', '💬', '⏰', '🏆', '🔥', '✨'];

const CONFETTI = ['#F5B83D', '#34D399', '#8FE0B6', '#38BDF8', '#F472B6', '#A78BFA', '#FB923C'];

const css = (v: Record<string, string | number>) => v as React.CSSProperties;
const ms = (n: number) => `${Math.round(n)}ms`;
/** Fixed scatter, 0..1: every play looks the same and nothing jumps on a re-render. */
const at = (i: number, k = 0) => {
  const v = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

function useScreen() {
  const read = () => ({ w: window.innerWidth, h: window.innerHeight });
  const [size, set] = React.useState(read);
  React.useEffect(() => {
    const on = () => set(read());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return size;
}

/** The official logo (LOGO_GEOMETRY), drawn as the gold light flies in; it lands where the arms meet. */
function LightLogo({ size, land }: { size: number; land: number }) {
  const G = LOGO_GEOMETRY;
  const v = logoVariant('midnight');
  const id = React.useId().replace(/:/g, '');
  return (
    <div className="wg-logo" style={css({ width: size, height: size, '--land': ms(land) })}>
      <div className="wg-logo-glow" />
      <div className="wg-gyro" />
      <div className="wg-gyro wg-gyro-2" />
      <div className="wg-ring" />
      <div className="wg-ring wg-ring-2" />
      <div className="wg-logo-turn">
        {/* The logo's thickness, seen only while it turns. */}
        {[5, 4, 3, 2, 1].map((z) => (
          <svg
            key={z}
            viewBox={G.viewBox}
            className="wg-logo-side"
            style={{ transform: `translateZ(${-z * 2.4}px)` }}
          >
            {[G.left, G.right].map((f) => (
              <g key={f.body} stroke={z === 5 ? '#04241a' : '#0a4a37'} fill="none">
                <path d={f.body} strokeWidth={G.width} strokeLinecap="round" />
                <circle
                  {...f.head}
                  className="wg-head"
                  fill={z === 5 ? '#04241a' : '#0a4a37'}
                  stroke="none"
                />
              </g>
            ))}
          </svg>
        ))}
        <svg viewBox={G.viewBox} className="wg-logo-face">
          <defs>
            <mask id={`c${id}`} maskUnits="userSpaceOnUse" width="120" height="120">
              {[G.left, G.right].map((f) => (
                <g key={f.body} stroke="#fff" fill="none">
                  <path d={f.body} strokeWidth={G.width} strokeLinecap="round" />
                  <circle {...f.head} fill="#fff" stroke="none" />
                </g>
              ))}
            </mask>
            <linearGradient id={`l${id}`} gradientUnits="userSpaceOnUse" {...G.leftGradient}>
              <stop offset="0" stopColor={v.left[0]} />
              <stop offset="1" stopColor={v.left[1]} />
            </linearGradient>
            <linearGradient id={`r${id}`} gradientUnits="userSpaceOnUse" {...G.rightGradient}>
              <stop offset="0" stopColor={v.right[0]} />
              <stop offset="1" stopColor={v.right[1]} />
            </linearGradient>
            <linearGradient id={`s${id}`}>
              <stop offset="0" stopColor="#fff" stopOpacity="0" />
              <stop offset=".5" stopColor="#fff" stopOpacity=".6" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
          </defs>
          {(['left', 'right'] as const).map((side) => (
            <g key={side}>
              <path
                className="wg-c"
                d={G[side].body}
                pathLength={100}
                stroke={`url(#${side[0]}${id})`}
                strokeWidth={G.width}
                strokeLinecap="round"
                fill="none"
              />
              <path className="wg-trace" d={G[side].body} pathLength={100} />
              <circle className="wg-head" {...G[side].head} fill={`url(#${side[0]}${id})`} />
            </g>
          ))}
          <g className="wg-head" fill="none">
            <path d={G.link.body} stroke={`url(#l${id})`} strokeWidth={G.width} />
            <circle {...G.link.hand} fill={`url(#l${id})`} />
          </g>
          <g mask={`url(#c${id})`}>
            <rect
              className="wg-sheen"
              x="-60"
              y="-20"
              width="42"
              height="160"
              fill={`url(#s${id})`}
              transform="skewX(-14)"
            />
          </g>
        </svg>
      </div>
      <div className="wg-comet-at">
        {Array.from({ length: 12 }, (_, i) => (
          <span key={i} className="wg-comet-x" style={css({ '--lag': ms(i * 16) })}>
            <i style={css({ '--s': 1 - i * 0.075, opacity: i ? 0.55 - i * 0.04 : 1 })} />
          </span>
        ))}
        {Array.from({ length: 16 }, (_, i) => (
          <b
            key={i}
            className="wg-burst"
            style={css({
              '--turn': `${i * 22.5}deg`,
              '--far': `${size * (0.45 + at(i) * 0.5)}px`,
              background: ['#F5B83D', '#8FE0B6', '#34D399', '#FFE7A8'][i % 4]!,
            })}
          />
        ))}
      </div>
    </div>
  );
}

/** Letters (or a whole name, where letters join) rising out of a blur, in brand colours. */
function Shine({ text, delay, step = 45 }: { text: string; delay: number; step?: number }) {
  const parts = canSplitLetters(text) ? [...text] : [text];
  const n = parts.length;
  return (
    <span className="wg-shine" dir="auto" style={css({ '--len': Math.max(6, [...text].length) })}>
      <span className="sr-only">{text}</span>
      {parts.map((c, i) => (
        <span
          key={i}
          aria-hidden
          style={css({
            animationDelay: `${ms(delay + i * step)}, ${ms(delay + n * step + 250)}`,
            backgroundSize: `${n * 100}% 100%`,
            '--p': n > 1 ? `${(i / (n - 1)) * 100}%` : '0%',
          })}
        >
          {c}
        </span>
      ))}
    </span>
  );
}

/** Words appearing one after another; full sentences stay readable to screen readers. */
function Words({
  text,
  delay,
  step = 70,
  className,
}: {
  text: string;
  delay: number;
  step?: number;
  className?: string;
}) {
  return (
    <span className={className}>
      {text.split(' ').map((w, i) => (
        <React.Fragment key={i}>
          {i ? ' ' : null}
          <span className="wg-word" style={{ animationDelay: ms(delay + i * step) }}>
            {w}
          </span>
        </React.Fragment>
      ))}
    </span>
  );
}

export interface WelcomeShowProps {
  /** The first-time introduction, or the short one. */
  first: boolean;
  /** Asked once, when the greeting is about to appear: what is known by then. */
  plan: () => WelcomePlan;
  user: { displayName: string; avatarUrl: string | null };
  /** A festival whose theme is on: its colours and decoration join in. */
  season?: SeasonDef | null;
  /** Reduced motion: one still picture, fading in and out. */
  calm: boolean;
  dark: boolean;
  sound: boolean;
  onSound: (on: boolean) => void;
  onDone: () => void;
}

export function WelcomeShow(props: WelcomeShowProps) {
  const { first, user, season, calm, dark, sound, onSound } = props;
  const t = useT();
  const { w, h } = useScreen();
  const stage = welcomeStage(w, h);
  const early = WELCOME_TIMELINES[first ? 'first' : 'returning'];
  const latest = React.useRef(props);
  latest.current = props;
  const [plan, setPlan] = React.useState<WelcomePlan | null>(() => (calm ? props.plan() : null));
  const [leaving, setLeaving] = React.useState<'end' | 'skip' | null>(null);
  const time = WELCOME_TIMELINES[plan?.variant ?? (first ? 'first' : 'returning')];

  // The logo is the same for everyone; who the greeting is for is settled when it begins.
  React.useEffect(() => {
    if (calm) return;
    const id = setTimeout(() => setPlan(latest.current.plan()), early.greet);
    return () => clearTimeout(id);
  }, [calm, early.greet]);
  React.useEffect(() => {
    if (!plan) return;
    const id = setTimeout(
      () => setLeaving((l) => l ?? 'end'),
      calm ? WELCOME_CALM_MS - 400 : time.exit - time.greet,
    );
    return () => clearTimeout(id);
  }, [plan, calm, time.exit, time.greet]);
  const out = leaving === 'skip' || calm ? WELCOME_SKIP_MS : time.end - time.exit;
  React.useEffect(() => {
    if (!leaving) return;
    const id = setTimeout(() => latest.current.onDone(), out);
    return () => clearTimeout(id);
  }, [leaving, out]);
  // In place the moment the picture is: on a busy phone a key would get lost before an effect runs.
  React.useLayoutEffect(() => {
    // Any key except the ones that move to, or press, the two buttons.
    const key = (e: KeyboardEvent) => {
      if (['Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      if ((e.target as HTMLElement | null)?.closest?.('[data-welcome-controls]')) return;
      setLeaving((l) => l ?? 'skip');
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  const { center, nodes, you, logo, node, photo } = stage;
  const move = calm ? null : early;
  const party = !calm && (plan?.variant === 'birthday' || plan?.variant === 'achievement');
  return (
    <div
      className="wg"
      data-testid="welcome-greeting"
      data-variant={plan?.variant ?? (first ? 'first' : 'returning')}
      data-look={dark ? 'dark' : 'light'}
      data-calm={calm ? '' : undefined}
      data-leaving={leaving ?? undefined}
      onClick={() => setLeaving((l) => l ?? 'skip')}
      style={css({
        '--out': ms(out),
        // The middle of the logo on the screen: the app opens from there.
        '--cy': `${Math.round((h - stage.height - stage.words) / 2 + center.y)}px`,
        '--total': ms(calm ? WELCOME_CALM_MS : time.end),
        ...(season ? { '--wg-a': season.colors[0], '--wg-b': season.colors[1] } : {}),
      })}
    >
      <div className="wg-sky" aria-hidden>
        <i />
        <i />
        <i />
        {calm
          ? null
          : Array.from({ length: 4 }, (_, i) => (
              <span
                key={i}
                className="wg-trail"
                style={css({ top: `${[2, 20, 70, 88][i]}%`, animationDelay: ms(i * 620 + 150) })}
              />
            ))}
        {calm
          ? null
          : Array.from({ length: w < 640 ? 18 : 30 }, (_, i) => (
              <b
                key={i}
                style={css({
                  left: `${at(i) * 100}%`,
                  top: `${at(i, 1) * 100}%`,
                  '--s': `${2 + at(i, 2) * 4}px`,
                  '--far': `${-40 - at(i, 3) * 120}px`,
                  animationDuration: `${2.6 + at(i, 4) * 3}s`,
                  animationDelay: `${-at(i, 5) * 4}s`,
                })}
              />
            ))}
        {/* Soft out-of-focus lights, near and far. */}
        {Array.from({ length: 9 }, (_, i) => (
          <em
            key={i}
            style={css({
              left: `${at(i, 6) * 100}%`,
              top: `${at(i, 7) * 100}%`,
              '--s': `${26 + at(i, 8) * 90}px`,
              '--far': `${(at(i, 9) - 0.5) * 220}px`,
              animationDelay: `${-at(i) * 6}s`,
            })}
          />
        ))}
      </div>
      <div className="wg-floor" aria-hidden />
      {season ? <SeasonScene season={season} motion={calm ? 'off' : 'full'} /> : null}

      <div className="wg-scene">
        <div
          className="wg-stage"
          style={css({
            width: stage.width,
            height: stage.height,
            '--node': `${node}px`,
            '--label': `${stage.label}px`,
          })}
          aria-hidden
        >
          <svg className="wg-links" viewBox={`0 0 ${stage.width} ${stage.height}`}>
            <defs>
              <linearGradient id="wg-orbit" x1="0" x2="1">
                <stop offset="0" stopColor="#8FE0B6" stopOpacity=".1" />
                <stop offset=".5" stopColor="#F5B83D" stopOpacity=".6" />
                <stop offset="1" stopColor="#8FE0B6" stopOpacity=".1" />
              </linearGradient>
            </defs>
            <ellipse
              className="wg-orbit"
              cx={center.x}
              cy={center.y}
              rx={stage.rx}
              ry={stage.ry}
              pathLength={100}
              style={{ animationDelay: ms(move ? move.nodes - 350 : 0) }}
            />
            {calm ? null : (
              <ellipse
                className="wg-runner"
                cx={center.x}
                cy={center.y}
                rx={stage.rx}
                ry={stage.ry}
                pathLength={100}
                style={{ animationDelay: ms(early.nodes + 600) }}
              />
            )}
            {[...nodes, you].map((p, i) => {
              const d = welcomeLink(center, p);
              const delay = move
                ? i === nodes.length
                  ? move.greet
                  : move.nodes + i * move.nodeGap - 220
                : 0;
              return (
                <g key={i}>
                  <path
                    className="wg-link"
                    d={d}
                    pathLength={100}
                    style={{ animationDelay: ms(delay) }}
                  />
                  {calm ? null : (
                    <path
                      className="wg-pulse"
                      d={d}
                      pathLength={100}
                      style={{ animationDelay: ms(delay + 500) }}
                    />
                  )}
                </g>
              );
            })}
          </svg>
          {WELCOME_NODES.map((n, i) => {
            const Icon = ICONS[n.id];
            const p = nodes[i]!;
            const delay = move ? move.nodes + i * move.nodeGap : 0;
            return (
              <div
                key={n.id}
                className="wg-node"
                style={css({
                  left: p.x,
                  top: p.y,
                  '--dx': `${center.x - p.x}px`,
                  '--dy': `${center.y - p.y}px`,
                  '--d': ms(delay),
                  '--c1': n.colors[0],
                  '--c2': n.colors[1],
                })}
              >
                <div className="wg-node-in">
                  <div className="wg-node-float" style={{ animationDelay: `${-at(i) * 3}s` }}>
                    <span className="wg-tile">
                      <Icon />
                    </span>
                    {stage.label ? <span className="wg-label">{t(n.label)}</span> : null}
                  </div>
                  {calm || !stage.label ? null : <span className="wg-spark">{SPARKS[i]}</span>}
                </div>
              </div>
            );
          })}
          {plan ? (
            <div
              className="wg-you"
              style={css({
                left: you.x,
                top: you.y,
                '--dy': `${center.y - you.y}px`,
                width: photo,
                height: photo,
              })}
            >
              <span className="wg-you-ring" />
              <Avatar
                name={user.displayName}
                src={user.avatarUrl ?? undefined}
                className="!size-full"
              />
            </div>
          ) : null}
          <div className="wg-logo-at" style={{ left: center.x, top: center.y }}>
            <LightLogo size={logo} land={early.logo} />
          </div>
          {party ? (
            <div className="wg-party" style={{ left: center.x, top: center.y }}>
              {Array.from({ length: 48 }, (_, i) => (
                <b
                  key={i}
                  style={css({
                    '--x': `${Math.cos(i * 0.42) * (0.25 + at(i) * 0.75) * stage.width * 0.55}px`,
                    '--y': `${-stage.height * (0.12 + at(i, 1) * 0.5)}px`,
                    '--fall': `${stage.height * (0.45 + at(i, 2) * 0.5)}px`,
                    '--r': `${(at(i, 3) - 0.5) * 1400}deg`,
                    background: CONFETTI[i % CONFETTI.length]!,
                    borderRadius: i % 3 ? 2 : 9,
                    animationDelay: ms(150 + at(i, 4) * 200 + (i % 2) * 900),
                  })}
                />
              ))}
            </div>
          ) : null}
        </div>

        <div className="wg-words" role="status" aria-live="polite" style={{ height: stage.words }}>
          {early.brand !== null && !calm ? (
            <div
              className="wg-line"
              style={css({ '--in': ms(early.brand), '--hold': ms(early.greet - early.brand) })}
            >
              <p className="wg-brand">
                {rich(t('Welcome to {name}'), {
                  name: <Shine text="SampConnect" delay={early.brand + 120} step={48} />,
                })}
              </p>
              <Words
                className="wg-sub"
                text={t('Connect. Communicate. Collaborate. Celebrate.')}
                delay={early.brand + 750}
                step={190}
              />
            </div>
          ) : null}
          {plan ? (
            <div
              className="wg-line"
              data-stay={time.finale === null || calm ? '' : undefined}
              style={css({ '--in': '0ms', '--hold': ms((time.finale ?? 0) - time.greet) })}
            >
              <p className="wg-hello">
                {rich(welcomeHello(plan, t), {
                  name: <Shine text={plan.first} delay={220} />,
                })}
              </p>
              <Words
                className="wg-sub"
                text={
                  first && calm ? t('Your space. Your people. Your SampConnect.') : t(plan.line)
                }
                delay={650}
              />
              {plan.chip ? (
                <span className="wg-chip">
                  <span aria-hidden>{plan.chip.emoji}</span> {plan.chip.text}
                </span>
              ) : null}
            </div>
          ) : null}
          {plan && time.finale !== null && !calm ? (
            <div
              className="wg-line"
              data-stay=""
              style={css({ '--in': ms(time.finale - time.greet) })}
            >
              <Words
                className="wg-finale"
                text={t('Your space. Your people. Your SampConnect.')}
                delay={time.finale - time.greet + 100}
                step={110}
              />
            </div>
          ) : null}
        </div>
      </div>

      {calm ? null : <span className="wg-portal" aria-hidden />}
      <div className="wg-controls" data-welcome-controls="" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={() => onSound(!sound)}
          aria-pressed={sound}
          aria-label={t('Welcome sound')}
          title={t('Welcome sound')}
          data-testid="welcome-sound"
        >
          {sound ? <Volume2 /> : <VolumeX />}
        </button>
        <button
          type="button"
          onClick={() => setLeaving((l) => l ?? 'skip')}
          data-testid="welcome-skip"
        >
          {t('Skip')} <SkipForward className="rtl:-scale-x-100" />
        </button>
      </div>
      <span className="wg-time" aria-hidden />
    </div>
  );
}
