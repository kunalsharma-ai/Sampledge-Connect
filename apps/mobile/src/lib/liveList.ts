/**
 * Runs `work` one at a time. Asking again while it runs means once more afterwards, however often
 * it was asked: a sync that announces 200 changes re-reads the list twice, not 200 times.
 */
export function oneAtATime(work: () => Promise<void>): () => void {
  let running = false;
  let again = false;
  return () => {
    again = true;
    if (running) return;
    running = true;
    void (async () => {
      try {
        while (again) {
          again = false;
          await work().catch(() => undefined);
        }
      } finally {
        running = false;
      }
    })();
  };
}

/**
 * The new list with every unchanged item as the very same object as before (and the very same
 * list when nothing changed), so only the rows that really changed are drawn again.
 */
export function keepSame<T>(before: readonly T[], next: T[], keyOf: (item: T) => string): T[] {
  const old = new Map(before.map((x) => [keyOf(x), x]));
  let same = before.length === next.length;
  const out = next.map((x, i) => {
    const was = old.get(keyOf(x));
    const kept = was !== undefined && JSON.stringify(was) === JSON.stringify(x) ? was : x;
    if (kept !== before[i]) same = false;
    return kept;
  });
  return same ? (before as T[]) : out;
}
