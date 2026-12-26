import { Ionicons } from '@expo/vector-icons';
import {
  callEventGroup,
  callEventText,
  callLogLabel,
  CALL_LOG_FILTERS,
  formatCallDuration,
  formatTimestamp,
  type CallEvent,
  type CallEventGroup,
  type CallLogEntry,
  type CallLogFilter,
  type CallTimeline,
} from '@sampledge/contracts';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AudioClip } from '../../components/MediaClips';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { PersonAvatar } from '../../components/Avatar';
import { FeatureHelp } from '../../components/FeatureHelp';
import { Glass } from '../../components/Glass';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { DeleteConfirm, useSelection } from '../../components/DeleteConfirm';
import { useApp, useWorkspace } from '../../state/AppProvider';
import { useCalls } from '../../state/hooks';
import { useCallLog, useMissedCalls } from '../../state/useCallLog';
import { useInNetwork } from '../../state/useNetwork';
import { readableOn, alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';
import { useCallChoices, useFeatures } from '../../lib/features';
import { featureUsable } from '@sampledge/contracts';

type IconName = keyof typeof Ionicons.glyphMap;

const FILTER_LABEL: Record<CallLogFilter, string> = {
  all: 'All',
  missed: 'Missed',
  incoming: 'Incoming',
  outgoing: 'Outgoing',
  video: 'Video',
  voice: 'Voice',
  voicemail: 'Voicemail',
};

/**
 * A voice message left after a call you didn't answer (docs/call-status.md → Voicemail):
 * "New" until you play it, then marked played on all your devices.
 */
function Voicemail({ e }: { e: CallLogEntry }) {
  const { engine } = useWorkspace();
  const { theme } = useTheme();
  const vm = e.voicemail!;
  const [heard, setHeard] = useState(!!vm.listenedAt);
  return (
    <View
      style={styles.voicemail}
      onTouchStart={() => {
        if (heard) return;
        setHeard(true);
        void engine.calls.voicemailListened(e.callId).catch(() => setHeard(false));
      }}
      testID="voicemail"
    >
      <View style={{ flex: 1 }}>
        <AudioClip
          source={{ attachmentId: vm.attachmentId, localUri: null }}
          durationMs={vm.durationMs}
          own={false}
          label="Voicemail"
        />
      </View>
      {heard ? null : (
        <View style={[styles.newBadge, { backgroundColor: theme.colors.danger }]}>
          <Text variant="meta" style={{ color: '#FFFFFF', fontSize: 10 }}>
            New
          </Text>
        </View>
      )}
    </View>
  );
}

/** "Ravi Kumar", or "Bid team" / "Ravi, Mia +2" for group calls. */
function titleOf(e: CallLogEntry): string {
  if (e.group && e.conversationName) return e.conversationName;
  if (!e.group) return e.people[0]?.displayName ?? 'Unknown';
  const names = e.people.map((p) => p.displayName.split(' ')[0]);
  const shown = names.slice(0, 3).join(', ');
  return e.peopleCount > 3 ? `${shown} +${e.peopleCount - 3}` : shown || 'Group call';
}

const isRed = (e: CallLogEntry) => e.outcome === 'missed' || e.outcome === 'declined';

function directionIcon(e: CallLogEntry): IconName {
  if (e.outcome === 'missed') return 'arrow-down';
  if (e.outcome === 'declined') return 'close';
  if (e.outcome === 'ongoing') return 'radio-button-on';
  return e.direction === 'outgoing' ? 'arrow-up' : 'arrow-down';
}

function when(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yest = new Date();
  yest.setDate(today.getDate() - 1);
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === today.toDateString()) return time;
  if (d.toDateString() === yest.toDateString()) return `Yesterday, ${time}`;
  return `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${time}`;
}

/**
 * Calls: the call history, like the call log on a phone. Every voice and video call you made,
 * got or missed, with one-tap call back. Opening it clears the missed-calls badge everywhere.
 */
