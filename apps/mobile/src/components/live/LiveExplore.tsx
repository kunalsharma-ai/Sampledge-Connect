import {
  LIVE_CATEGORIES,
  type LiveCategory,
  type LiveExplore,
  type LivePrefs,
} from '@sampledge/contracts';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useAttempt, useLiveData, useLiveSend } from '../../state/useLive';
import { space } from '../../theme/themes';
import { Button } from '../Button';
import { Chips } from '../Chips';
import { Text } from '../Text';
import { LiveSheet } from './LiveBits';
import {
  CreatorCard,
  EventCard,
  ListState,
  LiveCard,
  LiveSection,
  PastRow,
  ReplayCard,
  RoomCard,
} from './LiveCards';
import { CategoryFilter, SearchField, SwitchRow } from './LiveFields';

export function Explore() {
  const got = useLiveData<LiveExplore>('/explore', 30_000);
  const [category, setCategory] = useState<LiveCategory | null>(null);
  const [q, setQ] = useState('');
  const [prefs, setPrefs] = useState(false);
  const { data } = got;
  if (!data) return <ListState of={got} what="Explore" />;
  const has = (t: string) => t.toLowerCase().includes(q.trim().toLowerCase());
  const pick = <T extends { category: LiveCategory }>(list: T[], text: (x: T) => string) =>
    list.filter((x) => (!category || x.category === category) && has(text(x)));
  const hosted = (x: { title: string; host: { displayName: string } }) =>
    `${x.title} ${x.host.displayName}`;
  const upcoming = pick(data.upcoming, hosted);
  const rooms = pick(data.rooms, (r) => `${r.name} ${r.description}`);
  const replays = pick(data.replays, hosted);
  const watched = pick(data.watched, hosted);
  const creators = category
    ? []
    : data.creators.filter((c) => has(`${c.person.displayName} ${c.person.handle}`));
  const onAir = (
    [
      ['Popular now', 'By the people watching at this moment', data.trending],
      ['People you follow', undefined, data.following],
      ['For you', 'From your categories and connections', data.forYou],
    ] as const
  )
    .map(([title, hint, list]) => ({ title, hint, list: pick(list, hosted) }))
    .filter((s) => s.list.length);
  const nothing = ![onAir, upcoming, rooms, replays, watched, creators].some((l) => l.length);
  return (
    <View style={{ gap: space.lg }}>
      <SearchField value={q} onChange={setQ} label="Search Explore" />
      <CategoryFilter value={category} onChange={setCategory} live={data.categories} />
      <Button
        kind="quiet"
        icon="options-outline"
        title="What Explore shows me"
        onPress={() => setPrefs(true)}
      />
      {onAir.map((s) => (
        <LiveSection key={s.title} title={s.title} hint={s.hint}>
          {s.list.map((l) => (
            <LiveCard key={l.liveId} live={l} />
          ))}
        </LiveSection>
      ))}
      {upcoming.length ? (
        <LiveSection title="Coming up">
          {upcoming.map((e) => (
            <EventCard key={e.eventId} event={e} />
          ))}
        </LiveSection>
      ) : null}
      {creators.length ? (
        <LiveSection title="Creators">
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: space.md }}
          >
            {creators.map((c) => (
              <CreatorCard key={c.person.userId} creator={c} />
            ))}
          </ScrollView>
        </LiveSection>
      ) : null}
      {rooms.length ? (
        <LiveSection title="Community rooms">
          {rooms.map((r) => (
            <RoomCard key={r.roomId} room={r} />
          ))}
        </LiveSection>
      ) : null}
      {replays.length ? (
        <LiveSection title="Replays">
          {replays.map((r) => (
            <ReplayCard key={r.replayId} replay={r} />
          ))}
        </LiveSection>
      ) : null}
      {watched.length ? (
        <LiveSection title="You watched" hint="Only you see this">
          <View>
            {watched.map((p) => (
              <PastRow key={p.liveId} past={p} />
            ))}
          </View>
        </LiveSection>
      ) : null}
      <ListState
        of={got}
        what="Explore"
        icon="compass-outline"
        empty={
          nothing && {
            title: category || q ? 'Nothing matches' : 'Nothing to explore yet',
            body:
              category || q
                ? 'Try another category or search.'
                : 'Broadcasts, plans, rooms and creators appear here as people start using VibeLive.',
          }
        }
      />
      {prefs ? (
        <Prefs prefs={data.prefs} reload={got.reload} onClose={() => setPrefs(false)} />
      ) : null}
    </View>
  );
}

function Prefs({
  prefs,
  reload,
  onClose,
}: {
  prefs: LivePrefs;
  reload: () => Promise<void>;
  onClose: () => void;
}) {
  const send = useLiveSend();
  const { error, busy, run } = useAttempt();
  const [v, setV] = useState(prefs);
  return (
    <LiveSheet title="What Explore shows you" onClose={onClose}>
      <Text variant="meta" tone="muted">
        Only you see these choices.
      </Text>
      <Chips
        multi
        label="Categories you like"
        options={LIVE_CATEGORIES.map((c) => ({ key: c.id, label: c.label }))}
        selected={v.categories}
        onToggle={(id) =>
          setV({
            ...v,
            categories: v.categories.includes(id)
              ? v.categories.filter((x) => x !== id)
              : [...v.categories, id],
          })
        }
      />
      <SwitchRow
        label="Suggest from what I watch"
        hint="Uses your connections and the categories you watch most"
        value={v.personal}
        onChange={(personal) => setV({ ...v, personal })}
      />
      <SwitchRow
        label="Keep what I watched"
        hint="Shown to nobody else"
        value={v.history}
        onChange={(history) => setV({ ...v, history })}
      />
      {error ? <Text tone="danger">{error}</Text> : null}
      <Button
        title="Save"
        busy={busy}
        onPress={() =>
          void run(async () => {
            await send('PUT', '/prefs', v);
            await reload();
          }).then((ok) => ok && onClose())
        }
      />
    </LiveSheet>
  );
}
