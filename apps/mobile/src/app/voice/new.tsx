import { Ionicons } from '@expo/vector-icons';
import {
  VOICE_ISSUES,
  VOICE_KIND_INFO,
  VOICE_KINDS,
  VOICE_PRIORITIES,
  VOICE_PRIORITY_LABELS,
  VOICE_SECTIONS,
  VOICE_STATUS_LABELS,
  VOICE_TITLE_MAX,
  featureHelp,
  uuidv7,
  voiceSectionLabel,
  type VoiceDevice,
  type VoiceHome,
  type VoiceIssueType,
  type VoiceKind,
  type VoicePage,
  type VoicePriority,
  type VoiceRoute,
  type VoiceSummary,
} from '@sampledge/contracts';
import Constants from 'expo-constants';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Dimensions,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { Button } from '../../components/Button';
import { Field } from '../../components/ChannelBits';
import { Confetti } from '../../components/Confetti';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import {
  Choice,
  KIND_LOOK,
  VoiceCard,
  VoiceEditor,
  VoiceFilePicker,
} from '../../components/voice/VoiceBits';
import { useWorkspace } from '../../state/AppProvider';
import { useVoice, useVoiceActions, useVoiceFiles, useVoicePending } from '../../state/useVoice';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { withSection } from '../../ui/section';

const SHORT: Record<VoiceKind, string> = {
  feedback: 'Feedback',
  question: 'Question',
  idea: 'Idea',
  issue: 'Problem',
  kudos: 'Thank you',
};

/** What this phone says about itself. Read only when the person asks for it. */
const readDevice = (): VoiceDevice => {
  const { width, height } = Dimensions.get('window');
  return {
    device: Constants.deviceName ?? null,
    os:
      Platform.OS === 'web'
        ? 'Web'
        : `${Platform.OS === 'ios' ? 'iOS' : 'Android'} ${Platform.Version}`,
    screen: `${Math.round(width)} × ${Math.round(height)}`,
    appVersion: Constants.expoConfig?.version ?? null,
  };
};

interface Draft {
  kind: VoiceKind;
  title: string;
  body: string;
}
const DRAFT = 'voice.draft';

/**
 * One form for every kind of submission, the same as on the web (voice-form.tsx). Only a title
 * and a few words are needed. From the header shortcut (`quick`) it opens over the screen you are
 * on, with that part of the app already chosen.
 */
function NewSubmission() {
  const home = useVoice<VoiceHome>('/v1/voice/me');
  if (home.data) return <Form home={home.data} />;
  return (
    <Screen edges={['bottom']}>
      {home.missing ? (
        <EmptyState
          icon="cloud-offline"
          title="Couldn’t open the form"
          body="Check your connection. After the first time it also opens offline."
        >
          <Button title="Try again" onPress={() => void home.reload()} />
        </EmptyState>
      ) : (
        <Text tone="muted" style={{ textAlign: 'center', marginTop: space.xl }}>
          Loading…
        </Text>
      )}
    </Screen>
  );
}
export default withSection('voice', NewSubmission);

