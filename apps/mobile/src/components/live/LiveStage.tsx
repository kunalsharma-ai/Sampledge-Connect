import {
  liveLinkPath,
  liveDuration,
  uuidv7,
  type LiveComment,
  type LiveView,
  type LiveViewer,
  type UpdateLiveRequest,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { confirmThen } from '../../lib/confirm';
import { shareLink } from '../../lib/shareLink';
import { useApp, useWorkspace } from '../../state/AppProvider';
import type { LiveRoom } from '../../state/useLive';
import { space } from '../../theme/themes';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import { Chips } from '../Chips';
import { SmallButton, netErrorText } from '../NetworkBits';
import { Text } from '../Text';
import {
  FloatingReactions,
  LiveBadge,
  LiveComments,
  LiveComposer,
  LiveSheet,
  SheetRow,
  Since,
  Viewers,
} from './LiveBits';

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
}: {
  room: LiveRoom;
  picture: ReactNode;
  note: ReactNode;
  /** Top right: Follow and close, or End. */
  end: ReactNode;
  tools: (report: (r: Report) => void) => ReactNode;
}) {
  // The screen stays on while a broadcast is open. A phone in power saving may refuse.
  useEffect(() => {
    const on = activateKeepAwakeAsync('live').catch(() => undefined);
    return () => void on.then(() => deactivateKeepAwake('live')).catch(() => undefined);
  }, []);
  const live = room.live!;
  const insets = useSafeAreaInsets();
  const { engine, selfId } = useWorkspace();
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
      <FloatingReactions listen={room.onReactions} />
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
          </View>
          {live.pinned ? (
            <Pressable
              onPress={() => setPicked(live.pinned)}
              style={styles.pinned}
              accessibilityRole="button"
              accessibilityLabel={`Pinned: ${live.pinned.author.displayName}: ${live.pinned.text}`}
            >
              <Text variant="label" style={styles.white} numberOfLines={2}>
                📌 {live.pinned.author.displayName}: {live.pinned.text}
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
          <LiveComments room={room} onPick={setPicked} />
          <LiveComposer room={room} replyTo={replyTo} onReplyDone={() => setReplyTo(null)} />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: space.sm }}
          >
            {tools(setReport)}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>

      {picked ? (
        <LiveSheet title={mine ? 'Your comment' : name} onClose={() => setPicked(null)}>
          <Text tone="muted">{picked.text}</Text>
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
            {live.isHost ? (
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
            {mine || live.isHost ? (
              <SheetRow
                icon="trash-outline"
                label="Delete"
                danger
                onPress={() => run(() => room.unsay(picked.commentId))}
              />
            ) : null}
            {!mine && live.isHost ? (
              <>
                <SheetRow
                  icon="chatbox-outline"
                  label={`Stop ${name}’s comments`}
                  onPress={() =>
                    run(() => viewer(picked, 'mute'), `${name} can’t comment in this broadcast`)
                  }
                />
                <SheetRow
                  icon="exit-outline"
                  label={`Remove ${name}`}
                  danger
                  onPress={() => run(() => viewer(picked, 'remove'), `${name} was removed`)}
                />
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
              </>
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

/** Shares the broadcast's link; the server still decides who may open it. */
export function useShareLive() {
  const { sessions } = useApp();
  return (live: LiveView) =>
    void shareLink(`${sessions.serverUrl}${liveLinkPath(live.liveId)}`, live.title).catch(
      () => undefined,
    );
}

/** Who is watching. The host can stop comments, remove, let back in and block. */
export function ViewersSheet({ live, onClose }: { live: LiveView; onClose: () => void }) {
  const { engine } = useWorkspace();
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
      {error ? <Text tone="danger">{error}</Text> : null}
      <ScrollView>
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
            {live.isHost ? (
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
                  </>
                )}
              </View>
            ) : null}
          </View>
        ))}
      </ScrollView>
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

const SLOW = [0, 5, 10, 30, 60] as const;
/** What viewers may do, changed while live. */
export function SettingsSheet({ live, onClose }: { live: LiveView; onClose: () => void }) {
  const { engine } = useWorkspace();
  const [error, setError] = useState<string | null>(null);
  const save = (patch: UpdateLiveRequest) =>
    void engine.live('PATCH', `/${live.liveId}`, patch).then(
      () => setError(null),
      (e) => setError(netErrorText(e)),
    );
  return (
    <LiveSheet title="Viewers may" onClose={onClose}>
      {(
        [
          ['comments', 'Comment'],
          ['reactions', 'React'],
          ['audienceList', 'See who is watching'],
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
        options={SLOW.map((s) => ({ key: String(s), label: s ? `${s} s` : 'Off' }))}
        selected={[String(live.slowModeSeconds)]}
        onToggle={(s) => save({ slowModeSeconds: Number(s) })}
      />
      {error ? <Text tone="danger">{error}</Text> : null}
      <Button title="Done" onPress={onClose} />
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
