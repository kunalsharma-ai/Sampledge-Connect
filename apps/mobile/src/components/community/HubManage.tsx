import { Ionicons } from '@expo/vector-icons';
import {
  COMMUNITY_SECTIONS,
  SAFETY_REPORT_REASON_LABELS,
  type HubReportItem,
  type HubSettings,
} from '@sampledge/contracts';
import { useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { shortAgo } from '../../lib/posts';
import { confirmThen } from '../../lib/confirm';
import { useHubActions, useHubReports } from '../../state/useCommunityHub';
import { fonts, radius, space, type as typeScale } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { Button } from '../Button';
import { Field } from '../ChannelBits';
import { Text } from '../Text';
import { Choice } from '../voice/VoiceBits';
import { HubCard, PersonFace, count, tryTo } from './HubBits';
import { HubPostCard } from './HubPostCard';

const nothing = () => undefined;

/** What people reported in the channels you run, longest waiting first. */
export function HubReports() {
  const act = useHubActions();
  const list = useHubReports();
  const [reason, setReason] = useState<{ id: string; text: string } | null>(null);
  const decide = async (r: HubReportItem, decision: 'keep' | 'remove') => {
    const text = reason?.id === r.targetId ? reason.text : '';
    if (await tryTo(act.decide(r.targetId, { decision, reason: text }), 'Couldn’t save that'))
      list.put(r.targetId, null);
  };
  return (
    <FlatList
      data={list.items ?? []}
      keyExtractor={(r) => r.targetId}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 110 }}
      onEndReached={() => void list.loadMore()}
      ListHeaderComponent={
        <Text tone="muted">
          From the channels you look after. The author isn’t told who reported it.
        </Text>
      }
      ListEmptyComponent={
        list.items ? (
          <EmptyState
            icon="shield-checkmark"
            title="Nothing to look at"
            body="No reported posts are waiting."
          />
        ) : list.missing ? (
          <EmptyState icon="cloud-offline" title="Couldn’t load the reports" />
        ) : undefined
      }
      renderItem={({ item: r }) => (
        <HubCard style={{ gap: space.md }}>
          <Text variant="heading">
            {r.comment ? 'Comment' : 'Post'} reported by{' '}
            {count(r.reports.length, 'person', 'people')}
          </Text>
          {r.reports.map((x, i) => (
            <Text key={i} variant="label" tone="muted">
              <Text variant="label" style={{ fontFamily: fonts.semibold }}>
                {SAFETY_REPORT_REASON_LABELS[x.reason]}
              </Text>
              {x.details ? `: ${x.details}` : ''} · {x.byName}, {shortAgo(x.at)}
            </Text>
          ))}
          {r.comment ? (
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <PersonFace person={r.comment.author} size={30} />
              <View style={{ flex: 1 }}>
                <Text variant="label">{r.comment.author.name}</Text>
                <Text>{r.comment.text}</Text>
              </View>
            </View>
          ) : null}
          <HubPostCard post={r.post} onChange={nothing} readOnly />
          <Field
            label="Reason, if you remove it (optional)"
            value={reason?.id === r.targetId ? reason.text : ''}
            maxLength={300}
            onChangeText={(text) => setReason({ id: r.targetId, text })}
          />
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button
              title="Keep it"
              kind="quiet"
              style={{ flex: 1 }}
              onPress={() => void decide(r, 'keep')}
            />
            <Button
              title="Remove"
              kind="danger"
              style={{ flex: 1 }}
              onPress={() =>
                confirmThen(
                  'Remove it?',
                  'Its author is told, with your reason.',
                  'Remove',
                  () => void decide(r, 'remove'),
                )
              }
            />
          </View>
        </HubCard>
      )}
    />
  );
}

