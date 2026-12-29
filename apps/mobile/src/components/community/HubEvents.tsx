import {
  WORLD_CATEGORIES,
  addDaysYmd,
  type WorldAnswer,
  type WorldCategory,
  type WorldEvent,
} from '@sampledge/contracts';
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, View } from 'react-native';
import { todayYmd } from '../../state/useCalendy';
import { useWorldActions, useWorldEvent, useWorldList } from '../../state/useWorld';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { Button } from '../Button';
import { EventCard } from '../calendar/EventBits';
import { ChoiceButton } from '../calendar/Fields';
import { Text } from '../Text';
import { PillButton, PillTabs, count, tryTo } from './HubBits';
import { LogoLoader } from '../AnimatedLogo';

/**
 * Events in Community Hub are the calendar's shared events (docs/global-calendar.md): they
 * open on the calendar's own screens, with the same answers, reminders and guest lists.
 */
export const openEvent = (id: string) =>
  router.push({ pathname: '/my-calendy/event', params: { id } } as Href);
export const newEvent = () =>
  router.push({
    pathname: '/my-calendy/publish',
    params: { date: addDaysYmd(todayYmd(new Date()), 1) },
  } as Href);

type When = 'upcoming' | 'going' | 'past';

/** Events & Activities: everything shared inside the company, soonest first. */
export function HubEvents({ canCreate }: { canCreate: boolean }) {
  const c = useTheme().theme.colors;
  const actions = useWorldActions();
  const [when, setWhen] = useState<When>('upcoming');
  const [category, setCategory] = useState<WorldCategory | ''>('');
  const query = new URLSearchParams({
    list: when === 'going' ? 'going' : 'work',
    when: when === 'past' ? 'past' : 'upcoming',
    ...(category ? { category } : {}),
  });
  const list = useWorldList<WorldEvent>(`/discover?${query.toString()}`);
  return (
    <FlatList
      data={list.items ?? []}
      keyExtractor={(e) => `${e.eventId}${e.nextDate}`}
      contentContainerStyle={{ paddingBottom: 110, gap: space.md }}
      onEndReached={() => void list.more()}
      ListHeaderComponent={
        <View style={{ gap: space.sm, paddingTop: space.sm }}>
          <PillTabs<When>
            label="Events"
            value={when}
            onChange={setWhen}
            tabs={[
              { key: 'upcoming', label: 'Coming up' },
              { key: 'going', label: 'I’m going' },
              { key: 'past', label: 'Past' },
            ]}
          />
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: space.lg,
            }}
          >
            <ChoiceButton
              title="Every kind"
              value={category}
              active={!!category}
              options={[
                { id: '', label: 'Every kind' },
                ...WORLD_CATEGORIES.map((x) => ({ id: x.id, label: `${x.emoji} ${x.label}` })),
              ]}
              onPick={(id) => setCategory(id as WorldCategory | '')}
            />
            {canCreate ? (
              <PillButton solid icon="add" title="Create event" onPress={newEvent} />
            ) : null}
          </View>
        </View>
      }
      renderItem={({ item: e }) => (
        <EventCard
          e={e}
          style={{ marginHorizontal: space.lg }}
          onOpen={() => openEvent(e.eventId)}
          onSave={() => void tryTo(actions.mine(e, { saved: !e.mine.saved }), 'Couldn’t save it')}
        />
      )}
      ListEmptyComponent={
        list.items ? (
          <EmptyState
            icon="calendar"
            title={
              when === 'past'
                ? 'Nothing has taken place yet'
                : when === 'going'
                  ? 'You haven’t said yes to anything yet'
                  : 'No events coming up'
            }
            body={
              when === 'going'
                ? 'Events you say “Going” to show here.'
                : 'Events your colleagues share with you show here.'
            }
          />
        ) : list.error || !list.online ? (
          <EmptyState icon="cloud-offline" title="Couldn’t load the events" body={list.error}>
            <Button title="Try again" onPress={() => void list.reload()} />
          </EmptyState>
        ) : (
          <LogoLoader color={c.accent} style={{ marginTop: space.xxl }} />
        )
      }
    />
  );
}

/**
 * My answer as just tapped. It waits in the device's queue and is then read back, so for a few
 * seconds the tap wins; after that what the event says does, also when it was refused.
 */
function useAnswer(saved: WorldAnswer | null) {
  const [tapped, setTapped] = useState<{ answer: WorldAnswer | null } | null>(null);
  useEffect(() => {
    if (!tapped) return;
    const t = setTimeout(() => setTapped(null), 8000);
    return () => clearTimeout(t);
  }, [tapped]);
  return [
    tapped ? tapped.answer : saved,
    (answer: WorldAnswer | null) => setTapped({ answer }),
  ] as const;
}

/** The event inside a post: its card, and an answer without opening it. */
export function PostEvent({ event: known }: { event: WorldEvent }) {
  const actions = useWorldActions();
  const e = useWorldEvent(known.eventId).event ?? known;
  const [mine, setMine] = useAnswer(e.mine.answer);
  const going = mine === 'going';
  const others = e.counts.going - Number(e.mine.answer === 'going');
  const full = !going && e.registration.capacity !== null && others >= e.registration.capacity;
  const answer = async (a: 'going' | 'interested') => {
    const next = mine === a ? null : a;
    setMine(next);
    if (!(await tryTo(actions.mine(e, { answer: next }), 'Couldn’t save your answer')))
      setMine(e.mine.answer);
  };
  return (
    <View style={{ gap: space.sm }} testID="hub-event">
      <EventCard e={e} onOpen={() => openEvent(e.eventId)} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm }}>
        {e.status === 'live' && e.nextDate ? (
          <>
            <PillButton
              icon="checkmark"
              title={going ? 'Going' : full ? 'Every place is taken' : 'I’m going'}
              solid={going}
              disabled={full}
              onPress={() => void answer('going')}
            />
            <PillButton
              icon="star-outline"
              title="Interested"
              solid={mine === 'interested'}
              onPress={() => void answer('interested')}
            />
          </>
        ) : null}
        <Text variant="meta" tone="muted">
          {e.status === 'cancelled'
            ? 'This event was cancelled.'
            : `${count(others + Number(going), 'person is', 'people are')} going`}
        </Text>
      </View>
    </View>
  );
}
