'use client';
import * as React from 'react';
import {
  WELCOME_TIMELINES,
  calendyDate,
  occasionGreeting,
  returningLine,
  welcomePlan,
  type WelcomePlan,
} from '@sampledge/contracts';
import { useTheme } from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { DEVICE_ZONE } from '@/lib/calendy';
import { useCallScreenOpen } from '@/lib/call-screen';
import { desktopApp } from '@/lib/desktop';
import { daysAway, greetingDue, greetingLikely } from '@/lib/remember-me';
import { pinnedSection } from '@/lib/section-url';
import { useActiveSeason, useSeasonPrefs, useSeasonStore } from '@/lib/seasons';
import {
  cheered,
  introSeen,
  loadWelcomeNews,
  markIntroSeen,
  nextTurn,
  playWelcomeSound,
  setWelcomePlaying,
  stopWelcomeSound,
  type WelcomeNews,
} from '@/lib/welcome';
import { clientFrame } from '@/lib/workplace';
import { prefersReducedMotion } from './section/section-identity';
import { WelcomeShow } from './welcome/show';
import { avatarUrl } from './workspace/helpers';

/** No welcome in one section of SampForce, or in the small chat panel of a client's own app (docs/client-apps.md). */
const quietFrame = () => !!pinnedSection() || !!clientFrame();

/** Settings → Appearance: play the welcome now, the usual one or the full introduction. */
export function previewGreeting(which: 'usual' | 'intro' = 'usual') {
  window.dispatchEvent(new CustomEvent('sampledge:greet', { detail: which }));
}

/** The festival or special day to greet with: on the day itself, or while its theme runs. */
function useOccasion() {
  const active = useActiveSeason();
  const store = useSeasonStore();
  return React.useMemo(
    () =>
      occasionGreeting(
        active,
        calendyDate(new Date(), DEVICE_ZONE),
        store.rules.countries,
        DEVICE_ZONE,
      ),
    [active, store],
  );
}

/** Resolves once the page can be seen: a tab opened in the background greets when you get there. */
function whenVisible(): Promise<void> {
  if (document.visibilityState === 'visible') return Promise.resolve();
  return new Promise((done) => {
    const on = () => {
      if (document.visibilityState !== 'visible') return;
      document.removeEventListener('visibilitychange', on);
      done();
    };
    document.addEventListener('visibilitychange', on);
  });
}

interface Play {
  id: number;
  first: boolean;
  away: number | null;
  turn: number;
  preview: boolean;
}

/**
 * The welcome when SampConnect opens (docs/occasion-themes.md → Greeting): after signing in or
 * up, and each time the app or its window is opened again, never when moving around in it. The
 * app loads behind it (it never holds the app back), and any click or key opens it at once.
 */