/** The hub's menu, who can start channels, and the guidelines. */
export function HubSettingsForm({ now, onSaved }: { now: HubSettings; onSaved: () => void }) {
  const c = useTheme().theme.colors;
  const act = useHubActions();
  const [s, setS] = useState<HubSettings>(() => ({
    ...now,
    sections: [
      ...now.sections,
      ...COMMUNITY_SECTIONS.filter((d) => !now.sections.some((x) => x.id === d.id)).map((d) => ({
        id: d.id,
        label: null,
        hidden: false,
        who: 'everyone' as const,
      })),
    ],
  }));
  const [state, setState] = useState<'idle' | 'busy' | 'saved'>('idle');
  const edit = (next: HubSettings) => {
    setS(next);
    setState('idle');
  };
  const patch = (i: number, p: Partial<HubSettings['sections'][number]>) =>
    edit({ ...s, sections: s.sections.map((x, k) => (k === i ? { ...x, ...p } : x)) });
  const move = (i: number, by: number) => {
    const l = [...s.sections];
    [l[i], l[i + by]] = [l[i + by]!, l[i]!];
    edit({ ...s, sections: l });
  };
  return (
    <ScrollView
      contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 110 }}
      keyboardShouldPersistTaps="handled"
    >
      <HubCard style={{ gap: space.md }}>
        <Text variant="heading">Menu</Text>
        <Text variant="label" tone="muted">
          Rename, reorder or hide entries, for everyone. “Admins” keeps one for people who run a
          channel.
        </Text>
        {s.sections.map((x, i) => {
          const d = COMMUNITY_SECTIONS.find((y) => y.id === x.id)!;
          const arrow = (by: 1 | -1, off: boolean) => (
            <Pressable
              onPress={() => move(i, by)}
              disabled={off}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`Move ${d.label} ${by < 0 ? 'up' : 'down'}`}
              style={{ opacity: off ? 0.3 : 1 }}
            >
              <Ionicons
                name={by < 0 ? 'chevron-up' : 'chevron-down'}
                size={20}
                color={c.textMuted}
              />
            </Pressable>
          );
          return (
            <View key={x.id} style={styles.entry}>
              {arrow(-1, !i)}
              {arrow(1, i === s.sections.length - 1)}
              <TextInput
                value={x.label ?? ''}
                onChangeText={(v) => patch(i, { label: v || null })}
                maxLength={30}
                placeholder={d.label}
                placeholderTextColor={c.textMuted}
                accessibilityLabel={`Name of ${d.label}`}
                style={[typeScale.label, styles.name, { color: c.text, borderColor: c.border }]}
              />
              {d.required ? null : (
                <>
                  <Pressable
                    onPress={() => patch(i, { who: x.who === 'admins' ? 'everyone' : 'admins' })}
                    accessibilityRole="button"
                    accessibilityLabel={`${d.label} is for ${x.who}`}
                    hitSlop={6}
                  >
                    <Text variant="label" tone="accent">
                      {x.who === 'admins' ? 'Admins' : 'All'}
                    </Text>
                  </Pressable>
                  <Switch
                    value={!x.hidden}
                    onValueChange={(on) => patch(i, { hidden: !on })}
                    trackColor={{ true: c.accent }}
                    accessibilityLabel={`Show ${d.label}`}
                  />
                </>
              )}
            </View>
          );
        })}
      </HubCard>
      <Choice
        label="Who can start a channel"
        value={s.createChannels}
        options={[
          { id: 'everyone', label: 'Everyone whose role allows it' },
          { id: 'admins', label: 'Admins only' },
        ]}
        onChange={(createChannels) => edit({ ...s, createChannels })}
      />
      <Field
        label="Community guidelines"
        help="Shown while writing a post and on every channel’s page."
        multiline
        maxLength={4000}
        value={s.guidelines}
        onChangeText={(guidelines) => edit({ ...s, guidelines })}
      />
      <Button
        title={state === 'saved' ? 'Saved' : 'Save'}
        busy={state === 'busy'}
        disabled={state === 'saved'}
        onPress={async () => {
          setState('busy');
          const ok = await tryTo(act.saveSettings(s), 'Couldn’t save the settings');
          setState(ok ? 'saved' : 'idle');
          if (ok) onSaved();
        }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  entry: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 },
  name: {
    flex: 1,
    minWidth: 60,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.sm,
    paddingHorizontal: space.sm,
    paddingVertical: 8,
  },
});
