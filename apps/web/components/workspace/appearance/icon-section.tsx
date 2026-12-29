'use client';
import * as React from 'react';
import { Check, Info, RotateCcw, Sparkles } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import {
  APP_ICONS,
  APP_ICON_ANIMATED_GROUPS,
  APP_ICON_GROUPS,
  APP_ICON_GROUP_LABELS,
  DEFAULT_APP_ICON,
  appIconById,
  isAppIconId,
  type AppIconId,
} from '@sampledge/contracts';
import { appIconSvg } from '@sampledge/design-tokens';
import { Button, cn, setLogoLook, useToast } from '@sampledge/ui';
import { useAppearance } from '@/lib/appearance';
import { rememberAppIcon } from '@/lib/app-icon';
import { DesktopAppPanel, DesktopPreview } from './desktop-app';
import { Block } from './controls';

const svgUrl = (id: string, size = 64, animate = false) =>
  `data:image/svg+xml,${encodeURIComponent(appIconSvg(id, { size, animate }))}`;

/**
 * An icon as an <img> (from the same SVG the phone and web icons are made from). Living colours
 * icons play their colour animation unless reduced motion is on.
 */
export function AppIcon({
  id,
  size = 64,
  className,
  still,
}: {
  id: string;
  size?: number;
  className?: string;
  still?: boolean;
}) {
  const reduce = useReducedMotion();
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={svgUrl(id, size * 2, !still && !reduce)}
      width={size}
      height={size}
      alt=""
      className={cn('shrink-0 drop-shadow-md', className)}
      draggable={false}
    />
  );
}

/**
 * Uses your app icon on this computer: this tab, the installed desktop app (taskbar, dock,
 * Start menu and shortcuts, through the install manifest), the Apple touch icon and browser
 * notifications. Follows your synced choice live, in both the work and personal accounts.
 */
export function useAppIconFavicon() {
  const { appearance } = useAppearance();
  const id = isAppIconId(appearance.appIcon) ? appearance.appIcon : DEFAULT_APP_ICON;
  React.useEffect(() => {
    applyWebIcon(id);
    // The logo inside the app wears the same colours.
    setLogoLook(id);
    return () => setLogoLook(null);
  }, [id]);
}

export function applyWebIcon(id: AppIconId) {
  if (typeof document === 'undefined') return;
  // The fixed addresses answer from this cookie, also when the browser itself checks the
  // installed app for a new icon (lib/app-icon.ts).
  rememberAppIcon(id);
  const head = document.head;
  // `?icon=` only skips the browser's cached copy of the old icon.
  const q = `?icon=${id}`;
  const icons = head.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]');
  if (!icons.length) {
    const el = document.createElement('link');
    el.rel = 'icon';
    head.appendChild(el);
  }
  head.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]').forEach((l) => {
    l.href = `/app-icon/svg${q}`;
    l.type = 'image/svg+xml';
  });
  head.querySelectorAll<HTMLLinkElement>('link[rel="apple-touch-icon"]').forEach((l) => {
    l.href = `/app-icon/180${q}`;
  });
  let manifest = head.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (!manifest) {
    manifest = document.createElement('link');
    manifest.rel = 'manifest';
    head.appendChild(manifest);
  }
  manifest.crossOrigin = 'use-credentials';
  manifest.href = `/manifest.webmanifest${q}`;
}

