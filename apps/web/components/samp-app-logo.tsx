'use client';
import * as React from 'react';
import {
  SAMP_APP_BRANDS,
  partnerApp,
  sampAppAssets,
  sampAppKey,
  type PartnerAppInfo,
  type SampAppKey,
} from '@sampledge/contracts';
import { THEMES } from '@sampledge/design-tokens';
import { cn } from '@sampledge/ui';
import { usePartnerApps } from '../lib/partner-apps';
import { LogoMark } from './brand';

/**
 * Light/dark and the app's own "Reduce motion" setting, read from <html> (the theme script
 * sets them before paint, on every page: workspace, console and public site alike).
 */
function snapshot(): string {
  const root = document.documentElement;
  const scheme = root.style.colorScheme;
  const id = root.getAttribute('data-theme') as keyof typeof THEMES | null;
  const dark = scheme ? scheme === 'dark' : id ? THEMES[id]?.mode === 'dark' : false;
  return `${dark ? 'd' : 'l'}${root.getAttribute('data-motion') === 'reduced' ? 'r' : ''}`;
}
function subscribe(cb: () => void) {
  const o = new MutationObserver(cb);
  o.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['style', 'data-theme', 'data-motion'],
  });
  return () => o.disconnect();
}
function useDocLook() {
  const s = React.useSyncExternalStore(subscribe, snapshot, () => 'l');
  return { dark: s[0] === 'd', reduced: s.includes('r') };
}

export interface SampAppLogoProps {
  /** A key, name, provider id or logo path: `sampforce`, `SampBidX`, `sampledge.samptrek`... */
  app: SampAppKey | string;
  /** `icon` = the animated mark; `logo` = mark + name + tagline. */
  variant?: 'icon' | 'logo';
  /** Height in px (an icon is square; a logo is as wide as its artwork). */
  size?: number;
  /** Icon on a soft tile, for cards and lists. */
  tile?: boolean;
  /** Pop in when first shown (staggered by `delay` ms). */
  entrance?: boolean;
  delay?: number;
  /** Lift and glow on hover (also when a parent `.group` is hovered). */
  hover?: boolean;
  /** Force the still picture. */
  still?: boolean;
  /** Override light/dark: `dark` = the variant made for dark backgrounds. */
  on?: 'dark' | 'light';
  /** An app with no logo shows its first letter on its colour (otherwise nothing). */
  initial?: boolean;
  /** Hide from screen readers when the name is written right next to it. */
  decorative?: boolean;
  className?: string;
}

/**
 * The official, animated logo of a Sampledge app (SampForce, SampCrew, SampCode, SampBidx,
 * SampTrek, Talk2Tax, Samp360 DIY, MADP, SampBuzz). The SVGs animate themselves and go still when the device asks for less
 * motion; when the person turned motion off in Appearance the still PNG is shown instead. Its
 * box has a fixed size, so nothing moves around it while it loads. Unknown apps render nothing:
 * check with `sampAppKey` first when a fallback is needed.
 */
export function SampAppLogo({
  app,
  variant = 'icon',
  size = 40,
  tile = false,
  entrance = true,
  delay = 0,
  hover = true,
  still = false,
  on,
  decorative = false,
  initial = false,
  className,
}: SampAppLogoProps) {
  const look = useDocLook();
  const listed = usePartnerApps();
  const official = sampAppKey(app);
  const own = listed.find((a) => a.key === app) ?? listed.find((a) => a.key === official);
  // An app added in the Console whose name only resembles an official one never borrows its logo.
  const key = own && own.key !== official ? null : official;
  if (variant === 'icon' && own?.logo)
    return (
      <UploadedLogo
        key={own.logo}
        app={own}
        size={size}
        decorative={decorative}
        className={className}
      />
    );
  if (!key)
    return initial || own ? (
      <InitialMark
        app={own ?? partnerApp(app)}
        size={size}
        decorative={decorative}
        className={className}
      />
    ) : null;
  const b = SAMP_APP_BRANDS[key];
  // Only a mark was supplied for this app: the mark, with the name written beside it.
  if (variant === 'logo' && !b.logoAspect)
    return (
      <span
        className={cn('inline-flex items-center gap-2', className)}
        role={decorative ? undefined : 'img'}
        aria-label={decorative ? undefined : `${b.name} by Sampledge`}
        aria-hidden={decorative || undefined}
      >
        <SampAppLogo {...{ app: key, size, entrance, delay, hover, still, on }} decorative />
        <span className="font-display font-bold text-text" style={{ fontSize: size * 0.5 }}>
          {b.name}
        </span>
      </span>
    );
  const files = sampAppAssets(key);
  const tone = on ?? (look.dark ? 'dark' : 'light');
  const logo = variant === 'logo';
  const small = !logo && size < 24 ? files.small : null;
  const isStill = still || look.reduced || !!small;
  const animated = logo ? files.logo[tone] : files.icon;
  const pic = small ?? (logo ? files.logoStill[tone] : files.iconStill);
  const width = logo ? Math.round(size * b.logoAspect!) : size;
  const inner = tile ? Math.round(size * 0.9) : size;
  const innerW = logo ? width : inner;
  return (
    <span
      className={cn(
        'sc-app-logo',
        tile && 'sc-app-logo--tile',
        entrance && 'sc-app-logo--in',
        hover && 'sc-app-logo--hover',
        className,
      )}
      style={
        {
          width,
          height: size,
          '--sc-app-glow': b.glow,
          '--sc-app-delay': `${delay}ms`,
        } as React.CSSProperties
      }
      data-app={key}
      aria-hidden={decorative || undefined}
    >
      <picture>
        {isStill ? null : <source media="(prefers-reduced-motion: reduce)" srcSet={pic} />}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={isStill ? pic : animated}
          alt={decorative ? '' : logo ? `${b.name} by Sampledge` : `${b.name} logo`}
          width={innerW}
          height={logo ? size : inner}
          style={{ width: innerW, height: logo ? size : inner }}
          decoding="async"
          draggable={false}
        />
      </picture>
    </span>
  );
}

