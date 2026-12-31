'use client';
import * as React from 'react';
import { Heart, Pencil, Trash2, Wand2 } from 'lucide-react';
import {
  AVATAR_FILE_MAX,
  AvatarFileSchema,
  type AvatarParts,
  type GalleryPage,
  type MyShownAvatar,
  type ShownAvatar,
} from '@sampledge/contracts';
import { Button, StateView, cn, useToast } from '@sampledge/ui';
import { isNetworkSession, useAuth } from '@/lib/auth';
import { useAvatarMotion } from '@/lib/avatar';
import { useShownAvatarApi, useShownList } from '@/lib/shown-avatars';
import { Chip, Row, focus } from '../look/parts';
import { ReportDialog } from '../network/report-dialog';
import { useProfileViewer } from '../profile/profile-viewer';
import { ShownPicture, SoundButton } from './shown-avatar';

/** The community gallery and your own avatars on show (docs/avatar-cover-studio.md). */
export const partsOf = (a: AvatarParts): AvatarParts =>
  a.kind === '2d' ? { kind: '2d', look: a.look } : { kind: '3d', spec: a.spec };

const GRID = 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4';
const VIEWS = [
  ['new', 'New'],
  ['liked', 'Most liked'],
  ['mine-liked', 'I like'],
  ['2d', '2D'],
  ['3d', '3D'],
] as const;
type View = (typeof VIEWS)[number][0];
const QUERY: Record<View, Record<string, string>> = {
  new: {},
  liked: { sort: 'liked' },
  'mine-liked': { liked: '1' },
  '2d': { kind: '2d' },
  '3d': { kind: '3d' },
};

export function AvatarGallery({ start }: { start?: 'mine' }) {
  const network = isNetworkSession(useAuth().session);
  const [mine, setMine] = React.useState(start === 'mine' || !network);
  const [view, setView] = React.useState<View>('new');
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="avatar-gallery">
      <Row label="Which avatars">
        {network
          ? VIEWS.map(([id, label]) => (
              <Chip
                key={id}
                on={!mine && view === id}
                onClick={() => (setView(id), setMine(false))}
                data-testid={`gallery-${id}`}
              >
                {label}
              </Chip>
            ))
          : null}
        <Chip on={mine} onClick={() => setMine(true)} data-testid="gallery-mine">
          Mine
        </Chip>
      </Row>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-1 md:px-5">
        {mine ? <Mine /> : <Everyone key={view} view={view} />}
      </div>
    </div>
  );
}

