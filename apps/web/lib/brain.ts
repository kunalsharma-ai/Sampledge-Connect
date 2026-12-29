'use client';
import * as React from 'react';
import {
  GameMoveError,
  brainRules,
  type BrainBoard,
  type BrainHistoryPoint,
  type BrainOverview,
  type BrainRules,
  type DailyPractice,
  type Difficulty,
  type SoloSession,
} from '@sampledge/contracts';
import { useEngineChange } from './engine';
import { useGamesApi } from './games-hub';
import { useAuth } from './auth';
import { apiRequest, ApiFailure } from './api';

/** Brain & Skills Arena reads (docs/brain-arena.md). Playing goes through the Games solo API. */
export function useBrainApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const get = async <T>(path: string) =>
      apiRequest<T>('GET', path, { token: await getAccessToken() });
    const qs = (o: Record<string, string | undefined | null>) =>
      new URLSearchParams(
        Object.entries(o).filter((e): e is [string, string] => !!e[1]),
      ).toString();
    return {
      overview: () => get<BrainOverview>('/v1/brain/overview'),
      history: (game: string, variant?: string | null) =>
        get<BrainHistoryPoint[]>(`/v1/brain/history?${qs({ game, variant })}`),
      board: (game: string, period: string, variant?: string | null) =>
        get<BrainBoard>(`/v1/brain/board?${qs({ game, period, variant })}`),
      daily: () => get<DailyPractice>('/v1/brain/daily'),
      claimDaily: async () =>
        apiRequest<DailyPractice>('POST', '/v1/brain/daily/claim', {
          token: await getAccessToken(),
        }),
    };
  }, [getAccessToken]);
}

/** The person's arena overview, refreshed when a game finishes on any device. */
export function useBrainOverview() {
  const api = useBrainApi();
  const [data, setData] = React.useState<BrainOverview | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(() => {
    api
      .overview()
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load'));
  }, [api]);
  React.useEffect(load, [load]);
  useEngineChange(['games'], load);
  return { data, error, reload: load };
}

/**
 * Where a run comes from. Default: a Games solo session (scored + rewarded on its own). Inside
 * a brain battle (docs/brain-arena.md → Brain battles) the room gives the seed and level, and
 * the finished log goes to the room, where the server replays it. Boards don't change.
 */
export interface BattleSource {
  rules: string;
  seed: number;
  difficulty: Difficulty;
  /** The server notes when your run starts (its clock check). */
  begin: () => Promise<void>;
  /** Sends the log; resolves with the checked score or throws with the refusal. */
  submit: (
    log: Record<string, unknown>[],
  ) => Promise<{ score: number; won: boolean; summary: string }>;
  forfeit: () => Promise<void>;
}
export const BattleSourceContext = React.createContext<BattleSource | null>(null);

/** Play against the computer's score on the same round (docs/multiplayer.md → The computer). */
export const ComputerContext = React.createContext(false);

export type RunPhase =
  'starting' | 'ready' | 'countdown' | 'playing' | 'finishing' | 'done' | 'error';

export interface BrainRun<S> {
  phase: RunPhase;
  session: SoloSession | null;
  rules: BrainRules<S> | null;
  state: S | null;
  /** Milliseconds of play so far (the clock every logged action carries). */
  now: () => number;
  /** Start the clock (after the countdown). */
  begin: () => void;
  /**
   * One action: stamped with the play clock, applied with the same rules the server uses.
   * Returns the refusal message when the rules say no (nothing is logged then).
   */
  act: (a: Record<string, unknown>, at?: number) => string | null;
  /** Send the log for scoring (abandon = leave before the end). */
  finish: (abandon?: boolean) => Promise<void>;
  /** The server's verified result. */
  result: SoloSession['result'];
  error: string | null;
  /** Play again with a new seed. */
  restart: () => void;
}

/**
 * One arena run: starts a Games solo session, plays it on the device with the shared rules and
 * sends the action log once at the end. The server replays it (docs/brain-arena.md → Scoring).
 */
export function useBrainRun<S>(opts: {
  game: string;
  difficulty: Difficulty;
  variant: string | null;
}): BrainRun<S> {
  const api = useGamesApi();
  const battle = React.useContext(BattleSourceContext);
  const computer = React.useContext(ComputerContext);
  const [round, setRound] = React.useState(0);
  const [phase, setPhase] = React.useState<RunPhase>('starting');
  const [session, setSession] = React.useState<SoloSession | null>(null);
  const [state, setState] = React.useState<S | null>(null);
  const [result, setResult] = React.useState<SoloSession['result']>(null);
  const [error, setError] = React.useState<string | null>(null);
  const log = React.useRef<Record<string, unknown>[]>([]);
  const t0 = React.useRef<number | null>(null);
  const stateRef = React.useRef<S | null>(null);
  const rules = React.useMemo(
    () => (session ? (brainRules(session.rules) as BrainRules<S> | null) : null),
    [session],
  );
  const finishing = React.useRef(false);

  React.useEffect(() => {
    let live = true;
    setPhase('starting');
    setResult(null);
    setError(null);
    log.current = [];
    t0.current = null;
    finishing.current = false;
    const started: Promise<SoloSession> = battle
      ? Promise.resolve({
          sessionId: `battle:${battle.seed}`,
          game: opts.game,
          rules: battle.rules,
          mode: 'solo',
          difficulty: battle.difficulty,
          seed: battle.seed,
          daily: null,
          status: 'playing',
          log: [],
          elapsedMs: 0,
          result: null,
          progress: null,
          startedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        })
      : api.startSolo({
          game: opts.game,
          mode: computer ? 'computer' : 'solo',
          difficulty: opts.difficulty,
          daily: false,
          ...(opts.variant ? { variant: opts.variant } : {}),
        });
    started
      .then((s) => {
        if (!live) return;
        const r = brainRules(s.rules) as BrainRules<S> | null;
        if (!r) throw new Error('This game isn’t available in this version of the app');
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
  }, [api, battle, computer, opts.game, opts.difficulty, opts.variant, round]);

  const now = React.useCallback(
    () => (t0.current === null ? 0 : Math.max(0, Math.round(performance.now() - t0.current))),
    [],
  );
  const begin = React.useCallback(() => {
    if (t0.current === null) {
      t0.current = performance.now();
      if (battle) void battle.begin().catch(() => {});
    }
    setPhase('playing');
  }, [battle]);

  const finish = React.useCallback(
    async (abandon = false) => {
      if (!session || finishing.current) return;
      finishing.current = true;
      setPhase('finishing');
      try {
        if (battle) {
          if (abandon) {
            await battle.forfeit();
            setResult({
              done: true,
              won: false,
              score: 0,
              summary: 'Gave up',
              points: 0,
              rank: null,
            });
          } else {
            const r = await battle.submit(log.current);
            setResult({ done: true, ...r, points: 0, rank: null });
          }
          setPhase('done');
          return;
        }
        const done = await api.finishSolo(session.sessionId, log.current, now(), abandon);
        setResult(done.result);
        setPhase('done');
      } catch (e) {
        finishing.current = false;
        setError(
          e instanceof ApiFailure || e instanceof Error ? e.message : 'Couldn’t send the result',
        );
        setPhase('error');
      }
    },
    [api, battle, session, now],
  );

  const act = React.useCallback(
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

  const restart = React.useCallback(() => {
    setSession(null);
    setState(null);
    setRound((n) => n + 1);
  }, []);

  return { phase, session, rules, state, now, begin, act, finish, result, error, restart };
}
