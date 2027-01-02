import { Ionicons } from '@expo/vector-icons';
import {
  SOCIAL_CATEGORIES,
  SOCIAL_DELIVERY_LABELS,
  SOCIAL_FORMAT_INFO,
  SOCIAL_PLATFORMS,
  SOCIAL_PLATFORM_BY_ID,
  SOCIAL_SUPPORT_INFO,
  SOCIAL_METRICS,
  canMoveSocialPost,
  socialEngagement,
  socialReports,
  type ConnectedSocialAccount,
  type SocialDeliveryStatus,
  type SocialListTab,
  type SocialMetrics,
  type SocialPlatformDef,
  type SocialPostStatus,
  type SocialPostView,
} from '@sampledge/contracts';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Button } from '../Button';
import { ChoiceButton } from '../calendar/Fields';
import { Field } from '../ChannelBits';
import { Chips } from '../Chips';
import { PlatformMark } from '../SocialMark';
import { Text } from '../Text';
import { MovePage } from './SocialBits';
import { confirmThen } from '../../lib/confirm';
import {
  compact,
  runPublishingConnect,
  useSocialApi,
  useSocialLive,
  useSocialOverview,
  useSocialPosts,
  useSocialSpace,
} from '../../lib/socialPublishing';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

export const POST_STATUS: Record<SocialPostStatus, { label: string; tone: string }> = {
  draft: { label: 'Draft', tone: '#64748B' },
  review: { label: 'Waiting for approval', tone: '#D97706' },
  scheduled: { label: 'Scheduled', tone: '#B45309' },
  publishing: { label: 'Publishing', tone: '#068456' },
  published: { label: 'Published', tone: '#16A34A' },
  partial: { label: 'Some failed', tone: '#D97706' },
  failed: { label: 'Failed', tone: '#DC2626' },
  needs_action: { label: 'Finish in app', tone: '#D97706' },
  canceled: { label: 'Cancelled', tone: '#64748B' },
};
const DELIVERY_TONE: Record<SocialDeliveryStatus, string> = {
  draft: '#64748B',
  scheduled: '#B45309',
  queued: '#068456',
  publishing: '#068456',
  processing: '#068456',
  published: '#16A34A',
  failed: '#DC2626',
  needs_action: '#D97706',
  canceled: '#64748B',
};

/** The numbers a platform gave, in one line; nothing for the ones it didn't. */
export const metricLine = (m: SocialMetrics) =>
  SOCIAL_METRICS.flatMap(({ id, label }) => {
    const n = m[id];
    return n == null ? [] : [`${compact(n)} ${label.toLowerCase()}`];
  }).join(' · ');

export function Pill({ label, color }: { label: string; color: string }) {
  return (
    <View style={[styles.pill, { backgroundColor: alpha(color, 0.15) }]}>
      <Text variant="meta" style={{ color, fontWeight: '700' }}>
        {label}
      </Text>
    </View>
  );
}

