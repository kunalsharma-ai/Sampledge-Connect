import { Ionicons } from '@expo/vector-icons';
import {
  LIVE_AUDIENCES,
  LIVE_CATEGORIES,
  LIVE_DESCRIPTION_MAX,
  LIVE_POST_MAX,
  LIVE_ROOM_IDEAS,
  liveCategoryLabel,
  uuidv7,
  type LiveAudience,
  type LiveCategory,
  type LiveCommunityRoom,
  type LiveRoomPostPage,
  type LiveSetup,
} from '@sampledge/contracts';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { deviceTimeZone } from '../../lib/time';
import {
  useAttempt,
  useLiveData,
  useLiveLater,
  useLiveQueued,
  useLiveSend,
} from '../../state/useLive';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { TimePick } from '../Calendy';
import { Chips } from '../Chips';
import { Field, SmallButton } from '../NetworkBits';
import { Text } from '../Text';
import { LiveSheet } from './LiveBits';
import { ListState, LiveBox, LiveSection, RoomCard, liveTo, liveWhen } from './LiveCards';
import { ChipRow, LANGUAGES, SearchField, SwitchRow, ZoneField } from './LiveFields';
import { PersonLine } from './LivePeoplePick';

/** Community rooms (docs/vibelive.md): the same people together again and again. */

