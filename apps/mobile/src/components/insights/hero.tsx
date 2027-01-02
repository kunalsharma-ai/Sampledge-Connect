import {
  INSIGHT_PERIOD_LABEL,
  hubHeadline,
  hubMetric,
  hubUpdates,
  hubValueText,
  sideTrends,
  type HubLiveChange,
  type HubMetricId,
  type HubSectionData,
  type HubSectionId,
  type HubSectionInfo,
} from '@sampledge/contracts';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { radius, space } from '../../theme/themes';
import { AnimatedLogo } from '../AnimatedLogo';
import { RingM } from '../InsightCharts';
import { Text } from '../Text';
import { HubTile, LiveDot, Orb, Vivid, Wave, useVivid } from './look';
import { ChangePill, longDate } from './parts';

const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const shade = 'rgba(0,0,0,0.28)';

export interface LiveNews {
  since: string;
  changes: HubLiveChange[];
}

/**
 * What a section opens with, as on the web: what stands out in words, how many figures
 * improved, what just changed, and every change in a row to swipe. The curve is the section's
 * own first figure, day by day; with nothing recorded there is none.
 */
export function Hero({
  info,
  d,
  compare,
  live,
  still,
  onOpen,
}: {
  info: HubSectionInfo;
  d?: HubSectionData | null;
  compare?: boolean;
  live?: LiveNews | null;
  /** Scrolled out of view: nothing moves. */
  still: boolean;
  onOpen?: (id: HubMetricId) => void;
}) {
  const id = info.id as HubSectionId;
  const v = useVivid(id);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const updates = useMemo(() => (d && compare ? hubUpdates(d.metrics) : []), [d, compare]);
  const judged = updates.filter((u) => u.good !== null);
  const better = judged.filter((u) => u.good).length;
  const head = d && (compare || d.section === 'insights') ? hubHeadline(updates, d.findings) : null;
  const wave = d
    ? sideTrends(d.section, 'social')
        .map((m) => d.metrics[m]?.series)
        .find((s) => s && s.filter((x) => x).length > 2)
    : undefined;
  const fg = { color: v.fg };
  return (
    <View
      testID="insights-hero"
      onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      <Vivid section={id} style={{ borderRadius: radius.xl, padding: space.lg, gap: space.md }}>
        <Orb color={v.glow} size={260} still={still} style={{ right: -70, top: -110 }} />
        <Orb color={v.glow} size={300} still={still} style={{ left: 20, bottom: -190 }} />
        {wave && box.w ? <Wave values={wave} width={box.w} height={box.h * 0.45} /> : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          {id === 'overview' ? (
            <AnimatedLogo size={50} mode="intro" />
          ) : (
            <HubTile section={id} size={46} />
          )}
          <View style={{ flex: 1 }}>
            <Text variant="title" accessibilityRole="header" style={fg}>
              {info.label}
            </Text>
            <Text variant="meta" style={fg}>
              {d
                ? `${INSIGHT_PERIOD_LABEL[d.range.period]}: ${
                    d.range.from === d.range.to
                      ? longDate(d.range.from)
                      : `${longDate(d.range.from)} to ${longDate(d.range.to)}`
                  }`
                : info.blurb}
            </Text>
          </View>
        </View>
        {d ? (
          <View style={{ gap: 2 }}>
            <Text variant="display" style={[fg, { fontSize: 25, lineHeight: 31 }]}>
              {head?.title ?? info.blurb}
            </Text>
            {head ? (
              <Text variant="label" style={fg}>
                {head.detail}
              </Text>
            ) : null}
          </View>
        ) : null}
        {judged.length ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.md,
              padding: space.md,
              borderRadius: radius.lg,
              backgroundColor: shade,
            }}
          >
            <RingM
              percent={(better / judged.length) * 100}
              size={76}
              stroke={9}
              color="#FFFFFF"
              track="rgba(255,255,255,0.25)"
              label={`${better} of ${judged.length} figures improved`}
            >
              <Text variant="heading" style={fg}>
                {better}/{judged.length}
              </Text>
            </RingM>
            <View style={{ flex: 1 }}>
              <Text variant="heading" style={fg}>
                Improved
              </Text>
              <Text variant="meta" style={fg}>
                {better} of {judged.length} figures beat {longDate(d!.range.compareFrom)} to{' '}
                {longDate(d!.range.compareTo)}
              </Text>
            </View>
          </View>
        ) : null}
        {d ? (
          <View
            accessibilityLiveRegion="polite"
            style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 7,
                paddingHorizontal: space.md,
                paddingVertical: 5,
                borderRadius: radius.pill,
                backgroundColor: shade,
              }}
            >
              <LiveDot still={still} />
              <Text variant="meta" style={fg}>
                Live, counted at {clock(d.generatedAt)}
              </Text>
            </View>
            {live?.changes.slice(0, 3).map((c) => (
              <Pressable
                key={`${c.id}${c.delta}`}
                accessibilityRole="button"
                accessibilityLabel={`${c.text} since ${clock(live.since)}`}
                onPress={() => onOpen?.(c.id)}
                hitSlop={8}
                style={{
                  paddingHorizontal: space.md,
                  paddingVertical: 5,
                  borderRadius: radius.pill,
                  backgroundColor: '#FFFFFF',
                }}
              >
                <Text variant="meta" style={{ color: '#0F1D17', fontWeight: '600' }}>
                  {c.text}
                </Text>
              </Pressable>
            ))}
            {live?.changes.length ? (
              <Text variant="meta" style={fg}>
                since {clock(live.since)}
                {live.changes.length > 3 ? `, and ${live.changes.length - 3} more` : ''}
              </Text>
            ) : null}
          </View>
        ) : null}
        {updates.length > 3 && onOpen ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginHorizontal: -space.lg }}
            contentContainerStyle={{ gap: 6, paddingHorizontal: space.lg }}
          >
            {updates.map((u) => (
              <Pressable
                key={u.id}
                onPress={() => onOpen(u.id)}
                accessibilityRole="button"
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 7,
                  minHeight: 36,
                  paddingLeft: space.md,
                  paddingRight: 5,
                  borderRadius: radius.pill,
                  backgroundColor: shade,
                }}
              >
                <Text variant="meta" style={fg}>
                  {hubMetric(u.id).label} {hubValueText(u.value, hubMetric(u.id).unit)}
                </Text>
                <ChangePill u={u} on="vivid" />
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
      </Vivid>
    </View>
  );
}
