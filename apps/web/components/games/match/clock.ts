import * as React from 'react';

/** The server's clock, counted on by this device. */
export function useClock(serverNow: number, every = 250) {
  const off = React.useMemo(() => serverNow - Date.now(), [serverNow]);
  const [, tick] = React.useReducer((x: number) => x + 1, 0);
  React.useEffect(() => {
    const id = setInterval(tick, every);
    return () => clearInterval(id);
  }, [every]);
  return Date.now() + off;
}