export function Card({ children, testID }: { children: React.ReactNode; testID?: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View
      testID={testID}
      style={[styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
    >
      {children}
    </View>
  );
}

// ─── posts ──────────────────────────────────────────────────────────────────

const LIST_TABS: { key: SocialListTab; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'review', label: 'To approve' },
  { key: 'scheduled', label: 'Scheduled' },
  { key: 'published', label: 'Published' },
  { key: 'failed', label: 'Failed' },
  { key: 'drafts', label: 'Drafts' },
  { key: 'needs_action', label: 'Finish in app' },
];

export function Posts({
  waiting,
  onOpenHubPost,
  start = 'all',
}: {
  /** Company posts: how many wait for approval. Without it there is no such list. */
  waiting?: number;
  onOpenHubPost?: (postId: string) => void;
  start?: SocialListTab;
}) {
  const api = useSocialApi();
  const [tab, setTab] = useState<SocialListTab>(start);
  const [q, setQ] = useState('');
  const [words, setWords] = useState('');
  const [category, setCategory] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setWords(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const { data, error } = useSocialPosts(tab, { q: words, category });
  // Posts other people asked me to look at (personal posts only).
  const personal = !onOpenHubPost;
  const readAsked = useCallback(
    () => (personal ? api.reviews() : Promise.resolve({ items: [] })),
    [api, personal],
  );
  const asked = useSocialLive(readAsked, ['posts']).data?.items ?? [];
  const ask = tab === 'all' || tab === 'review' ? asked : [];
  const finding = !!words || !!category;
  const tabs = LIST_TABS.filter((t) => t.key !== 'review' || waiting !== undefined).map((t) =>
    t.key === 'review' && waiting ? { ...t, label: `${t.label} (${waiting})` } : t,
  );
  return (
    <View style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
        <View style={{ flex: 1 }}>
          <Field label="Search posts" value={q} onChangeText={setQ} />
        </View>
        <ChoiceButton
          title="Category"
          value={category}
          active={!!category}
          options={[
            { id: '', label: 'Every category' },
            ...[
              ...new Set([
                ...SOCIAL_CATEGORIES,
                ...(data?.items.flatMap((p) => (p.category ? [p.category] : [])) ?? []),
              ]),
            ].map((x) => ({ id: x, label: x })),
          ]}
          onPick={setCategory}
        />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <Chips options={tabs} selected={[tab]} onToggle={setTab} label="Show" />
      </ScrollView>
      {error && !data ? <Text tone="danger">{error}</Text> : null}
      {ask.length ? (
        <>
          <Text variant="bodyStrong">People ask you to read</Text>
          {ask.map((p) => (
            <PostCard key={p.id} post={p} />
          ))}
        </>
      ) : null}
      {data && !data.items.length ? (
        <Text tone="muted">
          {finding
            ? 'Nothing found. Try other words.'
            : tab === 'review'
              ? ask.length
                ? 'None of your own posts waits for approval.'
                : 'Nothing waits for approval.'
              : ask.length
                ? 'You have no posts of your own yet.'
                : 'Nothing here yet. Tap “Create a post” to publish.'}
        </Text>
      ) : null}
      {data?.items.map((p) => (
        <PostCard key={p.id} post={p} onOpenHubPost={onOpenHubPost} />
      ))}
    </View>
  );
}

export function when(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function PostCard({
  post,
  onOpenHubPost,
  onLeave,
}: {
  post: SocialPostView;
  onOpenHubPost?: (postId: string) => void;
  /** Called before another screen opens, when the card is in a sheet. */
  onLeave?: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const api = useSocialApi();
  const { compose } = useSocialSpace();
  const st = POST_STATUS[post.status];
  const co = post.company;
  // A company post is changed by its author and the managers; my own always by me.
  const mine = co?.can.edit ?? !post.approval?.mine;
  const [moving, setMoving] = useState(false);
  const write = (params: { id: string; copy?: string; words?: string }) => {
    onLeave?.();
    router.push({ pathname: compose, params });
  };
  const m0 = post.media[0];
  const t = post.totals;
  const stats = metricLine(t);
  const failed = mine
    ? post.deliveries.filter((d) => d.status === 'failed' && d.error?.retryable).length
    : 0;
  const act = (p: Promise<unknown>) =>
    p.catch((e: Error) => Alert.alert('Couldn’t do that', e.message));
  return (
    <Card testID="social-post">
      <View style={{ flexDirection: 'row', gap: space.md }}>
        {m0?.url && m0.mimeType.startsWith('image/') ? (
          <Image source={{ uri: m0.url }} style={styles.thumb} />
        ) : (
          <View
            style={[styles.thumb, styles.thumbEmpty, { backgroundColor: alpha('#C026D3', 0.12) }]}
          >
            <Ionicons
              name={m0 ? 'videocam-outline' : 'document-text-outline'}
              size={26}
              color="#C026D3"
            />
          </View>
        )}
        <View style={{ flex: 1, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <Pill label={st.label} color={st.tone} />
            <Text variant="meta" tone="muted">
              {SOCIAL_FORMAT_INFO[post.format].label}
              {['scheduled', 'draft'].includes(post.status) && post.scheduledAt
                ? ` · ${when(post.scheduledAt)}`
                : ''}
            </Text>
          </View>
          {post.title ? <Text variant="bodyStrong">{post.title}</Text> : null}
          <Text numberOfLines={3}>{post.caption || 'No caption'}</Text>
          {stats || post.category ? (
            <Text variant="meta" tone="muted">
              {[post.category, stats].filter(Boolean).join(' · ')}
            </Text>
          ) : null}
          {post.approval?.mine ? (
            <Text variant="meta" tone="muted">
              By {post.approval.author.name}
            </Text>
          ) : null}
          {co ? (
            <Text variant="meta" tone="muted">
              By {co.author.name}
              {co.hubPostId && onOpenHubPost ? (
                <Text
                  variant="meta"
                  tone="accent"
                  accessibilityRole="link"
                  onPress={() => onOpenHubPost(co.hubPostId!)}
                >
                  {'  '}See it in the channel
                </Text>
              ) : null}
            </Text>
          ) : null}
        </View>
      </View>
      {co?.review || post.approval?.state ? (
        <Review post={post} onUse={mine ? (words) => write({ id: post.id, words }) : undefined} />
      ) : null}
      <View style={{ gap: 8, marginTop: space.sm }}>
        {post.deliveries.map((d) => (
          <View key={d.id} style={[styles.delivery, { borderTopColor: c.border }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <PlatformMark id={d.platform} size={24} />
              <Text variant="label" style={{ flex: 1 }} numberOfLines={1}>
                {d.accountName}
              </Text>
              {post.status === 'review' ? null : (
                <Pill label={SOCIAL_DELIVERY_LABELS[d.status]} color={DELIVERY_TONE[d.status]} />
              )}
              {d.remoteUrl ? (
                <Pressable onPress={() => void Linking.openURL(d.remoteUrl!)} hitSlop={8}>
                  <Ionicons name="open-outline" size={18} color={c.accent} />
                </Pressable>
              ) : null}
            </View>
            {d.error ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text variant="meta" tone="danger" style={{ flex: 1 }}>
                  {d.error.message}
                </Text>
                {d.error.retryable && mine ? (
                  <Pressable onPress={() => void act(api.retry(post.id, d.id))}>
                    <Text tone="accent" variant="label">
                      Retry
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            {d.status === 'needs_action' && d.manualSteps && mine ? (
              <View style={[styles.steps, { backgroundColor: c.surfaceSunken }]}>
                {d.manualSteps.map((s, i) => (
                  <Text key={i} variant="meta">
                    {i + 1}. {s}
                  </Text>
                ))}
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                  <Button
                    kind="quiet"
                    icon="copy-outline"
                    title="Copy caption"
                    onPress={() => void Clipboard.setStringAsync(d.caption)}
                  />
                  {post.media[0]?.url ? (
                    <Button
                      kind="quiet"
                      icon="download-outline"
                      title="Media"
                      onPress={() => void Linking.openURL(post.media[0]!.url!)}
                    />
                  ) : null}
                  <Button
                    icon="checkmark-circle-outline"
                    title="Mark as posted"
                    onPress={() => void act(api.posted(post.id, d.id))}
                  />
                </View>
              </View>
            ) : null}
          </View>
        ))}
      </View>
      <View style={styles.actions}>
        {mine && ['draft', 'review', 'scheduled'].includes(post.status) ? (
          <Button
            kind="quiet"
            icon="create-outline"
            title="Edit"
            onPress={() => write({ id: post.id })}
          />
        ) : null}
        {mine && canMoveSocialPost(post.status) ? (
          <Button
            kind="quiet"
            icon="calendar-outline"
            title={post.scheduledAt ? 'Move' : 'Plan a day'}
            onPress={() => setMoving(true)}
          />
        ) : null}
        {mine && post.status !== 'draft' ? (
          <Button
            kind="quiet"
            icon="copy-outline"
            title="Duplicate"
            onPress={() => write({ id: post.id, copy: '1' })}
          />
        ) : null}
        {mine && (post.status === 'scheduled' || post.status === 'review') ? (
          <Button
            kind="quiet"
            icon="close-circle-outline"
            title="Cancel"
            onPress={() => void act(api.cancel(post.id))}
          />
        ) : null}
        {failed ? (
          <Button
            icon="refresh"
            title={`Retry ${failed}`}
            onPress={() => void act(api.retry(post.id))}
          />
        ) : null}
        {post.deliveries.some((d) => d.status === 'published') ? (
          <Button
            kind="quiet"
            icon="stats-chart-outline"
            title="Stats"
            onPress={() => void act(api.metrics(post.id))}
          />
        ) : null}
        {mine ? (
          <Button
            kind="danger"
            icon="trash-outline"
            title="Delete"
            onPress={() =>
              confirmThen(
                'Delete this post here?',
                'It is removed from SampConnect. Posts already on a platform stay there.',
                'Delete',
                () => void act(api.remove(post.id)),
              )
            }
          />
        ) : null}
      </View>
      {moving ? <MovePage post={post} onClose={() => setMoving(false)} /> : null}
    </Card>
  );
}

/** Where a post stands with the people who read it first, and their answer. */
function Review({
  post,
  onUse,
}: {
  post: SocialPostView;
  /** Opens the post with the suggested words. */
  onUse?: (words: string) => void;
}) {
  const c = useTheme().theme.colors;
  const api = useSocialApi();
  const [note, setNote] = useState<string | null>(null);
  const [read, setRead] = useState(false);
  const [busy, setBusy] = useState(false);
  const [words, setWords] = useState(post.caption);
  const r = post.company?.review ?? post.approval;
  if (!r?.state) return null;
  const can = { review: post.company?.can.review ?? !!post.approval?.mine };
  const who = post.approval?.reviewers.map((p) => p.name).join(', ');
  const suggestion = note !== null && words.trim() !== post.caption.trim() ? words.trim() : '';
  if (r.state !== 'waiting')
    return r.state === 'changes' || post.status !== 'published' ? (
      <View style={{ marginTop: space.sm, gap: space.sm }}>
        <Text variant="meta" tone="muted">
          {r.state === 'approved' ? 'Approved' : 'Changes asked'} by {r.byName ?? 'a manager'}
          {r.note ? `: “${r.note}”` : ''}
        </Text>
        {r.suggestion && r.state === 'changes' ? (
          <View style={[styles.steps, { backgroundColor: c.surfaceSunken, gap: 6 }]}>
            <Text variant="label">Suggested words</Text>
            <Text>{r.suggestion}</Text>
            {onUse ? (
              <Button
                kind="quiet"
                icon="create-outline"
                title="Use these words"
                onPress={() => onUse(r.suggestion)}
              />
            ) : null}
          </View>
        ) : null}
      </View>
    ) : null;
  const decide = async (decision: 'approve' | 'changes') => {
    setBusy(true);
    try {
      await api.review(post.id, { decision, note: note ?? '', suggestion, seen: post.updatedAt });
    } catch (e) {
      Alert.alert('Couldn’t do that', (e as Error).message);
    }
    setBusy(false);
  };
  return (
    <View
      style={[
        styles.steps,
        { backgroundColor: alpha(c.warning, 0.12), marginTop: space.sm, gap: 8 },
      ]}
    >
      <Text variant="label">
        {can.review
          ? 'Read it, then approve it or ask for changes.'
          : who
            ? `Waits for ${who}. It goes out once one of them approves it.`
            : 'A manager reads this before it goes out.'}
      </Text>
      {post.scheduledAt ? (
        <Text variant="meta" tone="muted">
          Planned for {when(post.scheduledAt)}
        </Text>
      ) : null}
      {can.review ? (
        <>
          <Pressable onPress={() => setRead(!read)} accessibilityRole="button" hitSlop={6}>
            <Text variant="label" tone="accent">
              {read ? 'Hide the full text' : 'Read it as each account gets it'}
            </Text>
          </Pressable>
          {read
            ? post.deliveries.map((d) => (
                <View key={d.id} style={{ flexDirection: 'row', gap: 8 }}>
                  <PlatformMark id={d.platform} size={20} />
                  <Text style={{ flex: 1 }}>{d.caption || 'No words'}</Text>
                </View>
              ))
            : null}
          {note !== null ? (
            <>
              <Field
                label="What should change?"
                value={note}
                onChangeText={setNote}
                maxLength={500}
                multiline
                autoCorrect
                autoFocus
              />
              <Field
                label="Or change the words yourself, as a suggestion"
                value={words}
                onChangeText={setWords}
                maxLength={10_000}
                multiline
                autoCorrect
              />
            </>
          ) : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {note === null ? (
              <>
                <Button
                  icon="checkmark-circle-outline"
                  title="Approve"
                  busy={busy}
                  onPress={() => void decide('approve')}
                />
                <Button kind="quiet" title="Ask for changes" onPress={() => setNote('')} />
              </>
            ) : (
              <>
                <Button
                  title="Send back"
                  busy={busy}
                  disabled={!note.trim() && !suggestion}
                  onPress={() => void decide('changes')}
                />
                <Button kind="quiet" title="Cancel" onPress={() => setNote(null)} />
              </>
            )}
          </View>
        </>
      ) : null}
    </View>
  );
}

// ─── accounts ───────────────────────────────────────────────────────────────

export function Accounts({
  accounts,
  overview,
  reload,
}: {
  accounts: ConnectedSocialAccount[];
  overview: NonNullable<ReturnType<typeof useSocialOverview>['data']>;
  reload: () => Promise<void>;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const api = useSocialApi();
  const [busy, setBusy] = useState<string | null>(null);
  const [direct, setDirect] = useState<SocialPlatformDef | null>(null);
  const status = new Map(overview.platforms.map((p) => [p.platform, p]));
  // Only the people who run the hub connect the company's accounts; what is connected comes first.
  const manage = overview.company?.manager ?? true;
  const on = (p: SocialPlatformDef) => accounts.some((a) => a.platform === p.id);
  const platforms = overview.company
    ? [...SOCIAL_PLATFORMS].sort((a, b) => Number(on(b)) - Number(on(a)))
    : SOCIAL_PLATFORMS;

  const connect = async (p: SocialPlatformDef, server?: string) => {
    if (p.auth !== 'oauth' && !(p.auth === 'instance_oauth' && server)) return setDirect(p);
    setBusy(p.id);
    try {
      const { authorizeUrl } = await api.connect({ platform: p.id, server });
      const r = await runPublishingConnect(authorizeUrl);
      if (r && 'error' in r) Alert.alert(`${p.name} wasn’t connected`, r.error);
      else if (r) Alert.alert('Connected', `${r.count} ${p.name} account(s) added.`);
      await reload();
    } catch (e) {
      Alert.alert(`${p.name} wasn’t connected`, (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={{ gap: space.md }}>
      <View
        style={[
          styles.safety,
          { borderColor: alpha(c.success, 0.4), backgroundColor: alpha(c.success, 0.1) },
        ]}
      >
        <Ionicons name="shield-checkmark-outline" size={20} color={c.success} />
        <Text variant="meta" style={{ flex: 1 }}>
          <Text variant="meta" style={{ fontWeight: '800' }}>
            SampConnect never asks for your social media passwords.{' '}
          </Text>
          You sign in on each platform’s own page and approve what SampConnect may do. The token it
          gives back is stored encrypted, and you can disconnect any time.
        </Text>
      </View>
      {!overview.publicMediaOk ? (
        <Text variant="meta" tone="muted">
          Instagram, Threads and TikTok photo posts download media from your SampConnect server,
          which needs a public https address. Other platforms work without it.
        </Text>
      ) : null}
      {platforms.map((p) => {
        const mine = accounts.filter((a) => a.platform === p.id);
        const s = status.get(p.id);
        const sup = SOCIAL_SUPPORT_INFO[p.support];
        const supColor =
          sup.tone === 'success'
            ? '#16A34A'
            : sup.tone === 'info'
              ? '#068456'
              : sup.tone === 'warning'
                ? '#D97706'
                : '#64748B';
        return (
          <Card key={p.id} testID={`platform-${p.id}`}>
            <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
              <PlatformMark id={p.id} size={40} />
              <View style={{ flex: 1, gap: 2 }}>
                <View
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}
                >
                  <Text variant="bodyStrong">{p.name}</Text>
                  <Pill label={sup.short} color={supColor} />
                </View>
                <Text variant="meta" tone="muted">
                  {p.accountKinds}
                </Text>
              </View>
            </View>
            <Text variant="meta" tone="muted" style={{ marginTop: 6 }}>
              {p.notes[0]}
            </Text>
            {mine.map((a) => (
              <View key={a.id} style={[styles.account, { backgroundColor: c.surfaceSunken }]}>
                <View style={styles.accountRow}>
                  <View style={{ flex: 1 }}>
                    <Text variant="label">{a.name}</Text>
                    <Text variant="meta" tone="muted" numberOfLines={1}>
                      {[a.handle, a.brand].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                  {a.status === 'connected' ? (
                    <Ionicons name="checkmark-circle-outline" size={20} color={c.success} />
                  ) : manage ? (
                    <Button
                      kind="quiet"
                      title="Reconnect"
                      onPress={() => void connect(p, a.server ?? undefined)}
                    />
                  ) : (
                    <Pill label="Needs reconnecting" color="#D97706" />
                  )}
                  {manage ? (
                    <Pressable
                      accessibilityLabel={`Disconnect ${a.name}`}
                      hitSlop={8}
                      onPress={() =>
                        confirmThen(
                          `Disconnect ${a.name}?`,
                          a.company
                            ? 'SampConnect deletes its access. Posts scheduled for this account will not go out there.'
                            : 'SampConnect stops publishing there and asks the platform to cancel its access.',
                          'Disconnect',
                          () => void api.disconnect(a.id).then(reload),
                        )
                      }
                    >
                      <Ionicons name="unlink-outline" size={20} color={c.textMuted} />
                    </Pressable>
                  ) : null}
                </View>
                {a.company ? <CompanyAccount account={a} onSynced={reload} /> : null}
              </View>
            ))}
            {!manage ? null : s && !s.ready ? (
              <Text variant="meta" tone="muted" style={{ marginTop: 6 }}>
                {s.reason}
              </Text>
            ) : (
              <Button
                style={{ marginTop: space.sm }}
                title={mine.length ? `Add another ${p.name} account` : `Connect ${p.name}`}
                busy={busy === p.id}
                disabled={!!s && !s.allowed}
                onPress={() => void connect(p)}
              />
            )}
          </Card>
        );
      })}
      <DirectConnect
        platform={direct}
        onClose={() => setDirect(null)}
        onOauth={(p, server) => {
          setDirect(null);
          void connect(p, server);
        }}
        onDone={() => void reload()}
      />
    </View>
  );
}

/** What the company sees about an account: its owner, followers, engagement and latest post. */
function CompanyAccount({
  account: a,
  onSynced,
}: {
  account: ConnectedSocialAccount;
  onSynced: () => Promise<void>;
}) {
  const api = useSocialApi();
  const [busy, setBusy] = useState(false);
  const { owner, followers, syncedAt, activity } = a.company!;
  const t = activity.totals;
  const engagement = [
    t.views != null ? `${compact(t.views)} views` : null,
    t.likes != null ? `${compact(t.likes)} likes` : null,
    t.comments != null ? `${compact(t.comments)} comments` : null,
    t.shares != null ? `${compact(t.shares)} shares` : null,
  ].filter(Boolean);
  const facts: [string, string][] = [
    ['Followers', followers === null ? 'Unavailable' : followers.toLocaleString()],
    ['Posts, 30 days', String(activity.posts)],
    ['Engagement, 30 days', engagement.join(' · ') || 'Unavailable'],
    ['Connected by', owner ?? 'Unknown'],
    ['Last sync', syncedAt ? when(syncedAt) : 'Not yet'],
  ];
  return (
    <View style={{ gap: 4 }}>
      {facts.map(([k, v]) => (
        <View key={k} style={{ flexDirection: 'row', gap: 8 }}>
          <Text variant="meta" tone="muted">
            {k}
          </Text>
          <Text variant="meta" style={{ flex: 1, textAlign: 'right', fontWeight: '700' }}>
            {v}
          </Text>
        </View>
      ))}
      {activity.latest ? (
        <Text
          variant="meta"
          tone={activity.latest.url ? 'accent' : 'muted'}
          numberOfLines={1}
          onPress={
            activity.latest.url ? () => void Linking.openURL(activity.latest!.url!) : undefined
          }
        >
          Latest: {activity.latest.text || 'Open the post'}
        </Text>
      ) : null}
      {a.status === 'connected' ? (
        <Button
          kind="quiet"
          icon="refresh"
          title="Sync now"
          busy={busy}
          onPress={async () => {
            setBusy(true);
            try {
              await api.sync(a.id);
              await onSynced();
            } catch (e) {
              Alert.alert('Couldn’t sync', (e as Error).message);
            }
            setBusy(false);
          }}
        />
      ) : a.statusReason ? (
        <Text variant="meta" tone="danger">
          {a.statusReason}
        </Text>
      ) : null}
    </View>
  );
}

/** Telegram bot, Bluesky app password, Mastodon server, webhook, WhatsApp/Snapchat finish-in-app. */
function DirectConnect({
  platform: p,
  onClose,
  onOauth,
  onDone,
}: {
  platform: SocialPlatformDef | null;
  onClose: () => void;
  onOauth: (p: SocialPlatformDef, server: string) => void;
  onDone: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const api = useSocialApi();
  const [target, setTarget] = useState('');
  const [secret, setSecret] = useState('');
  const [brand, setBrand] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setTarget('');
    setSecret('');
    setBrand('');
  }, [p]);
  if (!p) return null;
  const copy: Record<string, { target?: string; secret?: string; intro: string }> = {
    telegram: {
      intro:
        'Create a bot with @BotFather, add it to your channel as an admin, then paste its token here.',
      target: '@channel or chat id',
      secret: 'Bot token',
    },
    bluesky: {
      intro:
        'Make an app password in Bluesky → Settings → App passwords. It is not your Bluesky password.',
      target: 'Handle, e.g. you.bsky.social',
      secret: 'App password (xxxx-xxxx-xxxx-xxxx)',
    },
    mastodon: {
      intro: 'Type your Mastodon server; you then sign in on its own page.',
      target: 'Server, e.g. mastodon.social',
    },
    webhook: {
      intro: 'SampConnect sends each post to this address, signed with a secret.',
      target: 'https://…',
    },
    whatsapp_channel: {
      intro:
        'WhatsApp has no publishing API for Channels. SampConnect prepares each post and you finish it in WhatsApp.',
      target: 'Channel name',
    },
    snapchat: {
      intro:
        'Snapchat only lets approved partners publish. SampConnect prepares each post and you finish it in Snapchat.',
      target: 'Public profile name',
    },
  };
  const f = copy[p.id] ?? { intro: '', target: 'Name' };
  const submit = async () => {
    if (p.auth === 'instance_oauth') return onOauth(p, target.trim());
    setBusy(true);
    try {
      const r = await api.connectDirect({
        platform: p.id,
        target: target.trim() || undefined,
        secret: secret.trim() || undefined,
        brand: brand.trim() || undefined,
      });
      onClose();
      onDone();
      if (r.signingSecret)
        Alert.alert('Signing secret (shown once)', r.signingSecret, [
          { text: 'Copy', onPress: () => void Clipboard.setStringAsync(r.signingSecret!) },
          { text: 'Done' },
        ]);
    } catch (e) {
      Alert.alert(`${p.name} wasn’t connected`, (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const input = [
    styles.input,
    { borderColor: c.border, color: c.text, backgroundColor: c.surface },
  ];
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={[styles.sheet, { backgroundColor: c.surfaceRaised }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <PlatformMark id={p.id} />
          <Text variant="title">Connect {p.name}</Text>
        </View>
        <Text tone="muted">{f.intro}</Text>
        {f.target ? (
          <TextInput
            placeholder={f.target}
            placeholderTextColor={c.textSubtle}
            value={target}
            onChangeText={setTarget}
            autoCapitalize="none"
            style={input}
          />
        ) : null}
        {f.secret ? (
          <TextInput
            placeholder={f.secret}
            placeholderTextColor={c.textSubtle}
            value={secret}
            onChangeText={setSecret}
            autoCapitalize="none"
            secureTextEntry
            style={input}
          />
        ) : null}
        {p.auth !== 'instance_oauth' ? (
          <TextInput
            placeholder="Brand or client (optional)"
            placeholderTextColor={c.textSubtle}
            value={brand}
            onChangeText={setBrand}
            style={input}
          />
        ) : null}
        <Button
          title={p.auth === 'instance_oauth' ? 'Continue to sign in' : 'Connect'}
          busy={busy}
          onPress={() => void submit()}
        />
      </View>
    </Modal>
  );
}

// ─── analytics ──────────────────────────────────────────────────────────────

const TRENDS = [
  { key: 'posts', label: 'Posts' },
  { key: 'views', label: 'Views' },
  { key: 'engagement', label: 'Engagement' },
] as const;

/** Only what the platforms themselves report; a number nobody gives says "Unavailable". */
export function Analytics() {
  const api = useSocialApi();
  const { theme } = useTheme();
  const c = theme.colors;
  const [days, setDays] = useState<'7' | '30' | '90'>('30');
  const [trend, setTrend] = useState<(typeof TRENDS)[number]['key']>('posts');
  const load = useCallback(() => api.analytics(Number(days)), [api, days]);
  const { data: a, error } = useSocialLive(load, []);
  const on = a?.byPlatform.map((p) => p.platform) ?? [];
  const tiles: [string, number | null, string][] = a
    ? [
        ['Posts published', a.trend.reduce((n, d) => n + d.posts, 0), ''],
        ['Engagement', socialEngagement(a.totals), 'No platform reported any yet'],
        ...SOCIAL_METRICS.map((m): [string, number | null, string] => [
          m.label,
          a.totals[m.id] ?? null,
          on.some((p) => socialReports(p, m.id))
            ? 'Not reported yet'
            : on.length
              ? 'Your platforms don’t share this'
              : 'Nothing published in this time',
        ]),
      ]
    : [];
  const known = a?.trend.some((d) => d[trend] !== null) ?? false;
  const max = Math.max(1, ...(a?.trend.map((d) => d[trend] ?? 0) ?? []));
  const short = (d: string) =>
    new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    });
  return (
    <View style={{ gap: space.md }} testID="social-analytics">
      <Chips
        options={[
          { key: '7', label: 'Last 7 days' },
          { key: '30', label: 'Last 30 days' },
          { key: '90', label: 'Last 90 days' },
        ]}
        selected={[days]}
        onToggle={setDays}
        label="Period"
      />
      {error && !a ? <Text tone="danger">{error}</Text> : null}
      {a ? (
        <>
          <View style={styles.statGrid}>
            {tiles.map(([l, v, why]) => (
              <View
                key={l}
                style={[
                  styles.statTile,
                  { backgroundColor: c.surfaceRaised, borderColor: c.border },
                ]}
              >
                <Text variant="meta" tone="muted">
                  {l}
                </Text>
                {v !== null ? (
                  <Text variant="title">{compact(v)}</Text>
                ) : (
                  <>
                    <Text variant="label" tone="muted">
                      Unavailable
                    </Text>
                    <Text variant="meta" tone="subtle">
                      {why}
                    </Text>
                  </>
                )}
              </View>
            ))}
          </View>
          <Card>
            <Text variant="bodyStrong" style={{ marginBottom: 8 }}>
              Day by day
            </Text>
            <Chips label="Show" options={[...TRENDS]} selected={[trend]} onToggle={setTrend} />
            {known ? (
              <>
                <View
                  style={styles.bars}
                  accessible
                  accessibilityLabel={a.trend
                    .filter((d) => d[trend])
                    .map((d) => `${short(d.day)}: ${d[trend]}`)
                    .join(', ')}
                >
                  {a.trend.map((d) => (
                    <View
                      key={d.day}
                      style={{
                        flex: 1,
                        height: Math.max(2, ((d[trend] ?? 0) / max) * 110),
                        backgroundColor: d[trend] ? c.accent : c.border,
                        borderTopLeftRadius: 3,
                        borderTopRightRadius: 3,
                      }}
                    />
                  ))}
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text variant="meta" tone="subtle">
                    {short(a.trend[0]!.day)}
                  </Text>
                  <Text variant="meta" tone="subtle">
                    Most in a day: {compact(max)}
                  </Text>
                  <Text variant="meta" tone="subtle">
                    {short(a.trend.at(-1)!.day)}
                  </Text>
                </View>
              </>
            ) : (
              <Text tone="muted" style={{ paddingVertical: space.lg }}>
                Unavailable: no platform reported this for the chosen time.
              </Text>
            )}
          </Card>
          <Card>
            <Text variant="bodyStrong">Follower growth</Text>
            {a.followers.map((f) => {
              const to = f.points.at(-1)!.followers;
              const diff = to - f.points[0]!.followers;
              return (
                <View key={f.accountId} style={styles.line}>
                  <PlatformMark id={f.platform} size={24} />
                  <View style={{ flex: 1 }}>
                    <Text variant="label" numberOfLines={1}>
                      {f.name}
                    </Text>
                    <Text variant="meta" tone="muted">
                      {to.toLocaleString()} followers
                      {f.points.length > 1
                        ? ` · ${diff > 0 ? '+' : ''}${diff.toLocaleString()} since ${short(f.points[0]!.day)}`
                        : ' · growth shows after a few days'}
                    </Text>
                  </View>
                </View>
              );
            })}
            {a.followers.length ? null : (
              <Text variant="label" tone="muted" style={{ paddingTop: space.sm }}>
                Unavailable: none of your platforms has reported a follower number yet.
              </Text>
            )}
          </Card>
          {a.byAccount.length ? (
            <Card>
              <Text variant="bodyStrong">By account</Text>
              {a.byAccount.map((r) => {
                const missing = SOCIAL_METRICS.filter((m) => !socialReports(r.platform, m.id));
                return (
                  <View key={r.accountId} style={styles.line}>
                    <PlatformMark id={r.platform} size={24} />
                    <View style={{ flex: 1 }}>
                      <Text variant="label" numberOfLines={1}>
                        {r.name} · {r.posts} {r.posts === 1 ? 'post' : 'posts'}
                      </Text>
                      <Text variant="meta" tone="muted">
                        {metricLine(r) || 'No numbers yet'}
                      </Text>
                      {missing.length ? (
                        <Text variant="meta" tone="subtle">
                          Unavailable: {missing.map((m) => m.label.toLowerCase()).join(', ')}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </Card>
          ) : null}
          <Card>
            <Text variant="bodyStrong">Best posts</Text>
            {a.top.map((t, i) => (
              <Pressable
                key={i}
                disabled={!t.remoteUrl}
                onPress={() => void Linking.openURL(t.remoteUrl!)}
                accessibilityRole={t.remoteUrl ? 'link' : undefined}
                style={styles.line}
              >
                <PlatformMark id={t.platform} size={24} />
                <View style={{ flex: 1 }}>
                  <Text variant="label" numberOfLines={1}>
                    {t.caption || 'Post without words'}
                  </Text>
                  <Text variant="meta" tone="muted">
                    {metricLine(t.metrics)}
                  </Text>
                </View>
                {t.remoteUrl ? (
                  <Ionicons name="open-outline" size={16} color={c.textMuted} />
                ) : null}
              </Pressable>
            ))}
            {a.top.length ? null : (
              <Text variant="label" tone="muted" style={{ paddingTop: space.sm }}>
                No numbers yet.
              </Text>
            )}
          </Card>
          <Text variant="meta" tone="subtle">
            Every number comes from the platforms themselves. SampConnect never estimates.
            “Unavailable” means that the platform doesn’t give this number to apps.
          </Text>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, padding: space.md },
  pill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  thumb: { width: 72, height: 72, borderRadius: radius.lg },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  delivery: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8, gap: 6 },
  steps: { borderRadius: radius.lg, padding: space.sm, gap: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: space.sm },
  safety: {
    flexDirection: 'row',
    gap: 10,
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: space.md,
    alignItems: 'flex-start',
  },
  account: { borderRadius: radius.lg, padding: 10, marginTop: 8, gap: 8 },
  accountRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    padding: space.lg,
    gap: space.md,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingBottom: 40,
  },
  input: { borderWidth: 1, borderRadius: radius.lg, paddingHorizontal: 12, paddingVertical: 10 },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statTile: {
    flexGrow: 1,
    flexBasis: '46%',
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 10,
  },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 1, height: 116, marginTop: space.md },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingTop: space.md },
});