export function RoomsList({ setup }: { setup: LiveSetup | null }) {
  const rooms = useLiveData<{ rooms: LiveCommunityRoom[] }>('/rooms', 60_000);
  const [q, setQ] = useState('');
  const [making, setMaking] = useState<{ name: string; category: LiveCategory } | null>(null);
  const items = (rooms.data?.rooms ?? []).filter((r) =>
    `${r.name} ${r.description} ${liveCategoryLabel(r.category)}`
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  );
  return (
    <View style={{ gap: space.md }}>
      <SearchField value={q} onChange={setQ} label="Search rooms" />
      {setup?.rooms ? (
        <>
          <Button
            icon="add"
            title="New room"
            onPress={() => setMaking({ name: '', category: 'discussion' })}
          />
          <Text variant="meta" tone="muted">
            Or start with an idea
          </Text>
          <ChipRow
            label="Ideas"
            options={LIVE_ROOM_IDEAS.map((i) => ({ key: i.name as string, label: i.name }))}
            selected={[]}
            onToggle={(name) => setMaking({ ...LIVE_ROOM_IDEAS.find((i) => i.name === name)! })}
          />
        </>
      ) : null}
      {items.map((r) => (
        <RoomCard key={r.roomId} room={r} />
      ))}
      <ListState
        of={rooms}
        what="rooms"
        icon="people-outline"
        empty={
          !items.length && {
            title: q ? 'Nothing matches' : 'No rooms yet',
            body: 'A room brings the same people together again and again: its own times, followers and discussion.',
          }
        }
      />
      {making && setup ? (
        <RoomSheet
          setup={setup}
          start={making}
          onClose={() => setMaking(null)}
          onSaved={(r) => {
            setMaking(null);
            if (r) liveTo.room(r.roomId);
          }}
        />
      ) : null}
    </View>
  );
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function RoomSheet({
  room,
  start,
  setup,
  onClose,
  onSaved,
}: {
  room?: LiveCommunityRoom;
  start?: { name: string; category: LiveCategory };
  setup: LiveSetup;
  onClose: () => void;
  /** Null: kept on this phone until there is a connection. */
  onSaved: (r: LiveCommunityRoom | null) => void;
}) {
  const later = useLiveLater();
  const { error, busy, run } = useAttempt();
  const [v, setV] = useState({
    name: room?.name ?? start?.name ?? '',
    description: room?.description ?? '',
    category: room?.category ?? start?.category ?? ('discussion' as LiveCategory),
    language: room?.language ?? setup.last?.language ?? 'en',
    audience:
      room?.audience ??
      ((setup.audiences.includes('public') ? 'public' : 'followers') as LiveAudience),
  });
  const [weekly, setWeekly] = useState(room ? !!room.times : true);
  const [times, setTimes] = useState(
    room?.times ?? { weekdays: [5], time: '19:00', timeZone: deviceTimeZone(), minutes: 60 },
  );
  const id = useRef(uuidv7());
  const set = (p: Partial<typeof v>) => setV((x) => ({ ...x, ...p }));
  const lengths = [...new Set([30, 60, 90, 120, times.minutes])]
    .filter((m) => m <= setup.maxMinutes || m === times.minutes)
    .sort((a, b) => a - b);
  return (
    <LiveSheet title={room ? 'Change the room' : 'New community room'} onClose={onClose}>
      <Field label="Name" value={v.name} maxLength={60} onChangeText={(name) => set({ name })} />
      <Field
        label="What is it about? (optional)"
        value={v.description}
        maxLength={LIVE_DESCRIPTION_MAX}
        multiline
        onChangeText={(description) => set({ description })}
      />
      <Text variant="heading">Who can join</Text>
      <Chips
        label="Who can join"
        options={LIVE_AUDIENCES.filter(
          (a) => setup.audiences.includes(a.id) && a.id !== 'group' && a.id !== 'private',
        ).map((a) => ({ key: a.id, label: a.label }))}
        selected={[v.audience]}
        onToggle={(audience) => set({ audience })}
      />
      <Text variant="heading">Category</Text>
      <Chips
        label="Category"
        options={LIVE_CATEGORIES.map((c) => ({ key: c.id, label: c.label }))}
        selected={[v.category]}
        onToggle={(category) => set({ category })}
      />
      <Text variant="heading">Language</Text>
      <ChipRow
        label="Language"
        options={LANGUAGES.map(([key, label]) => ({ key: key as string, label }))}
        selected={[v.language]}
        onToggle={(language) => set({ language })}
      />
      <SwitchRow
        label="Every week at a fixed time"
        hint="The next broadcast is planned for you, and followers are told"
        value={weekly}
        onChange={setWeekly}
      />
      {weekly ? (
        <>
          <Chips
            multi
            label="Days"
            options={DAYS.map((d, i) => ({ key: String(i), label: d }))}
            selected={times.weekdays.map(String)}
            onToggle={(k) => {
              const d = Number(k);
              setTimes((t) => ({
                ...t,
                weekdays: t.weekdays.includes(d)
                  ? t.weekdays.filter((x) => x !== d)
                  : [...t.weekdays, d].sort(),
              }));
            }}
          />
          <TimePick
            label="Time"
            value={times.time}
            onChange={(time) => setTimes((t) => ({ ...t, time }))}
          />
          <ZoneField
            value={times.timeZone}
            onChange={(timeZone) => setTimes((t) => ({ ...t, timeZone }))}
          />
          <Chips
            label="Length"
            options={lengths.map((m) => ({ key: String(m), label: `${m} min` }))}
            selected={[String(times.minutes)]}
            onToggle={(m) => setTimes((t) => ({ ...t, minutes: Number(m) }))}
          />
        </>
      ) : null}
      {error ? <Text tone="danger">{error}</Text> : null}
      <Button
        title={room ? 'Save' : 'Create room'}
        busy={busy}
        disabled={v.name.trim().length < 2 || (weekly && !times.weekdays.length)}
        onPress={() =>
          void run(async () => {
            const body = { ...v, times: weekly ? times : null };
            onSaved(
              room
                ? await later<LiveCommunityRoom>(
                    'PATCH',
                    `/rooms/${room.roomId}`,
                    `Change the room “${v.name}”`,
                    body,
                  )
                : await later<LiveCommunityRoom>('POST', '/rooms', `New room “${v.name}”`, {
                    ...body,
                    clientRoomId: id.current,
                  }),
            );
          })
        }
      />
    </LiveSheet>
  );
}

/** What people write in a room between its broadcasts. */
export function RoomPosts({ id }: { id: string }) {
  const c = useTheme().theme.colors;
  const send = useLiveSend();
  const later = useLiveLater();
  const waiting = useLiveQueued().filter(
    (a) => a.method === 'POST' && a.path.endsWith(`/rooms/${id}/posts`),
  );
  const { error, busy, run } = useAttempt();
  const got = useLiveData<LiveRoomPostPage>(`/rooms/${id}/posts`, 15_000);
  const [older, setOlder] = useState<LiveRoomPostPage | null>(null);
  const [text, setText] = useState('');
  const clientPostId = useRef(uuidv7());
  const first = got.data?.posts ?? [];
  const posts = [
    ...first,
    ...(older?.posts ?? []).filter((p) => !first.some((x) => x.postId === p.postId)),
  ];
  const next = older ? older.next : got.data?.next;
  return (
    <LiveSection title="Discussion">
      <Field
        label="Write to everyone in this room"
        value={text}
        maxLength={LIVE_POST_MAX}
        multiline
        onChangeText={setText}
      />
      <Button
        title="Post"
        icon="send"
        busy={busy}
        disabled={!text.trim()}
        onPress={() =>
          void run(async () => {
            await later('POST', `/rooms/${id}/posts`, `Post “${text.trim().slice(0, 40)}”`, {
              clientPostId: clientPostId.current,
              text: text.trim(),
            });
            clientPostId.current = uuidv7();
            setText('');
          })
        }
      />
      {error ? <Text tone="danger">{error}</Text> : null}
      {waiting.map((a, i) => (
        <View key={i} testID="live-room-waiting">
          <Text>{(a.body as { text: string }).text}</Text>
          <Text variant="meta" tone="muted">
            Sent when you are connected again
          </Text>
        </View>
      ))}
      {posts.map((p) => (
        <LiveBox key={p.postId}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <PersonLine person={p.author} note={liveWhen(p.createdAt)} />
            </View>
            {p.canDelete ? (
              <Pressable
                onPress={() =>
                  void run(async () => {
                    await send('DELETE', `/rooms/${id}/posts/${p.postId}`);
                    setOlder(
                      (o) => o && { ...o, posts: o.posts.filter((x) => x.postId !== p.postId) },
                    );
                  })
                }
                accessibilityRole="button"
                accessibilityLabel="Delete this post"
                hitSlop={10}
              >
                <Ionicons name="trash-outline" size={18} color={c.danger} />
              </Pressable>
            ) : null}
          </View>
          <Text>{p.text}</Text>
        </LiveBox>
      ))}
      {got.data && !posts.length ? <Text tone="muted">Nobody has written yet.</Text> : null}
      {next ? (
        <SmallButton
          title="Show earlier posts"
          onPress={() =>
            void run(async () => {
              const p = await send<LiveRoomPostPage>(
                'GET',
                `/rooms/${id}/posts?before=${encodeURIComponent(next)}`,
              );
              setOlder((o) => ({ posts: [...(o?.posts ?? []), ...p.posts], next: p.next }));
            })
          }
        />
      ) : null}
    </LiveSection>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
