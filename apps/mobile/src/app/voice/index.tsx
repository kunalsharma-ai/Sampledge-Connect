import { Ionicons } from '@expo/vector-icons';
import {
  FEATURE_HELP_CATEGORIES,
  FEATURE_HELP_CATEGORY_LABELS,
  HELP_FAQS,
  VOICE_KIND_INFO,
  searchFaqs,
  type VoiceHome,
  type VoiceKind,
  type VoiceSummary,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Button } from '../../components/Button';
import { Chips } from '../../components/Chips';
import { Glass } from '../../components/Glass';
import { FaqRow } from '../../components/HelpBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { IdeaSphere, SearchBox, useSearch } from '../../components/voice/IdeaSphere';
import { KindIcon, SubmissionRow, VoiceCard } from '../../components/voice/VoiceBits';
import { VoiceDesk } from '../../components/voice/VoiceDesk';
import { useVoice, useVoiceActions, useVoiceList, useVoicePending } from '../../state/useVoice';
import { alpha, weights, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { withSection } from '../../ui/section';

const TABS = ['home', 'mine', 'ideas', 'kudos', 'answers', 'desk'] as const;
type Tab = (typeof TABS)[number];

/** Your Voice (docs/your-voice.md): the same places and the same submissions as on the web. */
function YourVoice() {
  const { theme } = useTheme();
  const c = theme.colors;
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(TABS.find((x) => x === params.tab) ?? 'home');
  const home = useVoice<VoiceHome>('/v1/voice/me').data;
  const tabs: { key: Tab; label: string; count?: number }[] = [
    { key: 'home', label: 'Start' },
    { key: 'mine', label: 'My Voice', count: home?.counts.unread },
    ...(home?.ideas !== false
      ? [
          { key: 'ideas' as const, label: 'IdeaSphere' },
          { key: 'kudos' as const, label: 'Kudos Corner' },
        ]
      : []),
    { key: 'answers', label: 'Quick Answers' },
    ...(home?.desk ? [{ key: 'desk' as const, label: 'Team desk', count: home.deskOpen }] : []),
  ];
  return (
    <Screen edges={[]}>
      <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabs}
        >
          {tabs.map((t) => {
            const on = tab === t.key;
            return (
              <Pressable
                key={t.key}
                onPress={() => setTab(t.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                aria-selected={on}
                style={[
                  styles.tab,
                  {
                    backgroundColor: on ? c.accent : 'transparent',
                    borderColor: on ? c.accent : c.border,
                  },
                ]}
              >
                <Text variant="label" tone={on ? 'onAccent' : 'muted'}>
                  {t.label}
                </Text>
                {t.count ? (
                  <View style={[styles.count, { backgroundColor: on ? c.onAccent : c.accent }]}>
                    <Text
                      variant="meta"
                      style={{ color: on ? c.accent : c.onAccent, fontWeight: weights.bold }}
                    >
                      {t.count}
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      <ScrollView
        key={tab}
        contentContainerStyle={{ paddingBottom: 60 }}
        keyboardShouldPersistTaps="handled"
      >
        {tab === 'home' ? <Hero onMine={() => setTab('mine')} /> : null}
        <View style={{ padding: space.lg, gap: space.lg }}>
          {tab === 'home' ? (
            <Start home={home} onTab={setTab} />
          ) : tab === 'mine' ? (
            <MyVoice home={home} />
          ) : tab === 'ideas' ? (
            <IdeaSphere key="ideas" type="idea" />
          ) : tab === 'kudos' ? (
            <IdeaSphere key="kudos" type="kudos" />
          ) : tab === 'answers' ? (
            <QuickAnswers />
          ) : (
            <VoiceDesk manage={!!home?.manage} />
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}
export default withSection('voice', YourVoice);

const write = (kind: VoiceKind) => router.push({ pathname: '/voice/new', params: { kind } });

function Hero({ onMine }: { onMine: () => void }) {
  return (
    <LinearGradient
      colors={['#7A1F3D', '#A52C4C', '#B4442F']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.hero}
    >
      <View style={styles.glow} pointerEvents="none" />
      <Text variant="title" style={{ color: '#FFFFFF' }} accessibilityRole="header">
        Your Ideas Matter. Your Feedback Shapes SampConnect.
      </Text>
      <Text style={{ color: 'rgba(255,255,255,0.92)' }}>
        Tell us what works, ask anything, report a problem or suggest something new. You get a
        reference and can follow every step.
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Pressable
          onPress={() => write('feedback')}
          accessibilityRole="button"
          style={[styles.heroBtn, { backgroundColor: '#FFFFFF' }]}
        >
          <Text variant="label" style={{ color: '#8C2343' }}>
            Share your feedback
          </Text>
        </Pressable>
        <Pressable
          onPress={onMine}
          accessibilityRole="button"
          style={[styles.heroBtn, { borderWidth: 1, borderColor: 'rgba(255,255,255,0.6)' }]}
        >
          <Text variant="label" style={{ color: '#FFFFFF' }}>
            My submissions
          </Text>
        </Pressable>
      </View>
    </LinearGradient>
  );
}

function Start({ home, onTab }: { home: VoiceHome | null; onTab: (t: Tab) => void }) {
  const { theme, motion } = useTheme();
  const c = theme.colors;
  const counts = home?.counts;
  const cards: {
    kind: VoiceKind;
    icon?: keyof typeof Ionicons.glyphMap;
    title: string;
    name: string;
    run: () => void;
  }[] = [
    {
      kind: 'feedback',
      title: 'Share Your Feedback',
      name: 'Your Voice',
      run: () => write('feedback'),
    },
    { kind: 'question', title: 'Ask Us Anything', name: 'Ask Samp', run: () => write('question') },
    {
      kind: 'idea',
      title: 'Suggest a Feature',
      name: 'Innovation Corner',
      run: () => write('idea'),
    },
    {
      kind: 'issue',
      title: 'Report a Problem',
      name: 'Report an Issue',
      run: () => write('issue'),
    },
    {
      kind: 'idea',
      icon: 'sparkles',
      title: 'Share an Idea',
      name: 'Innovation Corner',
      run: () => write('idea'),
    },
    {
      kind: 'kudos',
      title: 'Compliments & Appreciation',
      name: 'Kudos Corner',
      run: () => write('kudos'),
    },
    {
      kind: 'feedback',
      icon: 'file-tray-full',
      title: 'My Submissions',
      name: counts ? `${counts.open} open, ${counts.resolved} resolved` : 'My Voice Dashboard',
      run: () => onTab('mine'),
    },
    ...(home?.ideas !== false
      ? [
          {
            kind: 'idea' as const,
            icon: 'people' as const,
            title: 'Community Ideas & Suggestions',
            name: 'IdeaSphere',
            run: () => onTab('ideas'),
          },
        ]
      : []),
    {
      kind: 'question',
      icon: 'book',
      title: 'FAQs',
      name: 'Quick Answers',
      run: () => onTab('answers'),
    },
    {
      kind: 'issue',
      icon: 'help-buoy',
      title: 'Help & Support',
      name: 'Help center',
      run: () => router.push('/help'),
    },
  ];
  return (
    <View style={styles.grid} testID="voice-cards">
      {cards.map((x, i) => (
        <Animated.View
          key={x.title}
          entering={motion.base ? FadeInDown.delay(i * 30).duration(motion.base) : undefined}
          style={styles.cell}
        >
          <Pressable
            onPress={x.run}
            accessibilityRole="button"
            accessibilityLabel={`${x.title}, ${x.name}`}
            style={({ pressed }) => [
              styles.tile,
              {
                backgroundColor: c.surface,
                borderColor: pressed ? c.accent : c.border,
                transform: [{ scale: pressed ? 0.97 : 1 }],
              },
            ]}
          >
            <KindIcon kind={x.kind} icon={x.icon} size={44} />
            <Text variant="bodyStrong">{x.title}</Text>
            <Text variant="meta" tone="muted">
              {x.name}
            </Text>
          </Pressable>
        </Animated.View>
      ))}
    </View>
  );
}

function MyVoice({ home }: { home: VoiceHome | null }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const actions = useVoiceActions();
  const [view, setView] = useState<'all' | 'active' | 'done' | VoiceKind>('all');
  const [text, setText, q] = useSearch();
  const byStatus = view === 'all' || view === 'active' || view === 'done';
  const params = new URLSearchParams(byStatus ? { status: view } : { status: 'all', kind: view });
  if (q) params.set('q', q);
  const list = useVoiceList<VoiceSummary>(`/v1/voice/submissions?${params}`, (s) => s.id);
  const queue = useVoicePending();
  const waiting = queue.filter((p) => p.path === '/v1/voice/submissions');
  const email =
    (queue.find((p) => p.path === '/v1/voice/me/prefs')?.body as { email: boolean } | undefined)
      ?.email ?? home?.prefs.email;
  const n = home?.counts;
  const label = (text: string, count?: number) => (n ? `${text} (${count})` : text);
  return (
    <View style={{ gap: space.md }}>
      <Text variant="title">My Voice Dashboard</Text>
      {n?.responses ? (
        <Text tone="muted">
          The team has answered {n.responses} {n.responses === 1 ? 'time' : 'times'}.
        </Text>
      ) : null}
      <Chips
        label="Show"
        options={[
          { key: 'all', label: label('All', n?.total) },
          { key: 'active', label: label('Open', n?.open) },
          { key: 'done', label: label('Resolved', n?.resolved) },
          { key: 'feedback', label: label('Feedback', n?.byKind.feedback) },
          { key: 'question', label: label('Questions', n?.byKind.question) },
          { key: 'idea', label: label('Feature requests', n?.byKind.idea) },
          { key: 'issue', label: label('Problems', n?.byKind.issue) },
          { key: 'kudos', label: label('Thank-yous', n?.byKind.kudos) },
        ]}
        selected={[view]}
        onToggle={setView}
      />
      <SearchBox value={text} onChange={setText} label="Search by reference or title" />
      {waiting.map((p) => (
        <VoiceCard key={p.id} style={{ borderStyle: 'dashed', gap: 4 }}>
          <Text variant="bodyStrong">{(p.body as { title: string }).title}</Text>
          <Text variant="meta" tone={p.failed ? 'danger' : 'muted'}>
            {p.failed ? `Not sent: ${p.error}` : 'Waiting to send'}
          </Text>
          {p.failed ? (
            <Button kind="quiet" title="Remove" onPress={() => void actions.discard(p.id)} />
          ) : null}
        </VoiceCard>
      ))}
      {!list.items ? (
        <Text tone="muted" style={{ textAlign: 'center' }}>
          {list.missing ? 'Shows when you are connected.' : 'Loading…'}
        </Text>
      ) : !list.items.length && !waiting.length ? (
        <EmptyState
          icon="chatbox-ellipses"
          title={q || view !== 'all' ? 'Nothing matches' : 'Nothing sent yet'}
          body={
            q || view !== 'all'
              ? 'Try another filter.'
              : 'What you send, and every answer, shows here on all your devices.'
          }
        >
          <Button title="Share your feedback" onPress={() => write('feedback')} />
        </EmptyState>
      ) : (
        list.items.map((s) => (
          <SubmissionRow
            key={s.id}
            s={s}
            onPress={() => router.push({ pathname: '/voice/[id]', params: { id: s.id } })}
          />
        ))
      )}
      {list.next ? (
        <Button
          kind="quiet"
          title="Show more"
          busy={list.loadingMore}
          onPress={() => void list.loadMore()}
        />
      ) : null}
      {email !== undefined ? (
        <VoiceCard style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <View style={{ flex: 1 }}>
            <Text variant="label">Email me about my submissions</Text>
            <Text variant="meta" tone="muted">
              The bell always shows news. Emails never contain the answer itself.
            </Text>
          </View>
          <Switch
            value={email}
            onValueChange={(on) => void actions.prefs({ email: on })}
            accessibilityLabel="Email me about my submissions"
            trackColor={{ true: c.accent }}
          />
        </VoiceCard>
      ) : null}
    </View>
  );
}

function QuickAnswers() {
  const { theme } = useTheme();
  const [text, setText] = useState('');
  const faqs = HELP_FAQS.filter((f) => !f.adminOnly);
  const found = text.trim() ? searchFaqs(text, faqs) : faqs;
  const guide = (id: string) => router.push({ pathname: '/help', params: { id } } as Href);
  return (
    <View style={{ gap: space.lg }}>
      <SearchBox value={text} onChange={setText} label="Search quick answers" />
      {FEATURE_HELP_CATEGORIES.map((cat) => {
        const items = found.filter((f) => f.category === cat);
        return items.length ? (
          <View key={cat} style={{ gap: space.sm }}>
            <Text variant="overline" tone="muted">
              {FEATURE_HELP_CATEGORY_LABELS[cat]}
            </Text>
            <Glass>
              {items.map((f, i) => (
                <FaqRow key={f.id} f={f} onGuide={guide} divider={i > 0} />
              ))}
            </Glass>
          </View>
        ) : null;
      })}
      <VoiceCard style={{ gap: space.sm, backgroundColor: alpha(theme.colors.accent, 0.08) }}>
        <Text variant="bodyStrong">
          {found.length ? 'Didn’t find your answer?' : 'Nothing matches those words.'}
        </Text>
        <Text variant="meta" tone="muted">
          {VOICE_KIND_INFO.question.hint}
        </Text>
        <Button title="Ask Samp" icon="help-circle" onPress={() => write('question')} />
      </VoiceCard>
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    minHeight: 38,
  },
  count: { borderRadius: radius.pill, paddingHorizontal: 6 },
  hero: { padding: space.lg, paddingVertical: space.xl, gap: space.md, overflow: 'hidden' },
  heroBtn: {
    borderRadius: radius.pill,
    paddingHorizontal: 18,
    minHeight: 42,
    justifyContent: 'center',
  },
  glow: {
    position: 'absolute',
    right: -70,
    top: -80,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: 'rgba(253,186,91,0.28)',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', margin: -6 },
  cell: { width: '50%', padding: 6 },
  tile: {
    flex: 1,
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: space.md,
  },
});
