'use client';
import * as React from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Globe2,
  History,
  Link2,
  RotateCcw,
  Send,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import {
  VOICE_ISSUES,
  VOICE_KIND_INFO,
  VOICE_PRIORITY_LABELS,
  isVoiceDone,
  voiceSectionLabel,
  type VoiceEvent,
  type VoiceEventKind,
  type VoiceFileRules,
  type VoiceHome,
  type VoiceReply,
  type VoiceRoute,
  type VoiceSubmission,
} from '@sampledge/contracts';
import { Button, StateView, Textarea, cn, useToast } from '@sampledge/ui';
import {
  usePendingVoice,
  useVoice,
  useVoiceActions,
  useVoiceFiles,
  type VoiceSide,
} from '@/lib/voice';
import {
  CARD,
  KindTile,
  StagePill,
  Stars,
  StatusPill,
  VoiceEditor,
  VoiceFileList,
  VoiceFilePicker,
  VoiceText,
  WaitingToSend,
  when,
} from './voice-ui';

const EVENT: Record<VoiceEventKind, (e: VoiceEvent) => string> = {
  submitted: (e) => `${e.byName} sent this`,
  reply: (e) => `${e.byName} replied`,
  status: (e) => `${e.byName} changed the status to ${e.to}`,
  assigned: (e) => (e.to ? `Given to ${e.to}` : 'Nobody is assigned now'),
  passed_on: () => 'Passed on to the SampConnect team',
  escalated: (e) => `Marked: ${e.to}`,
  merged: (e) => `Joined with ${e.to}`,
  priority: (e) => `Priority is now ${e.to}`,
  category: (e) => `Moved to ${e.to}`,
  published: () => 'Added to IdeaSphere',
  unpublished: () => 'Taken out of IdeaSphere',
  rated: (e) => `Rated ${e.to}`,
};

/** Everything that happened, oldest first. */
export function VoiceTimeline({ events }: { events: VoiceEvent[] }) {
  return (
    <ol className="relative space-y-3 border-s-2 border-border ps-4" data-testid="voice-timeline">
      {events.map((e, i) => (
        <li key={i} className="relative">
          <span
            aria-hidden
            className={cn(
              'absolute -start-[22px] top-1.5 size-2.5 rounded-full ring-4 ring-surface',
              i === events.length - 1 ? 'bg-accent' : 'bg-border-strong',
            )}
          />
          <p className="text-label font-normal text-text">{EVENT[e.kind](e)}</p>
          <time dateTime={e.at} className="text-meta text-text-subtle">
            {when(e.at)}
          </time>
        </li>
      ))}
    </ol>
  );
}

/** The conversation, used by the author and the desk. */
export function VoiceConversation({
  item,
  mineIs,
  onHelpful,
}: {
  item: VoiceSubmission;
  /** Which side the reader is on: their own messages sit on the right. */
  mineIs: 'requester' | 'team';
  onHelpful?: (replyId: string, v: boolean | null) => void;
}) {
  const pending = usePendingVoice().filter((a) => a.key.startsWith(`voice|reply|${item.id}|`));
  const own = (r: Pick<VoiceReply, 'side'>) =>
    mineIs === 'requester' ? r.side === 'requester' : r.side !== 'requester';
  const last = [...item.replies].reverse().find(own);
  return (
    <ol className="space-y-4" aria-label="Conversation" data-testid="voice-conversation">
      {item.replies.map((r) => (
        <li
          key={r.replyId}
          className={cn('sc-voice-in flex flex-col', own(r) ? 'items-end' : 'items-start')}
        >
          <div
            className={cn(
              'max-w-[min(46rem,92%)] rounded-2xl border px-4 py-3',
              own(r)
                ? 'rounded-ee-md border-accent/30 bg-accent-soft'
                : 'rounded-es-md border-border bg-surface-raised',
            )}
          >
            <p className="mb-1 flex flex-wrap items-baseline gap-x-2 text-meta">
              <span className="font-semibold text-text">{r.authorName}</span>
              <time dateTime={r.createdAt} className="text-text-muted">
                {when(r.createdAt)}
              </time>
            </p>
            <VoiceText text={r.text} />
            <VoiceFileList files={r.files} />
          </div>
          {onHelpful && r.side !== 'requester' ? (
            <div className="mt-1 flex items-center gap-1 text-meta text-text-muted">
              Was this helpful?
              {([true, false] as const).map((v) => (
                <button
                  key={String(v)}
                  type="button"
                  aria-pressed={r.helpful === v}
                  aria-label={v ? 'Helpful' : 'Not helpful'}
                  onClick={() => onHelpful(r.replyId, r.helpful === v ? null : v)}
                  className={cn(
                    'rounded-full p-1.5 hover:bg-surface-raised',
                    r.helpful === v && 'bg-accent-soft text-accent',
                  )}
                >
                  {v ? <ThumbsUp className="size-3.5" /> : <ThumbsDown className="size-3.5" />}
                </button>
              ))}
            </div>
          ) : null}
          {last?.replyId === r.replyId ? (
            <span className="mt-1 flex items-center gap-1 text-meta text-text-subtle">
              {item.seenAt && item.seenAt >= r.createdAt ? (
                <>
                  <CheckCheck className="size-3.5 text-accent" aria-hidden /> Seen
                </>
              ) : (
                <>
                  <Check className="size-3.5" aria-hidden /> Delivered
                </>
              )}
            </span>
          ) : null}
        </li>
      ))}
      {pending
        .filter((a) => {
          const id = (a.body as { clientId?: string } | undefined)?.clientId;
          return !!id;
        })
        .map((a) => (
          <li key={a.key} className="flex flex-col items-end">
            <div className="max-w-[92%] rounded-2xl rounded-ee-md border border-dashed border-accent/40 px-4 py-3 opacity-80">
              <VoiceText text={(a.body as { text?: string }).text ?? ''} />
            </div>
            {a.state === 'failed' ? (
              <span role="alert" className="mt-1 text-meta text-danger">
                Not sent: {a.lastError?.message}
              </span>
            ) : (
              <WaitingToSend />
            )}
          </li>
        ))}
    </ol>
  );
}