export function WelcomeGreeting() {
  const auth = useAuth();
  const { appearance, setAppearance, theme } = useTheme();
  const { greeting: prefs } = useSeasonPrefs();
  const { greeting: allowed } = useSeasonStore();
  const active = useActiveSeason();
  const occasion = useOccasion();
  const inCall = useCallScreenOpen();
  const [play, setPlay] = React.useState<Play | null>(null);
  // A plain cover for the moment before it starts, so the app doesn't flash up first.
  const [cover, setCover] = React.useState(
    () => prefs.show !== 'off' && allowed && !quietFrame() && greetingLikely(),
  );
  const user = auth.session?.user;
  const live = React.useRef({
    show: prefs.show,
    allowed,
    userId: (auth.primary?.user ?? user)?.userId,
    sound: prefs.sound,
  });
  live.current = {
    show: prefs.show,
    allowed,
    userId: (auth.primary?.user ?? user)?.userId,
    sound: prefs.sound,
  };
  const news = React.useRef<WelcomeNews | null>(null);
  const token = auth.getAccessToken;
  const tokenRef = React.useRef(token);
  tokenRef.current = token;

  React.useEffect(() => {
    let gone = false;
    let n = 0;
    const start = (p: Omit<Play, 'id' | 'turn'>) => {
      const id = ++n;
      news.current = null;
      if (!p.first)
        void loadWelcomeNews(() => tokenRef.current()).then((v) => {
          if (id === n) news.current = v;
        });
      setPlay({ ...p, id, turn: nextTurn() });
      // The sound's own landing is made for the short welcome; the introduction lands later.
      setTimeout(
        () => id === n && !gone && playWelcomeSound(live.current.sound),
        p.first ? WELCOME_TIMELINES.first.logo - WELCOME_TIMELINES.returning.logo : 0,
      );
    };
    const greet = async (reopened: boolean) => {
      // Not over a single section shown inside SampForce's page (its Meetings section).
      if (quietFrame()) return;
      const { show, allowed, userId } = live.current;
      const k = await greetingDue(allowed ? show : 'off', { reopened });
      const away = daysAway();
      if (!k || !userId) return;
      await whenVisible();
      if (gone) return;
      const first = k === 'signup' || !introSeen(userId);
      markIntroSeen(userId);
      start({ first, away, preview: false });
    };
    // After the saved settings are read (the theme provider does that in its own effect).
    const timer = setTimeout(() => {
      if (!desktopApp() || document.visibilityState === 'visible')
        void greet(false).finally(() => setCover(false));
      else setCover(false);
    }, 0);
    const off = desktopApp()?.onShown?.(() => void greet(true));
    const show = (e: Event) =>
      start({ first: (e as CustomEvent).detail === 'intro', away: null, preview: true });
    window.addEventListener('sampledge:greet', show);
    return () => {
      gone = true;
      clearTimeout(timer);
      off?.();
      window.removeEventListener('sampledge:greet', show);
    };
  }, []);

  const on = !!play && !!user && !inCall;
  React.useEffect(() => {
    setWelcomePlaying(on);
    return () => setWelcomePlaying(false);
  }, [on]);
  // A call came up: the welcome makes room and doesn't come back after it.
  React.useEffect(() => {
    if (!inCall) return;
    setPlay(null);
    setCover(false);
    stopWelcomeSound();
  }, [inCall]);

  if (!user || inCall) return null;
  if (!play)
    return cover ? (
      <div className="fixed inset-0 z-[90] bg-bg" aria-hidden data-testid="welcome-cover" />
    ) : null;

  const plan = (): WelcomePlan => {
    const p = welcomePlan({
      name: user.displayName,
      timeZone: user.timeZone,
      turn: play.turn,
      daysAway: returningLine(play.away) ? play.away : null,
      first: play.first,
      birthday: news.current?.birthday,
      achievement: news.current?.achievement,
      occasion,
    });
    const a = news.current?.achievement;
    if (a && p.variant === 'achievement' && !play.preview) void cheered(a, token);
    return p;
  };
  const setSound = (sound: boolean) => {
    const launchGreeting = { ...prefs, sound };
    setAppearance({ ...appearance, launchGreeting });
    if (sound) playWelcomeSound(true);
    else stopWelcomeSound();
    void token()
      .then((t) => apiRequest('PUT', '/v1/me/appearance', { token: t, body: { launchGreeting } }))
      .catch(() => undefined);
  };
  return (
    <WelcomeShow
      key={play.id}
      first={play.first}
      plan={plan}
      user={{
        userId: user.userId,
        displayName: user.displayName,
        avatarUrl: avatarUrl(user.avatarUrl) ?? null,
      }}
      season={active && !active.manual && occasion ? active.season : null}
      calm={prefs.motion === 'calm' || prefersReducedMotion()}
      dark={theme.mode === 'dark'}
      sound={!!prefs.sound}
      onSound={setSound}
      onDone={() => {
        setPlay(null);
        stopWelcomeSound();
      }}
    />
  );
}
