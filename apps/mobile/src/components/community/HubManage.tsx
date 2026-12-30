import { Ionicons } from '@expo/vector-icons';
import {
  COMMUNITY_SECTIONS,
  HUB_POWERS,
  HUB_HISTORY,
  HUB_LIMIT_INFO,
  HUB_RULES_MAX,
  HUB_RULE_ACTIONS,
  HUB_RULE_ACTION_INFO,
  SAFETY_REPORT_REASON_LABELS,
  uuidv7,
  type HubHome,
  type HubLimitedPerson,
  type HubMyLimit,
  type HubReportItem,
  type HubSettings,
} from '@sampledge/contracts';
import { useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { shortAgo } from '../../lib/posts';
import {
  useHubActions,
  useHubHistory,
  useHubRead,
  useHubReports,
} from '../../state/useCommunityHub';
import { weights, radius, space, type as typeScale } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { Button } from '../Button';
import { Field } from '../ChannelBits';
import { Text } from '../Text';
import { Choice } from '../voice/VoiceBits';
import {
  HubCard,
  PersonFace,
  PillButton,
  PillTabs,
  count,
  limitPerson,
  openPost,
  takeAway,
  tryTo,
} from './HubBits';
import { HubPostCard } from './HubPostCard';

const nothing = () => undefined;

const PAD = { padding: space.lg, gap: space.md, paddingBottom: 110 };
const TABS = [
  { key: 'queue', label: 'Queue' },
  { key: 'people', label: 'Limited people' },
  { key: 'history', label: 'History' },
  { key: 'rules', label: 'Rules' },
] as const;

/** Looking after the channels you run: what waits, who is limited, what was done, the rules. */
export function HubModeration({ home, onSaved }: { home: HubHome; onSaved: () => void }) {
  const [tab, setTab] = useState<(typeof TABS)[number]['key']>('queue');
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexShrink: 0 }}>
        <PillTabs
          label="Moderation"
          value={tab}
          onChange={setTab}
          tabs={TABS.map((t) => ({ ...t, count: t.key === 'queue' ? home.reported : undefined }))}
        />
      </View>
      {tab === 'queue' ? (
        <Queue me={home.me.userId} />
      ) : tab === 'people' ? (
        <LimitedPeople manager={home.manager} />
      ) : tab === 'history' ? (
        <History home={home} />
      ) : (
        <Rules home={home} onSaved={onSaved} />
      )}
    </View>
  );
}

