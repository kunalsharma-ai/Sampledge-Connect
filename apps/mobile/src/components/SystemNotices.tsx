import { Ionicons } from '@expo/vector-icons';
import {
  SYSTEM_REFETCH_SPREAD_MS,
  announcementPhase,
  type AnnouncementTone,
  type MaintenanceNotice,
  type MaintenancePhase,
  type SystemStatus,
  maintenancePhase,
} from '@sampledge/contracts';
import { useI18n } from '@sampledge/i18n/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  getNotices,
  hideNotice,
  onMaintenanceRefused,
  setNotices,
  useHiddenNotices,
  useMaintenance,
  useNoticeClock,
  useNotices,
} from '../lib/systemNotices';
import { useApp, useWorkspace } from '../state/AppProvider';
import { alpha, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { TopInsetHandled } from './AppTopBar';
import { Text } from './Text';
import { openAddress } from '../lib/openAddress';

/** Asked this often while maintenance is on: the live connection may be away too. */
const WHILE_ON_MS = 60_000;

/** Reads the notices, follows live changes, and catches up when maintenance is over. */
export function SystemNoticesSync() {
  const { engine } = useWorkspace();
  const connected = useApp().engineState?.socket === 'connected';
  const { phase } = useMaintenance();

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const load = () =>
      void engine
        .systemNotices()
        .then((n) => alive && setNotices(n))
        .catch(() => undefined); // offline: asked again on reconnecting
    load();
    const offs = [
      onMaintenanceRefused(() => {
        if (getNotices()?.maintenance) return;
        load();
      }),
      engine.events.on('system', (e) => {
        if (e.maintenance !== undefined)
          setNotices({
            exempt: false,
            announcements: [],
            ...getNotices(),
            maintenance: e.maintenance,
          });
        if (e.copyProtection !== undefined)
          setNotices({
            maintenance: null,
            exempt: false,
            announcements: [],
            ...getNotices(),
            copyProtection: e.copyProtection,
          });
        // Not every phone in the same second.
        if (timer) clearTimeout(timer);
        timer = setTimeout(load, Math.random() * SYSTEM_REFETCH_SPREAD_MS);
      }),
    ];
    const every = phase === 'on' ? setInterval(load, WHILE_ON_MS) : null;
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      if (every) clearInterval(every);
      offs.forEach((off) => off());
    };
  }, [engine, connected, phase]);

  const before = useRef<MaintenancePhase>('off');
  useEffect(() => {
    const was = before.current;
    before.current = phase;
    if (was !== 'on' || phase === 'on') return;
    const t = setTimeout(() => void engine.resume(), Math.random() * SYSTEM_REFETCH_SPREAD_MS);
    return () => clearTimeout(t);
  }, [phase, engine]);
  return null;
}

type Tone = AnnouncementTone;
const ICONS: Record<Tone, keyof typeof Ionicons.glyphMap> = {
  info: 'information-circle',
  success: 'checkmark-circle',
  warning: 'alert-circle',
};