interface MarkProps {
  app: PartnerAppInfo;
  size: number;
  decorative: boolean;
  className?: string;
}

/** An app of the list with whatever it has: its uploaded logo, the official one, or its first letter. */
export function PartnerAppMark({ app, size }: { app: PartnerAppInfo; size: number }) {
  if (app.logo) return <UploadedLogo key={app.logo} app={app} size={size} decorative />;
  if (sampAppKey(app.key) === app.key) {
    const files = sampAppAssets(app.key as SampAppKey);
    return (
      <picture className="block" style={{ width: size, height: size }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={(size < 24 && files.small) || files.iconStill}
          alt=""
          width={size}
          height={size}
        />
      </picture>
    );
  }
  return <InitialMark app={app} size={size} decorative />;
}

/** A logo uploaded in the SampConnect Console (docs/app-chats.md → Adding an app). */
function UploadedLogo({ app, size, decorative, className }: MarkProps) {
  const [failed, setFailed] = React.useState(false);
  if (failed)
    return <InitialMark app={app} size={size} decorative={decorative} className={className} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={app.logo!}
      alt={decorative ? '' : `${app.name} logo`}
      aria-hidden={decorative || undefined}
      data-app={app.key}
      width={size}
      height={size}
      className={cn('shrink-0 object-contain', className)}
      style={{ width: size, height: size, borderRadius: size * 0.22 }}
      decoding="async"
      draggable={false}
      onError={() => setFailed(true)}
    />
  );
}

/** An app without a logo: its first letter on its colour. */
function InitialMark({ app, size, decorative, className }: MarkProps) {
  return (
    <span
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : app.name}
      aria-hidden={decorative || undefined}
      data-app={app.key}
      className={cn(
        'grid shrink-0 place-items-center font-display font-bold text-white',
        className,
      )}
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.24,
        fontSize: size * 0.58,
        lineHeight: 1,
        background: `linear-gradient(135deg, ${app.colors[0]}, ${app.colors[1]})`,
      }}
    >
      {app.name
        .replace(/^samp(?=.)/i, '')
        .charAt(0)
        .toUpperCase()}
    </span>
  );
}

/** The app's name with its animated icon in front, for inline mentions and chips. */
export function SampAppName({
  app,
  size = 18,
  className,
  children,
}: {
  app: string;
  size?: number;
  className?: string;
  children?: React.ReactNode;
}) {
  const key = sampAppKey(app);
  return (
    <span className={cn('inline-flex items-center gap-1.5 align-middle', className)}>
      {key ? <SampAppLogo app={key} size={size} entrance={false} decorative /> : null}
      <span className="min-w-0 truncate">
        {children ?? (key ? SAMP_APP_BRANDS[key].name : app)}
      </span>
    </span>
  );
}

/**
 * "SampConnect ⇄ app" banner for connect screens: both logos with light flowing between them
 * (both ways once connected). Still under reduced motion.
 */
export function SampConnectLink({
  app,
  connected = false,
  className,
}: {
  app: string;
  connected?: boolean;
  className?: string;
}) {
  const key = sampAppKey(app);
  if (!key) return null;
  const b = SAMP_APP_BRANDS[key];
  return (
    <div
      className={cn(
        'sc-app-link flex items-center justify-center gap-3 rounded-2xl border border-border bg-surface-raised/60 px-4 py-3 sm:gap-5',
        connected && 'sc-app-link--on',
        className,
      )}
      style={{ '--sc-app-glow': b.glow } as React.CSSProperties}
      role="img"
      aria-label={`SampConnect ${connected ? 'connected to' : 'connecting to'} ${b.name}`}
    >
      <LogoMark className="sc-app-logo--in size-11 shrink-0" />
      <span className="sc-app-link__wire" aria-hidden>
        <i />
        <i />
        <i />
      </span>
      <SampAppLogo app={key} variant="logo" size={44} delay={120} hover={false} decorative />
    </div>
  );
}
