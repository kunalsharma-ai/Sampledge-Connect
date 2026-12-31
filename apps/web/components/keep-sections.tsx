'use client';
import * as React from 'react';
import { SectionErrorBoundary } from './error-boundary';

/**
 * Sections that stay as they were left, so coming back shows them at once while they ask for
 * news in the background (docs/speed.md → Coming back). React's Activity stops their effects
 * (timers, sockets, listeners), as leaving a section always did.
 */
const KEPT = new Set([
  'network-home',
  'people',
  'jobs',
  'live-now',
  'community-posts',
  'benefits',
  'rankings',
  'streaks',
  'journey',
  'contacts',
  'learning',
  'games',
  'brain',
]);
/** These have whole other screens inside (a match, a book): kept only on the page marked so. */
const ONLY_MARKED = new Set(['learning', 'games', 'brain']);
const MOST = 4;
const TOO_OLD = 10 * 60_000;

/** What plays, streams or draws by itself must really close, and so must an open window. */
function mayKeep(id: string, body: HTMLElement | null) {
  if (!body || !KEPT.has(id)) return false;
  if (
    ONLY_MARKED.has(id) &&
    ![...body.querySelectorAll('[data-keep]')].some((el) => el.getClientRects().length)
  )
    return false;
  if (body.querySelector('canvas, video, audio, iframe')) return false;
  return !document.querySelector(
    '[role="dialog"]:not(:has(nav)):not([aria-hidden="true"]), [role="alertdialog"]',
  );
}

interface Place {
  id: string;
  key: string;
  node: React.ReactNode;
  left: number;
}

export function KeepSections({
  id,
  body,
  children,
}: {
  id: string;
  /** The box the section is drawn in. */
  body: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
}) {
  const [st, setSt] = React.useState<{ id: string; key: string; kept: Place[]; n: number }>({
    id,
    key: KEPT.has(id) ? `${id}:0` : 'live',
    kept: [],
    n: 1,
  });
  const last = React.useRef<React.ReactNode>(children);
  let now = st;
  if (st.id !== id) {
    const at = Date.now();
    const kept = st.kept.filter((p) => p.id !== st.id && at - p.left < TOO_OLD);
    if (mayKeep(st.id, body.current))
      kept.push({ id: st.id, key: st.key, node: last.current, left: at });
    const back = kept.find((p) => p.id === id);
    now = {
      id,
      // The other sections share one place, as Messages and Channels share their open chat.
      key: back?.key ?? (KEPT.has(id) ? `${id}:${st.n}` : 'live'),
      kept: kept.filter((p) => p !== back).slice(-MOST),
      n: st.n + 1,
    };
    setSt(now);
  }
  React.useEffect(() => {
    last.current = children;
  });
  return [
    ...now.kept.map((p) => (
      <React.Activity key={p.key} mode="hidden">
        <SectionErrorBoundary>{p.node}</SectionErrorBoundary>
      </React.Activity>
    )),
    <React.Activity key={now.key} mode="visible">
      <SectionErrorBoundary resetKey={id}>{children}</SectionErrorBoundary>
    </React.Activity>,
  ];
}