export function VoiceReplyBox({
  item,
  side,
  rules,
  label = 'Write a reply',
}: {
  item: VoiceSubmission;
  side: VoiceSide;
  rules: VoiceFileRules;
  label?: string;
}) {
  const actions = useVoiceActions(side);
  const [text, setText] = React.useState('');
  const [needsInfo, setNeedsInfo] = React.useState(false);
  const files = useVoiceFiles(side, item.route);
  const [adding, setAdding] = React.useState(false);
  const empty = !text.trim() && !files.ids.length;
  return (
    <form
      data-testid="voice-reply"
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (empty || files.busy) return;
        void actions.reply(item.id, item.title, {
          text: text.trim(),
          attachmentIds: files.ids,
          needsInfo: side !== 'mine' && needsInfo,
        });
        setText('');
        setNeedsInfo(false);
        files.clear();
        setAdding(false);
      }}
    >
      <VoiceEditor
        value={text}
        onChange={setText}
        label={label}
        placeholder={label}
        rows={3}
        tools={false}
      />
      {adding ? <VoiceFilePicker files={files} rules={rules} recording /> : null}
      <div className="flex flex-wrap items-center gap-2">
        {!adding ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => setAdding(true)}>
            Add files
          </Button>
        ) : null}
        {side !== 'mine' ? (
          <label className="flex cursor-pointer items-center gap-2 text-label font-normal text-text">
            <input
              type="checkbox"
              checked={needsInfo}
              onChange={(e) => setNeedsInfo(e.target.checked)}
              className="size-4 accent-[var(--sc-color-accent)]"
            />
            I need more information
          </label>
        ) : null}
        <Button type="submit" size="sm" className="ms-auto" disabled={empty || files.busy}>
          <Send aria-hidden /> Send
        </Button>
      </div>
    </form>
  );
}

