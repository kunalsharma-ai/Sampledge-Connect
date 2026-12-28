import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  SAFETY_APPEAL_FILE_BYTES,
  SAFETY_APPEAL_FILE_TYPES,
  SAFETY_APPEAL_MAX_FILES,
  SAFETY_APPEAL_OPEN,
  SAFETY_APPEAL_STATUS_LABELS,
  SAFETY_CATEGORY_INFO,
  type SafetyAppealFile,
  type SafetyAppealView,
  type SafetyPortal,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { safetyPortal, type PortalError, type SafetyLock } from '../../lib/safetyLock';
import { Text } from '../Text';
import { LockShield, Pulse } from './art';
import { Fact, SafetyButton, safetyStyles as ss } from './bits';

const REFRESH_MS = 30_000;
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/**
 * Everything a locked account can still open (docs/safety.md → Suspended accounts): why, until
 * when, and the appeal. It asks the server again every half minute, so an approval shows by itself.
 */
export function SuspensionScreen({ lock, onSignIn }: { lock: SafetyLock; onSignIn: () => void }) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const [p, setP] = useState<SafetyPortal | null>(null);
  const [problem, setProblem] = useState<PortalError | null>(null);
  const load = useCallback(
    () =>
      safetyPortal.open(lock).then(
        (v) => (setP(v), setProblem(null)),
        (e: PortalError) => setProblem(e),
      ),
    [lock],
  );
  useEffect(() => {
    void load();
    const timer = setInterval(() => AppState.currentState === 'active' && void load(), REFRESH_MS);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && void load());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [load]);
  const active = p?.state === 'active';
  const over = !!p?.until && Date.parse(p.until) <= Date.now();
  return (
    <LinearGradient
      colors={active ? ['#0a4a33', '#04140e'] : ['#6d1428', '#2a0a13', '#16060c']}
      style={styles.fill}
      testID="suspension-screen"
    >
      <StatusBar style="light" />
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.page,
            { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 },
          ]}
        >
          {!p ? (
            problem ? (
              <View style={styles.panel}>
                <Text variant="title" style={ss.white}>
                  {problem.gone ? t('This page has expired') : t('Can’t load this page')}
                </Text>
                <Text style={ss.soft}>{t(problem.message)}</Text>
                <SafetyButton
                  title={problem.gone ? t('Sign in') : t('Try again')}
                  onPress={problem.gone ? onSignIn : () => void load()}
                />
              </View>
            ) : (
              <ActivityIndicator color="#fff" size="large" />
            )
          ) : (
            <>
              <Pulse color={active ? '#2fc98a' : '#ff4858'} size={160}>
                <LockShield open={active} />
              </Pulse>
              {active ? (
                <>
                  <Text variant="title" style={[ss.white, styles.middle, styles.big]}>
                    {t('Your account is open again')}
                  </Text>
                  <Text style={[ss.soft, styles.middle]}>
                    {t(
                      'Sign in with your usual email and password. Your chats are as you left them.',
                    )}
                  </Text>
                  <SafetyButton green title={t('Sign in')} onPress={onSignIn} />
                </>
              ) : (
                <>
                  <View style={styles.pill}>
                    <Text variant="label" style={ss.white}>
                      {p.state === 'banned'
                        ? t('Permanently restricted')
                        : over || !p.until
                          ? t('Waiting for a Console Admin')
                          : t('Suspended')}
                    </Text>
                  </View>
                  <Text variant="title" style={[ss.white, styles.middle, styles.big]}>
                    {t(p.title)}
                  </Text>
                  <Text style={[ss.soft, styles.middle]}>{t(p.text)}</Text>
                  {p.until && !over ? <Countdown until={p.until} /> : null}
                  <View style={ss.facts}>
                    <Fact label={t('Account')} value={p.email} />
                    {p.category ? (
                      <Fact label={t('Reason')} value={t(SAFETY_CATEGORY_INFO[p.category].label)} />
                    ) : null}
                    {p.since ? <Fact label={t('Since')} value={when(p.since)} /> : null}
                    {p.until ? (
                      <Fact
                        label={p.needsApproval ? t('Earliest return') : t('Ends')}
                        value={when(p.until)}
                      />
                    ) : null}
                    {p.caseNo ? <Fact label={t('Case number')} value={p.caseNo} /> : null}
                  </View>
                  {p.needsApproval ? (
                    <Text variant="meta" style={[ss.soft, styles.middle]}>
                      {t('Only a Console Admin can open the account again.')}
                    </Text>
                  ) : null}
                  <Appeal lock={lock} p={p} onChange={setP} />
                  {p.supportEmail ? (
                    <Pressable
                      accessibilityRole="link"
                      onPress={() =>
                        void Linking.openURL(
                          `mailto:${p.supportEmail}?subject=${encodeURIComponent(`Suspended account${p.caseNo ? ` ${p.caseNo}` : ''}`)}`,
                        ).catch(() => undefined)
                      }
                      style={styles.link}
                    >
                      <Text variant="meta" style={ss.dim}>
                        {t('Console support')}
                      </Text>
                      <Text variant="bodyStrong" style={[ss.white, styles.underline]}>
                        {p.supportEmail}
                      </Text>
                    </Pressable>
                  ) : null}
                  <Text variant="meta" style={[ss.dim, styles.middle]}>
                    {t('Your chats and files are kept safe.')}
                  </Text>
                  <Pressable accessibilityRole="button" onPress={onSignIn} style={styles.link}>
                    <Text variant="label" style={[ss.white, styles.underline]}>
                      {t('Use another account')}
                    </Text>
                  </Pressable>
                </>
              )}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

function Countdown({ until }: { until: string }) {
  const t = useT();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const s = Math.max(0, Math.floor((Date.parse(until) - now) / 1000));
  const parts: [number, string][] = [
    [Math.floor(s / 86_400), t('days')],
    [Math.floor(s / 3600) % 24, t('hours')],
    [Math.floor(s / 60) % 60, t('minutes')],
    [s % 60, t('seconds')],
  ];
  return (
    <View style={styles.clock}>
      {parts.map(([n, l]) => (
        <View key={l} style={styles.unit}>
          <Text variant="title" style={[ss.white, { fontVariant: ['tabular-nums'] }]}>
            {String(n).padStart(2, '0')}
          </Text>
          <Text variant="meta" numberOfLines={1} style={ss.dim}>
            {l}
          </Text>
        </View>
      ))}
    </View>
  );
}

function Appeal({
  lock,
  p,
  onChange,
}: {
  lock: SafetyLock;
  p: SafetyPortal;
  onChange: (p: SafetyPortal) => void;
}) {
  const t = useT();
  const a = p.appeals[0];
  const open = !!a && SAFETY_APPEAL_OPEN.includes(a.status);
  return (
    <View style={styles.panel}>
      {a ? <AppealStatus a={a} /> : null}
      {open || p.canAppeal ? (
        <Write
          key={a?.status ?? 'new'}
          lock={lock}
          first={!open}
          title={
            a?.status === 'info_required'
              ? t('Answer the Console Admin')
              : open
                ? t('Add something')
                : a
                  ? t('Appeal again')
                  : t('Appeal this decision')
          }
          help={open ? null : t(p.appealHelp)}
          onSent={onChange}
        />
      ) : a?.status === 'rejected' ? (
        <Text variant="meta" style={ss.soft}>
          {t('You can appeal again 24 hours after the decision.')}
        </Text>
      ) : null}
    </View>
  );
}

function AppealStatus({ a }: { a: SafetyAppealView }) {
  const t = useT();
  return (
    <View style={{ gap: 10 }} testID="appeal-status">
      <Text variant="heading" style={ss.white}>
        {t('Appeal')} {a.appealNo}
      </Text>
      <View style={[styles.pill, a.status === 'approved' && { backgroundColor: '#12875d' }]}>
        <Text variant="label" style={ss.white}>
          {t(SAFETY_APPEAL_STATUS_LABELS[a.status])}
        </Text>
      </View>
      {a.thread.map((m, i) => (
        <View key={i} style={[styles.bubble, m.from === 'console' && styles.console]}>
          <Text variant="meta" style={ss.dim}>
            {m.from === 'console' ? t('Console Admin') : t('You')} · {when(m.at)}
          </Text>
          <Text style={ss.white}>{m.text}</Text>
          {m.files.map((f) => (
            <Text key={f.fileId} variant="meta" style={ss.soft} numberOfLines={1}>
              📎 {f.name}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

function Write({
  lock,
  first,
  title,
  help,
  onSent,
}: {
  lock: SafetyLock;
  first: boolean;
  title: string;
  help: string | null;
  onSent: (p: SafetyPortal) => void;
}) {
  const t = useT();
  const [text, setText] = useState('');
  const [files, setFiles] = useState<SafetyAppealFile[]>([]);
  const [busy, setBusy] = useState<'upload' | 'send' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const add = async () => {
    const r = await DocumentPicker.getDocumentAsync({
      type: [...SAFETY_APPEAL_FILE_TYPES],
      multiple: true,
      copyToCacheDirectory: true,
    });
    if (r.canceled) return;
    setError(null);
    setBusy('upload');
    let have = files;
    for (const f of r.assets) {
      if (have.length >= SAFETY_APPEAL_MAX_FILES) {
        setError(t('You can add {n} files at most', { n: SAFETY_APPEAL_MAX_FILES }));
        break;
      }
      if ((f.size ?? 0) > SAFETY_APPEAL_FILE_BYTES) {
        setError(t('{name} is larger than 10 MB', { name: f.name }));
        continue;
      }
      try {
        const type = f.mimeType ?? 'application/octet-stream';
        have = [...have, await safetyPortal.upload(lock, { name: f.name, type, uri: f.uri })];
        setFiles(have);
      } catch (e) {
        setError((e as Error).message);
      }
    }
    setBusy(null);
  };
  const send = async () => {
    setError(null);
    setBusy('send');
    try {
      const next = await safetyPortal.send(
        lock,
        text.trim(),
        files.map((f) => f.fileId),
      );
      setText('');
      setFiles([]);
      onSent(next);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(null);
  };
  return (
    <View style={{ gap: 10 }}>
      <Text variant="heading" style={ss.white}>
        {title}
      </Text>
      {help ? (
        <Text variant="meta" style={ss.soft}>
          {help}
        </Text>
      ) : null}
      <TextInput
        accessibilityLabel={first ? t('What happened?') : t('Your message')}
        placeholder={first ? t('What happened?') : t('Your message')}
        placeholderTextColor="#c9a6ad"
        value={text}
        onChangeText={setText}
        maxLength={3000}
        multiline
        textAlignVertical="top"
        style={styles.input}
      />
      {files.map((f) => (
        <View key={f.fileId} style={styles.file}>
          <Text variant="meta" numberOfLines={1} style={[ss.white, styles.fill]}>
            {f.name}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Remove {name}', { name: f.name })}
            hitSlop={12}
            onPress={() => setFiles(files.filter((x) => x !== f))}
          >
            <Ionicons name="close" size={18} color="#fff" />
          </Pressable>
        </View>
      ))}
      <Pressable
        accessibilityRole="button"
        disabled={!!busy}
        onPress={() => void add().catch((e: Error) => setError(e.message))}
        style={styles.drop}
      >
        {busy === 'upload' ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Ionicons name="images-outline" size={20} color="#fff" />
        )}
        <View style={styles.fill}>
          <Text variant="label" style={ss.white}>
            {t('Add screenshots or documents')}
          </Text>
          <Text variant="meta" style={ss.dim}>
            {t('PNG, JPG, WebP or PDF, up to 5 files of 10 MB')}
          </Text>
        </View>
      </Pressable>
      {error ? (
        <Text accessibilityRole="alert" variant="meta" style={styles.error}>
          {t(error)}
        </Text>
      ) : null}
      <SafetyButton
        title={first ? t('Send appeal') : t('Send')}
        busy={busy === 'send'}
        disabled={!!busy || text.trim().length < 10}
        onPress={() => void send()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingHorizontal: 20,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  middle: { textAlign: 'center' },
  big: { fontSize: 28, lineHeight: 34 },
  underline: { textDecorationLine: 'underline' },
  link: { alignItems: 'center', minHeight: 44, justifyContent: 'center' },
  pill: {
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 99,
    backgroundColor: 'rgba(255,72,88,0.35)',
  },
  clock: { flexDirection: 'row', gap: 8, alignSelf: 'stretch' },
  unit: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  panel: {
    alignSelf: 'stretch',
    gap: 14,
    padding: 18,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: 'rgba(12,4,8,0.5)',
  },
  bubble: { padding: 12, gap: 4, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.09)' },
  console: {
    backgroundColor: 'rgba(255,176,46,0.18)',
    borderLeftWidth: 3,
    borderLeftColor: '#ffb02e',
  },
  input: {
    minHeight: 110,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    backgroundColor: 'rgba(0,0,0,0.35)',
    color: '#fff',
    fontSize: 16,
  },
  file: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  drop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,255,255,0.35)',
  },
  error: { color: '#fff', padding: 10, borderRadius: 10, backgroundColor: 'rgba(255,72,88,0.35)' },
});
