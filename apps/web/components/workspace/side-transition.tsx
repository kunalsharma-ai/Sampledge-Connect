'use client';
import * as React from 'react';
import { BriefcaseBusiness, PartyPopper, Store } from 'lucide-react';
import { useT } from '@sampledge/i18n/react';
import { prefersReducedMotion } from '../section/section-identity';
import {
  coverRadius,
  onSideTransition,
  sideTransitionMs,
  sparkles,
  type SideTransition as Play,
} from '../../lib/side-transition';

/** Heights of the chart bars in the Business picture, in percent. */
const BUSINESS_BARS = [24, 38, 32, 54, 48, 70, 88];

/**
 * The picture played when a person taps Work | Connect (docs/navigation.md → "Switch
 * animation"). Connect: a warm colour burst from the switch with sparkles and a "Connect" chip.
 * Work: a clean accent sweep across the screen with a "Work" chip. Business: a teal burst with a
 * growing chart, a gold trend line and a "Business" chip. It is drawn over the app with pointer-events off, uses only transform and opacity (GPU,
 * no layout) and runs for ~0.6s on EVERY tap. With reduced motion (device setting or Appearance →
 * Motion) a gentle version plays instead: a soft colour wash and the chip fading, no movement.
 * While it runs, html[data-side-switch] lets the menu entries cascade in.
 *
 * Mounted ONCE per page (app/app/page.tsx), outside both accounts: a tap on Work | Connect often
 * hands the screen to the other mounted account, and a layer inside an account was hidden or
 * unmounted the moment the picture started, so it seemed to play only sometimes.
 */
export function SideTransitionLayer() {
  const t = useT();
  const [play, setPlay] = React.useState<(Play & { gentle: boolean }) | null>(null);
  const [size, setSize] = React.useState({ w: 0, h: 0 });

  React.useEffect(
    () =>
      onSideTransition((p) => {
        setSize({ w: window.innerWidth, h: window.innerHeight });
        setPlay({ ...p, gentle: prefersReducedMotion() });
      }),
    [],
  );

  React.useEffect(() => {
    if (!play) return;
    const root = document.documentElement;
    if (!play.gentle) {
      // A quick second tap to the same side keeps the same attribute value, so the menu cascade
      // would not restart: drop it, force a style pass, then set it again.
      root.removeAttribute('data-side-switch');
      void root.offsetWidth;
      root.setAttribute('data-side-switch', play.to);
    }
    const done = window.setTimeout(
      () => {
        root.removeAttribute('data-side-switch');
        setPlay((cur) => (cur?.id === play.id ? null : cur));
      },
      sideTransitionMs(play.to, play.gentle) + 40,
    );
    return () => {
      window.clearTimeout(done);
      root.removeAttribute('data-side-switch');
    };
  }, [play]);

  if (!play) return null;
  const ms = sideTransitionMs(play.to, play.gentle);
  const style = { '--sx-ms': `${ms}ms` } as React.CSSProperties;

  if (play.gentle) {
    const Icon =
      play.to === 'social' ? PartyPopper : play.to === 'business' ? Store : BriefcaseBusiness;
    const name =
      play.to === 'social' ? t('Connect') : play.to === 'business' ? t('Business') : t('Work');
    return (
      <div
        key={play.id}
        aria-hidden
        data-testid="side-transition"
        data-to={play.to}
        data-gentle=""
        className={`sc-sx sc-sx-gentle sc-sx-gentle-${play.to}`}
        style={style}
      >
        <div className="sc-sx-wash" />
        <div
          className={`sc-sx-chip ${play.to === 'social' ? 'sc-sx-chip-connect' : 'sc-sx-chip-work'}`}
        >
          <Icon className="size-5" aria-hidden />
          <span className="font-semibold">{name}</span>
        </div>
      </div>
    );
  }

  if (play.to === 'social') {
    const r = coverRadius(play.x, play.y, size.w, size.h);
    return (
      <div
        key={play.id}
        aria-hidden
        data-testid="side-transition"
        data-to="social"
        className="sc-sx sc-sx-connect"
        style={style}
      >
        <div
          className="sc-sx-burst"
          style={{ left: play.x, top: play.y, width: r * 2, height: r * 2 }}
        />
        <div
          className="sc-sx-ring"
          style={{ left: play.x, top: play.y, width: r * 2, height: r * 2 }}
        />
        {sparkles().map((s, i) => {
          const rad = (s.angle * Math.PI) / 180;
          return (
            <span
              key={i}
              className="sc-sx-spark"
              style={
                {
                  left: play.x,
                  top: play.y,
                  width: s.size,
                  height: s.size,
                  animationDelay: `${s.delay}ms`,
                  '--dx': `${Math.round(Math.cos(rad) * s.dist)}px`,
                  '--dy': `${Math.round(Math.sin(rad) * s.dist)}px`,
                } as React.CSSProperties
              }
            />
          );
        })}
        <div className="sc-sx-chip sc-sx-chip-connect">
          <PartyPopper className="size-5" aria-hidden />
          <span className="font-semibold">{t('Connect')}</span>
          <span className="sc-sx-tag">{t('Your People. Your Moments. Your World.')}</span>
        </div>
      </div>
    );
  }

  if (play.to === 'business') {
    const r = coverRadius(play.x, play.y, size.w, size.h);
    const circle = { left: play.x, top: play.y, width: r * 2, height: r * 2 };
    return (
      <div
        key={play.id}
        aria-hidden
        data-testid="side-transition"
        data-to="business"
        className="sc-sx sc-sx-business"
        style={style}
      >
        <div className="sc-sx-burst" style={circle} />
        <div className="sc-sx-ring" style={circle} />
        <div className="sc-sx-bars">
          {BUSINESS_BARS.map((h, i) => (
            <span key={i} style={{ height: `${h}%`, animationDelay: `${i * 26}ms` }} />
          ))}
        </div>
        <svg className="sc-sx-trend" viewBox="0 0 100 100" preserveAspectRatio="none">
          <path d="M8 78 L24 64 L38 70 L54 46 L68 52 L92 14" />
        </svg>
        <div className="sc-sx-chip sc-sx-chip-business">
          <Store className="size-5" aria-hidden />
          <span className="font-semibold">{t('Business')}</span>
          <span className="sc-sx-tag">{t('Customers, campaigns and sales')}</span>
        </div>
      </div>
    );
  }

  return (
    <div
      key={play.id}
      aria-hidden
      data-testid="side-transition"
      data-to="work"
      className="sc-sx sc-sx-work"
      style={style}
    >
      <div className="sc-sx-panel" />
      <div className="sc-sx-edge" />
      <div className="sc-sx-chip sc-sx-chip-work">
        <BriefcaseBusiness className="size-5" aria-hidden />
        <span className="font-semibold">{t('Work')}</span>
        <span className="sc-sx-tag">{t('Focus on what matters today')}</span>
      </div>
    </div>
  );
}