/** After it is resolved. Kept apart from votes on ideas. */
function RatingCard({ item }: { item: VoiceSubmission }) {
  const actions = useVoiceActions();
  const pending = usePendingVoice().some((a) => a.key === `voice|rate|${item.id}`);
  const [edit, setEdit] = React.useState(false);
  const [stars, setStars] = React.useState(item.rating?.stars ?? 0);
  const [helpful, setHelpful] = React.useState(item.rating?.helpful ?? null);
  const [solved, setSolved] = React.useState(item.rating?.solved ?? null);
  const [comment, setComment] = React.useState(item.rating?.comment ?? '');
  const [suggestion, setSuggestion] = React.useState(item.rating?.suggestion ?? '');
  if ((item.rating || pending) && !edit)
    return (
      <section
        className={cn(CARD, 'flex flex-wrap items-center gap-3 p-4')}
        aria-label="Your rating"
      >
        <Stars value={item.rating?.stars ?? stars} />
        <p className="flex-1 text-label font-normal text-text">Thank you for rating the answer.</p>
        <Button variant="ghost" size="sm" onClick={() => setEdit(true)}>
          Change
        </Button>
      </section>
    );
  const yesNo = (label: string, v: boolean | null, set: (v: boolean) => void) => (
    <div className="flex items-center gap-2 text-label font-normal text-text">
      <span className="flex-1">{label}</span>
      {([true, false] as const).map((x) => (
        <button
          key={String(x)}
          type="button"
          aria-pressed={v === x}
          aria-label={`${label} ${x ? 'Yes' : 'No'}`}
          onClick={() => set(x)}
          className={cn(
            'rounded-full border px-3 py-1',
            v === x ? 'border-accent bg-accent text-accent-fg' : 'border-border',
          )}
        >
          {x ? 'Yes' : 'No'}
        </button>
      ))}
    </div>
  );
  return (
    <form
      data-testid="voice-rating"
      className={cn(CARD, 'space-y-3 p-4')}
      onSubmit={(e) => {
        e.preventDefault();
        if (!stars) return;
        void actions.rate(item.id, item.title, { stars, helpful, solved, comment, suggestion });
        setEdit(false);
      }}
    >
      <h3 className="text-h3 text-text">How did we do?</h3>
      <Stars value={stars} onChange={setStars} label="How happy are you with the answer?" />
      {stars ? (
        <div className="sc-voice-in space-y-3">
          {yesNo('Was the answer helpful?', helpful, setHelpful)}
          {yesNo('Is it solved for you?', solved, setSolved)}
          <Textarea
            aria-label="Comments"
            rows={2}
            maxLength={1000}
            placeholder="Anything to say about it? (optional)"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          <Textarea
            aria-label="What could be better"
            rows={2}
            maxLength={1000}
            placeholder="What could be better? (optional)"
            value={suggestion}
            onChange={(e) => setSuggestion(e.target.value)}
          />
          <Button type="submit" size="sm">
            Send rating
          </Button>
        </div>
      ) : null}
    </form>
  );
}

/** The facts next to a submission. */
export function VoiceFacts({
  item,
  extra = [],
}: {
  item: VoiceSubmission;
  extra?: [string, React.ReactNode][];
}) {
  const rows: [string, React.ReactNode][] = [
    [
      'Reference',
      <span key="r" className="font-mono font-semibold">
        {item.ref}
      </span>,
    ],
    ['Category', item.categoryLabel],
    ['Sent', when(item.createdAt)],
    ['Looked after by', item.route === 'platform' ? 'SampConnect team' : 'Your workspace'],
    ['Assigned to', item.assigneeName],
    ['Part of the app', voiceSectionLabel(item.sectionId)],
    ['Kind of problem', VOICE_ISSUES.find((i) => i.id === item.issueType)?.label],
    ['Priority', VOICE_PRIORITY_LABELS[item.priority]],
    ['Error message', item.errorText && <code key="e">{item.errorText}</code>],
    [
      'Device',
      item.device &&
        [
          item.device.device,
          item.device.os,
          item.device.browser,
          item.device.screen,
          item.device.appVersion,
        ]
          .filter(Boolean)
          .join(', '),
    ],
    ['Usual answer time', item.responseTime],
    ...extra,
  ];
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-label font-normal">
      {rows
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <React.Fragment key={k}>
            <dt className="text-text-muted">{k}</dt>
            <dd className="min-w-0 break-words text-text">{v}</dd>
          </React.Fragment>
        ))}
    </dl>
  );
}

export function VoiceBodyCard({ item }: { item: VoiceSubmission }) {
  return (
    <article className={cn(CARD, 'p-4 sm:p-5')}>
      <VoiceText text={item.body} />
      {!item.body ? <p className="text-body text-text-muted">No description.</p> : null}
      <VoiceFileList files={item.files} />
    </article>
  );
}

