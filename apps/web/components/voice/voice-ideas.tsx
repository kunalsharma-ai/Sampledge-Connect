'use client';
import * as React from 'react';
import {
  ArrowLeft,
  Bell,
  BellOff,
  ChevronUp,
  Flag,
  Info,
  MessageCircle,
  Search,
  Send,
  Share2,
  Trash2,
} from 'lucide-react';
import {
  VOICE_COMMENT_MAX,
  VOICE_IDEA_VIEWS,
  VOICE_REACTIONS,
  VOICE_REPORT_REASONS,
  VOICE_SECTIONS,
  voiceSectionLabel,
  type VoiceComment,
  type VoiceIdea,
  type VoiceIdeaView,
  type VoiceReportReason,
} from '@sampledge/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  Input,
  StateView,
  Textarea,
  cn,
  useToast,
} from '@sampledge/ui';
import { usePendingVoice, useVoice, useVoiceActions, useVoiceList } from '@/lib/voice';
import {
  CARD,
  KindTile,
  SELECT,
  StageBar,
  StagePill,
  VoiceEmpty,
  VoiceText,
  WaitingToSend,
  chip,
  when,
} from './voice-ui';

/** The person's choice at once, before the server answers. */
function useIdeaMe(idea: VoiceIdea) {
  const waiting = usePendingVoice().filter((a) => a.key.startsWith(`voice|idea|${idea.ideaId}|`));
  const me = Object.assign(
    { ...idea.me },
    ...waiting.map((a) => a.body as object),
  ) as VoiceIdea['me'];
  return { me, votes: idea.votes + (me.vote ? 1 : 0) - (idea.me.vote ? 1 : 0) };
}

export function VoteButton({ idea, big = false }: { idea: VoiceIdea; big?: boolean }) {
  const actions = useVoiceActions();
  const { me, votes } = useIdeaMe(idea);
  return (
    <button
      type="button"
      data-testid="voice-vote"
      aria-pressed={me.vote}
      aria-label={`Support this idea. ${votes} ${votes === 1 ? 'person supports' : 'people support'} it`}
      onClick={(e) => {
        e.stopPropagation();
        void actions.engage(idea.ideaId, { vote: !me.vote });
      }}
      className={cn(
        'group flex shrink-0 flex-col items-center justify-center rounded-xl border font-semibold transition-all hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-accent',
        big ? 'min-w-20 px-4 py-3' : 'min-w-14 px-2.5 py-2',
        me.vote
          ? 'border-accent bg-accent text-accent-fg shadow-md'
          : 'border-border bg-surface-raised text-text hover:border-accent',
      )}
    >
      <ChevronUp className="sc-voice-icon size-5" aria-hidden />
      <span className="text-body tabular-nums">{votes}</span>
      {big ? <span className="text-meta">{me.vote ? 'Supported' : 'Support'}</span> : null}
    </button>
  );
}

