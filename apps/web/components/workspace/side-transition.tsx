'use client';
import * as React from 'react';
import { BriefcaseBusiness, PartyPopper, Store } from 'lucide-react';
import { useT } from '@sampledge/i18n/react';
import { prefersReducedMotion } from '../section/section-identity';
import {
  SIDE_TRANSITION_MS,
  coverRadius,
  onSideTransition,
  sparkles,
  type SideTransition as Play,
} from '../../lib/side-transition';

/**
 * The picture played when a person taps Work | Connect (docs/navigation.md → "Switch
 * animation"). Connect: a warm colour burst from the switch with sparkles and a "Connect" chip.
 * Work: a clean accent sweep across the screen with a "Work" chip. Business: the same sweep in
 * teal. It is drawn over the app with pointer-events off, uses only transform and opacity (GPU,
 * no layout), runs once for ~0.6s and is skipped entirely with reduced motion (device setting or
 * Appearance → Motion). While it runs, html[data-side-switch] lets the menu entries cascade in.
 */
export function SideTransitionLayer() {
  const t = useT();
  const [play, setPlay] = React.useState<Play | null>(null);
  const [size, setSize] = React.useState({ w: 0, h: 0 });

  React.useEffect(
    () =>
      onSideTransition((p) => {
        if (prefersReducedMotion()) return;
        setSize({ w: window.innerWidth, h: window.innerHeight });
        setPlay(p);
      }),
    [],
  );

  React.useEffect(() => {
    if (!play) return;
    const root = document.documentElement;
    root.setAttribute('data-side-switch', play.to);
    const done = window.setTimeout(() => {
      root.removeAttribute('data-side-switch');
      setPlay((cur) => (cur?.id === play.id ? null : cur));
    }, SIDE_TRANSITION_MS[play.to] + 40);
    return () => {
      window.clearTimeout(done);
      root.removeAttribute('data-side-switch');
    };
  }, [play]);

  if (!play) return null;
  const ms = SIDE_TRANSITION_MS[play.to];
  const style = { '--sx-ms': `${ms}ms` } as React.CSSProperties;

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

  const business = play.to === 'business';
  const Icon = business ? Store : BriefcaseBusiness;
  return (
    <div
      key={play.id}
      aria-hidden
      data-testid="side-transition"
      data-to={play.to}
      className={business ? 'sc-sx sc-sx-work sc-sx-business' : 'sc-sx sc-sx-work'}
      style={style}
    >
      <div className="sc-sx-panel" />
      <div className="sc-sx-edge" />
      <div className="sc-sx-chip sc-sx-chip-work">
        <Icon className="size-5" aria-hidden />
        <span className="font-semibold">{business ? t('Business') : t('Work')}</span>
        <span className="sc-sx-tag">
          {business ? t('Customers, campaigns and sales') : t('Focus on what matters today')}
        </span>
      </div>
    </div>
  );
}