export function AppIconSection() {
  const { appearance, choose } = useAppearance();
  const { toast } = useToast();
  const active = isAppIconId(appearance.appIcon) ? appearance.appIcon : DEFAULT_APP_ICON;
  const [sel, setSel] = React.useState<AppIconId>(active);
  React.useEffect(() => setSel(active), [active]);
  const s = appIconById(sel);
  const apply = (id: AppIconId) => {
    choose({ appIcon: id === DEFAULT_APP_ICON ? null : id });
    toast({
      title:
        id === DEFAULT_APP_ICON ? 'Original icon restored' : `${appIconById(id).name} icon applied`,
      description:
        'This tab uses it now, on every computer you’re signed in on. An installed desktop app picks it up the next time it opens. On your phone, choose it in the SampConnect app.',
      tone: 'success',
    });
  };
  return (
    <div>
      <div
        className="mb-6 grid gap-4 rounded-2xl border border-border p-4 md:grid-cols-[220px_1fr] xl:grid-cols-[220px_1fr_300px]"
        data-testid="icon-preview"
      >
        {/* A home screen with the icon. */}
        <div
          className="relative mx-auto flex h-[260px] w-[180px] flex-col items-center overflow-hidden rounded-[28px] border-4 border-[#111] p-4"
          style={{ background: 'linear-gradient(160deg,#1e3a8a,#7c3aed 60%,#f472b6)' }}
          aria-label={`Home screen preview with the ${s.name} icon`}
          role="img"
        >
          <span className="mb-3 text-[10px] font-semibold text-white/80">9:41</span>
          <div className="grid grid-cols-3 gap-x-3 gap-y-2.5">
            {['#34D399', '#60A5FA', '#FBBF24', '#F87171', null, '#A78BFA'].map((c, i) =>
              c ? (
                <span key={i} className="flex flex-col items-center gap-1">
                  <span className="size-10 rounded-[11px] opacity-80" style={{ background: c }} />
                  <span className="h-1 w-7 rounded bg-white/40" />
                </span>
              ) : (
                <span key={i} className="flex flex-col items-center gap-1">
                  <AppIcon id={sel} size={40} className="rounded-[11px]" />
                  <span className="text-[8px] font-medium text-white">SampConnect</span>
                </span>
              ),
            )}
          </div>
        </div>
        <div className="flex flex-col">
          <span className="flex items-center gap-3">
            <AppIcon id={sel} size={72} />
            <span>
              <span className="block text-h3 text-text">{s.name}</span>
              <span className="block text-meta text-text-muted">{s.description}</span>
              {sel === active ? (
                <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] text-accent">
                  <Check className="size-3" aria-hidden /> In use
                </span>
              ) : null}
            </span>
          </span>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={() => apply(sel)} disabled={sel === active} data-testid="apply-icon">
              Use this icon
            </Button>
            <Button
              variant="secondary"
              onClick={() => apply(DEFAULT_APP_ICON)}
              disabled={active === DEFAULT_APP_ICON}
              data-testid="restore-icon"
            >
              <RotateCcw className="size-4" aria-hidden /> Restore original
            </Button>
          </div>
          <p className="mt-4 flex gap-2 rounded-xl bg-surface-sunken p-3 text-meta text-text-muted">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              Your choice is saved to your account and follows you live to every computer you’re
              signed in on, in your work and personal accounts. <strong>On computers</strong> it
              changes the SampConnect logo inside the app, the browser tab, notifications and the
              installed SampConnect desktop app’s icon (taskbar, dock, Start menu, desktop
              shortcut); see Desktop app below. <strong>On iPhone and Android</strong>, choose it in
              the SampConnect app: the home-screen icon changes on that phone (iPhone shows a short
              confirmation; some Android launchers take a moment).
            </span>
          </p>
        </div>
        <DesktopPreview id={sel} />
      </div>
      <DesktopAppPanel active={active} />
      {APP_ICON_GROUPS.map((g) => (
        <Block key={g} title={APP_ICON_GROUP_LABELS[g]}>
          {APP_ICON_ANIMATED_GROUPS.includes(g) ? (
            <p className="mb-3 flex items-center gap-1.5 text-meta text-text-muted">
              <Sparkles className="size-4 text-accent" aria-hidden />
              These colours move inside SampConnect. Phones and browsers only allow still
              home-screen icons, so there it shows its first colours.
            </p>
          ) : null}
          <div
            className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6"
            role="radiogroup"
            aria-label={APP_ICON_GROUP_LABELS[g]}
          >
            {APP_ICONS.filter((i) => i.group === g).map((i) => (
              <button
                key={i.id}
                type="button"
                role="radio"
                aria-checked={sel === i.id}
                data-testid={`icon-${i.id}`}
                onClick={() => setSel(i.id)}
                onDoubleClick={() => apply(i.id)}
                title={i.description}
                className={cn(
                  'relative flex flex-col items-center gap-1.5 rounded-xl border-2 p-3 text-center transition-[transform,border-color] hover:-translate-y-0.5',
                  sel === i.id
                    ? 'border-accent bg-accent-soft'
                    : 'border-transparent hover:border-border',
                )}
              >
                <AppIcon id={i.id} size={56} />
                <span className="text-meta font-medium text-text">{i.name}</span>
                <span className="line-clamp-2 text-[11px] leading-tight text-text-subtle">
                  {i.description}
                </span>
                {active === i.id ? (
                  <span className="absolute right-1.5 top-1.5 flex size-5 items-center justify-center rounded-full bg-accent text-accent-fg">
                    <Check className="size-3" aria-label="In use" />
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        </Block>
      ))}
    </div>
  );
}
