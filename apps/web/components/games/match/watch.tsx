'use client';
/**
 * Watching a match (docs/multiplayer.md → Watching): public matches whose players all said yes.
 * The players only get a number and now and then a cheer; nothing covers their board.
 */
import * as React from 'react';
import { Crown, Eye } from 'lucide-react';
import {
  anyGameById,
  hubGameTitle,
  ROOM_RULES,
  WATCH_BEAT_MS,
  WATCH_CHEERS,
  type WatchCheer,
  type WatchRow,
  type WatchView,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, StateView, cn, useToast } from '@sampledge/ui';
import { useEngineChange, type DirectoryEntry } from '@/lib/engine';
import { useGamesApi, useServerNow } from '@/lib/games-hub';
import { GameTable, isClassic } from '../game-table';
import { useFinder, type Section } from './finder';
import { PlayerFace } from './player-face';
import './match.css';

/** Matches you may watch, fresh while the list is open. */
export function WatchList({ section }: { section: Section }) {
  const api = useGamesApi();
  const finder = useFinder();
  const [rows, setRows] = React.useState<WatchRow[] | null>(null);
  React.useEffect(() => {
    let live = true;
    const load = () => {
      if (document.visibilityState === 'visible')
        void api.match
          .watchList(section)
          .then((r) => live && setRows(r.matches))
          .catch(() => live && setRows((x) => x ?? []));
    };
    load();
    const id = setInterval(load, 10_000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [api, section]);
  if (!rows) return <StateView state="loading" title="Looking for matches…" />;
  if (!rows.length)
    return (
      <p
        className="rounded-xl bg-bg px-3 py-4 text-center text-body text-text-muted"
        data-testid="watch-none"
      >
        No match to watch right now. Only matches whose players all allow it show here. You can
        allow it for yours under “Playing with others” in the Gaming Arena.
      </p>
    );
  return (
    <ul className="flex flex-col gap-2" data-testid="watch-list">
      {rows.map((r) => (
        <li
          key={r.roomId}
          className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-bg px-3 py-2.5"
        >
          <span className="text-3xl" aria-hidden>
            {anyGameById(r.game)?.emoji}
          </span>
          <div className="min-w-0 flex-1 basis-36">
            <div className="truncate text-label font-semibold">{hubGameTitle(r.game)}</div>
            <div className="truncate text-meta text-text-muted">
              {r.players.map((p) => p.name).join(' vs ')}
            </div>
          </div>
          <span className="flex">
            {r.players.slice(0, 4).map((p, i) => (
              <span key={i} className={i ? '-ml-2' : ''}>
                <PlayerFace avatar={p.avatar} name={p.name} size={32} />
              </span>
            ))}
          </span>
          {r.watching ? (
            <span className="flex items-center gap-1 text-meta text-text-muted">
              <Eye className="size-4" /> {r.watching}
            </span>
          ) : null}
          <Button size="sm" onClick={() => finder?.openWatch(r.roomId)} data-testid="watch-go">
            <Eye /> Watch
          </Button>
        </li>
      ))}
    </ul>
  );
}

const NOBODY = new Map<string, DirectoryEntry>();
const noMove = () => {};

export function WatchDialog({ roomId, onClose }: { roomId: string; onClose: () => void }) {
  const api = useGamesApi();
  const { toast } = useToast();
  const [v, setV] = React.useState<WatchView | null>(null);
  const [over, setOver] = React.useState<string | null>(null);
  const now = useServerNow(v?.serverNow);
  const take = React.useCallback(
    (n: WatchView) => setV((c) => (c && c.version > n.version ? c : n)),
    [],
  );
  const live = !over && v?.status !== 'finished' && v?.status !== 'cancelled';
  React.useEffect(() => {
    if (!live) return;
    let on = true;
    let failed = 0;
    const load = () => {
      if (document.visibilityState !== 'visible') return;
      void api.match
        .watch(roomId)
        .then((n) => {
          failed = 0;
          if (on) take(n);
        })
        .catch((e) => {
          const gone = (e as { status?: number }).status === 404;
          if (on && (gone || ++failed > 4)) setOver((e as Error).message);
        });
    };
    load();
    const id = setInterval(load, WATCH_BEAT_MS);
    return () => {
      on = false;
      clearInterval(id);
    };
  }, [api, roomId, take, live]);
  const cheer = async (emoji: WatchCheer) => {
    try {
      take(await api.match.cheer(roomId, emoji));
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'info' });
    }
  };
  const seats = v?.seats.map((_, i) => `seat-${i}`) ?? [];
  const names = v?.seats.map((s) => s.name) ?? [];
  const rules = v ? ROOM_RULES[v.kind] : null;
  const done = !!v && v.status !== 'active';
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={v ? `${anyGameById(v.game)?.emoji} ${hubGameTitle(v.game)}` : 'Watch a match'}
        className="w-[min(860px,calc(100vw-1.5rem))]"
      >
        {over ? (
          <StateView state="empty" title="This match is over for viewers" description={over} />
        ) : !v || !rules ? (
          <StateView state="loading" title="Opening the match…" />
        ) : (
          <div className="flex flex-col gap-4" data-testid="watch">
            <ul className="flex flex-wrap items-stretch justify-center gap-2">
              {v.seats.map((s, i) => (
                <li
                  key={i}
                  className={cn(
                    'flex min-w-0 max-w-full flex-1 basis-40 items-center gap-2.5 rounded-2xl border-2 px-3 py-2',
                    s.turn && !done
                      ? 'border-accent bg-accent-soft'
                      : 'border-border bg-surface-raised',
                    s.gone && 'opacity-50',
                  )}
                  data-testid="watch-seat"
                >
                  <PlayerFace avatar={s.avatar} name={s.name} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1 text-label font-bold">
                      <span className="truncate">{s.name}</span>
                      {v.winners?.includes(i) ? (
                        <Crown className="size-4 shrink-0 text-warning" aria-label="Winner" />
                      ) : null}
                    </span>
                    <span className="block truncate text-meta text-text-muted">
                      {v.mode === 'teams' && s.team !== null ? `${v.teamNames[s.team]} · ` : ''}
                      {s.gone
                        ? 'Left the game'
                        : done
                          ? v.winners?.includes(i)
                            ? 'Won'
                            : v.winners?.length
                              ? 'Lost'
                              : 'Draw'
                          : s.done
                            ? 'Finished'
                            : s.turn
                              ? 'Plays now'
                              : v.board
                                ? 'Waiting'
                                : 'Playing'}
                    </span>
                  </span>
                  {s.score !== null ? (
                    <span className="text-heading font-black tabular-nums">{s.score}</span>
                  ) : null}
                </li>
              ))}
            </ul>
            {v.board ? (
              <GameTable
                kind={v.kind}
                board={v.board}
                players={seats}
                names={names}
                me="viewer"
                seat={null}
                toMove={seats.filter((_, i) => v.seats[i]!.turn)}
                done={done}
                version={v.version}
                canPlay={false}
                onMove={noMove}
                directory={NOBODY}
                now={now}
                scene={
                  isClassic(v.kind) || !rules.scene
                    ? null
                    : rules.scene(v.board, 0, { now: now(), names, local: {}, myTurn: false })
                }
              />
            ) : (
              <p className="rounded-xl bg-bg px-3 py-4 text-center text-body text-text-muted">
                Everybody plays on their own screen, so here you see the live scores.
              </p>
            )}
            <div className="flex flex-wrap items-center justify-center gap-2">
              {WATCH_CHEERS.map((e) => (
                <button
                  key={e}
                  type="button"
                  disabled={done}
                  onClick={() => void cheer(e)}
                  className="flex min-h-10 items-center gap-1.5 rounded-full border border-border bg-surface-raised px-3 text-title transition hover:border-accent active:scale-95 disabled:opacity-50"
                  aria-label={`Cheer ${e}`}
                  data-testid="watch-cheer"
                >
                  {e}
                  {v.cheers[e] ? (
                    <span className="text-meta font-semibold tabular-nums">{v.cheers[e]}</span>
                  ) : null}
                </button>
              ))}
              <span className="flex items-center gap-1.5 text-label text-text-muted">
                <Eye className="size-4" /> {v.watching} watching
              </span>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** For the players: how many watch, and a cheer that comes and goes beside it. */
export function WatchedBy({ roomId }: { roomId: string }) {
  const [n, setN] = React.useState(0);
  const [cheer, setCheer] = React.useState<{ e: WatchCheer; at: number } | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  React.useEffect(() => () => clearTimeout(timer.current), []);
  useEngineChange(['gameWatch'], (e) => {
    if (e.type !== 'gameWatch' || e.news.roomId !== roomId) return;
    setN(e.news.watching);
    if (!e.news.cheer) return;
    setCheer({ e: e.news.cheer, at: Date.now() });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCheer(null), 2_500);
  });
  if (!n) return null;
  return (
    <div
      className="flex items-center justify-center gap-2 text-meta text-text-muted"
      data-testid="watched-by"
    >
      <Eye className="size-4" /> {n} watching
      <span className="inline-grid h-6 w-6 place-items-center text-title" aria-hidden>
        {cheer ? (
          <span key={cheer.at} className="sc-pop-in">
            {cheer.e}
          </span>
        ) : null}
      </span>
    </div>
  );
}

export function WatchListDialog({ section, onClose }: { section: Section; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Watch live" className="w-[min(620px,calc(100vw-2rem))]">
        <WatchList section={section} />
      </DialogContent>
    </Dialog>
  );
}
