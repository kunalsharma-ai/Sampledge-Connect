'use client';
import * as React from 'react';
import { Gamepad2, X } from 'lucide-react';
import { GAMER_NAME_MAX, cleanGamerName, gamerNameProblem } from '@sampledge/contracts';
import { Avatar, Button, cn, useToast, PersonLink } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { useEngine } from '@/lib/engine';
import { useGamerNames, useGamesApi } from '@/lib/games-hub';
import { avatarOf, nameOf } from '../workspace/helpers';

/**
 * Your gaming name (docs/games-hub.md → Player names): shown instead of your profile name in
 * rooms, lobbies, leaderboards, game chat and match history. Same checks as the server.
 */
export function PlayerNameCard() {
  const api = useGamesApi();
  const { toast } = useToast();
  const { session } = useAuth();
  const { directory } = useEngine();
  const me = session!.user.userId;
  const { mine, publish } = useGamerNames();
  const [value, setValue] = React.useState(mine ?? '');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => setValue(mine ?? ''), [mine]);
  const clean = cleanGamerName(value);
  const problem = clean ? gamerNameProblem(clean) : null;
  const changed = clean !== (mine ?? '');
  const save = async (name: string | null) => {
    setBusy(true);
    setError(null);
    try {
      publish(await api.setGamerName(name));
      toast({
        title: name ? `You play as ${name}` : 'Your profile name shows in games again',
        tone: 'success',
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const profile = nameOf(me, directory);
  return (
    <section
      className="flex flex-col gap-3 rounded-2xl border border-border bg-gradient-to-br from-indigo-500/10 via-fuchsia-500/10 to-amber-400/10 p-4"
      data-testid="player-name"
    >
      <div className="flex items-center gap-3">
        <Avatar size="md" name={mine ?? profile} src={avatarOf(me, directory)} userId={me} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-label font-bold">
            <Gamepad2 className="size-4 text-accent" /> Your player name
          </div>
          <div className="text-meta text-text-muted">
            Others see <b className="text-text">{mine ?? profile}</b> in rooms, leaderboards, game
            chat and results{mine ? '' : ' (your profile name until you pick one)'}.
          </div>
        </div>
      </div>
      <form
        className="flex flex-wrap items-start gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!problem && changed) void save(clean || null);
        }}
      >
        <div className="min-w-52 flex-1">
          <input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            maxLength={GAMER_NAME_MAX + 5}
            placeholder="e.g. Pixel Ninja"
            aria-label="Player name"
            aria-invalid={!!(problem || error)}
            className={cn(
              'h-10 w-full rounded-full border bg-surface px-4 text-body outline-none focus:border-accent',
              problem || error ? 'border-danger' : 'border-border',
            )}
            data-testid="player-name-input"
          />
          <div
            className={cn(
              'mt-1 px-2 text-meta',
              problem || error ? 'text-danger' : 'text-text-muted',
            )}
          >
            {problem ?? error ?? '3 to 20 letters or numbers. It must be unique in your workspace.'}
          </div>
        </div>
        <Button
          type="submit"
          loading={busy}
          disabled={busy || !!problem || !changed || !clean}
          data-testid="player-name-save"
        >
          Save
        </Button>
        {mine ? (
          <Button type="button" variant="ghost" disabled={busy} onClick={() => void save(null)}>
            Use my profile name
          </Button>
        ) : null}
      </form>
    </section>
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
