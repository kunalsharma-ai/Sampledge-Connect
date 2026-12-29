import {
  LIVE_COMMENT_FILTERS,
  LIVE_QUICK_REACTIONS,
  LIVE_SLOW_MODES,
  LIVE_TITLE_MAX,
  liveCommentText,
  liveLinkPath,
  liveReactionLabel,
  liveDuration,
  uuidv7,
  type LiveComment,
  type LiveCommentFilter,
  type LiveModRight,
  type MyNetworkProfile,
  type NetworkPerson,
  type LiveStageQueue,
  type LiveView,
  type LiveViewer,
  type UpdateLiveRequest,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { confirmThen } from '../../lib/confirm';
import { shareLink } from '../../lib/shareLink';
import { useApp, useWorkspace } from '../../state/AppProvider';
import { useLiveData, useLiveSend, type LiveRoom } from '../../state/useLive';
import { useNet } from '../../state/useNetwork';
import { space } from '../../theme/themes';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import { Chips } from '../Chips';
import { Field, SmallButton, netErrorText } from '../NetworkBits';
import { Text } from '../Text';
import { BattleSheet, OnScreenCards, PollSheet, QuestionsSheet } from './LiveActivities';
import { PeopleSheet } from './LiveTogether';
import {
  FloatingReactions,
  LiveBadge,
  LiveSheet,
  ReactionArt,
  SheetRow,
  Since,
  StageButton,
  Viewers,
  type StageTool,
} from './LiveBits';
import { EmojiSheet, LiveComments, LiveComposer } from './LiveChat';
import { ChipRow } from './LiveFields';
import { useKnownPeople } from './LivePeoplePick';
import { DoorQueue, useDoor } from './LiveSocial';

const REASONS = [
  ['spam', 'Spam'],
  ['harassment', 'Harassment'],
  ['inappropriate', 'Inappropriate'],
  ['other', 'Something else'],
] as const;
type Report = { targetType: 'live' | 'live_comment'; targetId: string; name: string };

/** The full-screen video with everything that floats over it: the same for host and viewer. */
export function LiveStage({
  room,
  picture,
  note,
  end,
  tools,
  lead,
  cards,
}: {
  room: LiveRoom;
  picture: ReactNode;
  note: ReactNode;
  /** Top right: Follow and close, or End. */
  end: ReactNode;
  /** The most used first: what doesn't fit is under More. */
  tools: (report: (r: Report) => void) => StageTool[];
  /** Before them in the same row. */
  lead?: ReactNode;
  /** Invitations and the like, before the polls and battles. */
  cards?: ReactNode;
}) {
  // The screen stays on while a broadcast is open. A phone in power saving may refuse.
  useEffect(() => {
    const on = activateKeepAwakeAsync('live').catch(() => undefined);
    return () => void on.then(() => deactivateKeepAwake('live')).catch(() => undefined);
  }, []);
  const live = room.live!;
  const may = (r: LiveModRight) => live.me.rights.includes(r);
  const [asking, setAsking] = useState(false);
  const [more, setMore] = useState(false);
  const [filter, setFilter] = useState<LiveCommentFilter>('all');
  const [anyEmoji, setAnyEmoji] = useState<LiveComment | null>(null);
  const { width, height } = useWindowDimensions();
  const busy = !!(live.battle || live.poll || live.question || live.me.consentAsked);
  const insets = useSafeAreaInsets();
  const { engine, selfId } = useWorkspace();
  const handle = useNet<MyNetworkProfile>('/v1/network/me').data?.handle ?? '';
  const [replyTo, setReplyTo] = useState<LiveComment | null>(null);
  const [picked, setPicked] = useState<LiveComment | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(null), 3_500);
    return () => clearTimeout(t);
  }, [said]);
  const run = (what: () => Promise<unknown>, done?: string) => {
    setPicked(null);
    void what().then(
      () => done && setSaid(done),
      (e) => setSaid(netErrorText(e)),
    );
  };
  const viewer = (c: LiveComment, action: 'remove' | 'mute' | 'block') =>
    engine.live('POST', `/${live.liveId}/viewers/${c.author.userId}`, { action, minutes: 0 });
  const reactTo = (c: LiveComment, kind: string) => run(() => room.reactTo(c, kind));
  const known = useKnownPeople();
  /** Who can be named: the people on screen and in the comments, then those you know. */
  const people = useMemo(() => {
    const by = new Map<string, NetworkPerson>();
    for (const p of [
      live.host,
      ...live.stage.map((s) => s.person),
      ...[...room.comments].reverse().map((c) => c.author),
      ...known,
    ])
      if (p.userId !== selfId) by.set(p.userId, by.get(p.userId) ?? p);
    return [...by.values()];
  }, [live.host, live.stage, room.comments, known, selfId]);
  const questions: StageTool[] =
    live.allow.questions || may('questions')
      ? [
          {
            icon: 'help-circle-outline',
            caption: 'Questions',
            label: 'Questions',
            onPress: () => setAsking(true),
          },
        ]
      : [];
  const own = tools(setReport);
  // A host needs the camera, the audience and the numbers closer than the questions.
  const first = live.isHost ? 5 : 0;
  const all = [...own.slice(0, first), ...questions, ...own.slice(first)];
  // The Filters button in front takes one place of the row.
  const fit = Math.max(3, Math.floor((width - 24) / 60) - (lead ? 1 : 0));
  const shown = all.length > fit ? all.slice(0, fit - 1) : all;
  const rest = all.slice(shown.length);
  const mine = picked?.author.userId === selfId;
  const name = picked?.author.displayName ?? '';
  return (
    <View style={styles.stage}>
      {picture}
      <LinearGradient
        colors={['rgba(0,0,0,0.6)', 'transparent']}
        style={styles.topShade}
        pointerEvents="none"
      />
      <LinearGradient
        colors={['transparent', 'rgba(0,0,0,0.75)']}
        style={styles.bottomShade}
        pointerEvents="none"
      />
      {note}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[
          styles.over,
          { paddingTop: insets.top + 10, paddingBottom: Math.max(insets.bottom, 12) },
        ]}
        pointerEvents="box-none"
      >
        <View style={{ gap: 8 }} pointerEvents="box-none">
          <View style={styles.row}>
            <Avatar name={live.host.displayName} uri={live.host.avatarUrl} size={38} />
            <View style={{ flex: 1 }}>
              <Text variant="label" style={styles.white} numberOfLines={1}>
                {live.isHost ? 'You' : live.host.displayName}
              </Text>
              <Text variant="meta" style={styles.white} numberOfLines={1}>
                {live.title}
              </Text>
            </View>
            {end}
          </View>
          <View style={styles.row}>
            <LiveBadge />
            <Viewers n={live.viewers} />
            <Since at={live.startedAt} />
            {live.recording && live.recording.state !== 'asking' ? (
              <View style={styles.pinned}>
                <Text variant="meta" style={styles.white}>
                  🔴 {live.recording.state === 'on' ? 'Recording' : 'Recorder starting'}
                </Text>
              </View>
            ) : null}
          </View>
          {live.pinned ? (
            <Pressable
              onPress={() => setPicked(live.pinned)}
              style={styles.pinned}
              accessibilityRole="button"
              accessibilityLabel={`Pinned: ${live.pinned.author.displayName}: ${liveCommentText(live.pinned)}`}
            >
              <Text variant="label" style={styles.white} numberOfLines={2}>
                📌 {live.pinned.author.displayName}: {liveCommentText(live.pinned)}
              </Text>
            </Pressable>
          ) : null}
        </View>
        <View style={{ gap: 10 }} pointerEvents="box-none">
          {said ? (
            <Text variant="label" style={styles.said} accessibilityLiveRegion="polite">
              {said}
            </Text>
          ) : null}
          <OnScreenCards live={live} setLive={room.setLive} me={selfId}>
            {cards}
          </OnScreenCards>
          {room.comments.length > 5 ? (
            <ChipRow
              label="Show comments"
              options={LIVE_COMMENT_FILTERS.map((f) => ({ key: f.id, label: f.label }))}
              selected={[filter]}
              onToggle={setFilter}
            />
          ) : null}
          <LiveComments
            room={room}
            me={{ userId: selfId, handle }}
            filter={filter}
            onPick={setPicked}
            onReact={reactTo}
            height={busy ? 96 : Math.min(260, height * 0.28)}
          />
          <LiveComposer
            room={room}
            people={people}
            replyTo={replyTo}
            onReplyDone={() => setReplyTo(null)}
          />
          <View style={styles.tools}>
            {lead}
            {shown.map((t) => (
              <StageButton key={t.caption ?? t.label} {...t} />
            ))}
            {rest.length ? (
              <StageButton
                icon="ellipsis-horizontal"
                caption="More"
                label="More"
                count={rest.reduce((n, t) => n + (t.count ?? 0), 0)}
                onPress={() => setMore(true)}
              />
            ) : null}
          </View>
        </View>
      </KeyboardAvoidingView>
      <FloatingReactions listen={room.onReactions} />

      {more ? (
        <LiveSheet title="More" onClose={() => setMore(false)}>
          <View>
            {rest.map((t) => (
              <SheetRow
                key={t.caption ?? t.label}
                icon={t.icon}
                label={t.label}
                danger={t.danger}
                onPress={() => {
                  setMore(false);
                  t.onPress();
                }}
              />
            ))}
          </View>
        </LiveSheet>
      ) : null}
      {anyEmoji ? (
        <EmojiSheet
          title={`React to ${anyEmoji.author.displayName}`}
          onPick={(e) => {
            reactTo(anyEmoji, e);
            setAnyEmoji(null);
          }}
          onClose={() => setAnyEmoji(null)}
        />
      ) : null}
      {asking ? <QuestionsSheet live={live} onClose={() => setAsking(false)} /> : null}
      {picked ? (
        <LiveSheet title={mine ? 'Your comment' : name} onClose={() => setPicked(null)}>
          <Text tone="muted">{liveCommentText(picked)}</Text>
          {live.allow.reactions || live.isHost ? (
            <View style={styles.reacts}>
              {LIVE_QUICK_REACTIONS.map((k) => (
                <Pressable
                  key={k}
                  onPress={() => reactTo(picked, k)}
                  accessibilityRole="button"
                  accessibilityLabel={liveReactionLabel(k)}
                  accessibilityState={{ selected: picked.myReact === k }}
                  style={styles.react}
                >
                  <ReactionArt kind={k} size={30} />
                </Pressable>
              ))}
              <SmallButton
                icon="add"
                title="More"
                accessibilityLabel="React with any emoji"
                onPress={() => {
                  setAnyEmoji(picked);
                  setPicked(null);
                }}
              />
            </View>
          ) : null}
          <View>
            {live.isHost || live.allow.comments ? (
              <SheetRow
                icon="arrow-undo-outline"
                label="Reply"
                onPress={() => {
                  setReplyTo(picked);
                  setPicked(null);
                }}
              />
            ) : null}
            {may('comments') ? (
              <SheetRow
                icon="pin-outline"
                label={live.pinned?.commentId === picked.commentId ? 'Unpin' : 'Pin for everyone'}
                onPress={() =>
                  run(() =>
                    engine.live('PATCH', `/${live.liveId}`, {
                      pinnedCommentId:
                        live.pinned?.commentId === picked.commentId ? null : picked.commentId,
                    }),
                  )
                }
              />
            ) : null}
            {mine || may('comments') ? (
              <SheetRow
                icon="trash-outline"
                label="Delete"
                danger
                onPress={() => run(() => room.unsay(picked.commentId))}
              />
            ) : null}
            {!mine && may('comments') && !picked.isHost ? (
              <SheetRow
                icon="chatbox-outline"
                label={`Stop ${name}’s comments`}
                onPress={() =>
                  run(() => viewer(picked, 'mute'), `${name} can’t comment in this broadcast`)
                }
              />
            ) : null}
            {!mine && may('viewers') && !picked.isHost ? (
              <SheetRow
                icon="exit-outline"
                label={`Remove ${name}`}
                danger
                onPress={() => run(() => viewer(picked, 'remove'), `${name} was removed`)}
              />
            ) : null}
            {!mine && live.isHost ? (
              <SheetRow
                icon="ban-outline"
                label={`Block ${name}`}
                danger
                onPress={() =>
                  run(async () => {
                    await viewer(picked, 'block');
                    room.hide(picked.author.userId);
                  }, `${name} is blocked`)
                }
              />
            ) : null}
            {!mine ? (
              <SheetRow
                icon="flag-outline"
                label="Report comment"
                danger
                onPress={() => {
                  setReport({ targetType: 'live_comment', targetId: picked.commentId, name });
                  setPicked(null);
                }}
              />
            ) : null}
          </View>
        </LiveSheet>
      ) : null}
      {report ? (
        <LiveSheet
          title={report.targetType === 'live' ? 'Report this broadcast' : 'Report this comment'}
          onClose={() => setReport(null)}
        >
          <Text tone="muted">The SampConnect team reviews it. No one is told who reported.</Text>
          <View>
            {REASONS.map(([reason, label]) => (
              <SheetRow
                key={reason}
                icon="flag-outline"
                label={label}
                onPress={() => {
                  setReport(null);
                  setSaid('Thank you. The team will look at it.');
                  void engine.netAct({
                    method: 'POST',
                    path: '/v1/network/reports',
                    body: {
                      clientActionId: uuidv7(),
                      targetType: report.targetType,
                      targetId: report.targetId,
                      reason,
                      details: '',
                    },
                    label: `Report ${report.name}`,
                    scopes: [],
                  });
                }}
              />
            ))}
          </View>
        </LiveSheet>
      ) : null}
    </View>
  );
}

