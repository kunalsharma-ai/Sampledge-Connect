import { Ionicons } from '@expo/vector-icons';
import {
  KH_VOICE_TRANSLATE_MAX,
  addVoice,
  editVoice,
  emptyVoiceNotes,
  khVoiceBase,
  khVoiceDefault,
  khVoiceDoc,
  khVoiceLanguage,
  khVoiceTitle,
  type KhDoc,
  type KhItem,
  type KhVoiceNotes,
  type KhVoiceStatus,
} from '@sampledge/contracts';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { VoiceLanguageSheet } from '../../components/VoiceLanguageSheet';
import {
  NO_VOICE,
  listen,
  phoneLanguages,
  voiceAvailable,
  type PhoneListener,
  type VoiceProblem,
} from '../../lib/voiceNotes';
import { useWorkspace } from '../../state/AppProvider';
import { useKh, useKhActions, useKhDraft } from '../../state/useKnowledge';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

type Phase = 'ready' | 'starting' | 'listening' | 'finishing' | 'paused' | 'review';
const PREFS = 'voice-prefs';
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * Speak, and the words become a note (docs/knowledge-hub.md → Voice notes). Makes a note, a page
 * in a section, or adds to the page named by `into`. What was said stays on this phone until it
 * is saved; it saves offline like every other note.
 */
