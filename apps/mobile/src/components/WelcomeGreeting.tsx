import {
  WELCOME_TIMELINES,
  calendyDate,
  occasionGreeting,
  proudMoment,
  returningLine,
  welcomePlan,
  welcomeSound,
  type AchievementList,
  type MyBirthdayToday,
  type StreakMoments,
  type WelcomePlan,
} from '@sampledge/contracts';
import { usePathname } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { playOnce } from '../lib/ringtone';
import {
  appOpened,
  cheeredIds,
  clearWelcome,
  daysAway,
  introSeen,
  markCheered,
  markIntroSeen,
  nextTurn,
  REOPEN_AFTER_MS,
  useWelcome,
  type WelcomeKind,
} from '../lib/welcome';
import { useApp, useWorkspace } from '../state/AppProvider';
import { useActiveSeason, useSeasonPrefs, useSeasonStore } from '../state/seasons';
import { useAppearanceChoice } from '../state/useAppearanceChoice';
import { DEVICE_ZONE } from '../state/useCalendy';
import { useTheme } from '../theme/ThemeProvider';
import { useAppLock } from '../ui/AppLock';
import { WelcomeShow } from './WelcomeShow';

/**
 * The welcome when SampConnect opens (docs/occasion-themes.md → Greeting): after signing in or
 * up, when the app is started, and when it comes back after a while, never when moving around
 * in it. The app loads underneath; a tap or Back opens it at once.
 */
export function WelcomeGreeting() {
  const kind = useWelcome();
  const { locked } = useAppLock();
  const { greeting: prefs } = useSeasonPrefs();
  const rules = useSeasonStore();
  const path = usePathname();
  const live = useRef({ show: prefs.show, path });
  live.current = { show: rules.greeting ? prefs.show : 'off', path };
  useEffect(() => {
    appOpened(live.current.show);
    let left: number | null = null;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') left = Date.now();
      else if (s === 'active' && left) {
        const gone = Date.now() - left;
        left = null;
        // Never over a call.
        if (gone >= REOPEN_AFTER_MS && !live.current.path.startsWith('/call/'))
          appOpened(live.current.show, { resumed: true });
      }
    });
    return () => sub.remove();
  }, []);
  // A call came up: the welcome makes room and doesn't come back after it.
  const inCall = path.startsWith('/call/');
  useEffect(() => {
    if (kind && inCall) clearWelcome();
  }, [kind, inCall]);
  // Behind the app lock nobody would see it: it plays once the app is unlocked.
  if (!kind || inCall || locked) return null;
  return <Playing key={kind} kind={kind} />;
}

function Playing({ kind }: { kind: WelcomeKind }) {
  const { session } = useApp();
  const { engine } = useWorkspace();
  const { theme, reducedMotion } = useTheme();
  const { greeting: prefs } = useSeasonPrefs();
  const { choose } = useAppearanceChoice();
  const rules = useSeasonStore();
  const active = useActiveSeason();
  const user = session?.user;
  const userId = user?.userId;
  const [first] = useState(
    () =>
      kind === 'signup' ||
      kind === 'intro' ||
      (kind !== 'preview' && !!userId && !introSeen(userId)),
  );
  const [turn] = useState(nextTurn);
  const occasion = useMemo(
    () =>
      occasionGreeting(
        active,
        calendyDate(new Date(), DEVICE_ZONE),
        rules.rules.countries,
        DEVICE_ZONE,
      ),
    [active, rules],
  );
  const news = useRef<{ birthday: boolean; achievement: ReturnType<typeof proudMoment> } | null>(
    null,
  );
  // Asked while the logo draws itself. The welcome never waits: what arrives late is celebrated
  // by the app as usual.
  useEffect(() => {
    if (userId) markIntroSeen(userId);
    if (first) return;
    let gone = false;
    void Promise.all([
      engine
        .celebrLoad<MyBirthdayToday>(
          `/v1/celebrations/me/today?tz=${encodeURIComponent(DEVICE_ZONE)}`,
        )
        .catch(() => undefined),
      engine.streaks<StreakMoments>('GET', '/v1/streaks/moments').catch(() => undefined),
      engine.celebrLoad<AchievementList>('/v1/celebrations/achievements').catch(() => undefined),
    ]).then(([today, moments, list]) => {
      if (!gone)
        news.current = {
          birthday: !!today?.celebrating,
          achievement: proudMoment(moments?.celebrations ?? [], list?.items ?? [], cheeredIds()),
        };
    });
    return () => {
      gone = true;
    };
  }, [engine, first, userId]);
  const stop = useRef<(() => void) | null>(null);
  const play = async (on: boolean | undefined) => {
    stop.current?.();
    stop.current = null;
    if (!on) return;
    const s = welcomeSound(on, await engine.getNotificationPrefs());
    if (s) stop.current = playOnce(s.id, s.volume);
  };
  const soundAtStart = useRef(prefs.sound);
  const playRef = useRef(play);
  useEffect(() => {
    // The sound's own landing is made for the short welcome; the introduction lands later.
    const id = setTimeout(
      () => void playRef.current(soundAtStart.current),
      first ? WELCOME_TIMELINES.first.logo - WELCOME_TIMELINES.returning.logo : 0,
    );
    return () => {
      clearTimeout(id);
      stop.current?.();
    };
  }, [first]);
  if (!user) return null;

  const plan = (): WelcomePlan => {
    const away = kind === 'preview' ? null : daysAway();
    const p = welcomePlan({
      name: user.displayName,
      timeZone: user.timeZone,
      turn,
      daysAway: returningLine(away) ? away : null,
      first,
      birthday: news.current?.birthday,
      achievement: news.current?.achievement,
      occasion,
    });
    const a = news.current?.achievement;
    if (a && p.variant === 'achievement' && kind !== 'preview') {
      markCheered(a.id);
      if (a.from === 'streaks')
        void engine
          .streaks('POST', '/v1/streaks/celebrations/seen', { ids: [a.id] })
          .catch(() => undefined);
    }
    return p;
  };
  return (
    <WelcomeShow
      first={first}
      plan={plan}
      user={user}
      season={active && !active.manual && occasion ? active.season : null}
      calm={reducedMotion || prefs.motion === 'calm'}
      dark={theme.dark}
      sound={!!prefs.sound}
      onSound={(sound) => {
        choose({ launchGreeting: { ...prefs, sound } });
        void play(sound);
      }}
      onDone={clearWelcome}
    />
  );
}