function Reactions({ idea }: { idea: VoiceIdea }) {
  const actions = useVoiceActions();
  const { me } = useIdeaMe(idea);
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Reactions">
      {VOICE_REACTIONS.map((r) => {
        const on = me.reaction === r;
        const n = (idea.reactions[r] ?? 0) + (on ? 1 : 0) - (idea.me.reaction === r ? 1 : 0);
        return (
          <button
            key={r}
            type="button"
            aria-pressed={on}
            aria-label={`React with ${r}`}
            onClick={() => void actions.engage(idea.ideaId, { reaction: on ? null : r })}
            className={cn(
              'flex items-center gap-1 rounded-full border px-2.5 py-1 text-label transition-transform hover:scale-110',
              on ? 'border-accent bg-accent-soft text-accent' : 'border-border text-text-muted',
            )}
          >
            <span aria-hidden>{r}</span>
            {n > 0 ? <span className="tabular-nums">{n}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

const byline = (i: VoiceIdea) =>
  i.mine && !i.authorName ? 'You (anonymous)' : (i.authorName ?? 'Anonymous');

/** IdeaSphere: public ideas (or thank-yous in Kudos Corner), only ever the approved copies. */
export function IdeaSphere({
  type,
  openId,
  onOpen,
  onNew,
}: {
  type: 'idea' | 'kudos';
  openId: string | null;
  onOpen: (id: string | null) => void;
  onNew: () => void;
}) {
  const [view, setView] = React.useState<VoiceIdeaView>(type === 'kudos' ? 'recent' : 'trending');
  const [sectionId, setSection] = React.useState('');
  const [text, setText] = React.useState('');
  const [q, setQ] = React.useState('');
  React.useEffect(() => {
    const id = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(id);
  }, [text]);
  const params = new URLSearchParams({ type, view });
  if (sectionId) params.set('sectionId', sectionId);
  if (q) params.set('q', q);
  const list = useVoiceList<VoiceIdea>(`/v1/voice/ideas?${params}`, (i) => i.ideaId, ['voice']);
  if (openId) return <IdeaPage id={openId} onBack={() => onOpen(null)} />;
  const kudos = type === 'kudos';
  return (
    <div className="space-y-4" data-testid="idea-sphere">
      {!kudos ? (
        <p className="flex items-start gap-2 rounded-xl border border-border bg-surface-raised p-3 text-label font-normal text-text-muted">
          <Info className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
          Your support shows the team what matters. It doesn’t guarantee that an idea is built; the
          team also looks at effort, safety and what fits SampConnect.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <label className="relative min-w-52 flex-1">
          <Search
            className="pointer-events-none absolute start-3 top-3 size-4 text-text-subtle"
            aria-hidden
          />
          <Input
            type="search"
            className="ps-9"
            aria-label={kudos ? 'Search thank-yous' : 'Search ideas'}
            placeholder={kudos ? 'Search thank-yous' : 'Search ideas before adding one'}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        {!kudos ? (
          <select
            aria-label="Part of the app"
            className={cn(SELECT, 'w-auto max-w-56')}
            value={sectionId}
            onChange={(e) => setSection(e.target.value)}
          >
            <option value="">Every part of the app</option>
            {VOICE_SECTIONS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        ) : null}
        <Button onClick={onNew}>{kudos ? 'Say thank you' : 'Share an idea'}</Button>
      </div>
      {!kudos ? (
        <div
          className="flex gap-2 overflow-x-auto pb-1 scroll-fade-x"
          role="group"
          aria-label="Show"
        >
          {VOICE_IDEA_VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              aria-pressed={view === v.id}
              onClick={() => setView(v.id)}
              className={chip(view === v.id)}
            >
              {v.label}
            </button>
          ))}
        </div>
      ) : null}
      {!list.items ? (
        list.error ? (
          <StateView state="error" description={list.error.message} />
        ) : (
          <StateView state="loading" />
        )
      ) : !list.items.length ? (
        <VoiceEmpty
          kind={type}
          title={
            q || sectionId
              ? 'Nothing matches'
              : kudos
                ? 'No public thank-yous yet'
                : view === 'following'
                  ? 'You don’t follow an idea yet'
                  : 'No ideas here yet'
          }
          text={
            q || sectionId
              ? 'Try other words, or be the first to suggest it.'
              : 'Ideas appear here once their author allows it and the team has checked them.'
          }
          action={
            <Button onClick={onNew}>{kudos ? 'Say thank you' : 'Share the first one'}</Button>
          }
        />
      ) : (
        <ul className={cn('grid gap-3', kudos ? 'sm:grid-cols-2' : 'lg:grid-cols-2')}>
          {list.items.map((i) => (
            <li
              key={i.ideaId}
              data-testid="idea-card"
              className={cn(
                CARD,
                'sc-voice-in relative flex gap-3 p-4 transition-shadow hover:shadow-md',
              )}
            >
              {kudos ? <KindTile kind="kudos" size={36} /> : <VoteButton idea={i} />}
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => onOpen(i.ideaId)}
                  className="block w-full text-start text-body font-semibold text-text hover:text-accent"
                >
                  {i.title}
                </button>
                <div className="mt-1 line-clamp-2 text-label font-normal text-text-muted">
                  <VoiceText text={i.description} className="!text-label !text-text-muted" />
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-meta text-text-muted">
                  {!kudos ? <StagePill stage={i.stage} /> : null}
                  <span>{byline(i)}</span>
                  <span>{new Date(i.createdAt).toLocaleDateString()}</span>
                  {voiceSectionLabel(i.sectionId) ? (
                    <span>{voiceSectionLabel(i.sectionId)}</span>
                  ) : null}
                  <span className="flex items-center gap-1">
                    <MessageCircle className="size-3.5" aria-hidden /> {i.comments}
                    <span className="sr-only">comments</span>
                  </span>
                  {i.scope === 'org' ? <span>Your workspace only</span> : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {list.next ? (
        <Button
          variant="secondary"
          className="mx-auto flex"
          loading={list.loadingMore}
          onClick={() => void list.loadMore()}
        >
          Show more
        </Button>
      ) : null}
    </div>
  );
}

function IdeaPage({ id, onBack }: { id: string; onBack: () => void }) {
  const { data: idea, error } = useVoice<VoiceIdea>(`/v1/voice/ideas/${id}`, ['voice']);
  const comments = useVoiceList<VoiceComment>(
    `/v1/voice/ideas/${id}/comments`,
    (c) => c.commentId,
    ['voice'],
  );
  const actions = useVoiceActions();
  const { toast } = useToast();
  const [text, setText] = React.useState('');
  const [report, setReport] = React.useState<{ commentId: string | null } | null>(null);
  const waiting = usePendingVoice();
  const back = (
    <Button variant="ghost" size="sm" onClick={onBack}>
      <ArrowLeft className="rtl:rotate-180" aria-hidden /> All ideas
    </Button>
  );
  if (!idea)
    return error ? (
      <StateView state="error" title="This idea isn’t here any more" action={back} />
    ) : (
      <StateView state="loading" />
    );
  const follow = waiting.find((a) => a.key === `voice|idea|${id}|follow`)?.body as
    { follow: boolean } | undefined;
  const following = follow?.follow ?? idea.me.follow;
  const share = async () => {
    const url = `${window.location.origin}/app?voice=${idea.ideaId}&k=voice_idea`;
    try {
      if (navigator.share) await navigator.share({ title: idea.title, url });
      else {
        await navigator.clipboard.writeText(url);
        toast({ title: 'Link copied', tone: 'success' });
      }
    } catch {
      // Closed the share sheet.
    }
  };
  return (
    <div className="space-y-5" data-testid="idea-page">
      {back}
      <article className={cn(CARD, 'p-5')}>
        <div className="flex items-start gap-4">
          {idea.type === 'idea' ? <VoteButton idea={idea} big /> : <KindTile kind="kudos" />}
          <div className="min-w-0 flex-1 space-y-2">
            <h2 className="break-words text-h2 text-text">{idea.title}</h2>
            <p className="flex flex-wrap items-center gap-2 text-meta text-text-muted">
              {idea.type === 'idea' ? <StagePill stage={idea.stage} /> : null}
              <span>
                {byline(idea)}, {when(idea.createdAt)}
              </span>
              {voiceSectionLabel(idea.sectionId) ? (
                <span>{voiceSectionLabel(idea.sectionId)}</span>
              ) : null}
            </p>
          </div>
        </div>
        {idea.type === 'idea' ? (
          <div className="mt-4">
            <StageBar stage={idea.stage} />
          </div>
        ) : null}
        <VoiceText text={idea.description} className="mt-4" />
        {idea.teamNote ? (
          <div className="mt-4 rounded-xl border border-accent/30 bg-accent-soft p-3">
            <p className="text-meta font-semibold text-accent">From the team</p>
            <VoiceText text={idea.teamNote} />
          </div>
        ) : null}
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border pt-4">
          <Reactions idea={idea} />
          <span className="flex-1" />
          <Button
            size="sm"
            variant="secondary"
            aria-pressed={following}
            onClick={() => void actions.engage(id, { follow: !following })}
          >
            {following ? <BellOff aria-hidden /> : <Bell aria-hidden />}
            {following ? 'Stop following' : 'Follow'}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => void share()}>
            <Share2 aria-hidden /> Share
          </Button>
          {!idea.mine ? (
            <Button size="sm" variant="ghost" onClick={() => setReport({ commentId: null })}>
              <Flag aria-hidden /> Report
            </Button>
          ) : null}
        </div>
      </article>
      <section aria-label="Comments" className="space-y-3">
        <h3 className="text-h3 text-text">Comments ({idea.comments})</h3>
        <ul className="space-y-2">
          {(comments.items ?? []).map((c) => (
            <li key={c.commentId} className={cn(CARD, 'p-3')} data-testid="idea-comment">
              <div className="flex items-center gap-2 text-meta text-text-muted">
                <span className="font-semibold text-text">{c.authorName}</span>
                {c.team ? (
                  <span className="rounded-full bg-accent px-2 py-0.5 font-semibold text-accent-fg">
                    Team
                  </span>
                ) : null}
                <time dateTime={c.createdAt}>{when(c.createdAt)}</time>
                <span className="flex-1" />
                {c.mine ? (
                  <button
                    type="button"
                    aria-label="Delete my comment"
                    className="rounded p-1.5 hover:bg-surface-raised hover:text-danger"
                    onClick={() =>
                      void actions
                        .removeComment(id, c.commentId)
                        .then(() => comments.refresh())
                        .catch((e: Error) => toast({ title: e.message, tone: 'danger' }))
                    }
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    aria-label="Report this comment"
                    className="rounded p-1.5 hover:bg-surface-raised hover:text-text"
                    onClick={() => setReport({ commentId: c.commentId })}
                  >
                    <Flag className="size-3.5" />
                  </button>
                )}
              </div>
              <VoiceText text={c.text} className="mt-1" />
            </li>
          ))}
          {waiting
            .filter((a) => a.key.startsWith(`voice|comment|${id}|`))
            .map((a) => (
              <li key={a.key} className={cn(CARD, 'border-dashed p-3 opacity-80')}>
                <VoiceText text={(a.body as { text: string }).text} />
                {a.state === 'failed' ? (
                  <span role="alert" className="text-meta text-danger">
                    Not sent: {a.lastError?.message}
                  </span>
                ) : (
                  <WaitingToSend />
                )}
              </li>
            ))}
        </ul>
        {comments.next ? (
          <Button variant="secondary" size="sm" onClick={() => void comments.loadMore()}>
            More comments
          </Button>
        ) : null}
        {idea.canComment ? (
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!text.trim()) return;
              void actions.comment(id, text.trim());
              setText('');
            }}
          >
            <Textarea
              aria-label="Write a comment"
              rows={2}
              maxLength={VOICE_COMMENT_MAX}
              placeholder="Add a comment. Everyone who sees the idea can read it, with your name."
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <Button type="submit" size="icon" aria-label="Send comment" disabled={!text.trim()}>
              <Send />
            </Button>
          </form>
        ) : (
          <p className="text-label font-normal text-text-muted">Comments are switched off.</p>
        )}
      </section>
      <Dialog open={!!report} onOpenChange={(o) => !o && setReport(null)}>
        <DialogContent
          title={report?.commentId ? 'Report this comment' : 'Report this idea'}
          description="The team looks at it. Nobody else sees that you reported it."
        >
          <div className="space-y-2">
            {(Object.keys(VOICE_REPORT_REASONS) as VoiceReportReason[]).map((r) => (
              <button
                key={r}
                type="button"
                className="block w-full rounded-lg border border-border px-3 py-2.5 text-start text-label text-text hover:border-accent hover:bg-accent-soft"
                onClick={() => {
                  void actions.report(id, r, report?.commentId ?? null);
                  setReport(null);
                  toast({ title: 'Thank you. The team will look at it.', tone: 'success' });
                }}
              >
                {VOICE_REPORT_REASONS[r]}
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
