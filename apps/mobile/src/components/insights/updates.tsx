import {
  HUB_UPDATE_LABEL,
  hubMetric,
  hubUpdates,
  hubValueText,
  type HubMetricId,
  type HubSectionData,
  type HubUpdateKind,
} from '@sampledge/contracts';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { alpha, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Text } from '../Text';
import { Draw, HubTile, Look } from './look';
import { Card, ChangePill, Pill, longDate, useHub } from './parts';

const KINDS: HubUpdateKind[] = ['up', 'new', 'down', 'same'];
const FIRST = 6;

/** Every figure next to the period before, labelled, the clearest change first. */
export function UpdatesCard({ d }: { d: HubSectionData }) {
  const hub = useHub();
  const [kind, setKind] = useState<HubUpdateKind | 'all'>('all');
  const [more, setMore] = useState(false);
  const all = useMemo(() => hubUpdates(d.metrics), [d]);
  if (!hub.compare || !all.length) return null;
  const count = (k: HubUpdateKind) => all.filter((u) => u.kind === k).length;
  const on = kind !== 'all' && count(kind) ? kind : 'all';
  const list = all.filter((u) => on === 'all' || u.kind === on);
  return (
    <Card
      title="What changed"
      icon="git-compare"
      testID="insights-updates"
      sub={`Compared with ${longDate(d.range.compareFrom)} to ${longDate(d.range.compareTo)}`}
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: space.xs }}
      >
        <Pill label={`All ${all.length}`} solid on={on === 'all'} onPress={() => setKind('all')} />
        {KINDS.filter(count).map((k) => (
          <Pill
            key={k}
            label={`${HUB_UPDATE_LABEL[k]} ${count(k)}`}
            solid
            on={on === k}
            onPress={() => setKind(k)}
          />
        ))}
      </ScrollView>
      {list.slice(0, more ? undefined : FIRST).map((u) => {
        const info = hubMetric(u.id);
        const top = Math.max(Math.abs(u.value), Math.abs(u.previous)) || 1;
        return (
          <Look key={u.id} section={info.section}>
            <Row
              id={u.id}
              onPress={() => hub.openMetric(u.id, d.metrics[u.id]!)}
              pill={<ChangePill u={u} labelled />}
              now={[Math.abs(u.value) / top, hubValueText(u.value, info.unit)]}
              before={[Math.abs(u.previous) / top, hubValueText(u.previous, info.unit)]}
            />
          </Look>
        );
      })}
      {list.length > FIRST ? (
        <Button
          title={more ? 'Show fewer' : `Show all ${list.length}`}
          kind="quiet"
          onPress={() => setMore(!more)}
        />
      ) : null}
    </Card>
  );
}

function Row({
  id,
  onPress,
  pill,
  now,
  before,
}: {
  id: HubMetricId;
  onPress: () => void;
  pill: React.ReactNode;
  now: [number, string];
  before: [number, string];
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const info = hubMetric(id);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}
    >
      <HubTile section={info.section} />
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Text variant="label" numberOfLines={1} style={{ flex: 1 }}>
            {info.label}
          </Text>
          {pill}
        </View>
        {(
          [
            ['Now', now, c.accent],
            ['Before', before, alpha(c.textSubtle, 0.6)],
          ] as const
        ).map(([label, [share, text], color]) => (
          <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Text variant="meta" tone="muted" style={{ width: 44 }}>
              {label}
            </Text>
            <View
              style={{
                flex: 1,
                height: 8,
                borderRadius: 4,
                overflow: 'hidden',
                backgroundColor: c.surfaceSunken,
              }}
            >
              <Draw>
                <View
                  style={{
                    height: 8,
                    borderRadius: 4,
                    width: `${share * 100}%`,
                    backgroundColor: color,
                  }}
                />
              </Draw>
            </View>
            <Text
              variant={label === 'Now' ? 'label' : 'meta'}
              tone={label === 'Now' ? 'default' : 'muted'}
              style={{ width: 64, textAlign: 'right' }}
            >
              {text}
            </Text>
          </View>
        ))}
      </View>
    </Pressable>
  );
}