/** Buttons for whoever runs the broadcast or helps with guests, and what they open. */
export function useStageTools(
  live: LiveView | null,
  setLive: (v: LiveView) => void,
): { tools: StageTool[]; sheets: ReactNode } {
  const send = useLiveSend();
  const [open, setOpen] = useState<'people' | 'poll' | 'battle' | null>(null);
  const guests = !!live && live.me.rights.includes('guests') && live.maxGuests > 0;
  const { data } = useLiveData<LiveStageQueue>(guests ? `/${live.liveId}/stage` : null, 0, {
    liveId: live?.liveId ?? '',
    of: 'guests',
  });
  if (!live) return { tools: [], sheets: null };
  const boss = live.isHost || live.me.cohost;
  const asked = data?.asked.length ?? 0;
  const close = () => setOpen(null);
  const tools: StageTool[] = [];
  if (guests)
    tools.push({
      icon: 'person-add-outline',
      caption: 'Guests',
      label: asked ? `Guests, ${asked} asking to join` : 'Guests',
      count: asked,
      onPress: () => setOpen('people'),
    });
  if (boss) {
    tools.push({
      icon: 'stats-chart-outline',
      caption: 'Poll',
      label: 'Poll or quiz',
      onPress: () => setOpen('poll'),
    });
    if (live.stage.length)
      tools.push({
        icon: 'grid-outline',
        caption: 'Layout',
        label: live.layout === 'auto' ? 'Show one person large' : 'Show everyone the same size',
        onPress: () =>
          void send<LiveView>('PUT', `/${live.liveId}/layout`, {
            layout: live.layout === 'auto' ? 'focus' : 'auto',
          }).then(setLive, () => undefined),
      });
    if (live.maxGuests && !live.battle?.open)
      tools.push({
        icon: 'trophy-outline',
        caption: 'Battle',
        label: 'Battle',
        onPress: () => setOpen('battle'),
      });
  }
  return {
    tools,
    sheets:
      open === 'people' ? (
        <PeopleSheet live={live} onClose={close} />
      ) : open === 'poll' ? (
        <PollSheet live={live} setLive={setLive} onClose={close} />
      ) : open === 'battle' ? (
        <BattleSheet live={live} setLive={setLive} onClose={close} />
      ) : null,
  };
}