function Form({ home }: { home: VoiceHome }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const params = useLocalSearchParams<{
    kind?: string;
    section?: string;
    feature?: string;
    quick?: string;
  }>();
  const actions = useVoiceActions();
  const startKind = VOICE_KINDS.find((k) => k === params.kind) ?? 'feedback';
  const feature = params.feature ? featureHelp(params.feature) : undefined;
  const [kind, setKind] = useState<VoiceKind>(startKind);
  const [route, setRoute] = useState<VoiceRoute>(
    home.rules.platform?.canSubmit === false && home.routes.includes('org') ? 'org' : 'platform',
  );
  const rules = home.rules[route]!;
  const categories = rules.categories.filter((x) => x.kind === kind);
  const [chosen, setCategory] = useState<string | null>(null);
  const categoryId = categories.find((x) => x.id === chosen)?.id ?? categories[0]?.id ?? null;
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [sectionId, setSection] = useState(
    voiceSectionLabel(params.section) ? params.section! : '',
  );
  const [priority, setPriority] = useState<VoicePriority>('normal');
  const [issueType, setIssue] = useState<VoiceIssueType | ''>('');
  const [errorText, setErrorText] = useState('');
  const [device, setDevice] = useState<VoiceDevice | null>(null);
  const [share, setShare] = useState<'private' | 'named' | 'anonymous'>('private');
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<{ clientId: string; title: string } | null>(null);
  const files = useVoiceFiles('/v1/voice', route);
  const kinds = VOICE_KINDS.filter((k) => rules.categories.some((x) => x.kind === k));

  // Words are kept on this phone until they are sent, so closing by mistake loses nothing.
  const loaded = useRef(false);
  useEffect(() => {
    let live = true;
    void engine.store.getSetting(DRAFT).then((raw) => {
      const d = raw ? (JSON.parse(raw) as Draft) : null;
      if (live && d && d.kind === startKind) {
        setTitle((v) => v || d.title);
        setBody((v) => v || d.body);
      }
      loaded.current = true;
    });
    return () => {
      live = false;
    };
  }, [engine, startKind]);
  useEffect(() => {
    if (!loaded.current || sent) return;
    const id = setTimeout(() => {
      const d: Draft = { kind, title, body };
      void (title || body
        ? engine.store.setSetting(DRAFT, JSON.stringify(d))
        : engine.store.deleteSetting(DRAFT));
    }, 400);
    return () => clearTimeout(id);
  }, [engine, kind, title, body, sent]);

  const issue = kind === 'issue';
  const sharable = (kind === 'idea' || kind === 'kudos') && home.ideas;
  const badTitle = title.trim().length < 3;
  const badBody = kind !== 'kudos' && !body.trim();

  const submit = async () => {
    setTried(true);
    if (badTitle || badBody || !categoryId || files.busy || sending) return;
    setSending(true);
    const clientId = uuidv7();
    await actions.send(
      {
        categoryId,
        title: title.trim(),
        body: body.trim(),
        route,
        sectionId: sectionId || null,
        featureId: feature?.id ?? null,
        priority,
        issueType: issue && issueType ? issueType : null,
        errorText: issue && errorText.trim() ? errorText.trim() : null,
        device: issue ? device : null,
        attachmentIds: files.ids,
        share: sharable ? share : 'private',
      },
      clientId,
    );
    void engine.store.deleteSetting(DRAFT);
    setSent({ clientId, title: title.trim() });
  };

  if (sent)
    return (
      <Sent
        {...sent}
        kind={kind}
        responseTime={rules.responseTime}
        onAgain={() => {
          setTitle('');
          setBody('');
          setErrorText('');
          setDevice(null);
          setShare('private');
          files.clear();
          setTried(false);
          setSending(false);
          setSent(null);
        }}
      />
    );

  const pick = <K extends string>(
    label: string,
    value: K,
    set: (v: K) => void,
    options: readonly {
      id: K;
      icon: keyof typeof Ionicons.glyphMap;
      name: string;
      hint: string;
      off?: boolean;
    }[],
  ) => (
    <View style={{ gap: space.sm }} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text variant="label">{label}</Text>
      {options.map((o) => {
        const on = value === o.id;
        return (
          <Pressable
            key={o.id}
            onPress={() => set(o.id)}
            disabled={o.off}
            accessibilityRole="radio"
            accessibilityState={{ checked: on, disabled: o.off }}
            aria-checked={on}
            style={[
              styles.pick,
              {
                borderColor: on ? c.accent : c.border,
                backgroundColor: on ? alpha(c.accent, 0.1) : c.surface,
                opacity: o.off ? 0.5 : 1,
              },
            ]}
          >
            <Ionicons name={o.icon} size={20} color={c.accent} />
            <View style={{ flex: 1 }}>
              <Text variant="label">{o.name}</Text>
              <Text variant="meta" tone="muted">
                {o.off ? 'Not taking submissions right now' : o.hint}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );

  return (
    <Screen edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <Text tone="muted">
          {params.quick && sectionId
            ? `About ${voiceSectionLabel(sectionId)}. Close this to go on where you were.`
            : VOICE_KIND_INFO[kind].hint}
        </Text>
        <View style={styles.kinds} accessibilityRole="radiogroup" accessibilityLabel="What is it?">
          {kinds.map((k) => {
            const on = kind === k;
            const bg = KIND_LOOK[k].colors[0];
            return (
              <Pressable
                key={k}
                onPress={() => setKind(k)}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                aria-checked={on}
                style={[
                  styles.kind,
                  { borderColor: on ? bg : c.border, backgroundColor: on ? bg : c.surface },
                ]}
              >
                <Ionicons name={KIND_LOOK[k].icon} size={16} color={on ? '#fff' : c.textMuted} />
                <Text variant="label" style={{ color: on ? '#fff' : c.text }}>
                  {SHORT[k]}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {home.routes.length > 1
          ? pick<VoiceRoute>('Who should get it?', route, setRoute, [
              {
                id: 'platform',
                icon: 'help-buoy-outline',
                name: 'SampConnect team',
                hint: 'About the app itself',
                off: !home.rules.platform?.canSubmit,
              },
              {
                id: 'org',
                icon: 'business-outline',
                name: home.me.workspace ?? 'My workspace',
                hint: 'Your own admins, about your workspace',
                off: !home.rules.org?.canSubmit,
              },
            ])
          : null}

        <View style={{ gap: 4 }}>
          <Field
            label="Title"
            value={title}
            onChangeText={setTitle}
            maxLength={VOICE_TITLE_MAX}
            autoCorrect
            placeholder={
              {
                feedback: 'e.g. The new calendar feels great',
                question: 'e.g. How do I record a meeting?',
                idea: 'e.g. Dark mode for the calendar',
                issue: 'e.g. Messages overlap on a small screen',
                kudos: 'e.g. Thank you for the quick help',
              }[kind]
            }
          />
          {tried && badTitle ? (
            <Text variant="meta" tone="danger" accessibilityRole="alert">
              Give it a short title (at least 3 letters)
            </Text>
          ) : null}
        </View>
        <View style={{ gap: 4 }}>
          <Text variant="label">
            {issue
              ? 'What happened?'
              : kind === 'kudos'
                ? 'Anything to add? (optional)'
                : 'Tell us more'}
          </Text>
          <VoiceEditor
            value={body}
            onChange={setBody}
            label="Description"
            placeholder={
              issue
                ? 'What did you do, what did you expect, and what did you see instead?'
                : 'Write as much or as little as you like.'
            }
          />
          {tried && badBody ? (
            <Text variant="meta" tone="danger" accessibilityRole="alert">
              Add a few words so the team understands it
            </Text>
          ) : null}
        </View>

        <VoiceFilePicker files={files} rules={rules.files} />

        <Choice
          label="Category"
          value={categoryId ?? ''}
          options={categories}
          onChange={setCategory}
        />
        <Choice
          label="Part of the app (optional)"
          value={sectionId}
          options={[{ id: '', label: 'Not sure' }, ...VOICE_SECTIONS]}
          onChange={setSection}
        />
        <Choice
          label="How important is it?"
          value={priority}
          options={VOICE_PRIORITIES.map((id) => ({ id, label: VOICE_PRIORITY_LABELS[id] }))}
          onChange={setPriority}
        />
        {issue ? (
          <>
            <Choice<VoiceIssueType | ''>
              label="Kind of problem (optional)"
              value={issueType}
              options={[{ id: '', label: 'Choose one' }, ...VOICE_ISSUES]}
              onChange={setIssue}
            />
            <Field
              label="Exact error message (optional)"
              value={errorText}
              onChangeText={setErrorText}
              maxLength={1000}
              placeholder="Copy what the screen said"
            />
            <VoiceCard style={{ gap: space.sm }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                <View style={{ flex: 1 }}>
                  <Text variant="label">Add details about my phone</Text>
                  <Text variant="meta" tone="muted">
                    Off unless you turn it on. You see everything that is added; it never includes
                    passwords or messages.
                  </Text>
                </View>
                <Switch
                  value={!!device}
                  onValueChange={(on) => setDevice(on ? readDevice() : null)}
                  accessibilityLabel="Add details about my phone"
                  trackColor={{ true: c.accent }}
                />
              </View>
              {device ? (
                <Text variant="meta">
                  {[
                    device.device,
                    device.os,
                    `screen ${device.screen}`,
                    device.appVersion && `app ${device.appVersion}`,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </Text>
              ) : null}
            </VoiceCard>
          </>
        ) : null}

        {sharable ? (
          <View style={{ gap: space.sm }}>
            {pick('Who can see it?', share, setShare, [
              {
                id: 'private',
                icon: 'lock-closed-outline',
                name: 'Only me and the team',
                hint: 'Nothing is shown to anyone else.',
              },
              {
                id: 'named',
                icon: 'earth-outline',
                name: 'May go to IdeaSphere with my name',
                hint: 'Others can support and discuss it.',
              },
              {
                id: 'anonymous',
                icon: 'person-outline',
                name: 'May go to IdeaSphere without my name',
                hint: 'Others see “Anonymous”. The team still sees who sent it.',
              },
            ])}
            {share !== 'private' ? (
              <Text variant="meta" tone="muted">
                The team checks it first. Files, replies, email addresses and phone numbers never go
                public.
              </Text>
            ) : null}
          </View>
        ) : null}

        <Text variant="meta" tone="muted">
          Sent as{' '}
          {[home.me.name, home.me.email, home.me.workspace, home.me.department]
            .filter(Boolean)
            .join(', ')}
          . Only the team you chose can read it.
        </Text>
        <Button
          title={files.busy ? 'Uploading files' : 'Send'}
          icon="send"
          busy={sending || files.busy}
          onPress={() => void submit()}
        />
      </ScrollView>
    </Screen>
  );
}

/** The celebration. The reference shows as soon as the server has it. */
function Sent({
  clientId,
  title,
  kind,
  responseTime,
  onAgain,
}: {
  clientId: string;
  title: string;
  kind: VoiceKind;
  responseTime: string | null;
  onAgain: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const actions = useVoiceActions();
  const pending = useVoicePending().find(
    (p) => (p.body as { clientId?: string }).clientId === clientId,
  );
  const list = useVoice<VoicePage<VoiceSummary>>('/v1/voice/submissions?status=all');
  const saved = list.data?.items.find((s) => s.clientId === clientId) ?? null;
  if (pending?.failed)
    return (
      <Screen edges={['bottom']}>
        <EmptyState
          icon="alert-circle"
          title="This wasn’t sent"
          body={pending.error ?? 'Something went wrong.'}
        >
          <Button
            title="Write it again"
            onPress={() => {
              void actions.discard(pending.id);
              onAgain();
            }}
          />
        </EmptyState>
      </Screen>
    );
  const fact = (k: string, v: string) => (
    <View key={k} style={{ flexDirection: 'row', gap: space.md }}>
      <Text variant="label" tone="muted" style={{ width: 96 }}>
        {k}
      </Text>
      <Text
        variant="label"
        style={{ flex: 1 }}
        testID={k === 'Reference' ? 'voice-ref' : undefined}
      >
        {v}
      </Text>
    </View>
  );
  return (
    <Screen edges={['bottom']}>
      <ScrollView contentContainerStyle={[styles.page, { alignItems: 'center' }]}>
        <Confetti count={36} top={90} />
        <Animated.View
          entering={ZoomIn.springify()}
          style={[styles.tick, { backgroundColor: c.success }]}
        >
          <Ionicons name="checkmark" size={48} color={c.background} />
        </Animated.View>
        <Animated.View
          entering={FadeIn.delay(150)}
          style={{ gap: space.md, alignSelf: 'stretch' }}
          accessibilityLiveRegion="polite"
          testID="voice-sent"
        >
          <Text variant="title" style={{ textAlign: 'center' }}>
            Thank You for Making Samp Connect Better!
          </Text>
          <Text tone="muted" style={{ textAlign: 'center' }}>
            {saved || !pending
              ? 'Your voice has been heard. Your submission is now safely recorded.'
              : 'Your words are saved on this phone and go out as soon as you’re connected.'}
          </Text>
          <VoiceCard style={{ gap: space.sm }}>
            {fact('Reference', saved?.ref ?? 'Coming with the connection')}
            {fact('Title', title)}
            {fact('Category', saved?.categoryLabel ?? VOICE_KIND_INFO[kind].label)}
            {fact('Status', VOICE_STATUS_LABELS[saved?.status ?? 'open'])}
            {responseTime ? fact('Answer time', responseTime) : null}
          </VoiceCard>
          <Button
            title="View my submission"
            disabled={!saved}
            onPress={() =>
              saved && router.replace({ pathname: '/voice/[id]', params: { id: saved.id } })
            }
          />
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button kind="quiet" title="Send another" onPress={onAgain} style={{ flex: 1 }} />
            <Button
              kind="quiet"
              title="Done"
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/voice'))}
              style={{ flex: 1 }}
            />
          </View>
        </Animated.View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.lg, paddingBottom: 60 },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  kind: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    minHeight: 38,
  },
  pick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: space.md,
  },
  tick: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.lg,
  },
});
