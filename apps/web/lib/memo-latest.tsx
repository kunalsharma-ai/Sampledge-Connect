'use client';
import * as React from 'react';

/**
 * React.memo for list rows whose event handlers are written inline (docs/navigation.md → Speed
 * rules). Handlers keep one identity and always call the newest version, so a row redraws only
 * when what it shows changed. Props named in `deep` are compared by content: chats read from the
 * device's database are new objects every time, even when nothing in them changed.
 *
 * Only for handlers that run on events. A function the row calls while drawing (a render prop)
 * would show old results, so don't use this there.
 */
export function memoLatest<P extends object>(
  Inner: React.ComponentType<P>,
  deep: (keyof P)[] = [],
): React.FunctionComponent<P> {
  const Row = React.memo(Inner, (a, b) => {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof P>;
    for (const k of keys) {
      if (Object.is(a[k], b[k])) continue;
      if (!deep.includes(k) || JSON.stringify(a[k]) !== JSON.stringify(b[k])) return false;
    }
    return true;
  }) as unknown as React.ComponentType<P>;

  function Latest(props: P) {
    const latest = React.useRef(props);
    React.useLayoutEffect(() => {
      latest.current = props;
    });
    const handlers = React.useRef(new Map<keyof P, unknown>());
    const stable = { ...props };
    for (const k of Object.keys(props) as (keyof P)[]) {
      if (typeof props[k] !== 'function') continue;
      let fn = handlers.current.get(k);
      if (!fn) {
        fn = (...args: unknown[]) => {
          const now = latest.current[k];
          return typeof now === 'function' ? now(...args) : undefined;
        };
        handlers.current.set(k, fn);
      }
      stable[k] = fn as P[keyof P];
    }
    return <Row {...stable} />;
  }
  Latest.displayName = `memoLatest(${Inner.displayName ?? Inner.name})`;
  return Latest;
}