/** One submission of your own: what you sent, the conversation, the history and the rating. */
export function VoiceThread({
  id,
  home,
  onBack,
  onIdea,
}: {
  id: string;
  home: VoiceHome | null;
  onBack: () => void;
  onIdea: (ideaId: string) => void;
}) {
  const { data: item, error } = useVoice<VoiceSubmission>(`/v1/voice/submissions/${id}`, [
    'support',
    'voice',
  ]);
  const actions = useVoiceActions();
  const { toast } = useToast();
  const unread = item?.unread;
  const read = actions.read;
  React.useEffect(() => {
    if (unread) void read(id);
  }, [unread, id, read]);
  if (!item)
    return error ? (
      <StateView
        state="error"
        title="Couldn’t open this submission"
        description={error.message}
        action={<Button onClick={onBack}>Back</Button>}
      />
    ) : (
      <StateView state="loading" />
    );
  const done = isVoiceDone(item.status);
  const rules = home?.rules[item.route as VoiceRoute]?.files;
  const canShare = (item.kind === 'idea' || item.kind === 'kudos') && home?.ideas;
  return (
    <div data-testid="voice-thread" className="space-y-5">
      <header className="flex items-start gap-3">
        <Button variant="ghost" size="icon" aria-label="Back" onClick={onBack}>
          <ArrowLeft className="rtl:rotate-180" />
        </Button>
        <KindTile kind={item.kind} />
        <div className="min-w-0 flex-1">
          <h2 className="break-words text-h2 text-text">{item.title}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-meta text-text-muted">
            <span className="font-mono font-semibold text-accent">{item.ref}</span>
            <StatusPill status={item.status} />
            <span>{VOICE_KIND_INFO[item.kind].label}</span>
          </div>
        </div>
      </header>
      {item.mergedInto ? (
        <p className="flex items-center gap-2 rounded-xl border border-border bg-surface-raised p-3 text-label font-normal text-text">
          <Link2 className="size-4 shrink-0 text-accent" aria-hidden />
          Someone reported the same thing, so this was joined with {item.mergedInto.ref}. You still
          hear every change here.
        </p>
      ) : null}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="min-w-0 space-y-5">
          <VoiceBodyCard item={item} />
          <VoiceConversation
            item={item}
            mineIs="requester"
            onHelpful={(r, v) => void actions.helpful(item.id, r, v)}
          />
          {item.canRate ? <RatingCard key={item.rating?.at ?? 'new'} item={item} /> : null}
          {!item.mergedInto && rules ? (
            <VoiceReplyBox
              item={item}
              side="mine"
              rules={rules}
              label={done ? 'Not solved? Write here to reopen it' : 'Write a follow-up'}
            />
          ) : null}
        </div>
        <aside className="space-y-4">
          <section className={cn(CARD, 'p-4')} aria-label="Details">
            <VoiceFacts item={item} />
            {!item.mergedInto ? (
              <Button
                className="mt-4 w-full"
                variant="secondary"
                size="sm"
                onClick={() => {
                  void actions.updateMine(item.id, item.title, {
                    status: done ? 'open' : 'resolved',
                  });
                  toast({ title: done ? 'Opened again' : 'Marked as solved', tone: 'success' });
                }}
              >
                {done ? <RotateCcw aria-hidden /> : <Check aria-hidden />}
                {done ? 'Open it again' : 'It’s solved'}
              </Button>
            ) : null}
          </section>
          {canShare ? (
            <section className={cn(CARD, 'space-y-2 p-4')} aria-label="IdeaSphere">
              <h3 className="flex items-center gap-2 text-label font-semibold text-text">
                <Globe2 className="size-4 text-accent" aria-hidden /> IdeaSphere
              </h3>
              <p className="text-meta text-text-muted">
                {item.share === 'private'
                  ? 'Private. Only you and the team see it.'
                  : item.idea?.state === 'live'
                    ? 'Public now. Others can support it.'
                    : item.idea?.state === 'hidden'
                      ? 'The team keeps it out of IdeaSphere.'
                      : 'Waiting for the team to check it.'}
              </p>
              {item.idea?.state === 'live' ? (
                <div className="flex items-center gap-2">
                  {item.kind === 'idea' ? <StagePill stage={item.idea.stage} /> : null}
                  <Button variant="link" size="sm" onClick={() => onIdea(item.idea!.ideaId)}>
                    Open
                  </Button>
                </div>
              ) : null}
              <select
                aria-label="Who can see it"
                value={item.share}
                onChange={(e) =>
                  void actions.updateMine(item.id, item.title, {
                    share: e.target.value as VoiceSubmission['share'],
                  })
                }
                className="h-9 w-full rounded-md border border-border bg-surface-sunken px-2 text-label text-text"
              >
                <option value="private">Only me and the team</option>
                <option value="named">Public with my name</option>
                <option value="anonymous">Public without my name</option>
              </select>
            </section>
          ) : null}
          <section className={cn(CARD, 'p-4')} aria-label="History">
            <h3 className="mb-3 flex items-center gap-2 text-label font-semibold text-text">
              <History className="size-4 text-accent" aria-hidden /> What happened
            </h3>
            <VoiceTimeline events={item.events} />
          </section>
        </aside>
      </div>
    </div>
  );
}