/** Shares a link to a broadcast, plan, room or replay; the server decides who may open it. */
export function useShareLive() {
  const { sessions } = useApp();
  return (id: string, title: string) =>
    void shareLink(`${sessions.serverUrl}${liveLinkPath(id)}`, title).catch(() => undefined);
}

/** Who is watching or asks to. The host can stop comments, remove, let back in and block. */
export function ViewersSheet({
  live,
  onClose,
  door,
}: {
  live: LiveView;
  onClose: () => void;
  door: ReturnType<typeof useDoor>;
}) {
  const { engine, selfId } = useWorkspace();
  const [rows, setRows] = useState<LiveViewer[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const path = `/${live.liveId}/viewers`;
  const load = useCallback(
    () =>
      engine.live<{ viewers: LiveViewer[] }>('GET', path).then(
        (r) => {
          setRows(r.viewers);
          setError(null);
        },
        (e) => setError(netErrorText(e)),
      ),
    [engine, path],
  );
  useEffect(() => void load(), [load, live.viewers]);
  const act = (v: LiveViewer, action: 'remove' | 'let_back' | 'mute' | 'unmute' | 'block') =>
    void engine
      .live('POST', `${path}/${v.person.userId}`, { action, minutes: 0 })
      .then(load, (e) => setError(netErrorText(e)));
  return (
    <LiveSheet title={`${live.viewers} watching`} onClose={onClose}>
      <DoorQueue live={live} door={door} />
      {error ? <Text tone="danger">{error}</Text> : null}
      <View>
        {rows && !rows.length ? <Text tone="muted">Nobody has joined yet.</Text> : null}
        {rows?.map((v) => (
          <View key={v.person.userId} style={{ paddingVertical: 8, gap: 8 }}>
            <View style={styles.row}>
              <Avatar name={v.person.displayName} uri={v.person.avatarUrl} size={34} />
              <View style={{ flex: 1 }}>
                <Text variant="label">{v.person.displayName}</Text>
                <Text variant="meta" tone="muted">
                  {v.removed
                    ? 'Removed'
                    : `${v.online ? 'Watching' : 'Left'}${v.mutedUntil ? ', comments stopped' : ''}`}
                </Text>
              </View>
            </View>
            {live.me.rights.includes('viewers') && v.person.userId !== selfId ? (
              <View style={[styles.row, { flexWrap: 'wrap' }]}>
                {v.removed ? (
                  <SmallButton title="Let back in" onPress={() => act(v, 'let_back')} />
                ) : (
                  <>
                    <SmallButton
                      title={v.mutedUntil ? 'Allow comments' : 'Stop comments'}
                      onPress={() => act(v, v.mutedUntil ? 'unmute' : 'mute')}
                    />
                    <SmallButton title="Remove" onPress={() => act(v, 'remove')} />
                    {live.isHost ? (
                      <SmallButton
                        title="Block"
                        onPress={() =>
                          confirmThen(
                            `Block ${v.person.displayName}?`,
                            'They leave now and can’t find you or your broadcasts any more.',
                            'Block',
                            () => act(v, 'block'),
                          )
                        }
                      />
                    ) : null}
                  </>
                )}
              </View>
            ) : null}
          </View>
        ))}
      </View>
    </LiveSheet>
  );
}

export function DetailsSheet({ live, onClose }: { live: LiveView; onClose: () => void }) {
  return (
    <LiveSheet title={live.title} onClose={onClose}>
      <Text tone="muted">
        {live.host.displayName} (@{live.host.handle})
      </Text>
      {live.description ? <Text>{live.description}</Text> : null}
      {live.endsAt ? (
        <Text variant="meta" tone="muted">
          Ends at the latest in {liveDuration((Date.parse(live.endsAt) - Date.now()) / 1000)}.
        </Text>
      ) : null}
    </LiveSheet>
  );
}

/** What viewers may do, changed while live. */
export function SettingsSheet({ live, onClose }: { live: LiveView; onClose: () => void }) {
  const { engine } = useWorkspace();
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState(live.title);
  const [words, setWords] = useState((live.blockedWords ?? []).join(', '));
  const save = (patch: UpdateLiveRequest, done?: () => void) =>
    void engine.live('PATCH', `/${live.liveId}`, patch).then(
      () => {
        setError(null);
        done?.();
      },
      (e) => setError(netErrorText(e)),
    );
  return (
    <LiveSheet title="Viewers may" onClose={onClose}>
      {(
        [
          ['comments', 'Comment'],
          ['reactions', 'React'],
          ['media', 'Send stickers, GIFs and pictures'],
          ['questions', 'Ask questions'],
          ['guestRequests', 'Ask to come on screen'],
          ['audienceList', 'See who is watching'],
          ...(live.audience === 'followers' || live.audience === 'connections'
            ? [['watchRequests', 'Ask to watch, when it isn’t for them'] as const]
            : []),
        ] as const
      ).map(([k, label]) => (
        <View key={k} style={styles.row}>
          <Text style={{ flex: 1 }}>{label}</Text>
          <Switch
            value={live.allow[k]}
            onValueChange={(v) => save({ allow: { [k]: v } })}
            accessibilityLabel={label}
          />
        </View>
      ))}
      <Text variant="label" tone="muted">
        Slow mode: time between one viewer’s comments
      </Text>
      <Chips
        label="Slow mode"
        options={LIVE_SLOW_MODES.map((s) => ({ key: String(s), label: s ? `${s} s` : 'Off' }))}
        selected={[String(live.slowModeSeconds)]}
        onToggle={(s) => save({ slowModeSeconds: Number(s) })}
      />
      <Field label="Title" value={title} onChangeText={setTitle} maxLength={LIVE_TITLE_MAX} />
      <Field
        label="Blocked words"
        hint="Separate with commas. Comments with these words are not sent."
        value={words}
        onChangeText={setWords}
        autoCapitalize="none"
      />
      {error ? <Text tone="danger">{error}</Text> : null}
      <Button
        title="Save"
        disabled={!title.trim()}
        onPress={() =>
          save(
            {
              title: title.trim(),
              blockedWords: words
                .split(',')
                .map((w) => w.trim())
                .filter((w) => w.length > 1),
            },
            onClose,
          )
        }
      />
    </LiveSheet>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, backgroundColor: '#05070d' },
  over: { flex: 1, justifyContent: 'space-between', paddingHorizontal: 12 },
  topShade: { position: 'absolute', top: 0, left: 0, right: 0, height: 150 },
  bottomShade: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 360 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  white: { color: '#fff' },
  pinned: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  tools: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
  reacts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 },
  react: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  said: {
    alignSelf: 'center',
    color: '#fff',
    backgroundColor: 'rgba(0,0,0,0.8)',
    borderRadius: 12,
    overflow: 'hidden',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
});
