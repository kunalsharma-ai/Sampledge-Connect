'use client';
import * as React from 'react';
import {
  Check,
  ChevronUp,
  EyeOff,
  Hand,
  ListChecks,
  MessageSquare,
  Pin,
  Plus,
  Swords,
  Trophy,
  X,
} from 'lucide-react';
import {
  LIVE_BATTLE_ROUNDS,
  LIVE_BATTLE_ROUND_SECONDS,
  LIVE_BATTLE_SECONDS,
  LIVE_POLL_OPTIONS_MAX,
  LIVE_POLL_SECONDS,
  LIVE_QUESTION_MAX,
  liveCount,
  uuidv7,
  type LiveBattle,
  type LivePoll,
  type LiveQuestion,
  type LiveView,
} from '@sampledge/contracts';
import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  Switch,
  cn,
  useToast,
} from '@sampledge/ui';
import { liveError, useLiveApi, useLiveData } from '@/lib/live';
import { SELECT } from './go-live';
import { useLeft } from './live-grid';
import { Card } from './live-together';

/** Questions, polls, quizzes and battles in a broadcast (docs/vibelive.md). */

interface Props {
  live: LiveView;
  setLive: (v: LiveView) => void;
}
function useSend({ live, setLive }: Props) {
  const api = useLiveApi();
  const { toast } = useToast();
  return async (method: string, path: string, body?: unknown): Promise<boolean> => {
    try {
      setLive(await api.req<LiveView>(method, `/${live.liveId}${path}`, body));
      return true;
    } catch (e) {
      toast({ title: liveError(e), tone: 'danger' });
      return false;
    }
  };
}
const time = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const pressable =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-default';

// ─── questions ──────────────────────────────────────────────────────────────

