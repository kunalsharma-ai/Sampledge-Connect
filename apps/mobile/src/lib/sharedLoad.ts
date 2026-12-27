/**
 * One copy per account of something many parts of the app read (your plan, your Business seat).
 * It loads once however many components use it, the next one to open has it at once, and it
 * stays fresh only while someone is looking.
 */
export interface SharedLoad<E extends object, T> {
  subscribe(engine: E, onChange: () => void): () => void;
  /** The last answer, or null before the first one. The same object until it changes. */
  get(engine: E): T | null;
  reload(engine: E): void;
}

export function sharedLoad<E extends object, T>(opts: {
  /** Undefined keeps the last answer. */
  load: (engine: E) => Promise<T | undefined>;
  /** Calls `reload` now and whenever the answer may have changed; returns how to stop. */
  watch: (engine: E, reload: () => void) => () => void;
}): SharedLoad<E, T> {
  interface Entry {
    value: T | null;
    asked: number;
    subs: Set<() => void>;
    stop: (() => void) | null;
  }
  const entries = new WeakMap<E, Entry>();
  const of = (engine: E): Entry => {
    let e = entries.get(engine);
    if (!e) entries.set(engine, (e = { value: null, asked: 0, subs: new Set(), stop: null }));
    return e;
  };
  const reload = (engine: E) => {
    const e = of(engine);
    const mine = ++e.asked;
    opts.load(engine).then(
      (v) => {
        // An older answer never replaces a newer one.
        if (mine !== e.asked || v === undefined) return;
        e.value = v;
        e.subs.forEach((f) => f());
      },
      () => undefined,
    );
  };
  return {
    get: (engine) => of(engine).value,
    reload,
    subscribe(engine, onChange) {
      const e = of(engine);
      const sub = () => onChange();
      e.subs.add(sub);
      if (!e.stop) e.stop = opts.watch(engine, () => reload(engine));
      return () => {
        e.subs.delete(sub);
        if (e.subs.size) return;
        e.stop?.();
        e.stop = null;
      };
    },
  };
}