/** What people reported and what a rule found, longest waiting first. */
function Queue({ me }: { me: string }) {
  const act = useHubActions();
  const list = useHubReports();
  const decide = async (r: HubReportItem, decision: 'keep' | 'hide') => {
    if (!(await tryTo(act.decide(r.targetId, { decision, reason: '' }), 'Couldn’t save that')))
      return;
    if (decision === 'hide') void list.reload();
    else list.put(r.targetId, null);
  };
  return (
    <FlatList
      data={list.items ?? []}
      keyExtractor={(r) => r.targetId}
      contentContainerStyle={PAD}
      onEndReached={() => void list.loadMore()}
      ListEmptyComponent={
        list.items ? (
          <EmptyState
            icon="shield-checkmark"
            title="Nothing to look at"
            body="No reports are waiting."
          />
        ) : list.missing ? (
          <EmptyState icon="cloud-offline" title="Couldn’t load the reports" />
        ) : undefined
      }
      renderItem={({ item: r }) => {
        const author = (r.comment ?? r.post).author;
        return (
          <HubCard style={{ gap: space.md }}>
            <Text variant="heading">
              {r.comment ? 'Comment' : 'Post'} with {count(r.reports.length, 'report')}
            </Text>
            {r.hidden ? (
              <Text variant="label" tone="muted">
                Hidden while it waits
              </Text>
            ) : null}
            {r.reports.map((x, i) => (
              <Text key={i} variant="label" tone="muted">
                <Text variant="label" style={{ fontWeight: weights.semibold }}>
                  {x.rule ?? SAFETY_REPORT_REASON_LABELS[x.reason]}
                </Text>
                {x.details ? `: ${x.details}` : ''} · {x.byName ?? 'Found by a rule'},{' '}
                {shortAgo(x.at)}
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
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Button
                title={r.hidden ? 'Show it again' : 'Keep it'}
                kind="quiet"
                style={{ flex: 1 }}
                onPress={() => void decide(r, 'keep')}
              />
              <Button
                title="Remove"
                kind="danger"
                style={{ flex: 1 }}
                onPress={() =>
                  takeAway('remove', r.post.postId, r.comment ? r.comment.commentId : null)
                }
              />
            </View>
            <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
              {r.hidden ? null : (
                <PillButton
                  icon="eye-off-outline"
                  title="Hide for now"
                  onPress={() => void decide(r, 'hide')}
                />
              )}
              {author.userId && author.userId !== me ? (
                <PillButton
                  icon="ban-outline"
                  title={`Limit ${author.name}`}
                  onPress={() => limitPerson(author, r.post.channel)}
                />
              ) : null}
            </View>
          </HubCard>
        );
      }}
    />
  );
}

export const untilText = (until: string | null) =>
  until
    ? `until ${new Date(until).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`
    : 'until a moderator lifts it';

/** Tells the person themselves why they can't write here. */
export function LimitNotice({ limited, where }: { limited: HubMyLimit; where: string }) {
  const c = useTheme().theme.colors;
  return (
    <HubCard style={{ flexDirection: 'row', gap: space.sm, borderColor: c.warning }}>
      <Ionicons name="ban-outline" size={20} color={c.warning} />
      <Text style={{ flex: 1 }}>
        <Text style={{ fontWeight: weights.semibold }}>
          {limited.limit === 'all' ? 'You are suspended' : 'You can’t post'} {where}{' '}
          {untilText(limited.until)}.
        </Text>{' '}
        {HUB_LIMIT_INFO[limited.limit].hint.replace('They can', 'You can')}.
        {limited.reason ? ` Reason: ${limited.reason}` : ''}
      </Text>
    </HubCard>
  );
}

function LimitedPeople({ manager }: { manager: boolean }) {
  const act = useHubActions();
  const { data, missing, reload } = useHubRead<{ items: HubLimitedPerson[] }>('/moderation/people');
  return (
    <FlatList
      data={data?.items ?? []}
      keyExtractor={(l) => l.id}
      contentContainerStyle={PAD}
      ListEmptyComponent={
        data ? (
          <EmptyState
            icon="shield-checkmark"
            title="Nobody is limited"
            body="You can limit someone from the menu of a post or comment."
          />
        ) : missing ? (
          <EmptyState icon="cloud-offline" title="Couldn’t load this" />
        ) : undefined
      }
      renderItem={({ item: l }) => (
        <HubCard style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <PersonFace person={l.person} />
          <View style={{ flex: 1 }}>
            <Text variant="label" style={{ fontWeight: weights.semibold }}>
              {l.person.name}
            </Text>
            <Text variant="meta" tone="muted">
              {HUB_LIMIT_INFO[l.limit].label} in {l.channel?.name ?? 'every channel'}{' '}
              {untilText(l.until)}
            </Text>
            <Text variant="meta" tone="subtle">
              {l.reason ? `${l.reason} · ` : ''}by {l.byName}, {shortAgo(l.at)}
            </Text>
          </View>
          {l.channel || manager ? (
            <PillButton
              title="Lift"
              label={`Lift the limit of ${l.person.name}`}
              onPress={() =>
                void tryTo(
                  act
                    .limitPerson(l.person.userId, {
                      channelId: l.channel?.channelId ?? null,
                      limit: null,
                    })
                    .then(reload),
                  'Couldn’t lift it',
                )
              }
            />
          ) : null}
        </HubCard>
      )}
    />
  );
}

function History({ home }: { home: HubHome }) {
  const [channelId, setChannelId] = useState('');
  const list = useHubHistory(channelId);
  return (
    <FlatList
      data={list.items ?? []}
      keyExtractor={(h) => h.id}
      contentContainerStyle={PAD}
      onEndReached={() => void list.loadMore()}
      ListHeaderComponent={
        <Choice
          label="Channel"
          value={channelId}
          options={[
            { id: '', label: 'Every channel you look after' },
            ...home.channels
              .filter((x) => x.can.manage)
              .map((x) => ({ id: x.channelId, label: x.name })),
          ]}
          onChange={setChannelId}
        />
      }
      ListEmptyComponent={
        list.items ? (
          <EmptyState
            icon="shield-checkmark"
            title="No decisions yet"
            body="What moderators do shows here, with who and when."
          />
        ) : list.missing ? (
          <EmptyState icon="cloud-offline" title="Couldn’t load the history" />
        ) : undefined
      }
      renderItem={({ item: h }) => (
        <HubCard style={{ gap: 2 }}>
          <Text>
            <Text style={{ fontWeight: weights.semibold }}>{h.byName ?? 'A community rule'}</Text>{' '}
            {HUB_HISTORY[h.action]}{' '}
            <Text style={{ fontWeight: weights.semibold }}>
              {h.target === 'person' ? h.person.name : `a ${h.target} by ${h.person.name}`}
            </Text>
          </Text>
          {h.excerpt ? (
            <Text variant="label" tone="muted" numberOfLines={2}>
              “{h.excerpt}”
            </Text>
          ) : null}
          {h.reason ? (
            <Text variant="label" tone="muted">
              Reason: {h.reason}
            </Text>
          ) : null}
          <Text variant="meta" tone="subtle">
            {h.channel?.name ?? 'Every channel'} · {new Date(h.at).toLocaleString()}
          </Text>
          {h.postId ? (
            <Text
              variant="label"
              tone="accent"
              accessibilityRole="button"
              onPress={() => openPost(h.postId!)}
            >
              Open the post
            </Text>
          ) : null}
        </HubCard>
      )}
    />
  );
}

/** Prohibited content. People who manage the hub write it; channel admins read it. */
function Rules({ home, onSaved }: { home: HubHome; onSaved: () => void }) {
  const act = useHubActions();
  const now = home.settings;
  const [rules, setRules] = useState(() =>
    now.rules.map((r) => ({ ...r, typed: r.words.join(', ') })),
  );
  const [autoHide, setAutoHide] = useState(now.autoHide);
  const [state, setState] = useState<'idle' | 'busy' | 'saved'>('idle');
  const edit = (next: typeof rules) => {
    setRules(next);
    setState('idle');
  };
  const patch = (i: number, p: Partial<(typeof rules)[number]>) =>
    edit(rules.map((r, k) => (k === i ? { ...r, ...p } : r)));
  if (!home.manager)
    return (
      <ScrollView contentContainerStyle={PAD}>
        {now.rules.map((r) => (
          <HubCard key={r.id} style={{ gap: 2 }}>
            <Text variant="heading">{r.title}</Text>
            {r.about ? <Text tone="muted">{r.about}</Text> : null}
            <Text variant="meta" tone="subtle">
              {HUB_RULE_ACTION_INFO[r.action].hint}
            </Text>
          </HubCard>
        ))}
        {now.rules.length ? null : (
          <EmptyState
            icon="shield-checkmark"
            title="No rules yet"
            body="People who manage the hub can add them here."
          />
        )}
      </ScrollView>
    );
  return (
    <ScrollView contentContainerStyle={PAD} keyboardShouldPersistTaps="handled">
      <Text tone="muted">
        People can choose a rule when they report something. A rule with words also looks for them
        in new posts and comments. SampConnect’s own safety checks always run as well.
      </Text>
      {rules.map((r, i) => (
        <HubCard key={r.id} style={{ gap: space.md }}>
          <Field
            label="Name"
            placeholder="For example: No selling"
            value={r.title}
            maxLength={80}
            onChangeText={(title) => patch(i, { title })}
          />
          <Field
            label="What it means (optional)"
            value={r.about}
            maxLength={300}
            onChangeText={(about) => patch(i, { about })}
          />
          <Choice
            label="What happens"
            value={r.action}
            options={HUB_RULE_ACTIONS.map((a) => ({
              id: a,
              label: `${HUB_RULE_ACTION_INFO[a].label}: ${HUB_RULE_ACTION_INFO[a].hint}`,
            }))}
            onChange={(action) => patch(i, { action })}
          />
          {r.action === 'tell' ? null : (
            <Field
              label="Words and phrases, with commas between them"
              placeholder="for sale, discount code"
              autoCapitalize="none"
              multiline
              value={r.typed}
              onChangeText={(typed) => patch(i, { typed })}
            />
          )}
          <View style={{ flexDirection: 'row' }}>
            <PillButton
              icon="trash-outline"
              title="Delete"
              label={`Delete rule ${i + 1}`}
              onPress={() => edit(rules.filter((_, k) => k !== i))}
            />
          </View>
        </HubCard>
      ))}
      {rules.length < HUB_RULES_MAX ? (
        <Button
          title="Add a rule"
          icon="add"
          kind="quiet"
          onPress={() =>
            edit([
              ...rules,
              { id: uuidv7(), title: '', about: '', words: [], action: 'tell', typed: '' },
            ])
          }
        />
      ) : null}
      <Choice
        label="Hide something by itself once this many people reported it"
        value={String(autoHide)}
        options={[...new Set([0, 1, 2, 3, 5, 10, 20, autoHide])]
          .sort((a, b) => a - b)
          .map((n) => ({
            id: String(n),
            label: n ? count(n, 'person', 'people') : 'Never, a moderator decides',
          }))}
        onChange={(n) => {
          setAutoHide(Number(n));
          setState('idle');
        }}
      />
      <Button
        title={state === 'saved' ? 'Saved' : 'Save'}
        busy={state === 'busy'}
        disabled={state === 'saved'}
        onPress={async () => {
          setState('busy');
          const next = rules.map(({ typed, ...r }) => ({
            ...r,
            words:
              r.action === 'tell'
                ? []
                : typed
                    .split(/[,\n]/)
                    .map((w) => w.trim())
                    .filter(Boolean),
          }));
          const ok = await tryTo(
            act.saveSettings({ ...now, rules: next, autoHide }),
            'Couldn’t save the rules',
          );
          setState(ok ? 'saved' : 'idle');
          if (ok) onSaved();
        }}
      />
    </ScrollView>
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
      <HubCard style={{ gap: space.md }}>
        <Text variant="heading">Who can do what</Text>
        <Text variant="label" tone="muted">
          People who manage the whole hub can always do all of this.
        </Text>
        {HUB_POWERS.map((p) => (
          <View key={p.id} style={{ gap: 4 }}>
            <Choice
              label={p.label}
              value={s.powers[p.id]}
              options={[
                { id: 'admins', label: 'Channel admins' },
                { id: 'managers', label: 'Only hub managers' },
              ]}
              onChange={(who) => edit({ ...s, powers: { ...s.powers, [p.id]: who } })}
            />
            <Text variant="meta" tone="subtle">
              {p.hint}
            </Text>
          </View>
        ))}
      </HubCard>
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
