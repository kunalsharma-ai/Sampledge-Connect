'use client';
import * as React from 'react';
import { Check, X } from 'lucide-react';
import {
  GAMER_NAME_MAX,
  GAMER_NAME_MIN,
  cleanGamerName,
  gamerNameKey,
  gamingNameProblem,
  type GamingNameCheck,
  type GamingNameState,
} from '@sampledge/contracts';
import { Avatar, Button, cn, useToast, PersonLink } from '@sampledge/ui';
import { useEngine } from '@/lib/engine';
import { useGamerNames, useGamesApi } from '@/lib/games-hub';
import { avatarOf, nameOf } from '../workspace/helpers';

/**
 * Your gaming name (docs/gaming-profile.md → The name): one person per name in all of
 * SampConnect. Says while you type whether it is free, and offers others when it is not.
 */
export function PlayerNameForm({
  state,
  onSaved,
}: {
  state: GamingNameState;
  onSaved: () => void;
}) {
  const api = useGamesApi();
  const { toast } = useToast();
  const { publish } = useGamerNames();
  const [value, setValue] = React.useState(state.own ?? '');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [found, setFound] = React.useState<GamingNameCheck | null>(null);
  const clean = cleanGamerName(value);
  const same = gamerNameKey(clean) === gamerNameKey(state.own ?? '') && !state.shared;
  const changed = clean !== (state.own ?? '') || state.shared;
  const problem = clean ? gamingNameProblem(clean) : null;
  React.useEffect(() => {
    setFound(null);
    setError(null);
    if (!clean || !changed) return;
    let live = true;
    const t = setTimeout(
      () =>
        void api.match
          .checkName(clean)
          .then((r) => live && setFound(r))
          .catch(() => undefined),
      350,
    );
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [api, clean, changed]);
  const save = async (name: string | null) => {
    setBusy(true);
    setError(null);
    try {
      publish(await api.setGamerName(name));
      toast({
        title: name ? `You play as ${name}` : 'You play without an own name again',
        tone: 'success',
      });
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const bad = error ?? problem ?? found?.problem ?? null;
  const good = !bad && found?.free && changed;
  const locked = state.left === 0 && !same;
  const { changes, days } = state.rules;
  return (
    <form
      className="flex flex-col gap-3"
      data-testid="player-name"
      onSubmit={(e) => {
        e.preventDefault();
        if (!bad && changed && clean) void save(clean);
      }}
    >
      {state.shared ? (
        <p className="rounded-xl bg-warning/15 px-3 py-2 text-body">
          Somebody else in SampConnect had the name “{state.own}” first. Pick a new one to have a
          name that is only yours.
        </p>
      ) : null}
      <div>
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          maxLength={GAMER_NAME_MAX + 5}
          placeholder="e.g. ShadowKnight"
          aria-label="Player name"
          aria-invalid={!!bad}
          aria-describedby="player-name-says"
          autoComplete="off"
          className={cn(
            'h-11 w-full rounded-full border bg-surface px-4 text-body outline-none focus:border-accent',
            bad ? 'border-danger' : good ? 'border-success' : 'border-border',
          )}
          data-testid="player-name-input"
        />
        <div
          id="player-name-says"
          aria-live="polite"
          className={cn(
            'mt-1 flex items-center gap-1 px-2 text-meta',
            bad ? 'text-danger' : good ? 'font-semibold text-success' : 'text-text-muted',
          )}
          data-testid="player-name-says"
        >
          {good ? <Check className="size-4" aria-hidden /> : null}
          {bad ??
            (good
              ? `${clean} is free`
              : `${GAMER_NAME_MIN} to ${GAMER_NAME_MAX} letters or numbers. Capitals make no difference.`)}
        </div>
      </div>
      {found?.ideas.length && bad ? (
        <div className="flex flex-wrap items-center gap-2" data-testid="player-name-ideas">
          <span className="text-meta text-text-muted">Free right now:</span>
          {found.ideas.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setValue(n)}
              className="min-h-9 rounded-full border border-border bg-surface-raised px-3 text-label font-semibold hover:border-accent"
            >
              {n}
            </button>
          ))}
        </div>
      ) : null}
      <p className="text-meta text-text-muted">
        {locked && state.nextAt
          ? `The next change is possible on ${new Date(state.nextAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}.`
          : !state.own || state.shared
            ? `Your first name is free. After that you can change it ${changes} times in ${days} days.`
            : `${state.left} of ${changes} changes left in ${days} days.`}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          loading={busy}
          disabled={busy || !!bad || !changed || !clean || locked}
          data-testid="player-name-save"
        >
          Save name
        </Button>
        {state.own ? (
          <Button type="button" variant="ghost" disabled={busy} onClick={() => void save(null)}>
            Play without an own name
          </Button>
        ) : null}
      </div>
    </form>
  );
}

/** Owner: everyone's player names, with Remove for any that break the rules. */
export function PlayerNamesAdmin() {
  const api = useGamesApi();
  const { toast } = useToast();
  const { directory } = useEngine();
  const { names, publish } = useGamerNames();
  const list = Object.entries(names).sort((a, b) => a[1].localeCompare(b[1]));
  return (
    <section
      className="flex flex-col gap-2 self-start rounded-2xl border border-border bg-surface p-4 lg:order-last"
      data-testid="player-names-admin"
    >
      <div className="text-label font-semibold">Player names ({list.length})</div>
      <div className="text-meta text-text-muted">
        People pick their own gaming name. Rude words are blocked automatically; remove any other
        name that breaks your rules and their profile name shows again.
      </div>
      {list.length ? (
        <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto">
          {list.map(([userId, gamer]) => (
            <li
              key={userId}
              className="flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-surface-raised"
            >
              <Avatar size="xs" name={gamer} src={avatarOf(userId, directory)} userId={userId} />
              <span className="flex-1 truncate text-body">
                <b>{gamer}</b>{' '}
                <span className="text-text-muted">
                  · <PersonLink userId={userId} name={nameOf(userId, directory)} />
                </span>
              </span>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Remove the player name ${gamer}`}
                onClick={() =>
                  void api
                    .clearGamerName(userId)
                    .then((n) => {
                      publish(n);
                      toast({ title: `Removed ${gamer}`, tone: 'success' });
                    })
                    .catch((e) => toast({ title: (e as Error).message, tone: 'danger' }))
                }
              >
                <X /> Remove
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="text-meta text-text-muted">Nobody has picked a player name yet.</div>
      )}
    </section>
  );
}