function NoticeBar({
  tone,
  icon,
  title,
  children,
  onClose,
  testID,
}: {
  tone: Tone;
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  children?: ReactNode;
  onClose?: () => void;
  testID?: string;
}) {
  const { theme } = useTheme();
  const { t } = useI18n();
  const c = theme.colors;
  const ink = tone === 'warning' ? c.warning : tone === 'success' ? c.success : c.accent;
  return (
    <View
      style={[styles.bar, { backgroundColor: alpha(ink, 0.12), borderColor: alpha(ink, 0.35) }]}
      accessibilityLiveRegion="polite"
      testID={testID}
    >
      <Ionicons name={icon ?? ICONS[tone]} size={18} color={ink} style={{ marginTop: 1 }} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="label">{title}</Text>
        {children}
      </View>
      {onClose ? (
        <Pressable
          onPress={onClose}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={t('Close')}
        >
          <Ionicons name="close" size={18} color={c.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

function MaintenanceBar({
  m,
  phase,
  signedIn,
  exempt,
  onClose,
}: {
  m: MaintenanceNotice;
  phase: MaintenancePhase;
  signedIn: boolean;
  exempt?: boolean;
  onClose?: () => void;
}) {
  const { t, fmt } = useI18n();
  if (phase === 'off') return null;
  if (phase === 'planned')
    return (
      <NoticeBar
        tone="info"
        icon="calendar-outline"
        title={t('Planned maintenance')}
        onClose={onClose}
        testID="maintenance-planned"
      >
        <Text variant="meta">
          {m.endsAt
            ? t('SampConnect will be updated from {start} to {end}.', {
                start: fmt.dateTime(m.startsAt!),
                end: fmt.dateTime(m.endsAt),
              })
            : t('SampConnect will be updated from {start}.', { start: fmt.dateTime(m.startsAt!) })}
        </Text>
        {m.message ? <Text variant="meta">{m.message}</Text> : null}
      </NoticeBar>
    );
  const back = m.endsAt && Date.parse(m.endsAt) > Date.now() ? m.endsAt : null;
  return (
    <NoticeBar
      tone="warning"
      icon="construct"
      title={t('SampConnect is being updated')}
      testID="maintenance-on"
    >
      {m.message ? <Text variant="meta">{m.message}</Text> : null}
      {exempt || signedIn ? (
        <Text variant="meta">
          {exempt
            ? t('Your workspace keeps working, to check that everything is fine.')
            : t('You can read your chats. What you write is kept and sent when it is back.')}
        </Text>
      ) : null}
      {back ? (
        <Text variant="meta">{t('Expected back: {time}.', { time: fmt.dateTime(back) })}</Text>
      ) : null}
    </NoticeBar>
  );
}

/** Inside a chat only maintenance matters: what is written waits. */
export function MaintenanceStrip() {
  const { phase, notices } = useMaintenance();
  if (phase !== 'on' || !notices?.maintenance || notices.exempt) return null;
  return <MaintenanceBar m={notices.maintenance} phase={phase} signedIn />;
}

/** On the sign-in screen, for the server that is typed in there. */
export function PublicMaintenance({ url }: { url: string | null }) {
  const [m, setM] = useState<MaintenanceNotice | null>(null);
  useEffect(() => {
    setM(null);
    if (!url) return;
    let alive = true;
    const load = () =>
      void fetch(url)
        .then((r) => (r.ok ? (r.json() as Promise<SystemStatus>) : null))
        .then((s) => alive && setM(s?.maintenance ?? null))
        .catch(() => undefined);
    const first = setTimeout(load, 400);
    const t = setInterval(load, WHILE_ON_MS);
    return () => {
      alive = false;
      clearTimeout(first);
      clearInterval(t);
    };
  }, [url]);
  const now = useNoticeClock(!!m);
  return m ? <MaintenanceBar m={m} phase={maintenancePhase(m, now)} signedIn={false} /> : null;
}

// A planned update someone has read stays closed until the app is opened again.
let readPlan: string | null = null;

/**
 * The strip above every tab: maintenance first, then one announcement at a time. It takes its
 * own room under the status bar, so the screens below start right after it.
 */
export function WithSystemNotices({ children }: { children: ReactNode }) {
  const { theme } = useTheme();
  const { t } = useI18n();
  const { engine } = useWorkspace();
  const insets = useSafeAreaInsets();
  const { phase } = useMaintenance();
  const n = useNotices();
  const hidden = useHiddenNotices();
  const now = useNoticeClock(!!n?.announcements.length);
  const [read, setRead] = useState(readPlan);
  const plan = n?.maintenance ? JSON.stringify(n.maintenance) : null;
  const maintenance =
    n?.maintenance && phase !== 'off' && !(phase === 'planned' && read === plan)
      ? n.maintenance
      : null;
  const list = (n?.announcements ?? [])
    .filter((a) => !hidden.has(a.id) && announcementPhase(a, now) === 'showing')
    // Those that can be closed first, or they would never be seen.
    .sort((a, b) => Number(b.dismissible) - Number(a.dismissible));
  const a = list[0];
  const shown = !!maintenance || !!a;
  return (
    <>
      {shown ? (
        <View style={{ paddingTop: insets.top, backgroundColor: theme.colors.background }}>
          {maintenance ? (
            <MaintenanceBar
              m={maintenance}
              phase={phase}
              signedIn
              exempt={n?.exempt}
              onClose={() => setRead((readPlan = plan))}
            />
          ) : null}
          {a ? (
            <NoticeBar
              tone={a.tone}
              title={a.title}
              testID="system-announcement"
              onClose={
                a.dismissible
                  ? () => {
                      hideNotice(a.id);
                      void engine.dismissAnnouncement(a.id).catch(() => undefined);
                    }
                  : undefined
              }
            >
              {a.text ? <Text variant="meta">{a.text}</Text> : null}
              {a.link || list.length > 1 ? (
                <View style={{ flexDirection: 'row', gap: space.md }}>
                  {a.link ? (
                    <Pressable
                      accessibilityRole="link"
                      hitSlop={8}
                      onPress={() => void openAddress(a.link!).catch(() => undefined)}
                    >
                      <Text variant="meta" style={{ textDecorationLine: 'underline' }}>
                        {t('Read more')}
                      </Text>
                    </Pressable>
                  ) : null}
                  {list.length > 1 ? (
                    <Text variant="meta" tone="muted">
                      {t('{count} more', { count: list.length - 1 })}
                    </Text>
                  ) : null}
                </View>
              ) : null}
            </NoticeBar>
          ) : null}
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <SafeAreaInsetsContext.Provider value={shown ? { ...insets, top: 0 } : insets}>
          <TopInsetHandled.Provider value={shown}>{children}</TopInsetHandled.Provider>
        </SafeAreaInsetsContext.Provider>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
