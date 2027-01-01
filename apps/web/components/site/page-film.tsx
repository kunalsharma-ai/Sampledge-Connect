'use client';
import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import './page-film.css';

/**
 * From page to page like a film: the gold dot of the logo grows from where you pressed until it
 * fills the window and shows the name of the next page, then flies up into the logo.
 * It never takes a press away from the page, a slow page never waits behind it for long, and
 * with reduced motion links simply open.
 */
const COVER_MS = 380;
const GIVE_UP_MS = 3500;
const EVENT = 'sc-page-film';
interface Scene {
  href: string;
  title: string;
  x: number;
  y: number;
}

const calm = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
  document.documentElement.dataset.motion === 'reduced';

/** A link between public pages. `film` is the name shown while the next page opens. */
export function SiteLink({
  href,
  film,
  onClick,
  ...rest
}: Omit<React.ComponentProps<typeof Link>, 'href'> & { href: string; film?: string }) {
  const at = React.useRef({ x: 0, y: 0 });
  const path = usePathname();
  return (
    <Link
      {...rest}
      href={href}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        // A key press has no pointer: start from the middle of the link.
        at.current =
          e.clientX || e.clientY
            ? { x: e.clientX, y: e.clientY }
            : { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        onClick?.(e);
      }}
      onNavigate={(e) => {
        if (!film || href.split('#')[0] === path || calm()) return;
        e.preventDefault();
        window.dispatchEvent(
          new CustomEvent<Scene>(EVENT, { detail: { href, title: film, ...at.current } }),
        );
      }}
    />
  );
}

/** Draws the film between pages. Once, in the root layout; renders nothing until it is needed. */
export function PageFilm() {
  const router = useRouter();
  const path = usePathname();
  const [scene, setScene] = React.useState<Scene | null>(null);
  const [leaving, setLeaving] = React.useState<{ x: number; y: number } | null>(null);
  const timers = React.useRef<number[]>([]);
  const covered = React.useRef(false);

  React.useEffect(() => {
    const clear = () => {
      timers.current.forEach((n) => window.clearTimeout(n));
      timers.current = [];
    };
    const on = (e: Event) => {
      const s = (e as CustomEvent<Scene>).detail;
      clear();
      covered.current = true;
      setLeaving(null);
      setScene(s);
      router.prefetch(s.href);
      timers.current.push(
        window.setTimeout(() => router.push(s.href), COVER_MS),
        window.setTimeout(() => setScene(null), GIVE_UP_MS),
      );
    };
    window.addEventListener(EVENT, on);
    return () => {
      window.removeEventListener(EVENT, on);
      clear();
    };
  }, [router]);

  React.useEffect(() => {
    if (!covered.current) return;
    covered.current = false;
    const id = requestAnimationFrame(() => {
      const logo = document.querySelector('header .sc-logo, .sc-logo')?.getBoundingClientRect();
      setLeaving(
        logo && logo.width
          ? { x: logo.left + logo.width / 2, y: logo.top + logo.height / 2 }
          : { x: 40, y: 32 },
      );
    });
    const done = window.setTimeout(() => setScene(null), 620);
    return () => {
      cancelAnimationFrame(id);
      window.clearTimeout(done);
    };
  }, [path]);

  if (!scene) return null;
  return (
    <div
      className="sc-pagefilm"
      data-leaving={leaving ? '' : undefined}
      aria-hidden
      style={
        {
          '--x': `${scene.x}px`,
          '--y': `${scene.y}px`,
          '--lx': `${leaving?.x ?? 0}px`,
          '--ly': `${leaving?.y ?? 0}px`,
        } as React.CSSProperties
      }
    >
      <i />
      <p>{scene.title}</p>
    </div>
  );
}
