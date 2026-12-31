import * as React from 'react';

/**
 * For an effect that empties a screen before it loads: whether it runs again for the same thing.
 * A section that was only out of sight (keep-sections.tsx) keeps what it showed meanwhile.
 */
export function useAgain() {
  const last = React.useRef<unknown>(undefined);
  return React.useCallback((what: unknown) => {
    const again = last.current === what;
    last.current = what;
    return again;
  }, []);
}
