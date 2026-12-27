import type { Connection, NetworkPerson, PersonWithRelationship } from '@sampledge/contracts';
import { useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { useNet } from '../../state/useNetwork';
import { space } from '../../theme/themes';
import { Avatar } from '../Avatar';
import { Field } from '../NetworkBits';
import { Text } from '../Text';

/** Connections and followers: the people the server lets you invite. */
export function useKnownPeople(): NetworkPerson[] {
  const connections = useNet<Connection[]>('/v1/network/connections');
  const follows = useNet<{ followers: PersonWithRelationship[] }>('/v1/network/follows');
  return useMemo(() => {
    const by = new Map<string, NetworkPerson>();
    for (const p of [...(connections.data ?? []), ...(follows.data?.followers ?? [])])
      by.set(p.person.userId, p.person);
    return [...by.values()].sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [connections.data, follows.data]);
}

export const matches = (p: NetworkPerson, q: string) =>
  `${p.displayName} ${p.handle}`.toLowerCase().includes(q.trim().toLowerCase());

export function PersonLine({
  person,
  note,
  children,
}: {
  person: NetworkPerson;
  note?: string;
  children?: ReactNode;
}) {
  return (
    <View style={styles.row}>
      <Avatar name={person.displayName} uri={person.avatarUrl} size={34} />
      <View style={{ flex: 1, minWidth: 90 }}>
        <Text variant="label" numberOfLines={1}>
          {person.displayName}
        </Text>
        {note ? (
          <Text variant="meta" tone="muted">
            {note}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

export function LivePeoplePick({
  value,
  onChange,
  max,
  label,
}: {
  value: string[];
  onChange: (ids: string[]) => void;
  max: number;
  label: string;
}) {
  const people = useKnownPeople();
  const [q, setQ] = useState('');
  if (!people.length) return <Text tone="muted">You can invite connections and followers.</Text>;
  return (
    <View style={{ gap: space.sm }}>
      <Field
        label={`${label} (${value.length} chosen)`}
        value={q}
        onChangeText={setQ}
        placeholder="Search"
      />
      {people
        .filter((p) => matches(p, q))
        .slice(0, 50)
        .map((p) => {
          const on = value.includes(p.userId);
          return (
            <PersonLine key={p.userId} person={p}>
              <Switch
                value={on}
                disabled={!on && value.length >= max}
                onValueChange={() =>
                  onChange(on ? value.filter((id) => id !== p.userId) : [...value, p.userId])
                }
                accessibilityLabel={`Invite ${p.displayName}`}
              />
            </PersonLine>
          );
        })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: 6,
  },
});
