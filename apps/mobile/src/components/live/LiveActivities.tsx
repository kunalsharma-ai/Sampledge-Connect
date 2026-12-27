import { Ionicons } from '@expo/vector-icons';
import {
  LIVE_BATTLE_ROUNDS,
  LIVE_BATTLE_ROUND_SECONDS,
  LIVE_BATTLE_SECONDS,
  LIVE_POLL_OPTIONS_MAX,
  LIVE_POLL_SECONDS,
  LIVE_QUESTION_MAX,
  liveCount,
  liveDuration,
  uuidv7,
  type LiveBattle,
  type LivePoll,
  type LiveQuestion,
  type LiveView,
} from '@sampledge/contracts';
import { useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useAttempt, useLeft, useLiveData, useLiveSend } from '../../state/useLive';
import { fonts, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import { Chips } from '../Chips';
import { Field, SmallButton } from '../NetworkBits';
import { Text } from '../Text';
import { LiveSheet, StageCard, StagePill } from './LiveBits';

/** Questions, polls, quizzes and battles in a broadcast (docs/vibelive.md). */

interface Props {
  live: LiveView;
  setLive: (v: LiveView) => void;
}
function useChange({ live, setLive }: Props) {
  const send = useLiveSend();
  const { run, ...rest } = useAttempt();
  return {
    ...rest,
    change: (method: 'POST' | 'DELETE', path: string, body?: unknown) =>
      run(async () => setLive(await send<LiveView>(method, `/${live.liveId}${path}`, body))),
  };
}
const White = ({ children, dim }: { children: ReactNode; dim?: boolean }) => (
  <Text variant={dim ? 'meta' : 'body'} style={{ color: dim ? '#d7dbe4' : '#fff' }}>
    {children}
  </Text>
);

// ─── questions ──────────────────────────────────────────────────────────────

const ABOUT: Record<LiveQuestion['state'], string> = {
  open: '',
  answering: ', being answered now',
  answered: ', answered',
  hidden: ', hidden',
};

export function QuestionsSheet({ live, onClose }: { live: LiveView; onClose: () => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const send = useLiveSend();
  const { error, busy, run } = useAttempt();
  const [sort, setSort] = useState<'top' | 'new'>('top');
  const [text, setText] = useState('');
  const [anonymous, setAnonymous] = useState(false);
  const id = useRef(uuidv7());
  const path = `/${live.liveId}/questions`;
  const list = useLiveData<{ questions: LiveQuestion[] }>(`${path}?sort=${sort}`, 0, {
    liveId: live.liveId,
    of: 'questions',
  });
  const manage = live.me.rights.includes('questions');
  const mayAsk = live.isHost || live.allow.questions;
  const act = (what: () => Promise<unknown>) =>
    void run(async () => {
      await what();
      await list.reload();
    });
  const set = (q: LiveQuestion, body: object) =>
    act(() => send('PATCH', `${path}/${q.questionId}`, body));
  return (
    <LiveSheet title="Questions" onClose={onClose}>
      {mayAsk ? (
        <View style={{ gap: space.sm }}>
          <Field
            label="Ask a question"
            value={text}
            onChangeText={setText}
            maxLength={LIVE_QUESTION_MAX}
            multiline
          />
          <View style={styles.row}>
            <Text variant="meta" tone="muted" style={{ flex: 1 }}>
              Without my name (the SampConnect team can still see it if it is reported)
            </Text>
            <Switch
              value={anonymous}
              onValueChange={setAnonymous}
              accessibilityLabel="Ask without my name"
            />
          </View>
          <Button
            title="Ask"
            busy={busy}
            disabled={text.trim().length < 3}
            onPress={() =>
              act(async () => {
                await send('POST', path, { clientQuestionId: id.current, text, anonymous });
                id.current = uuidv7();
                setText('');
              })
            }
          />
        </View>
      ) : (
        <Text tone="muted">The host turned questions off.</Text>
      )}
      {error || list.error ? <Text tone="danger">{error ?? list.error}</Text> : null}
      <Chips
        label="Order"
        options={[
          { key: 'top', label: 'Most wanted' },
          { key: 'new', label: 'Newest' },
        ]}
        selected={[sort]}
        onToggle={setSort}
      />
      {list.data && !list.data.questions.length ? (
        <Text tone="muted">No questions yet.</Text>
      ) : null}
      {list.data?.questions.map((q) => (
        <View
          key={q.questionId}
          style={[
            styles.question,
            { backgroundColor: c.surfaceRaised },
            q.state === 'answering' && { borderWidth: 2, borderColor: '#F9A825' },
            (q.state === 'answered' || q.state === 'hidden') && { opacity: 0.7 },
          ]}
        >
          <Pressable
            disabled={q.mine || busy}
            onPress={() =>
              act(() => send(q.voted ? 'DELETE' : 'PUT', `${path}/${q.questionId}/vote`))
            }
            accessibilityRole="button"
            accessibilityState={{ selected: q.voted, disabled: q.mine }}
            accessibilityLabel={`${q.votes} want this answered. ${q.voted ? 'Take your vote back' : 'Vote for it'}`}
            style={[styles.vote, { backgroundColor: q.voted ? c.accent : c.surfaceSunken }]}
          >
            <Ionicons name="chevron-up" size={16} color={q.voted ? c.onAccent : c.text} />
            <Text variant="label" style={{ color: q.voted ? c.onAccent : c.text }}>
              {q.votes}
            </Text>
          </Pressable>
          <View style={{ flex: 1, gap: 4 }}>
            <Text>{q.text}</Text>
            <Text variant="meta" tone="muted">
              {q.author?.displayName ?? 'Asked without a name'}
              {ABOUT[q.state]}
            </Text>
            {manage ? (
              <View style={styles.wrap}>
                {q.state === 'open' || q.state === 'hidden' ? (
                  <SmallButton title="Answer now" onPress={() => set(q, { state: 'answering' })} />
                ) : null}
                {q.state === 'answering' || q.state === 'open' ? (
                  <SmallButton title="Answered" onPress={() => set(q, { state: 'answered' })} />
                ) : null}
                {q.state === 'open' ? (
                  <SmallButton
                    title={q.pinned ? 'Unpin' : 'Pin'}
                    onPress={() => set(q, { pinned: !q.pinned })}
                  />
                ) : null}
                <SmallButton
                  title={q.state === 'hidden' ? 'Show' : 'Hide'}
                  onPress={() => set(q, { state: q.state === 'hidden' ? 'open' : 'hidden' })}
                />
              </View>
            ) : null}
          </View>
        </View>
      ))}
    </LiveSheet>
  );
}

// ─── polls and quizzes ──────────────────────────────────────────────────────

function PollCard({ poll, ...p }: Props & { poll: LivePoll }) {
  const { live } = p;
  const { change, error, busy } = useChange(p);
  const mine = live.me.poll?.pollId === poll.pollId ? live.me.poll.choices : null;
  const [picked, setPicked] = useState<number[]>([]);
  const left = useLeft(poll.open ? poll.endsAt : null);
  const ask = poll.open && !mine && !live.isHost;
  const vote = (choices: number[]) =>
    void change('POST', `/polls/${poll.pollId}/vote`, { choices }).then(() => setPicked([]));
  return (
    <StageCard>
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text variant="meta" style={styles.kind}>
            {poll.kind === 'quiz' ? 'Quiz' : 'Poll'}
            {poll.open ? (poll.endsAt ? `, ${liveDuration(left)} left` : '') : ', closed'}
          </Text>
          <White>{poll.question}</White>
        </View>
        {live.isHost || live.me.cohost ? (
          <StagePill
            title={poll.open ? 'Close' : undefined}
            icon={poll.open ? undefined : 'close'}
            label={poll.open ? 'Close the poll' : 'Take the poll off the screen'}
            onPress={() => void change('DELETE', poll.open ? '/polls' : '/polls?clear=1')}
          />
        ) : null}
      </View>
      {poll.options.map((o, i) => {
        const share = poll.voters ? Math.round((o.votes / poll.voters) * 100) : 0;
        const right = poll.correct === i;
        const own = mine?.includes(i) || picked.includes(i);
        return (
          <Pressable
            key={i}
            disabled={!ask || busy}
            onPress={() =>
              poll.multiple
                ? setPicked((x) => (x.includes(i) ? x.filter((n) => n !== i) : [...x, i]))
                : vote([i])
            }
            accessibilityRole={poll.multiple ? 'checkbox' : 'button'}
            accessibilityState={{ selected: !!own, disabled: !ask }}
            accessibilityLabel={`${o.text}${ask ? '' : `, ${share}%`}${right ? ', right answer' : ''}${own ? ', your answer' : ''}`}
            style={[
              styles.option,
              own && { borderColor: '#fff' },
              right && { borderColor: '#4ADE80' },
            ]}
          >
            {ask ? null : (
              <View
                style={[
                  styles.bar,
                  { width: `${share}%`, backgroundColor: right ? '#15803D' : '#2A4F9E' },
                ]}
              />
            )}
            <Text style={{ color: '#fff', flex: 1 }}>{o.text}</Text>
            {own || right ? <Ionicons name="checkmark" size={16} color="#fff" /> : null}
            {ask ? null : <White>{share}%</White>}
          </Pressable>
        );
      })}
      {ask && poll.multiple ? (
        <StagePill
          main
          title="Send my answers"
          disabled={!picked.length || busy}
          onPress={() => vote(picked)}
        />
      ) : null}
      <White dim>
        {liveCount(poll.voters)} {poll.voters === 1 ? 'person' : 'people'} answered
        {poll.kind === 'quiz' && poll.open && mine ? '. The right answer comes when it closes' : ''}
      </White>
      {poll.leaders.map((l, i) => (
        <View key={l.person.userId} style={styles.row}>
          <White dim>{i + 1}</White>
          <Avatar name={l.person.displayName} uri={l.person.avatarUrl} size={22} />
          <Text variant="label" style={{ color: '#fff', flex: 1 }} numberOfLines={1}>
            {l.person.displayName}
          </Text>
          <White dim>{l.right} right</White>
        </View>
      ))}
      {error ? <White dim>{error}</White> : null}
    </StageCard>
  );
}

const secondsLabel = (s: number) =>
  s ? `After ${s < 60 ? `${s} seconds` : `${s / 60} min`}` : 'When I close it';

export function PollSheet({ onClose, ...p }: Props & { onClose: () => void }) {
  const { change, error, busy } = useChange(p);
  const [kind, setKind] = useState<'poll' | 'quiz'>('poll');
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [correct, setCorrect] = useState<number | null>(null);
  const [multiple, setMultiple] = useState(false);
  const [seconds, setSeconds] = useState('60');
  const id = useRef(uuidv7());
  const filled = options.map((o) => o.trim());
  const ok =
    question.trim().length > 1 && filled.every(Boolean) && (kind === 'poll' || correct !== null);
  return (
    <LiveSheet title="Ask your viewers" onClose={onClose}>
      <Chips
        label="Kind"
        options={[
          { key: 'poll', label: 'Poll' },
          { key: 'quiz', label: 'Quiz question' },
        ]}
        selected={[kind]}
        onToggle={setKind}
      />
      <Field label="Question" value={question} onChangeText={setQuestion} maxLength={200} />
      {options.map((o, i) => (
        <View key={i} style={[styles.row, { alignItems: 'flex-end' }]}>
          <View style={{ flex: 1 }}>
            <Field
              label={`Answer ${i + 1}`}
              value={o}
              maxLength={80}
              onChangeText={(t) => setOptions(options.map((x, n) => (n === i ? t : x)))}
            />
          </View>
          {kind === 'quiz' ? (
            <SmallButton
              kind={correct === i ? 'primary' : 'quiet'}
              title={correct === i ? 'Right' : 'Mark right'}
              accessibilityLabel={`Answer ${i + 1} is right`}
              onPress={() => setCorrect(i)}
            />
          ) : null}
          {options.length > 2 ? (
            <SmallButton
              icon="close"
              accessibilityLabel={`Remove answer ${i + 1}`}
              onPress={() => {
                setOptions(options.filter((_, n) => n !== i));
                setCorrect(null);
              }}
            />
          ) : null}
        </View>
      ))}
      <View style={styles.wrap}>
        {options.length < LIVE_POLL_OPTIONS_MAX ? (
          <SmallButton
            icon="add"
            title="Another answer"
            onPress={() => setOptions([...options, ''])}
          />
        ) : null}
        <SmallButton
          title="Yes or no"
          onPress={() => {
            setKind('poll');
            setOptions(['Yes', 'No']);
          }}
        />
      </View>
      {kind === 'poll' ? (
        <View style={styles.row}>
          <Text style={{ flex: 1 }}>Several answers allowed</Text>
          <Switch
            value={multiple}
            onValueChange={setMultiple}
            accessibilityLabel="Several answers allowed"
          />
        </View>
      ) : null}
      <Text variant="label" tone="muted">
        Closes
      </Text>
      <Chips
        label="Closes"
        options={LIVE_POLL_SECONDS.map((s) => ({ key: String(s), label: secondsLabel(s) }))}
        selected={[seconds]}
        onToggle={setSeconds}
      />
      {error ? <Text tone="danger">{error}</Text> : null}
      <Button
        title="Show it to everyone"
        busy={busy}
        disabled={!ok}
        onPress={() =>
          void change('POST', '/polls', {
            clientPollId: id.current,
            kind,
            question: question.trim(),
            options: filled,
            multiple: kind === 'poll' && multiple,
            correct: kind === 'quiz' ? correct : null,
            seconds: Number(seconds),
          }).then((done) => done && onClose())
        }
      />
    </LiveSheet>
  );
}

// ─── battles ────────────────────────────────────────────────────────────────

function BattleCard({ b, me, ...p }: Props & { b: LiveBattle; me: string }) {
  const { live } = p;
  const { change, error, busy } = useChange(p);
  const left = useLeft(b.open ? (b.round?.endsAt ?? b.endsAt) : null);
  const mine = live.me.battle?.battleId === b.battleId ? live.me.battle.userId : null;
  const fighter = b.sides.some((s) => s.person.userId === me);
  const [choice, setChoice] = useState<{ round: number; i: number } | null>(null);
  const { round, last } = b;
  return (
    <StageCard>
      <View style={styles.row}>
        <Text style={{ color: '#fff', flex: 1, fontFamily: fonts.semibold }} numberOfLines={2}>
          {b.topic || (b.mode === 'quiz' ? 'Quiz battle' : 'Battle')}
        </Text>
        <White dim>{b.open ? liveDuration(left) : b.winnerId ? 'Over' : 'A draw'}</White>
        {live.isHost || live.me.cohost ? (
          <StagePill
            title={b.open ? 'End' : undefined}
            icon={b.open ? undefined : 'close'}
            label={b.open ? 'End the battle' : 'Take the battle off the screen'}
            onPress={() => void change('DELETE', '/battle')}
          />
        ) : null}
      </View>
      <View style={styles.row}>
        {b.sides.map((s, i) => {
          const own = mine === s.person.userId;
          const score = `${b.mode === 'quiz' ? `${s.points} right, ` : ''}${liveCount(s.votes)} ${s.votes === 1 ? 'vote' : 'votes'}`;
          return (
            <Pressable
              key={s.person.userId}
              disabled={!b.open || fighter || !!mine || busy}
              onPress={() => void change('POST', `/battle/${b.battleId}/vote/${s.person.userId}`)}
              accessibilityRole="button"
              accessibilityState={{ selected: own }}
              accessibilityLabel={`${s.person.displayName}, ${score}${b.winnerId === s.person.userId ? ', winner' : ''}`}
              style={[
                styles.side,
                { backgroundColor: i ? '#BE123C' : '#1D4ED8' },
                own && { borderColor: '#fff' },
              ]}
            >
              <Avatar name={s.person.displayName} uri={s.person.avatarUrl} size={32} />
              <Text variant="label" style={{ color: '#fff' }} numberOfLines={1}>
                {s.person.displayName}
              </Text>
              <Text variant="meta" style={{ color: '#fff' }}>
                {b.winnerId === s.person.userId ? '🏆 ' : ''}
                {score}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {round ? (
        <>
          <White dim>
            Question {round.n} of {round.of}
          </White>
          <White>{round.question}</White>
          <View style={styles.wrap}>
            {round.options.map((o, i) => (
              <Pressable
                key={i}
                disabled={!fighter || round.answered.includes(me) || busy}
                onPress={() => {
                  setChoice({ round: round.n, i });
                  void change('POST', `/battle/${b.battleId}/answer`, {
                    round: round.n,
                    choice: i,
                  });
                }}
                accessibilityRole={fighter ? 'button' : 'text'}
                style={[
                  styles.option,
                  { flexBasis: '46%', flexGrow: 1 },
                  choice?.round === round.n && choice.i === i && { borderColor: '#fff' },
                ]}
              >
                <White>{o}</White>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
      {last ? (
        <White dim>
          {last.question} {last.answer}.{' '}
          {last.right.length
            ? `${b.sides
                .filter((s) => last.right.includes(s.person.userId))
                .map((s) => s.person.displayName)
                .join(' and ')} knew it.`
            : 'Nobody knew it.'}
        </White>
      ) : null}
      {b.open && !fighter ? (
        <White dim>{mine ? 'Your vote is in.' : 'Tap the one you are for. One vote each.'}</White>
      ) : null}
      {error ? <White dim>{error}</White> : null}
    </StageCard>
  );
}

export function BattleSheet({ onClose, ...p }: Props & { onClose: () => void }) {
  const { live } = p;
  const { change, error, busy } = useChange(p);
  const [userId, setUserId] = useState(live.stage[0]?.person.userId ?? '');
  const [mode, setMode] = useState<'vote' | 'quiz'>('vote');
  const [topic, setTopic] = useState('');
  const [seconds, setSeconds] = useState('180');
  return (
    <LiveSheet title="Start a battle" onClose={onClose}>
      {live.stage.length ? (
        <>
          <Text variant="label" tone="muted">
            Against
          </Text>
          <Chips
            label="Against"
            options={live.stage.map((s) => ({
              key: s.person.userId,
              label: s.person.displayName,
            }))}
            selected={[userId]}
            onToggle={setUserId}
          />
          <Chips
            label="How it is decided"
            options={[
              { key: 'vote', label: 'Viewers decide' },
              { key: 'quiz', label: 'Quiz battle' },
            ]}
            selected={[mode]}
            onToggle={setMode}
          />
          <Text variant="meta" tone="muted">
            {mode === 'vote'
              ? 'A debate, a joke, a talent: one vote for each viewer.'
              : `${LIVE_BATTLE_ROUNDS} Brain Arena questions, ${LIVE_BATTLE_ROUND_SECONDS} seconds each.`}
          </Text>
          <Field label="Topic (optional)" value={topic} onChangeText={setTopic} maxLength={120} />
          {mode === 'vote' ? (
            <Chips
              label="How long"
              options={LIVE_BATTLE_SECONDS.map((s) => ({ key: String(s), label: `${s / 60} min` }))}
              selected={[seconds]}
              onToggle={setSeconds}
            />
          ) : null}
          {error ? <Text tone="danger">{error}</Text> : null}
          <Button
            title="Start"
            busy={busy}
            onPress={() =>
              void change('POST', '/battle', {
                userId,
                mode,
                topic: topic.trim(),
                seconds: Number(seconds),
              }).then((ok) => ok && onClose())
            }
          />
        </>
      ) : (
        <Text tone="muted">Bring somebody on screen first, then you can start a battle.</Text>
      )}
    </LiveSheet>
  );
}

/** What is going on, over the picture. */
export function OnScreenCards({
  me,
  children,
  ...p
}: Props & { me: string; children?: ReactNode }) {
  const { battle, poll, question } = p.live;
  return (
    <ScrollView
      style={{ flexGrow: 0, maxHeight: 300 }}
      contentContainerStyle={{ gap: 8 }}
      showsVerticalScrollIndicator={false}
    >
      {children}
      {battle ? <BattleCard b={battle} me={me} {...p} /> : null}
      {poll ? <PollCard key={poll.pollId} poll={poll} {...p} /> : null}
      {question ? (
        <StageCard gold>
          <Text variant="meta" style={[styles.kind, { color: '#FFD166' }]}>
            {question.state === 'answering' ? 'Answering now' : 'Question'}
          </Text>
          <White>{question.text}</White>
          <White dim>
            {question.author?.displayName ?? 'Asked without a name'}, {question.votes}{' '}
            {question.votes === 1 ? 'vote' : 'votes'}
          </White>
        </StageCard>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  question: { flexDirection: 'row', gap: 10, borderRadius: 14, padding: 10 },
  vote: {
    width: 44,
    height: 52,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kind: { color: '#8FD3FF', fontFamily: fonts.semibold },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 42,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    overflow: 'hidden',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  bar: { position: 'absolute', top: 0, bottom: 0, left: 0 },
  side: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'transparent',
    padding: 8,
  },
});