function Everyone({ view }: { view: View }) {
  const api = useShownAvatarApi();
  const { toast } = useToast();
  const load = React.useCallback(() => api.gallery(QUERY[view]), [api, view]);
  const { data, error, setData } = useShownList<GalleryPage>(load);
  const [page, setPage] = React.useState(0);
  const [busy, setBusy] = React.useState(false);
  const more = async () => {
    setBusy(true);
    try {
      const next = await api.gallery({ ...QUERY[view], page: String(page + 1) });
      setPage(page + 1);
      setData((d) => {
        const have = new Set(d?.items.map((x) => x.id));
        return { more: next.more, items: [...(d?.items ?? []), ...next.items.filter((x) => !have.has(x.id))] }; // prettier-ignore
      });
    } catch (e) {
      toast({ title: 'That did not load', description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  if (error)
    return (
      <StateView
        state="error"
        title="The gallery didn’t load"
        description={error}
        action={
          <Button size="sm" variant="secondary" onClick={() => void load()}>
            Try again
          </Button>
        }
      />
    );
  if (!data) return <Loading />;
  if (!data.items.length)
    return (
      <StateView
        state="empty"
        title={view === 'mine-liked' ? 'You have not liked one yet' : 'Nothing here yet'}
        description={
          view === 'mine-liked'
            ? 'Tap the heart on an avatar to find it here again.'
            : 'Make an avatar, tap Share and switch on “In the gallery”. Yours can be the first.'
        }
      />
    );
  return (
    <>
      <ul className={GRID}>
        {data.items.map((a) => (
          <li key={a.id} className="min-w-0">
            <ShownCard a={a} />
          </li>
        ))}
      </ul>
      {data.more ? (
        <Button
          variant="secondary"
          className="mx-auto mt-5 flex"
          loading={busy}
          onClick={() => void more()}
        >
          Show more
        </Button>
      ) : null}
    </>
  );
}

const Loading = () => (
  <div className={GRID} aria-busy="true">
    {[0, 1, 2, 3].map((i) => (
      <div key={i} className="aspect-[3/4] animate-pulse rounded-2xl bg-surface-raised" />
    ))}
  </div>
);

/** Somebody's avatar: like it, hear it, start your own from it, or report it. */
export function ShownCard({ a, quiet }: { a: ShownAvatar; quiet?: boolean }) {
  const api = useShownAvatarApi();
  const { toast } = useToast();
  const { openParts, previewProfile, available } = useProfileViewer();
  const motion = useAvatarMotion();
  const network = isNetworkSession(useAuth().session);
  const [like, setLike] = React.useState({ on: a.liked, n: a.likes });
  const [report, setReport] = React.useState(false);
  React.useEffect(() => setLike({ on: a.liked, n: a.likes }), [a.liked, a.likes]);
  const toggle = async () => {
    const was = like;
    setLike({ on: !was.on, n: was.n + (was.on ? -1 : 1) });
    try {
      const { likes } = await api.like(a.id, !was.on);
      setLike({ on: !was.on, n: likes });
    } catch (e) {
      setLike(was);
      toast({ title: 'That did not work', description: (e as Error).message, tone: 'danger' });
    }
  };
  return (
    <article
      className="overflow-hidden rounded-2xl border border-border bg-surface"
      data-testid="shown-avatar"
      aria-label={a.name}
    >
      <div className="relative">
        <ShownPicture parts={a} auto={motion} />
        {a.sound ? <SoundButton sound={a.sound} className="absolute end-2 top-2" /> : null}
      </div>
      <div className="px-3 pb-2 pt-2">
        <p className="truncate text-label font-semibold text-text">{a.name}</p>
        {a.by && !quiet ? (
          <button
            type="button"
            className={cn(
              'block max-w-full truncate rounded text-meta text-text-muted hover:text-accent',
              focus,
            )}
            onClick={() => previewProfile(a.by!.userId)}
          >
            by {a.by.name}
          </button>
        ) : null}
        <div className="mt-1 flex items-center gap-1">
          <button
            type="button"
            aria-pressed={like.on}
            aria-label={`Like ${a.name}`}
            disabled={quiet && a.mine}
            onClick={() => void toggle()}
            className={cn(
              '-ms-1.5 flex min-h-9 items-center gap-1.5 rounded-full px-2 text-label',
              focus,
              like.on ? 'text-rose-600 dark:text-rose-400' : 'text-text-muted hover:text-text',
            )}
            data-testid="shown-like"
          >
            <Heart className={cn('size-[18px]', like.on && 'fill-current')} aria-hidden />
            {like.n}
          </button>
          {a.remix && !a.mine && available ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => openParts(partsOf(a))}
              data-testid="shown-remix"
            >
              <Wand2 aria-hidden /> Use it
            </Button>
          ) : null}
          {!a.mine && network ? (
            <button
              type="button"
              onClick={() => setReport(true)}
              className={cn(
                'ms-auto rounded px-1 py-1.5 text-meta text-text-muted hover:text-text',
                focus,
              )}
              data-testid="shown-report"
            >
              Report
            </button>
          ) : null}
        </div>
      </div>
      {report ? (
        <ReportDialog
          targetType="avatar"
          targetId={a.id}
          name={`“${a.name}”`}
          open
          onOpenChange={setReport}
        />
      ) : null}
    </article>
  );
}

const where = (a: MyShownAvatar) =>
  a.removed
    ? 'Removed by our team'
    : [a.showcase && 'My profile', a.gallery && 'Gallery', a.url && 'Link']
        .filter(Boolean)
        .join(' · ') || 'Only me';

function Mine() {
  const api = useShownAvatarApi();
  const { toast } = useToast();
  const { openParts, openShare, openCharacter } = useProfileViewer();
  const motion = useAvatarMotion();
  const { data, error } = useShownList(api.mine);
  const [sure, setSure] = React.useState<string | null>(null);
  const file = React.useRef<HTMLInputElement>(null);
  const open = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      if (f.size > AVATAR_FILE_MAX) throw new Error();
      const got = AvatarFileSchema.parse(JSON.parse(await f.text()));
      openParts(partsOf(got as AvatarParts));
    } catch {
      toast({
        title: 'That is not a SampConnect avatar file',
        description: 'Open a file you saved here with “Avatar file”. Other 3D files do not work.',
        tone: 'danger',
      });
    }
  };
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => file.current?.click()}>
          Open an avatar file
        </Button>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          className="sr-only"
          tabIndex={-1}
          aria-label="Avatar file"
          onChange={(e) => void open(e)}
          data-testid="gallery-file"
        />
      </div>
      {error ? (
        <StateView state="error" title="Your avatars didn’t load" description={error} />
      ) : !data ? (
        <Loading />
      ) : !data.length ? (
        <div className="flex flex-col items-center gap-3 py-8 text-center">
          <p className="max-w-sm text-label font-normal text-text-muted">
            You have not shared an avatar yet. Make one in the 2D or 3D studio and tap Share.
          </p>
          <Button onClick={openCharacter}>Make one now</Button>
        </div>
      ) : (
        <ul className={GRID}>
          {data.map((a) => (
            <li
              key={a.id}
              className="min-w-0 overflow-hidden rounded-2xl border border-border bg-surface"
              data-testid="my-shown-avatar"
            >
              <div className="relative">
                <ShownPicture parts={a} auto={motion} />
                {a.sound ? <SoundButton sound={a.sound} className="absolute end-2 top-2" /> : null}
              </div>
              <div className="px-3 pb-2 pt-2">
                <p className="truncate text-label font-semibold text-text">{a.name}</p>
                <p className="truncate text-meta text-text-muted">
                  {where(a)}
                  {a.likes ? ` · ${a.likes} ♥` : ''}
                </p>
                <div className="-ms-2 mt-1 flex flex-wrap items-center">
                  {sure === a.id ? (
                    <>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() =>
                          void api.remove(a.id).catch((e: Error) =>
                            toast({
                              title: 'Not removed',
                              description: e.message,
                              tone: 'danger',
                            }),
                          )
                        }
                        data-testid="shown-remove-sure"
                      >
                        Remove
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setSure(null)}>
                        Keep
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => openShare({ parts: partsOf(a), name: a.name, item: a })}
                        data-testid="shown-change"
                      >
                        Share
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Edit a copy of ${a.name}`}
                        title="Edit a copy"
                        onClick={() => openParts(partsOf(a))}
                      >
                        <Pencil aria-hidden />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Remove ${a.name}`}
                        title="Remove"
                        onClick={() => setSure(a.id)}
                        data-testid="shown-remove"
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** The avatars somebody put on their profile. Other people see nothing when there are none. */
export function AvatarShowcase({ userId, mine }: { userId: string; mine: boolean }) {
  const api = useShownAvatarApi();
  const { openLook } = useProfileViewer();
  const load = React.useCallback(() => api.of(userId), [api, userId]);
  const { data } = useShownList(load);
  if (!data || (!data.items.length && !mine)) return null;
  return (
    <section
      className="rounded-3xl border border-border bg-surface p-4 sm:p-5"
      aria-label="Avatars"
      data-testid="avatar-showcase"
    >
      <div className="mb-3 flex items-center gap-2">
        <h2 className="flex-1 font-display text-h3 font-extrabold text-text">Avatars</h2>
        {mine ? (
          <Button size="sm" variant="secondary" onClick={() => openLook('gallery')}>
            {data.items.length ? 'Change' : 'Show an avatar'}
          </Button>
        ) : null}
      </div>
      {data.items.length ? (
        <ul className="flex snap-x gap-3 overflow-x-auto pb-1 [scrollbar-width:thin]">
          {data.items.map((a) => (
            <li key={a.id} className="w-40 shrink-0 snap-start sm:w-44">
              <ShownCard a={a} quiet />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-label font-normal text-text-muted">
          Your avatars can stand here for people who visit your profile.
        </p>
      )}
    </section>
  );
}