export function QuestionsPanel({ live, className }: { live: LiveView; className?: string }) {
  const api = useLiveApi();
  const { toast } = useToast();
  const [sort, setSort] = React.useState<'top' | 'new'>('top');
  const path = `/${live.liveId}/questions`;
  const { data, error, reload } = useLiveData<{ questions: LiveQuestion[] }>(
    `${path}?sort=${sort}`,
    0,
    { liveId: live.liveId, of: 'questions' },
  );
  const [text, setText] = React.useState('');
  const [anonymous, setAnonymous] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const manage = live.me.rights.includes('questions');
  const mayAsk = live.isHost || live.allow.questions;
  const run = async (what: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await what();
      await reload();
    } catch (e) {
      toast({ title: liveError(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const set = (q: LiveQuestion, body: object) =>
    void run(() => api.req('PATCH', `${path}/${q.questionId}`, body));
  const list = data?.questions ?? [];
  return (
    <div className={cn('flex min-h-0 flex-col gap-2', className)} data-testid="live-questions">
      <div className="flex gap-1.5" role="group" aria-label="Order">
        {(
          [
            ['top', 'Most wanted'],
            ['new', 'Newest'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={sort === id}
            onClick={() => setSort(id)}
            className={cn(
              'rounded-full px-3 py-1 text-[12px]',
              pressable,
              sort === id ? 'bg-white text-[#0b1220]' : 'bg-white/15 text-white hover:bg-white/25',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto [scrollbar-width:thin]">
        {error ? <li className="text-[13px] text-[#FFC2CF]">{error}</li> : null}
        {data && !list.length ? (
          <li className="py-6 text-center text-[13px] text-white/75">
            No questions yet. {mayAsk ? 'Ask the first one.' : ''}
          </li>
        ) : null}
        {list.map((q) => (
          <li
            key={q.questionId}
            className={cn(
              'flex gap-2.5 rounded-xl bg-white/10 p-2.5 text-white',
              q.state === 'answering' && 'ring-2 ring-[#F9A825]',
              (q.state === 'answered' || q.state === 'hidden') && 'opacity-70',
            )}
          >
            <button
              type="button"
              disabled={q.mine || busy}
              aria-pressed={q.voted}
              aria-label={`${q.votes} want this answered. ${q.voted ? 'Take your vote back' : 'Vote for it'}`}
              onClick={() =>
                void run(() => api.req(q.voted ? 'DELETE' : 'PUT', `${path}/${q.questionId}/vote`))
              }
              className={cn(
                'flex h-12 w-10 shrink-0 flex-col items-center justify-center rounded-lg text-[13px] font-semibold tabular-nums',
                pressable,
                q.voted ? 'bg-[#E0245E]' : 'bg-white/15 enabled:hover:bg-white/25',
              )}
              data-testid="live-upvote"
            >
              <ChevronUp className="size-4" aria-hidden />
              {q.votes}
            </button>
            <div className="min-w-0 flex-1">
              <p className="break-words text-[14px] leading-snug">{q.text}</p>
              <p className="mt-0.5 text-[12px] text-white/70">
                {q.author?.displayName ?? 'Asked without a name'}
                {q.state === 'answering'
                  ? ', being answered now'
                  : q.state === 'answered'
                    ? ', answered'
                    : q.state === 'hidden'
                      ? ', hidden'
                      : ''}
              </p>
              {manage ? (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {q.state === 'open' || q.state === 'hidden' ? (
                    <Small onClick={() => set(q, { state: 'answering' })}>
                      <MessageSquare /> Answer now
                    </Small>
                  ) : null}
                  {q.state === 'answering' || q.state === 'open' ? (
                    <Small onClick={() => set(q, { state: 'answered' })}>
                      <Check /> Answered
                    </Small>
                  ) : null}
                  {q.state === 'open' ? (
                    <Small onClick={() => set(q, { pinned: !q.pinned })}>
                      <Pin /> {q.pinned ? 'Unpin' : 'Pin'}
                    </Small>
                  ) : null}
                  <Small
                    onClick={() => set(q, { state: q.state === 'hidden' ? 'open' : 'hidden' })}
                  >
                    <EyeOff /> {q.state === 'hidden' ? 'Show' : 'Hide'}
                  </Small>
                </div>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {mayAsk ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            const t = text.trim();
            if (t.length < 3) return;
            void run(async () => {
              await api.req('POST', path, { clientQuestionId: uuidv7(), text: t, anonymous });
              setText('');
            });
          }}
        >
          <div className="flex gap-2">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={LIVE_QUESTION_MAX}
              placeholder="Ask a question"
              aria-label="Ask a question"
              className="h-11 min-w-0 flex-1 rounded-full border border-white/25 bg-black/40 px-4 text-[14px] text-white placeholder:text-white/60 focus-visible:border-white focus-visible:outline-none"
              data-testid="live-question-input"
            />
            <Button type="submit" disabled={busy || text.trim().length < 3} className="h-11">
              Ask
            </Button>
          </div>
          <label className="flex items-center gap-2 text-[12px] text-white/80">
            <input
              type="checkbox"
              className="size-4 accent-[#E0245E]"
              checked={anonymous}
              onChange={(e) => setAnonymous(e.target.checked)}
            />
            Ask without my name (the host doesn’t see who asked)
          </label>
        </form>
      ) : (
        <p className="text-[13px] text-white/75">The host turned questions off.</p>
      )}
    </div>
  );
}
function Small(props: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        'inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[12px] hover:bg-white/25 [&_svg]:size-3.5',
        pressable,
      )}
    />
  );
}

/** The question the host answers now, or pinned. */
function QuestionCard({ q }: { q: LiveQuestion }) {
  return (
    <Card className="border-[#F9A825]/60">
      <p className="text-[12px] font-semibold uppercase tracking-wide text-[#FFD166]">
        {q.state === 'answering' ? 'Answering now' : 'Question'}
      </p>
      <p className="!mt-1 break-words text-[15px]">{q.text}</p>
      <p className="!mt-1 text-[12px] text-white/70">
        {q.author?.displayName ?? 'Asked without a name'}, {q.votes}{' '}
        {q.votes === 1 ? 'vote' : 'votes'}
      </p>
    </Card>
  );
}

// ─── polls and quizzes ──────────────────────────────────────────────────────

function PollCard({ poll, ...p }: Props & { poll: LivePoll }) {
  const { live } = p;
  const send = useSend(p);
  const mine = live.me.poll?.pollId === poll.pollId ? live.me.poll.choices : null;
  const [picked, setPicked] = React.useState<number[]>([]);
  const left = useLeft(poll.open ? poll.endsAt : null);
  const boss = live.isHost || live.me.cohost;
  const ask = poll.open && !mine && !live.isHost;
  const results = !ask;
  const vote = (choices: number[]) =>
    void send('POST', `/polls/${poll.pollId}/vote`, { choices }).then(() => setPicked([]));
  return (
    <Card>
      <div className="flex items-start gap-2">
        <span className="min-w-0 flex-1">
          <span className="text-[12px] font-semibold uppercase tracking-wide text-[#8FD3FF]">
            {poll.kind === 'quiz' ? 'Quiz' : 'Poll'}
            {poll.open ? (poll.endsAt ? `, ${time(left)} left` : '') : ', closed'}
          </span>
          <span className="block break-words text-[15px] font-semibold">{poll.question}</span>
        </span>
        {boss ? (
          <Small
            aria-label={poll.open ? 'Close the poll' : 'Take the poll off the screen'}
            onClick={() => void send('DELETE', poll.open ? '/polls' : '/polls?clear=1')}
          >
            {poll.open ? 'Close' : <X />}
          </Small>
        ) : null}
      </div>
      <ul className="space-y-1.5">
        {poll.options.map((o, i) => {
          const share = poll.voters ? Math.round((o.votes / poll.voters) * 100) : 0;
          const right = poll.correct === i;
          const own = mine?.includes(i) || picked.includes(i);
          return (
            <li key={i}>
              <button
                type="button"
                disabled={!ask}
                aria-pressed={!!own}
                onClick={() =>
                  poll.multiple
                    ? setPicked((x) => (x.includes(i) ? x.filter((n) => n !== i) : [...x, i]))
                    : vote([i])
                }
                className={cn(
                  'relative flex w-full items-center gap-2 overflow-hidden rounded-lg border px-3 py-2 text-start text-[14px]',
                  pressable,
                  right
                    ? 'border-[#4ADE80]'
                    : own
                      ? 'border-white'
                      : 'border-white/20 enabled:hover:bg-white/15',
                )}
                data-testid="live-poll-option"
              >
                {results ? (
                  <span
                    className={cn(
                      'absolute inset-y-0 start-0 transition-[width] duration-500',
                      right ? 'bg-[#15803D]' : 'bg-[#2563EB]/60',
                    )}
                    style={{ width: `${share}%` }}
                    aria-hidden
                  />
                ) : null}
                <span className="relative min-w-0 flex-1 break-words">{o.text}</span>
                {own || right ? (
                  <Check
                    className="relative size-4 shrink-0"
                    aria-label={right ? 'Right answer' : 'Your answer'}
                  />
                ) : null}
                {results ? <span className="relative tabular-nums">{share}%</span> : null}
              </button>
            </li>
          );
        })}
      </ul>
      {ask && poll.multiple ? (
        <Button size="sm" disabled={!picked.length} onClick={() => vote(picked)}>
          Send my answers
        </Button>
      ) : null}
      <p className="!mt-2 text-[12px] text-white/70">
        {liveCount(poll.voters)} {poll.voters === 1 ? 'person' : 'people'} answered
        {poll.kind === 'quiz' && poll.open && mine ? '. The right answer comes when it closes' : ''}
      </p>
      {poll.leaders.length ? (
        <ol className="space-y-1 border-t border-white/15 pt-2" aria-label="Most right answers">
          {poll.leaders.map((l, i) => (
            <li key={l.person.userId} className="flex items-center gap-2 text-[13px]">
              <span className="w-4 tabular-nums text-white/70">{i + 1}</span>
              <Avatar
                name={l.person.displayName}
                who={l.person.userId}
                src={l.person.avatarUrl}
                size="xs"
                profile={false}
              />
              <span className="min-w-0 flex-1 truncate">{l.person.displayName}</span>
              <span className="tabular-nums">{l.right}</span>
            </li>
          ))}
        </ol>
      ) : null}
    </Card>
  );
}

export function PollDialog({ onClose, ...p }: Props & { onClose: () => void }) {
  const send = useSend(p);
  const [kind, setKind] = React.useState<'poll' | 'quiz'>('poll');
  const [question, setQuestion] = React.useState('');
  const [options, setOptions] = React.useState(['', '']);
  const [correct, setCorrect] = React.useState<number | null>(null);
  const [multiple, setMultiple] = React.useState(false);
  const [seconds, setSeconds] = React.useState(60);
  const [busy, setBusy] = React.useState(false);
  const id = React.useRef(uuidv7());
  const filled = options.map((o) => o.trim());
  const ok =
    question.trim().length > 1 &&
    filled.every(Boolean) &&
    (kind === 'poll' || correct !== null) &&
    !busy;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Ask your viewers" description="Everyone watching answers at once.">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setBusy(true);
            void send('POST', '/polls', {
              clientPollId: id.current,
              kind,
              question: question.trim(),
              options: filled,
              multiple,
              correct: kind === 'quiz' ? correct : null,
              seconds,
            }).then((done) => (done ? onClose() : setBusy(false)));
          }}
        >
          <div className="flex gap-2">
            {(
              [
                ['poll', 'Poll'],
                ['quiz', 'Quiz question'],
              ] as const
            ).map(([k, label]) => (
              <Button
                key={k}
                type="button"
                size="sm"
                variant={kind === k ? 'primary' : 'secondary'}
                aria-pressed={kind === k}
                onClick={() => setKind(k)}
              >
                {label}
              </Button>
            ))}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setKind('poll');
                setOptions(['Yes', 'No']);
              }}
            >
              Yes or no
            </Button>
          </div>
          <Field label="Question" htmlFor="live-poll-q">
            <Input
              id="live-poll-q"
              value={question}
              maxLength={200}
              onChange={(e) => setQuestion(e.target.value)}
              data-testid="live-poll-question"
            />
          </Field>
          <fieldset className="space-y-2">
            <legend className="mb-1.5 text-label text-text">
              {kind === 'quiz' ? 'Answers, and which one is right' : 'Answers'}
            </legend>
            {options.map((o, i) => (
              <div key={i} className="flex items-center gap-2">
                {kind === 'quiz' ? (
                  <input
                    type="radio"
                    name="right"
                    className="size-4 accent-accent"
                    checked={correct === i}
                    onChange={() => setCorrect(i)}
                    aria-label={`Answer ${i + 1} is right`}
                  />
                ) : null}
                <Input
                  value={o}
                  maxLength={80}
                  aria-label={`Answer ${i + 1}`}
                  placeholder={`Answer ${i + 1}`}
                  onChange={(e) =>
                    setOptions(options.map((x, n) => (n === i ? e.target.value : x)))
                  }
                />
                {options.length > 2 ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    aria-label={`Remove answer ${i + 1}`}
                    onClick={() => {
                      setOptions(options.filter((_, n) => n !== i));
                      setCorrect(null);
                    }}
                  >
                    <X />
                  </Button>
                ) : null}
              </div>
            ))}
            {options.length < LIVE_POLL_OPTIONS_MAX ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setOptions([...options, ''])}
              >
                <Plus /> Another answer
              </Button>
            ) : null}
          </fieldset>
          {kind === 'poll' ? (
            <div className="flex items-center gap-3">
              <span className="flex-1 text-label text-text">Several answers allowed</span>
              <Switch label="Several answers allowed" checked={multiple} onChange={setMultiple} />
            </div>
          ) : null}
          <Field label="Closes" htmlFor="live-poll-t">
            <select
              id="live-poll-t"
              className={SELECT}
              value={seconds}
              onChange={(e) => setSeconds(Number(e.target.value))}
            >
              {LIVE_POLL_SECONDS.map((s) => (
                <option key={s} value={s}>
                  {s ? `After ${s < 60 ? `${s} seconds` : `${s / 60} min`}` : 'When I close it'}
                </option>
              ))}
            </select>
          </Field>
          <Button type="submit" disabled={!ok} data-testid="live-poll-start">
            <ListChecks /> Show it to everyone
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── battles ────────────────────────────────────────────────────────────────

function BattleCard({ b, me, ...p }: Props & { b: LiveBattle; me: string }) {
  const { live } = p;
  const send = useSend(p);
  const left = useLeft(b.open ? (b.round?.endsAt ?? b.endsAt) : null);
  const [x, y] = b.sides;
  const all = x.votes + y.votes;
  const share = all ? Math.round((x.votes / all) * 100) : 50;
  const mine = live.me.battle?.battleId === b.battleId ? live.me.battle.userId : null;
  const fighter = b.sides.some((s) => s.person.userId === me);
  const boss = live.isHost || live.me.cohost;
  const [choice, setChoice] = React.useState<{ round: number; i: number } | null>(null);
  const side = (s: typeof x, colour: string) => (
    <button
      type="button"
      disabled={!b.open || fighter || !!mine}
      aria-pressed={mine === s.person.userId}
      onClick={() => void send('POST', `/battle/${b.battleId}/vote/${s.person.userId}`)}
      className={cn(
        'flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl border-2 p-2 text-center',
        pressable,
        mine === s.person.userId
          ? 'border-white'
          : 'border-transparent enabled:hover:border-white/50',
      )}
      style={{ background: colour }}
      data-testid="live-battle-side"
    >
      <Avatar
        name={s.person.displayName}
        who={s.person.userId}
        src={s.person.avatarUrl}
        size="sm"
        profile={false}
      />
      <span className="w-full truncate text-[13px] font-semibold">{s.person.displayName}</span>
      <span className="text-[12px] tabular-nums">
        {b.mode === 'quiz' ? `${s.points} right, ` : ''}
        {liveCount(s.votes)} {s.votes === 1 ? 'vote' : 'votes'}
      </span>
      {b.winnerId === s.person.userId ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#F9A825] px-2 text-[12px] font-bold text-[#1b1200]">
          <Trophy className="size-3.5" aria-hidden /> Winner
        </span>
      ) : null}
    </button>
  );
  return (
    <Card>
      <div className="flex items-center gap-2">
        <Swords className="size-4 text-[#FFD166]" aria-hidden />
        <p className="min-w-0 flex-1 truncate text-[14px] font-semibold">
          {b.topic || (b.mode === 'quiz' ? 'Quiz battle' : 'Battle')}
        </p>
        <span className="text-[13px] tabular-nums" role="timer">
          {b.open ? time(left) : b.winnerId ? 'Over' : 'A draw'}
        </span>
        {boss ? (
          <Small
            aria-label={b.open ? 'End the battle' : 'Take the battle off the screen'}
            onClick={() => void send('DELETE', '/battle')}
          >
            {b.open ? 'End' : <X />}
          </Small>
        ) : null}
      </div>
      <div className="flex gap-2">
        {side(x, '#1D4ED8')}
        {side(y, '#BE123C')}
      </div>
      <div className="flex h-2 overflow-hidden rounded-full" aria-hidden>
        <span
          className="bg-[#3B82F6] transition-[width] duration-500"
          style={{ width: `${share}%` }}
        />
        <span className="flex-1 bg-[#F43F5E]" />
      </div>
      {b.round ? (
        <div className="space-y-2">
          <p className="text-[12px] text-white/70">
            Question {b.round.n} of {b.round.of}
          </p>
          <p className="!mt-0 text-[15px] font-semibold">{b.round.question}</p>
          <div className="grid grid-cols-2 gap-1.5">
            {b.round.options.map((o, i) =>
              fighter ? (
                <button
                  key={i}
                  type="button"
                  disabled={b.round!.answered.includes(me)}
                  onClick={() => {
                    setChoice({ round: b.round!.n, i });
                    void send('POST', `/battle/${b.battleId}/answer`, {
                      round: b.round!.n,
                      choice: i,
                    });
                  }}
                  className={cn(
                    'rounded-lg border px-2 py-2 text-[13px] enabled:hover:bg-white/15',
                    pressable,
                    choice?.round === b.round!.n && choice.i === i
                      ? 'border-white bg-white/20'
                      : 'border-white/25',
                  )}
                  data-testid="live-battle-answer"
                >
                  {o}
                </button>
              ) : (
                <p key={i} className="rounded-lg border border-white/25 px-2 py-2 text-[13px]">
                  {o}
                </p>
              ),
            )}
          </div>
        </div>
      ) : null}
      {b.last ? (
        <p className="text-[12px] text-white/80">
          {b.last.question} <b>{b.last.answer}</b>.{' '}
          {b.last.right.length
            ? `${b.sides
                .filter((s) => b.last!.right.includes(s.person.userId))
                .map((s) => s.person.displayName)
                .join(' and ')} knew it.`
            : 'Nobody knew it.'}
        </p>
      ) : null}
      {b.open && !fighter ? (
        <p className="text-[12px] text-white/70">
          {mine ? 'Your vote is in.' : 'Tap the one you are for. One vote each.'}
        </p>
      ) : null}
    </Card>
  );
}

export function BattleDialog({ onClose, ...p }: Props & { onClose: () => void }) {
  const { live } = p;
  const send = useSend(p);
  const [userId, setUserId] = React.useState(live.stage[0]?.person.userId ?? '');
  const [mode, setMode] = React.useState<'vote' | 'quiz'>('vote');
  const [topic, setTopic] = React.useState('');
  const [seconds, setSeconds] = React.useState(180);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Start a battle" description="You against somebody on screen.">
        {live.stage.length ? (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void send('POST', '/battle', { userId, mode, topic: topic.trim(), seconds }).then(
                (ok) => ok && onClose(),
              );
            }}
          >
            <Field label="Against" htmlFor="live-battle-who">
              <select
                id="live-battle-who"
                className={SELECT}
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
              >
                {live.stage.map((s) => (
                  <option key={s.person.userId} value={s.person.userId}>
                    {s.person.displayName}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid gap-2 sm:grid-cols-2">
              {(
                [
                  [
                    'vote',
                    'Viewers decide',
                    'A debate, a joke, a talent: one vote for each viewer',
                  ],
                  [
                    'quiz',
                    'Quiz battle',
                    `${LIVE_BATTLE_ROUNDS} Brain Arena questions, ${LIVE_BATTLE_ROUND_SECONDS} seconds each`,
                  ],
                ] as const
              ).map(([k, label, hint]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={mode === k}
                  onClick={() => setMode(k)}
                  className={cn(
                    'rounded-xl border p-3 text-start focus-visible:outline-2 focus-visible:outline-accent',
                    mode === k ? 'border-accent bg-accent-soft' : 'border-border',
                  )}
                >
                  <span className="block text-label text-text">{label}</span>
                  <span className="block text-meta text-text-muted">{hint}</span>
                </button>
              ))}
            </div>
            <Field label="Topic (optional)" htmlFor="live-battle-topic">
              <Input
                id="live-battle-topic"
                value={topic}
                maxLength={120}
                onChange={(e) => setTopic(e.target.value)}
              />
            </Field>
            {mode === 'vote' ? (
              <Field label="How long" htmlFor="live-battle-time">
                <select
                  id="live-battle-time"
                  className={SELECT}
                  value={seconds}
                  onChange={(e) => setSeconds(Number(e.target.value))}
                >
                  {LIVE_BATTLE_SECONDS.map((s) => (
                    <option key={s} value={s}>
                      {s / 60} min
                    </option>
                  ))}
                </select>
              </Field>
            ) : null}
            <Button type="submit" data-testid="live-battle-start">
              <Swords /> Start
            </Button>
          </form>
        ) : (
          <p className="flex items-center gap-2 text-label font-normal text-text-muted">
            <Hand className="size-4" aria-hidden /> Bring somebody on screen first, then you can
            start a battle.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** What is going on, over the picture. */
export function OnScreenCards({ me, ...p }: Props & { me: string }) {
  const { battle, poll, question } = p.live;
  return (
    <>
      {battle ? <BattleCard b={battle} me={me} {...p} /> : null}
      {poll ? <PollCard key={poll.pollId} poll={poll} {...p} /> : null}
      {question ? <QuestionCard q={question} /> : null}
    </>
  );
}