function VoiceNote() {
  const { theme, motion } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const p = useLocalSearchParams<{ into?: string; notebookId?: string; sectionId?: string }>();
  const act = useKhActions();
  const intoPath = p.into ? `/v1/knowledge/items/${p.into}` : null;
  const into = useKh<KhItem>(intoPath, p.into);
  const servers = useKh<KhVoiceStatus>('/v1/knowledge/voice');

  // ── Language ──
  const [prefs, setPrefs] = useState<{ lang?: string; english?: boolean }>({});
  useEffect(() => {
    void engine.khCached<typeof prefs>(PREFS).then((v) => v && setPrefs(v));
  }, [engine]);
  const pref = (v: typeof prefs) => {
    const next = { ...prefs, ...v };
    setPrefs(next);
    void engine.khSetCached(PREFS, next);
  };
  const [phone, setPhone] = useState<{ known: string[]; installed: string[] }>({
    known: [],
    installed: [],
  });
  useEffect(() => void phoneLanguages().then(setPhone), []);
  const lang = prefs.lang ?? khVoiceDefault([Intl.DateTimeFormat().resolvedOptions().locale]);
  const language = khVoiceLanguage(lang);
  const foreign = khVoiceBase(lang) !== 'en';
  const canEnglish = !!servers.data?.translation;
  const english = foreign && canEnglish && !!prefs.english;
  const [failedLocal, setFailedLocal] = useState<string | null>(null);
  const onDevice = phone.installed.includes(lang.toLowerCase()) && failedLocal !== lang;
  const [picking, setPicking] = useState(false);

  // ── Notes, kept on this phone until saved ──
  const [text, setText] = useKhDraft(`voice|${p.into ?? p.sectionId ?? ''}`);
  const [title, setTitle] = useState('');
  const notes = useRef<KhVoiceNotes>(emptyVoiceNotes());
  if (notes.current.text !== text) notes.current = emptyVoiceNotes(text);
  const put = (n: KhVoiceNotes) => {
    notes.current = n;
    setText(n.text);
  };

  // ── Listening ──
  const [phase, setPhase] = useState<Phase>('ready');
  const [interim, setInterim] = useState('');
  const [translating, setTranslating] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [problem, setProblem] = useState<VoiceProblem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const listener = useRef<PhoneListener | null>(null);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      listener.current?.cancel();
    };
  }, []);
  const listening = phase === 'listening';
  useEffect(() => {
    if (!listening) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    const awake = activateKeepAwakeAsync('voice-note').catch(() => undefined);
    return () => {
      clearInterval(t);
      void awake.then(() => deactivateKeepAwake('voice-note')).catch(() => undefined);
    };
  }, [listening]);
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (!listening || !motion.fast) return;
    pulse.value = withRepeat(withTiming(1.25, { duration: 700 }), -1, true);
    return () => {
      cancelAnimation(pulse);
      pulse.value = 1;
    };
  }, [listening, motion.fast, pulse]);
  const halo = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));

  const start = async () => {
    setProblem(null);
    setNotice(null);
    setPhase('starting');
    const add = (heard: string, gapMs: number, written: string) =>
      put(addVoice(notes.current, heard, { lang: written, gapMs }));
    let failed = false;
    const l = await listen(lang, onDevice, {
      heard: (heard, gapMs) => {
        if (!english) {
          chain.current = chain.current.then(() => add(heard, gapMs, lang));
          return;
        }
        setTranslating((n) => n + 1);
        chain.current = chain.current.then(async () => {
          try {
            const r = await engine.khSend<{ text: string }>(
              'POST',
              '/v1/knowledge/voice/translate',
              { text: heard.slice(0, KH_VOICE_TRANSLATE_MAX), target: 'en' },
            );
            add(r.text, gapMs, 'en');
          } catch {
            add(heard, gapMs, lang);
            setNotice('Some words couldn’t be put into English and are kept as you said them.');
          }
          setTranslating((n) => Math.max(0, n - 1));
        });
      },
      interim: setInterim,
      failed: (x) => {
        failed = true;
        if (gone.current) return;
        if (onDevice) setFailedLocal(lang);
        setProblem(x);
        setPhase(notes.current.text ? 'paused' : 'ready');
      },
    });
    if (gone.current) return l?.cancel();
    listener.current = l;
    if (l && !failed) setPhase('listening');
  };
  const stop = async (to: 'paused' | 'review') => {
    setPhase('finishing');
    await listener.current?.stop();
    await chain.current;
    if (gone.current) return;
    setInterim('');
    if (notes.current.text) return setPhase(to);
    setPhase('ready');
    setNotice('Nothing was heard. Speak a little closer to the phone.');
  };

  const save = async () => {
    setSaving(true);
    try {
      const doc = khVoiceDoc(text);
      if (p.into) {
        const it = into.data;
        if (!it) throw new Error('This page isn’t on this phone yet. Connect to open it.');
        const content: KhDoc = {
          type: 'doc',
          content: [...(it.content?.content ?? []), ...(doc.content ?? [])],
        };
        // `base`: the server merges it with what others wrote since.
        await engine.khSetCached(intoPath!, { ...it, content });
        await act.save(
          it.itemId,
          it.kind,
          { content, base: it.content ?? undefined, baseRev: it.rev },
          'Add voice note',
        );
        setText('');
        router.back();
        return;
      }
      const id = await act.create(p.sectionId ? 'page' : 'note', {
        title: title.trim() || khVoiceTitle(text) || 'Voice note',
        content: doc,
        ...(p.sectionId
          ? { notebookId: p.notebookId, sectionId: p.sectionId, parentId: null }
          : {}),
      });
      setText('');
      router.replace({ pathname: '/knowledge/[id]', params: { id } });
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const busy = phase === 'starting' || phase === 'finishing';
  const locked = listening || busy;
  const shown = problem ?? (voiceAvailable() ? null : NO_VOICE);
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: p.into ? 'Speak into this page' : 'Voice note' }} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={{ padding: space.lg, gap: space.md }}
          keyboardShouldPersistTaps="handled"
        >
          <Pressable
            onPress={() => setPicking(true)}
            disabled={locked}
            accessibilityRole="button"
            accessibilityLabel={`I speak ${language?.name ?? lang}. Change`}
            style={[
              styles.pick,
              {
                backgroundColor: c.surfaceRaised,
                borderColor: c.border,
                opacity: locked ? 0.6 : 1,
              },
            ]}
          >
            <Ionicons name="language" size={20} color={c.accent} />
            <View style={{ flex: 1 }}>
              <Text variant="meta" tone="subtle">
                I speak
              </Text>
              <Text variant="bodyStrong">
                {language?.name ?? lang}
                {language && language.native !== 'English' && language.native !== language.name
                  ? ` · ${language.native}`
                  : ''}
              </Text>
            </View>
            <Ionicons name="chevron-down" size={18} color={c.textSubtle} />
          </Pressable>
          {foreign && canEnglish ? (
            <View style={[styles.two, { borderColor: c.border, backgroundColor: c.surfaceRaised }]}>
              {(
                [
                  [false, `Write in ${language?.name.replace(/ \(.+\)$/, '') ?? 'my language'}`],
                  [true, 'Write in English'],
                ] as const
              ).map(([v, name]) => (
                <Pressable
                  key={String(v)}
                  onPress={() => pref({ english: v })}
                  disabled={locked}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: english === v }}
                  aria-checked={english === v}
                  style={[styles.half, english === v && { backgroundColor: c.accent }]}
                >
                  <Text
                    variant="label"
                    style={{ color: english === v ? c.onAccent : c.textMuted }}
                    numberOfLines={1}
                  >
                    {name}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          <View style={[styles.stage, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}>
            <View style={styles.controls}>
              {listening ? (
                <>
                  <Round icon="pause" label="Pause" onPress={() => void stop('paused')} />
                  <View style={styles.mic}>
                    <Animated.View
                      style={[
                        StyleSheet.absoluteFill,
                        { borderRadius: 40, backgroundColor: alpha(c.danger, 0.25) },
                        halo,
                      ]}
                    />
                    <View style={[styles.micIn, { backgroundColor: c.danger }]}>
                      <Ionicons name="mic" size={30} color="#fff" />
                    </View>
                  </View>
                  <Round icon="stop" label="Stop" onPress={() => void stop('review')} />
                </>
              ) : (
                <>
                  <Pressable
                    onPress={() => void start()}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityLabel={text ? 'Go on speaking' : 'Start speaking'}
                    style={[
                      styles.micIn,
                      { backgroundColor: c.accent, opacity: busy ? 0.6 : 1, margin: 8 },
                    ]}
                  >
                    <Ionicons
                      name={phase === 'paused' ? 'play' : 'mic'}
                      size={30}
                      color={c.onAccent}
                    />
                  </Pressable>
                  {phase === 'paused' ? (
                    <Round icon="stop" label="Stop" onPress={() => setPhase('review')} />
                  ) : null}
                </>
              )}
            </View>
            <Text variant="bodyStrong" accessibilityLiveRegion="polite">
              {phase === 'listening'
                ? `Listening… ${clock(seconds)}`
                : phase === 'starting'
                  ? 'Starting…'
                  : phase === 'finishing'
                    ? 'Writing your last words…'
                    : phase === 'paused'
                      ? 'Paused'
                      : text
                        ? 'Check your note, then save it'
                        : 'Press the microphone and speak'}
            </Text>
            {translating ? (
              <Text variant="meta" tone="muted">
                Putting it into English…
              </Text>
            ) : null}
            {notice ? (
              <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
                {notice}
              </Text>
            ) : null}
            <Text variant="meta" tone="subtle" style={{ textAlign: 'center' }}>
              Say “new paragraph”, “bullet point” or “heading” to shape the note.
            </Text>
          </View>

          {shown ? (
            <View
              accessibilityRole="alert"
              style={[
                styles.problem,
                { backgroundColor: alpha(c.warning, 0.12), borderColor: alpha(c.warning, 0.4) },
              ]}
            >
              <Text variant="bodyStrong">{shown.title}</Text>
              <Text variant="meta">{shown.help}</Text>
              {shown.settings ? (
                <Button
                  title="Open settings"
                  icon="settings-outline"
                  kind="quiet"
                  onPress={() => void Linking.openSettings()}
                />
              ) : null}
            </View>
          ) : null}

          {text && !locked && !p.into ? (
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder={khVoiceTitle(text) || 'Title'}
              placeholderTextColor={c.textSubtle}
              accessibilityLabel="Title"
              maxLength={200}
              style={[styles.title, { color: c.text, borderColor: c.border }]}
            />
          ) : null}
          <TextInput
            value={text}
            onChangeText={(v) => put(editVoice(notes.current, v))}
            editable={!locked}
            placeholder="Your words show here."
            placeholderTextColor={c.textSubtle}
            accessibilityLabel="Your note"
            multiline
            textAlignVertical="top"
            style={[
              styles.body,
              { color: c.text, borderColor: c.border, backgroundColor: c.surfaceRaised },
            ]}
          />
          {interim ? (
            <Text tone="muted" style={{ fontStyle: 'italic' }}>
              {interim}
            </Text>
          ) : null}
          <Text variant="meta" tone="subtle">
            SampConnect never keeps the sound, only the text you save.{' '}
            {onDevice
              ? 'Your voice stays on this phone.'
              : Platform.OS === 'ios'
                ? 'Apple’s speech recognition on your iPhone turns it into text.'
                : 'Your phone’s own speech service (usually Google’s) turns it into text.'}
          </Text>
          <Button
            title={p.into ? 'Add to the page' : 'Save note'}
            icon="checkmark"
            onPress={() => void save()}
            disabled={locked || !text.trim()}
            busy={saving}
          />
          {text && !locked ? (
            <Button
              title="Start over"
              icon="refresh"
              kind="quiet"
              onPress={() => {
                put(emptyVoiceNotes());
                setTitle('');
                setSeconds(0);
                setProblem(null);
                setNotice(null);
                setPhase('ready');
              }}
            />
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
      <VoiceLanguageSheet
        visible={picking}
        value={lang}
        known={phone.known}
        onPick={(tag) => {
          pref({ lang: tag });
          setProblem(null);
        }}
        onClose={() => setPicking(false)}
      />
    </Screen>
  );
}

function Round({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.roundWrap}
    >
      <View style={[styles.round, { borderColor: c.border, backgroundColor: c.surface }]}>
        <Ionicons name={icon} size={22} color={c.text} />
      </View>
      <Text variant="meta">{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  two: {
    flexDirection: 'row',
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 3,
  },
  half: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: radius.sm },
  stage: {
    alignItems: 'center',
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.lg },
  mic: { width: 80, height: 80, alignItems: 'center', justifyContent: 'center' },
  micIn: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundWrap: { alignItems: 'center', gap: 4, width: 64 },
  round: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  problem: { gap: space.xs, padding: space.md, borderRadius: radius.md, borderWidth: 1 },
  title: {
    fontSize: 20,
    fontWeight: '700',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: space.sm,
  },
  body: {
    minHeight: 170,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: space.md,
    fontSize: 16,
    lineHeight: 23,
  },
});

export default withSection('knowledge', VoiceNote);
