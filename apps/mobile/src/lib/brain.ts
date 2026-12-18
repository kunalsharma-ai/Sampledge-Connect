import {
  GameMoveError,
  brainRules,
  type BrainBoard,
  type BrainHistoryPoint,
  type BrainOverview,
  type BrainRules,
  type Difficulty,
  type SoloSession,
} from '@sampledge/contracts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWorkspace } from '../state/AppProvider';
import { useGamesApi } from './gamesHub';

/** Brain & Skills Arena reads on the phone (docs/brain-arena.md). Playing uses the Games solo API. */
export function useBrainApi() {
  const { engine } = useWorkspace();
  return useMemo(() => {
    const get = <T>(path: string) => engine.gamesHub<T>('GET', path);
    const qs = (o: Record<string, string | null | undefined>) =>
      Object.entries(o)
        .filter((e): e is [string, string] => !!e[1])
        .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
        .join('&');
    return {
      overview: () => get<BrainOverview>('/v1/brain/overview'),
      history: (game: string, variant?: string | null) =>
        get<BrainHistoryPoint[]>(`/v1/brain/history?${qs({ game, variant })}`),
      board: (game: string, period: string, variant?: string | null) =>
        get<BrainBoard>(`/v1/brain/board?${qs({ game, period, variant })}`),
    };
  }, [engine]);
}

/** The person's arena overview, re-read when a game finishes on any device. */
export function useBrainOverview() {
  const { engine } = useWorkspace();
  const api = useBrainApi();
  const [data, setData] = useState<BrainOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setData(await api.overview());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api]);
  useEffect(() => {
    void load();
    return engine.events.on('games', () => void load());
  }, [engine, load]);
  return { data, error, reload: load };
}

export type RunPhase = 'starting' | 'ready' | 'playing' | 'finishing' | 'done' | 'error';

export interface BrainRun<S> {
  phase: RunPhase;
  session: SoloSession | null;
  rules: BrainRules<S> | null;
  state: S | null;
  /** Milliseconds of play so far (the clock every logged action carries). */
  now: () => number;
  /** Start the clock (after the countdown, or on the first key for typing). */
  begin: () => void;
  /** One action, applied with the server's rules; returns the refusal message, if any. */
  act: (a: Record<string, unknown>, at?: number) => string | null;
  /** Send the log for scoring (abandon = leave before the end). */
  finish: (abandon?: boolean) => Promise<void>;
  result: SoloSession['result'];
  error: string | null;
  restart: () => void;
}

/**
 * One arena run (same as the web's useBrainRun): starts a Games solo session, plays it on the
 * phone with the shared rules and sends the action log once at the end for the server to replay.
 */
export function useBrainRun<S>(opts: {
  game: string;
  difficulty: Difficulty;
  variant: string | null;
}): BrainRun<S> {
  const api = useGamesApi();
  const [round, setRound] = useState(0);
  const [phase, setPhase] = useState<RunPhase>('starting');
  const [session, setSession] = useState<SoloSession | null>(null);
  const [state, setState] = useState<S | null>(null);
  const [result, setResult] = useState<SoloSession['result']>(null);
  const [error, setError] = useState<string | null>(null);
  const log = useRef<Record<string, unknown>[]>([]);
  const t0 = useRef<number | null>(null);
  const stateRef = useRef<S | null>(null);
  const finishing = useRef(false);
  const rules = useMemo(
    () => (session ? (brainRules(session.rules) as BrainRules<S> | null) : null),
    [session],
  );

  useEffect(() => {
    let live = true;
    setPhase('starting');
    setResult(null);
    setError(null);
    log.current = [];
    t0.current = null;
    finishing.current = false;
    api
      .startSolo({
        game: opts.game,
        mode: 'solo',
        difficulty: opts.difficulty,
        daily: false,
        ...(opts.variant ? { variant: opts.variant } : {}),
      })
      .then((s) => {
        if (!live) return;
        const r = brainRules(s.rules) as BrainRules<S> | null;
        if (!r) throw new Error('This game needs a newer version of the app');
        const first = r.create(s.seed, s.difficulty);
        stateRef.current = first;
        setSession(s);
        setState(first);
        setPhase('ready');
      })
      .catch((e: unknown) => {
        if (!live) return;
        setError(e instanceof Error ? e.message : 'Couldn’t start the game');
        setPhase('error');
      });
    return () => {
      live = false;
    };
  }, [api, opts.game, opts.difficulty, opts.variant, round]);

  const now = useCallback(
    () => (t0.current === null ? 0 : Math.max(0, Math.round(Date.now() - t0.current))),
    [],
  );
  const begin = useCallback(() => {
    if (t0.current === null) t0.current = Date.now();
    setPhase('playing');
  }, []);

  const finish = useCallback(
    async (abandon = false) => {
      if (!session || finishing.current) return;
      finishing.current = true;
      setPhase('finishing');
      try {
        const done = await api.finishSolo(session.sessionId, log.current, now(), abandon);
        setResult(done.result);
        setPhase('done');
      } catch (e) {
        finishing.current = false;
        setError(e instanceof Error ? e.message : 'Couldn’t send the result');
        setPhase('error');
      }
    },
    [api, session, now],
  );

  const act = useCallback(
    (a: Record<string, unknown>, at?: number) => {
      const r = rules;
      const s = stateRef.current;
      if (!r || s === null || finishing.current) return 'Not ready';
      const action = { ...a, t: at ?? now() };
      try {
        const next = r.apply(s, action);
        log.current.push(action);
        stateRef.current = next;
        setState(next);
        if (r.status(next).done) void finish(false);
        return null;
      } catch (e) {
        if (e instanceof GameMoveError) return e.message;
        throw e;
      }
    },
    [rules, now, finish],
  );

  const restart = useCallback(() => {
    setSession(null);
    setState(null);
    setRound((n) => n + 1);
  }, []);

  return { phase, session, rules, state, now, begin, act, finish, result, error, restart };
}

/** Re-renders every `ms` while `on`, so clocks and live numbers move. */
export function useTicker(on: boolean, ms = 200) {
  const [, setN] = useState(0);
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => setN((n) => n + 1), ms);
    return () => clearInterval(id);
  }, [on, ms]);
}