function Calls() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const { engineState } = useApp();
  const calls = useCalls();
  const missed = useMissedCalls();
  const [filter, setFilter] = useState<CallLogFilter>('all');
  const [detail, setDetail] = useState<CallLogEntry | null>(null);
  const log = useCallLog(filter);
  // Select several calls and delete them together (docs/delete-controls.md).
  const sel = useSelection();
  const [confirm, setConfirm] = useState<'selected' | 'all' | null>(null);
  const [removing, setRemoving] = useState(false);
  const doDelete = async () => {
    setRemoving(true);
    try {
      if (confirm === 'all') await log.clear();
      else {
        const ids = [...sel.ids];
        for (let i = 0; i < ids.length; i += 200) await log.remove(ids.slice(i, i + 200));
      }
      sel.stop();
    } catch {
      /* the list reloads with the true state */
    } finally {
      setRemoving(false);
      setConfirm(null);
    }
  };
  const offline = engineState?.connectivity === 'offline';
  // The Recordings library is organization-only; personal calls aren't recorded there.
  const network = useInNetwork();
  const canCall = !offline && calls.config?.enabled !== false;
  const calls1 = useCallChoices();
  const groupCalls = useCallChoices(true);
  const historyOff = !featureUsable(useFeatures(), 'calls.history');

  // Being on this tab means missed calls have been seen, also ones that arrive meanwhile.
  useFocusEffect(
    useCallback(() => {
      if (missed > 0) void engine.markCallsSeen();
    }, [engine, missed]),
  );

  const callBack = async (e: CallLogEntry, media = e.media) => {
    const live = calls.live[e.conversationId];
    const cur = live
      ? await engine.calls.join(live.callId, media)
      : await engine.calls.start(e.conversationId, media);
    if (cur) router.push({ pathname: '/call/[id]', params: { id: cur.call.callId } });
  };

  const quick = useMemo(() => {
    const seen = new Set<string>();
    const out: CallLogEntry[] = [];
    for (const e of log.items ?? []) {
      if (e.group || !e.people[0] || seen.has(e.conversationId)) continue;
      seen.add(e.conversationId);
      out.push(e);
      if (out.length === 8) break;
    }
    return out;
  }, [log.items]);

  const missedInList = (log.items ?? []).filter((e) => e.outcome === 'missed').length;

  return (
    <Screen>
      <View style={styles.header}>
        <View style={[styles.logo, { backgroundColor: c.success }]}>
          <Ionicons name="call" size={18} color={readableOn(c.success)} />
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Text variant="title">Calls</Text>
            <FeatureHelp id="call-history" />
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Recordings and transcripts"
          hitSlop={8}
          onPress={() => router.push('/call-records')}
          style={[styles.recBtn, { borderColor: c.border }]}
          testID="open-call-records"
        >
          <Ionicons name="recording-outline" size={16} color={c.accent} />
          <Text variant="label" tone="accent">
            Recordings
          </Text>
        </Pressable>
        {log.items?.length ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={sel.on ? 'Done selecting' : 'Select calls'}
            hitSlop={8}
            disabled={offline}
            onPress={() => (sel.on ? sel.stop() : sel.start())}
            style={{ padding: 6, opacity: offline ? 0.4 : 1 }}
            testID="calls-select"
          >
            <Ionicons
              name={sel.on ? 'close-circle-outline' : 'checkbox-outline'}
              size={20}
              color={sel.on ? c.accent : c.textMuted}
            />
          </Pressable>
        ) : null}
        {log.items?.length && !sel.on ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear call log"
            hitSlop={8}
            disabled={offline}
            onPress={() => setConfirm('all')}
            style={{ padding: 6, opacity: offline ? 0.4 : 1 }}
          >
            <Ionicons name="trash-outline" size={20} color={c.textMuted} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0 }}
        contentContainerStyle={styles.filters}
      >
        {CALL_LOG_FILTERS.map((f) => {
          const on = filter === f;
          const red = f === 'missed';
          return (
            <Pressable
              key={f}
              onPress={() => setFilter(f)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              aria-selected={on}
              style={[
                styles.chip,
                {
                  borderColor: on ? (red ? c.danger : c.accent) : c.border,
                  backgroundColor: on ? (red ? c.danger : c.accent) : 'transparent',
                },
              ]}
            >
              <Text
                variant="label"
                style={{ color: on ? readableOn(red ? c.danger : c.accent) : c.textMuted }}
              >
                {FILTER_LABEL[f]}
              </Text>
              {red && missedInList > 0 && !on ? (
                <View style={[styles.count, { backgroundColor: c.danger }]}>
                  <Text
                    variant="meta"
                    style={{ color: readableOn(c.danger), fontSize: 10, lineHeight: 14 }}
                  >
                    {missedInList}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>

      {offline ? (
        <View style={[styles.note, { backgroundColor: alpha(c.warning, 0.12) }]}>
          <Ionicons name="cloud-offline-outline" size={16} color={c.warning} />
          <Text variant="meta" style={{ flex: 1 }}>
            Offline. Showing calls saved on this phone.
          </Text>
        </View>
      ) : log.error ? (
        <View style={[styles.note, { backgroundColor: alpha(c.danger, 0.12) }]}>
          <Ionicons name="alert-circle-outline" size={16} color={c.danger} />
          <Text variant="meta" style={{ flex: 1 }}>
            {log.error}
          </Text>
        </View>
      ) : null}

      {log.items === null ? (
        <ActivityIndicator style={{ marginTop: space.xl }} color={c.accent} />
      ) : (
        <FlatList
          data={log.items}
          keyExtractor={(e) => e.callId}
          contentContainerStyle={{
            padding: space.lg,
            gap: space.sm,
            flexGrow: 1,
            paddingBottom: 110,
          }}
          refreshControl={
            <RefreshControl refreshing={log.loading} onRefresh={() => void log.reload()} />
          }
          onEndReached={() => void log.loadMore()}
          ListHeaderComponent={
            filter === 'all' && quick.length > 1 ? (
              <View style={{ marginBottom: space.sm }}>
                <Text variant="meta" tone="subtle" style={styles.overline}>
                  CALL AGAIN
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={{ flexDirection: 'row', gap: space.md }}>
                    {quick.map((e) => (
                      <Pressable
                        key={e.conversationId}
                        disabled={!canCall}
                        onPress={() => void callBack(e, 'audio')}
                        accessibilityRole="button"
                        accessibilityLabel={`Voice call ${titleOf(e)}`}
                        style={{ alignItems: 'center', width: 64, gap: 4 }}
                      >
                        <View>
                          <PersonAvatar
                            userId={e.people[0]!.userId}
                            name={e.people[0]!.displayName}
                            size={54}
                          />
                          <View
                            style={[
                              styles.quickBadge,
                              { backgroundColor: c.success, borderColor: c.background },
                            ]}
                          >
                            <Ionicons name="call" size={11} color={readableOn(c.success)} />
                          </View>
                        </View>
                        <Text variant="meta" numberOfLines={1}>
                          {titleOf(e).split(' ')[0]}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </ScrollView>
              </View>
            ) : undefined
          }
          renderItem={({ item: e }) => (
            <Pressable
              onPress={() => (sel.on ? sel.toggle(e.callId) : setDetail(e))}
              onLongPress={() => {
                if (!sel.on) sel.start();
                sel.toggle(e.callId);
              }}
              accessibilityState={sel.on ? { selected: sel.has(e.callId) } : undefined}
              accessibilityRole="button"
              accessibilityLabel={`${titleOf(e)}, ${callLogLabel(e)} ${e.media === 'video' ? 'video' : 'voice'} call, ${when(e.startedAt)}`}
            >
              <Glass
                style={[
                  styles.row,
                  e.outcome === 'ongoing' && { borderColor: c.success, borderWidth: 1 },
                  sel.has(e.callId) && { borderColor: c.accent, borderWidth: 2 },
                ]}
              >
                {sel.on ? (
                  <Ionicons
                    name={sel.has(e.callId) ? 'checkbox' : 'square-outline'}
                    size={22}
                    color={sel.has(e.callId) ? c.accent : c.textMuted}
                  />
                ) : null}
                <CallAvatar e={e} />
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text
                      variant="bodyStrong"
                      tone={isRed(e) ? 'danger' : 'default'}
                      numberOfLines={1}
                      style={{ flexShrink: 1 }}
                    >
                      {titleOf(e)}
                    </Text>
                    {e.group ? <Ionicons name="people" size={13} color={c.textSubtle} /> : null}
                  </View>
                  <View style={styles.sub}>
                    <Ionicons
                      name={directionIcon(e)}
                      size={13}
                      color={
                        isRed(e) ? c.danger : e.outcome === 'unanswered' ? c.warning : c.success
                      }
                      style={
                        e.outcome === 'answered' || e.outcome === 'unanswered'
                          ? { transform: [{ rotate: '45deg' }] }
                          : undefined
                      }
                    />
                    <Text variant="meta" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
                      {callLogLabel(e)} · {when(e.startedAt)}
                      {e.durationSec != null ? ` · ${formatCallDuration(e.durationSec)}` : ''}
                    </Text>
                    {e.record ? (
                      <RecordIcons r={e.record} />
                    ) : e.recordings.length ? (
                      <Ionicons name="recording-outline" size={14} color={c.accent} />
                    ) : null}
                  </View>
                </View>
                {e.outcome === 'ongoing' ? (
                  <Pressable
                    onPress={() => void callBack(e)}
                    disabled={!canCall}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Join ${titleOf(e)}`}
                    style={[
                      styles.callBtn,
                      { backgroundColor: c.success, opacity: canCall ? 1 : 0.4 },
                    ]}
                  >
                    <Ionicons
                      name={e.media === 'video' ? 'videocam' : 'call'}
                      size={18}
                      color={readableOn(c.success)}
                    />
                  </Pressable>
                ) : (
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {(e.group ? groupCalls : calls1).voice ? (
                      <Pressable
                        onPress={() => void callBack(e, 'audio')}
                        disabled={!canCall}
                        hitSlop={6}
                        accessibilityRole="button"
                        accessibilityLabel={`Voice call ${titleOf(e)}`}
                        style={[
                          styles.callBtn,
                          { backgroundColor: alpha(c.success, 0.14), opacity: canCall ? 1 : 0.4 },
                        ]}
                      >
                        <Ionicons name="call" size={18} color={c.success} />
                      </Pressable>
                    ) : null}
                    {(e.group ? groupCalls : calls1).video ? (
                      <Pressable
                        onPress={() => void callBack(e, 'video')}
                        disabled={!canCall}
                        hitSlop={6}
                        accessibilityRole="button"
                        accessibilityLabel={`Video call ${titleOf(e)}`}
                        style={[
                          styles.callBtn,
                          { backgroundColor: alpha('#8B5CF6', 0.16), opacity: canCall ? 1 : 0.4 },
                        ]}
                      >
                        <Ionicons name="videocam" size={18} color="#8B5CF6" />
                      </Pressable>
                    ) : null}
                  </View>
                )}
              </Glass>
              {e.voicemail && e.direction === 'incoming' ? <Voicemail e={e} /> : null}
            </Pressable>
          )}
          ListEmptyComponent={
            <View style={styles.empty}>
              <View style={[styles.emptyIcon, { backgroundColor: alpha(c.success, 0.14) }]}>
                <Ionicons name="call-outline" size={26} color={c.success} />
              </View>
              <Text variant="heading">
                {historyOff
                  ? 'Call history isn’t part of your plan'
                  : filter === 'missed'
                    ? 'No missed calls'
                    : filter === 'voicemail'
                      ? 'No voice messages'
                      : 'No calls yet'}
              </Text>
              <Text tone="muted" style={{ textAlign: 'center' }}>
                {historyOff
                  ? 'You can still make and take calls. Ask your workspace owner if you need your call history.'
                  : 'Voice and video calls you make, get or miss show up here, so you can call anyone back in one tap.'}
              </Text>
            </View>
          }
        />
      )}

      <CallInfo
        entry={detail}
        canCall={canCall}
        onClose={() => setDetail(null)}
        onCall={(m) => {
          const e = detail;
          setDetail(null);
          if (e) void callBack(e, m);
        }}
        onMessage={() => {
          const e = detail;
          setDetail(null);
          if (e) router.push({ pathname: '/conversation/[id]', params: { id: e.conversationId } });
        }}
        onRecordings={
          network
            ? undefined
            : () => {
                const e = detail;
                setDetail(null);
                if (e)
                  router.push({
                    pathname: '/recordings',
                    params: { conversationId: e.conversationId, title: titleOf(e) },
                  });
              }
        }
        onRemove={() => {
          const e = detail;
          setDetail(null);
          if (e) void log.remove([e.callId]).catch(() => undefined);
        }}
      />
      {sel.on ? (
        <View
          testID="calls-bulk-bar"
          style={[styles.bulkBar, { backgroundColor: c.surface, borderColor: c.border }]}
        >
          <Pressable
            accessibilityRole="button"
            onPress={() => sel.setAll((log.items ?? []).map((e) => e.callId))}
            style={{ padding: 6 }}
          >
            <Text variant="label" tone="accent">
              Select all
            </Text>
          </Pressable>
          <Text variant="meta" tone="muted" style={{ flex: 1 }}>
            {sel.count} selected
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Delete ${sel.count} calls`}
            disabled={!sel.count}
            onPress={() => setConfirm('selected')}
            style={[styles.bulkDelete, { backgroundColor: c.danger, opacity: sel.count ? 1 : 0.4 }]}
            testID="calls-delete-selected"
          >
            <Ionicons name="trash-outline" size={16} color="#fff" />
            <Text variant="label" style={{ color: '#fff' }}>
              Delete {sel.count || ''}
            </Text>
          </Pressable>
        </View>
      ) : null}
      <DeleteConfirm
        visible={!!confirm}
        count={confirm === 'all' ? (log.items?.length ?? 0) : sel.count}
        singular="call"
        confirmLabel={confirm === 'all' ? 'Clear call log' : undefined}
        title={confirm === 'all' ? 'Clear your whole call log?' : undefined}
        details={[
          confirm === 'all'
            ? 'Every call leaves your call history on all of your devices, including older ones not loaded here.'
            : 'They leave your call history on all of your devices.',
          'Other people keep theirs, and recordings are not deleted.',
        ]}
        busy={removing}
        onCancel={() => setConfirm(null)}
        onConfirm={() => void doDelete()}
        testID="calls-delete-confirm"
      />
    </Screen>
  );
}

function CallAvatar({ e }: { e: CallLogEntry }) {
  const { theme } = useTheme();
  const [a, b] = e.people;
  if (!e.group || !b) return <PersonAvatar userId={a?.userId} name={titleOf(e)} size={44} />;
  return (
    <View style={{ width: 44, height: 44 }}>
      <View style={{ position: 'absolute', left: 0, top: 0 }}>
        <PersonAvatar userId={a!.userId} name={a!.displayName} size={30} />
      </View>
      <View
        style={{
          position: 'absolute',
          right: 0,
          bottom: 0,
          borderRadius: 18,
          borderWidth: 2,
          borderColor: theme.colors.background,
        }}
      >
        <PersonAvatar userId={b.userId} name={b.displayName} size={30} />
      </View>
    </View>
  );
}

const STATE_LABEL: Record<string, string> = {
  joined: 'In the call',
  left: 'Joined',
  missed: 'Missed',
  declined: 'Declined',
  ringing: 'Ringing',
};

const GROUP_ICON: Record<CallEventGroup, keyof typeof Ionicons.glyphMap> = {
  call: 'call-outline',
  people: 'people-outline',
  screen: 'desktop-outline',
  recording: 'radio-button-on-outline',
  transcript: 'document-text-outline',
};

/** The call's activity history (docs/call-records.md → Call details), opened on demand. */
function CallActivity({ e }: { e: CallLogEntry }) {
  const { session } = useApp();
  const { engine } = useWorkspace();
  const { theme } = useTheme();
  const c = theme.colors;
  const [open, setOpen] = useState(false);
  const [events, setEvents] = useState<CallEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    let live = true;
    engine
      .callRecords<CallTimeline>('GET', `/v1/calls/${e.callId}/timeline`)
      .then((t) => live && setEvents(t.events))
      .catch((x: Error) => live && setError(x.message));
    return () => {
      live = false;
    };
  }, [open, engine, e.callId]);
  const me = session?.user.userId;
  const nameOf = (userId: string | null, fallback: string | null) =>
    userId && userId === me
      ? 'You'
      : (e.people.find((p) => p.userId === userId)?.displayName ?? fallback ?? 'Someone');
  const start = new Date(e.startedAt).getTime();
  return (
    <View>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={styles.linkRow}
        testID="call-activity-toggle"
      >
        <Ionicons name="time-outline" size={18} color={c.accent} />
        <Text tone="accent" style={{ flex: 1 }}>
          Activity
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={c.textMuted} />
      </Pressable>
      {open ? (
        <ScrollView style={{ maxHeight: 260 }} testID="call-activity">
          {error ? <Text tone="danger">{error}</Text> : null}
          {!events && !error ? <Text tone="muted">Loading…</Text> : null}
          {events && !events.length ? (
            <Text tone="muted">No activity was noted for this call.</Text>
          ) : null}
          {(events ?? []).map((ev) => (
            <View key={ev.eventId} style={styles.person}>
              <Ionicons
                name={GROUP_ICON[callEventGroup(ev.type)]}
                size={16}
                color={callEventGroup(ev.type) === 'recording' ? c.danger : c.textMuted}
              />
              <View style={{ flex: 1 }}>
                <Text variant="label">{callEventText(ev, nameOf(ev.userId, ev.name))}</Text>
                <Text variant="meta" tone="subtle">
                  {clock(ev.at)} · {formatTimestamp(Math.max(0, new Date(ev.at).getTime() - start))}{' '}
                  in
                </Text>
              </View>
            </View>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

function CallInfo({
  entry: e,
  canCall,
  onClose,
  onCall,
  onMessage,
  onRecordings,
  onRemove,
}: {
  entry: CallLogEntry | null;
  canCall: boolean;
  onClose: () => void;
  onCall: (m: 'audio' | 'video') => void;
  onMessage: () => void;
  onRecordings?: () => void;
  onRemove: () => void;
}) {
  const choices = useCallChoices(!!e?.group);
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Modal visible={!!e} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      {e ? (
        <View style={[styles.sheet, { backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <CallAvatar e={e} />
            <View style={{ flex: 1 }}>
              <Text variant="heading" numberOfLines={1}>
                {titleOf(e)}
              </Text>
              <Text variant="meta" tone={isRed(e) ? 'danger' : 'muted'}>
                {callLogLabel(e)} {e.media === 'video' ? 'video' : 'voice'} call
                {e.durationSec != null ? ` · ${formatCallDuration(e.durationSec)}` : ''}
              </Text>
              <Text variant="meta" tone="subtle">
                {new Date(e.startedAt).toLocaleString([], {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </Text>
              <Text variant="meta" tone="subtle" testID="call-timings">
                {e.direction === 'outgoing' ? 'Dialled' : 'Rang'} at {clock(e.startedAt)}
                {e.endedAt ? ` · ended ${clock(e.endedAt)}` : ''}
              </Text>
            </View>
          </View>
          <View style={styles.actions}>
            {(
              [
                ['call', 'Voice', () => onCall('audio'), canCall, choices.voice],
                ['videocam', 'Video', () => onCall('video'), canCall, choices.video],
                ['chatbubble-ellipses', 'Message', onMessage, true, true],
              ] as const
            )
              .filter((a) => a[4])
              .map(([icon, label, run, enabled]) => (
                <Pressable
                  key={label}
                  onPress={run}
                  disabled={!enabled}
                  accessibilityRole="button"
                  style={[
                    styles.action,
                    { backgroundColor: alpha(c.success, 0.12), opacity: enabled ? 1 : 0.4 },
                  ]}
                >
                  <Ionicons name={icon} size={20} color={c.success} />
                  <Text variant="label">{label}</Text>
                </Pressable>
              ))}
          </View>
          <Text variant="meta" tone="subtle" style={styles.overline}>
            {e.group ? `PEOPLE (${e.peopleCount + 1})` : 'WITH'}
          </Text>
          <ScrollView style={{ maxHeight: 220 }}>
            {e.people.map((p) => (
              <View key={p.userId} style={styles.person}>
                <PersonAvatar userId={p.userId} name={p.displayName} size={32} />
                <Text style={{ flex: 1 }} numberOfLines={1}>
                  {p.displayName}
                  {p.userId === e.startedBy ? <Text tone="subtle"> · started the call</Text> : null}
                </Text>
                <Text
                  variant="meta"
                  tone={p.state === 'missed' || p.state === 'declined' ? 'danger' : 'muted'}
                >
                  {STATE_LABEL[p.state] ?? p.state}
                </Text>
              </View>
            ))}
          </ScrollView>
          {e.record ? (
            <Pressable
              onPress={() => {
                const id = e.record!.recordId;
                onClose();
                router.push({ pathname: '/call-records/[id]', params: { id } });
              }}
              accessibilityRole="button"
              style={[styles.recordBox, { borderColor: c.border }]}
              testID="call-record-open"
            >
              <View style={{ flex: 1, gap: 4 }}>
                <Text variant="label">Recording, transcript and notes</Text>
                <RecordIcons r={e.record} labels />
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
            </Pressable>
          ) : null}
          {e.recordings.length && onRecordings ? (
            <Pressable onPress={onRecordings} accessibilityRole="button" style={styles.linkRow}>
              <Ionicons name="recording-outline" size={18} color={c.accent} />
              <Text tone="accent">
                {e.recordings.length === 1
                  ? 'Play the recording'
                  : `${e.recordings.length} recordings`}
              </Text>
            </Pressable>
          ) : null}
          <CallActivity e={e} />
          <Pressable onPress={onRemove} accessibilityRole="button" style={styles.linkRow}>
            <Ionicons name="trash-outline" size={18} color={c.danger} />
            <Text tone="danger">Remove from call log</Text>
          </Pressable>
        </View>
      ) : null}
    </Modal>
  );
}

const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });

/** What a call kept: video, audio, transcript, notes (docs/call-records.md). */
function RecordIcons({ r, labels }: { r: NonNullable<CallLogEntry['record']>; labels?: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const live = r.status === 'recording' || r.status === 'consent';
  const items: [keyof typeof Ionicons.glyphMap, string, boolean][] = [
    ['radio-button-on', 'REC', live],
    ['videocam-outline', 'Video', r.video],
    ['mic-outline', 'Audio', r.audio],
    [
      'document-text-outline',
      r.transcript === 'ready' ? `Transcript · ${r.segmentCount} lines` : 'Transcript',
      r.transcript !== 'off',
    ],
    ['create-outline', `${r.notesCount} notes`, r.notesCount > 0],
  ];
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', gap: labels ? 8 : 3, flexWrap: 'wrap' }}
      accessibilityLabel={items
        .filter((i) => i[2])
        .map((i) => i[1])
        .join(', ')}
    >
      {items
        .filter((i) => i[2])
        .map(([icon, label]) => (
          <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
            <Ionicons
              name={icon}
              size={13}
              color={icon === 'radio-button-on' ? c.danger : c.accent}
            />
            {labels ? (
              <Text variant="meta" tone="muted">
                {label}
              </Text>
            ) : null}
          </View>
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  voicemail: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginLeft: 60,
    marginTop: space.xs,
    marginBottom: space.sm,
  },
  newBadge: { borderRadius: radius.pill, paddingHorizontal: 6, paddingVertical: 1 },
  recordBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: space.sm,
  },
  recBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  header: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  logo: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filters: { paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  count: { minWidth: 18, paddingHorizontal: 4, borderRadius: 9, alignItems: 'center' },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginHorizontal: space.lg,
    padding: space.md,
    borderRadius: radius.md,
  },
  overline: { letterSpacing: 0.8, marginBottom: space.sm, marginTop: space.sm },
  quickBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bulkBar: {
    position: 'absolute',
    left: space.md,
    right: space.md,
    bottom: 92,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.sm,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  bulkDelete: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.md,
    paddingVertical: 8,
    borderRadius: radius.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
  },
  sub: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  callBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
    padding: space.xl,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    padding: space.lg,
    paddingBottom: space.xl * 1.5,
    borderTopLeftRadius: radius.lg * 1.5,
    borderTopRightRadius: radius.lg * 1.5,
    borderWidth: StyleSheet.hairlineWidth,
    gap: space.sm,
  },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  action: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    paddingVertical: space.md,
    borderRadius: radius.md,
  },
  person: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 6 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm },
});

export default withSection('calls', Calls);
