'use client';
import * as React from 'react';
import { ArrowLeft, BookOpen, Search } from 'lucide-react';
import {
  DIFFICULTIES,
  DIFFICULTY_LABELS,
  GUIDE_BASICS,
  gameGuide,
  type HubGame,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Input } from '@sampledge/ui';

/** One game's page in the Game Guide (docs/game-guide.md). */
export function GuideBody({ id }: { id: string }) {
  const g = React.useMemo(() => gameGuide(id), [id]);
  if (!g) return null;
  return (
    <div className="flex flex-col gap-4 text-body" data-testid="guide-body">
      <Part title="Objective" lines={[g.objective]} />
      <Part title="How to win" lines={[g.winning]} />
      <Part title="Rules" lines={g.rules} />
      <Part title="Controls" lines={g.controls} />
      <Part title="Scoring" lines={g.scoring} />
      {g.levels.length ? (
        <section>
          <h3 className="mb-1 text-label font-bold">Levels</h3>
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-max text-left text-meta">
              <thead className="bg-surface-raised">
                <tr>
                  <th className="px-3 py-2 font-semibold">Level</th>
                  {g.levels.map((l) => (
                    <th key={l.label} className="px-3 py-2 font-semibold">
                      {l.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {DIFFICULTIES.map((d, i) => (
                  <tr key={d} className="border-t border-border">
                    <th className="px-3 py-1.5 font-medium">{DIFFICULTY_LABELS[d]}</th>
                    {g.levels.map((l) => (
                      <td key={l.label} className="px-3 py-1.5 tabular-nums text-text-muted">
                        {l.values[i]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
      <Part title="Time" lines={[g.time]} />
      <Part title="Playing with others" lines={g.multiplayer} />
      <Part title="The computer" lines={g.computer} />
      <Part title="Tips" lines={g.tips} />
    </div>
  );
}

function Part({ title, lines }: { title: string; lines: string[] }) {
  return (
    <section>
      <h3 className="mb-1 text-label font-bold">{title}</h3>
      {lines.length === 1 ? (
        <p className="text-text-muted">{lines[0]}</p>
      ) : (
        <ul className="list-disc space-y-1 pl-5 text-text-muted">
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Opens a game's guide over whatever you are doing. */
export function GuideButton({ id }: { id: string }) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)} data-testid="guide-open">
        <BookOpen /> Full guide
      </Button>
      {open ? (
        <Dialog open onOpenChange={setOpen}>
          <DialogContent
            title={`${gameGuide(id)?.title ?? 'Game'} guide`}
            className="max-h-[85vh] max-w-2xl overflow-y-auto"
          >
            <GuideBody id={id} />
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}

/** The whole Game Guide: search, pick a game, read its page. */
export function GuideTab({
  games,
  onPlay,
}: {
  games: HubGame[];
  /** Offered on a game's page when the game can be opened from here. */
  onPlay: (g: HubGame) => void;
}) {
  const [q, setQ] = React.useState('');
  const [sel, setSel] = React.useState<HubGame | null>(null);
  const want = q.trim().toLowerCase();
  const shown = games.filter((g) => `${g.title} ${g.blurb}`.toLowerCase().includes(want));
  if (sel)
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => setSel(null)}>
            <ArrowLeft /> All guides
          </Button>
          <h2 className="flex-1 text-h3 font-bold">
            {sel.emoji} {sel.title}
          </h2>
          <Button size="sm" onClick={() => onPlay(sel)}>
            Play
          </Button>
        </div>
        <GuideBody id={sel.id} />
      </div>
    );
  return (
    <div className="flex flex-col gap-4" data-testid="guide-tab">
      <label className="relative block max-w-md">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted"
          aria-hidden
        />
        <Input
          className="pl-9"
          placeholder="Search guides"
          aria-label="Search guides"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </label>
      {shown.length ? (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setSel(g)}
              data-testid={`guide-${g.id}`}
              className="flex items-start gap-3 rounded-xl border border-border bg-surface p-3 text-left transition hover:border-accent"
            >
              <span className="text-2xl leading-none">{g.emoji}</span>
              <span className="min-w-0">
                <span className="block text-label font-semibold">{g.title}</span>
                <span className="line-clamp-2 text-meta text-text-muted">{g.blurb}</span>
              </span>
            </button>
          ))}
        </div>
      ) : (
        <p className="text-body text-text-muted">No guide matches “{q.trim()}”.</p>
      )}
      {want ? null : (
        <section>
          <h2 className="mb-2 text-label font-bold">The same in every game</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {GUIDE_BASICS.map((b) => (
              <div key={b.title} className="rounded-xl border border-border bg-surface p-3">
                <Part title={b.title} lines={b.lines} />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
