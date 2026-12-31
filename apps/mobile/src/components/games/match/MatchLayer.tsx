import { useMatchRing } from './useMatchRing';
import { Ionicons } from '@expo/vector-icons';
import {
  anyGameById,
  hubGameTitle,
  sectionOfGame,
  type HubGame,
  type MatchFinder,
  type PlayerCard,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  FlatList,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  Vibration,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { rankStep } from '../../../lib/playerRanks';
import {
  MATCH_GAMES,
  clockText,
  isRaceGame,
  openMatchRoom,
  useMatchFinder,
  useServerClock,
  type MatchSection,
} from '../../../lib/matchFinder';
import { alpha, radius, space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';
import { Text } from '../../Text';
import { ChallengeCard } from './Online';
import { PartyCallCard, PartyInviteCard, partyCall } from './Party';
import { PlayerFace, recordLine } from './PlayerFace';
import { GamingProfileSheet } from './Profile';
import { WatchScreen } from './Watch';

export const STAGE = ['#4F46E5', '#7C3AED', '#DB2777'] as const;

/** Whether things may move here (the phone's "reduce motion" setting). */
export function useMoves(): boolean {
  const [on, setOn] = useState(true);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((r) => setOn(!r))
      .catch(() => undefined);
  }, []);
  return on;
}
/** 0 → 1 → 0, over and over. */
export function usePulse(ms = 900) {
  const v = useRef(new Animated.Value(0)).current;
  const moves = useMoves();
  useEffect(() => {
    if (!moves) return;
    const step = (toValue: number) =>
      Animated.timing(v, {
        toValue,
        duration: ms,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: Platform.OS !== 'web',
      });
    const loop = Animated.loop(Animated.sequence([step(1), step(0)]));
    loop.start();
    return () => loop.stop();
  }, [v, ms, moves]);
  return v;
}

/** The search, the found opponent and the game picker, above every screen of the app. */
export function MatchLayer() {
  const f = useMatchFinder();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  if (!f) return null;
  const { state } = f;
  const invite = f.party?.invites.find((i) => !f.later.includes(i.id));
  const call = partyCall(f);
  const big = f.looking && !f.small && !!state && state.status !== 'matched';
  return (
    <>
      <Modal
        visible={big}
        transparent
        animationType="fade"
        onRequestClose={() =>
          state?.status === 'offered' ? void f.answer(false) : f.setSmall(true)
        }
      >
        <View style={styles.back}>
          {big && state ? (
            state.offer ? (
              <OfferCard
                key={`${state.offer.offerId}:${state.offer.game}`}
                state={state}
                onAnswer={f.answer}
              />
            ) : (
              <Searching state={state} />
            )
          ) : null}
        </View>
      </Modal>
      {f.looking && f.small ? (
        <View style={[styles.pillWrap, { bottom: insets.bottom + 76 }]} pointerEvents="box-none">
          <LinearGradient
            colors={[STAGE[0], STAGE[2]]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.pill}
            testID="match-pill"
          >
            <Pressable
              onPress={() => f.setSmall(false)}
              accessibilityRole="button"
              accessibilityLabel="Finding an opponent. Open the search"
              style={styles.pillText}
            >
              <Ionicons name="search" size={16} color="#fff" />
              <Text variant="label" style={styles.white}>
                Finding an opponent
              </Text>
              <PillClock state={state} />
            </Pressable>
            <Pressable
              onPress={() => void f.cancel()}
              accessibilityRole="button"
              accessibilityLabel="Stop looking"
              hitSlop={8}
              style={styles.pillX}
            >
              <Ionicons name="close" size={18} color="#fff" />
            </Pressable>
          </LinearGradient>
        </View>
      ) : null}
      {/* One column at the top: these never lie on each other. */}
      {f.duels?.open.length || f.begun || invite || call ? (
        <View style={[styles.top, { top: insets.top + 60 }]} pointerEvents="box-none">
          {[
            ...(f.duels?.open ?? []).filter((x) => !x.mine).slice(0, 2),
            ...(f.duels?.open ?? []).filter((x) => x.mine).slice(0, 1),
          ].map((x) => (
            <ChallengeCard key={x.id} challenge={x} serverNow={f.duels!.serverNow} />
          ))}
          {f.begun ? (
            <LinearGradient colors={STAGE} style={styles.begun} testID="match-begun">
              <Text variant="bodyStrong" style={styles.white}>
                {anyGameById(f.begun.game)?.emoji} Your challenge was accepted!{' '}
                {hubGameTitle(f.begun.game)} has started
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <StageButton
                  solid
                  title="Play now"
                  onPress={() => {
                    const id = f.begun!.roomId;
                    f.setBegun(null);
                    openMatchRoom(id);
                  }}
                  testID="match-begun-play"
                />
                <StageButton title="Later" onPress={() => f.setBegun(null)} />
              </View>
            </LinearGradient>
          ) : null}
          {invite ? <PartyInviteCard key={invite.id} invite={invite} /> : null}
          {call ? <PartyCallCard party={call} /> : null}
        </View>
      ) : f.waitingFor && !f.looking ? (
        <Waiting key={f.waitingFor.key ?? f.waitingFor.game} waiting={f.waitingFor} />
      ) : null}
      {f.watching ? <WatchScreen roomId={f.watching} onClose={() => f.setWatching(null)} /> : null}
      {f.profile ? (
        <GamingProfileSheet
          key={f.profile.key ?? 'me'}
          player={f.profile.key}
          section={f.profile.section}
          onClose={() => f.setProfile(null)}
        />
      ) : null}
      {f.asking ? (
        <GamePicker
          section={f.asking.section}
          title={`Challenge ${f.asking.player.name}`}
          any={false}
          first={[f.asking.player.game, ...f.asking.player.likes].filter((g): g is string => !!g)}
          onClose={() => f.setAsking(null)}
          onPick={(g) => g && void f.ask(f.asking!.player, g)}
        />
      ) : null}
      {f.error ? (
        <View style={[styles.pillWrap, { bottom: insets.bottom + 76 }]} pointerEvents="none">
          <View style={[styles.note, { backgroundColor: theme.colors.danger }]}>
            <Text variant="label" style={styles.white} accessibilityLiveRegion="polite">
              {f.error}
            </Text>
          </View>
        </View>
      ) : null}
      {f.picking ? (
        <GamePicker
          section={f.picking}
          onClose={() => f.choose(null)}
          onPick={(game) => {
            const section = f.picking!;
            f.choose(null);
            void f.find({ game, section });
          }}
        />
      ) : null}
    </>
  );
}

function PillClock({ state }: { state: MatchFinder | null }) {
  const now = useServerClock(state?.serverNow ?? Date.now(), 1000);
  return state?.since ? (
    <Text variant="label" style={styles.white}>
      {clockText(now - state.since)}
    </Text>
  ) : null;
}

/** A button on the coloured stage. */
export function StageButton({
  title,
  icon,
  onPress,
  solid,
  disabled,
  testID,
}: {
  title: string;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  solid?: boolean;
  disabled?: boolean;
  testID?: string;
}) {
  const ink = solid ? '#4F46E5' : '#fff';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      testID={testID}
      style={({ pressed }) => [
        styles.btn,
        solid ? styles.solid : styles.line,
        { opacity: disabled ? 0.6 : pressed ? 0.85 : 1 },
      ]}
    >
      {icon ? <Ionicons name={icon} size={20} color={ink} /> : null}
      <Text variant="bodyStrong" style={{ color: ink }}>
        {title}
      </Text>
    </Pressable>
  );
}

function Searching({ state }: { state: MatchFinder }) {
  const f = useMatchFinder()!;
  const now = useServerClock(state.serverNow, 1000);
  const pulse = usePulse();
  const g = state.game ? anyGameById(state.game) : null;
  const time = state.since ? now - state.since : 0;
  return (
    <LinearGradient
      colors={STAGE}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.stage}
      testID="match-searching"
    >
      <View style={styles.radar}>
        <Animated.View
          style={[
            styles.ring,
            {
              opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0.1] }),
              transform: [
                { scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1.15] }) },
              ],
            },
          ]}
        />
        <View style={styles.core}>
          <Text style={{ fontSize: 46, lineHeight: 58 }}>{g?.emoji ?? '🎲'}</Text>
        </View>
      </View>
      <Text variant="title" style={styles.white}>
        {g?.title ?? (state.roulette ? 'Roulette' : 'Any game')}
      </Text>
      <Text style={[styles.white, styles.center]} accessibilityLiveRegion="polite">
        {state.note === 'declined'
          ? 'They could not play now. Looking for somebody else…'
          : state.note === 'expired'
            ? 'No answer. Looking for somebody else…'
            : 'Looking for somebody to play with you…'}
      </Text>
      <View style={styles.facts}>
        <Fact text={`⏱ ${clockText(time)}`} />
        <Fact
          text={
            state.waiting
              ? `${state.waiting} other player${state.waiting === 1 ? '' : 's'} waiting`
              : state.others
                ? `${state.others} waiting for another game: you meet in a moment`
                : 'Nobody else is waiting right now'
          }
        />
      </View>
      {time > 15_000 ? (
        <Text variant="meta" style={[styles.white, styles.center]}>
          Look around or play the computer meanwhile. We keep looking and tell you the moment
          somebody is there.
        </Text>
      ) : null}
      <StageButton
        solid
        title="Keep looking in the background"
        icon="search"
        onPress={() => f.setSmall(true)}
        testID="match-minimise"
      />
      {state.game && time > 8_000 ? (
        <StageButton
          title="Any game is fine"
          icon="dice"
          onPress={() => void f.find({ game: null, section: sectionOfGame(state.game!) })}
        />
      ) : null}
      <StageButton
        title="Cancel"
        icon="close"
        onPress={() => void f.cancel()}
        testID="match-cancel"
      />
    </LinearGradient>
  );
}
function Fact({ text }: { text: string }) {
  return (
    <View style={styles.fact}>
      <Text variant="label" style={styles.white}>
        {text}
      </Text>
    </View>
  );
}

function OfferCard({
  state,
  onAnswer,
}: {
  state: MatchFinder;
  onAnswer: (accept: boolean, swap?: boolean) => Promise<void>;
}) {
  const offer = state.offer!;
  const now = useServerClock(state.serverNow);
  const [busy, setBusy] = useState(false);
  const g = anyGameById(offer.game);
  const total = useRef(Math.max(1, offer.expiresAt - state.serverNow)).current;
  const left = Math.max(0, offer.expiresAt - now);
  const secs = Math.ceil(left / 1000);
  useMatchRing(`match:${offer.offerId}`, !offer.accepted);
  const go = async (accept: boolean, swap = false) => {
    setBusy(true);
    try {
      await onAnswer(accept, swap);
    } finally {
      setBusy(false);
    }
  };
  return (
    <LinearGradient
      colors={STAGE}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.stage}
      testID="match-offer"
    >
      <Text variant="title" style={styles.white} accessibilityLiveRegion="assertive">
        Opponent found!
      </Text>
      <Text variant="heading" style={styles.white}>
        {g?.emoji} {g?.title}
      </Text>
      {offer.yourGame || offer.theirGame ? (
        <Text variant="meta" style={[styles.white, styles.center]}>
          {offer.yourGame
            ? `They want ${g?.title}. You asked for ${hubGameTitle(offer.yourGame)}.`
            : `They asked for ${hubGameTitle(offer.theirGame!)}, your game is on the table.`}
        </Text>
      ) : null}
      <View style={styles.versus}>
        <Side card={offer.me} label="You" ready={offer.accepted} />
        <Text style={styles.vs}>VS</Text>
        <Side card={offer.them} label={offer.them.name} ready={offer.theyAccepted} />
      </View>
      <View style={styles.track} accessibilityLabel={`${secs} seconds to answer`}>
        <View style={[styles.bar, { width: `${Math.min(100, (left / total) * 100)}%` }]} />
      </View>
      {offer.accepted ? (
        <Text variant="bodyStrong" style={[styles.white, styles.center]} testID="match-accepted">
          You’re ready! Waiting for {offer.them.name}… {secs}s
        </Text>
      ) : (
        <>
          <StageButton
            solid
            title={`Accept · ${secs}s`}
            icon="checkmark"
            disabled={busy}
            onPress={() => void go(true)}
            testID="match-accept"
          />
          {offer.yourGame ? (
            <StageButton
              title={`Ask for ${hubGameTitle(offer.yourGame)}`}
              icon="swap-horizontal"
              disabled={busy}
              onPress={() => void go(true, true)}
              testID="match-swap"
            />
          ) : null}
          <StageButton
            title="Someone else"
            icon="play-skip-forward"
            disabled={busy}
            onPress={() => void go(false)}
            testID="match-decline"
          />
        </>
      )}
    </LinearGradient>
  );
}
function Side({ card, label, ready }: { card: PlayerCard; label: string; ready: boolean }) {
  return (
    <View style={styles.side}>
      <View>
        <PlayerFace avatar={card.avatar} name={label} size={82} />
        {ready ? (
          <View style={styles.ready}>
            <Ionicons name="checkmark" size={16} color="#fff" />
          </View>
        ) : null}
      </View>
      <Text variant="heading" style={[styles.white, styles.center]} numberOfLines={2}>
        {label}
      </Text>
      <Fact text={rankStep('games', card.record.tier).title} />
      <Text variant="meta" style={[styles.white, styles.center]}>
        {recordLine(card.record)}
      </Text>
    </View>
  );
}

/** Somebody real is waiting for an opponent, and you are free. */
function Waiting({
  waiting: w,
}: {
  waiting: { game: string | null; name?: string; key?: string; roomId?: string };
}) {
  const f = useMatchFinder()!;
  const { theme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const g = w.game ? anyGameById(w.game) : null;
  const close = useRef(f.dismissWaiting);
  close.current = f.dismissWaiting;
  useEffect(() => {
    const id = setTimeout(() => close.current(), 20_000);
    return () => clearTimeout(id);
  }, []);
  return (
    <View
      style={[
        styles.waiting,
        { top: insets.top + 60, backgroundColor: c.surfaceRaised, borderColor: c.accent },
      ]}
      accessibilityLiveRegion="polite"
      testID="match-waiting-banner"
    >
      <Text style={{ fontSize: 28 }}>{g?.emoji ?? '🎲'}</Text>
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">
          {w.name ?? 'A player'}{' '}
          {w.roomId ? 'needs players for a battle' : 'is looking for an opponent'}
        </Text>
        <Text variant="meta" tone="muted">
          {g?.title ?? 'Any game'}. {f.solo ? 'Your game is saved. ' : ''}
          {w.roomId ? 'Join now?' : 'Play them now?'}
        </Text>
        <View style={{ flexDirection: 'row', gap: 16, paddingTop: 6 }}>
          <Pressable
            onPress={() =>
              void (w.roomId
                ? f.join({ roomId: w.roomId })
                : f.find({ game: w.game, ...(w.key ? { wants: w.key } : {}) }))
            }
            accessibilityRole="button"
            hitSlop={8}
            testID="match-waiting-play"
          >
            <Text variant="bodyStrong" tone="accent">
              Play
            </Text>
          </Pressable>
          <Pressable onPress={f.dismissWaiting} accessibilityRole="button" hitSlop={8}>
            <Text tone="muted">Not now</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const FIRST = ['chess', 'ludo', 'tictactoe', 'fourinrow', 'checkers', 'rps', 'quiz', 'dominoes'];

/** Pick a game to play against somebody. */
export function GamePicker({
  section,
  title = 'What do you want to play?',
  any = true,
  games = MATCH_GAMES[section],
  first,
  onPick,
  onClose,
}: {
  section: MatchSection;
  title?: string;
  /** Offer "Any game". */
  any?: boolean;
  games?: HubGame[];
  /** Shown on top: what the other one likes. */
  first?: string[];
  onPick: (game: string | null) => void;
  onClose: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState('');
  // Games where you move against each other come first, then the races.
  const rows = useMemo(() => {
    const rank = (g: HubGame) => (FIRST.includes(g.id) ? FIRST.indexOf(g.id) : FIRST.length);
    const list = games.filter((g) => g.title.toLowerCase().includes(q.trim().toLowerCase()));
    const turns = list.filter((g) => !isRaceGame(g)).sort((a, b) => rank(a) - rank(b));
    const races = list.filter(isRaceGame);
    const out: ({ head: string; sub?: string } | { game: HubGame; liked?: boolean })[] = [];
    const liked = q
      ? []
      : [...new Set(first)].flatMap((id) => games.find((g) => g.id === id) ?? []);
    if (liked.length)
      out.push({ head: 'They like' }, ...liked.map((game) => ({ game, liked: true })));
    if (turns.length) out.push({ head: 'Move by move' }, ...turns.map((game) => ({ game })));
    if (races.length)
      out.push(
        { head: 'Race for the best score', sub: 'You both get exactly the same round.' },
        ...races.map((game) => ({ game })),
      );
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [games, q, first?.join()]);
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View
        style={{ flex: 1, backgroundColor: c.background, paddingTop: insets.top + space.md }}
        testID="match-picker"
      >
        <View style={styles.pickHead}>
          <Text variant="title" style={{ flex: 1 }}>
            {title}
          </Text>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close"
            hitSlop={10}
          >
            <Ionicons name="close" size={26} color={c.text} />
          </Pressable>
        </View>
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={`Search ${games.length} games`}
          placeholderTextColor={c.textSubtle}
          accessibilityLabel="Search games"
          style={[
            styles.search,
            { color: c.text, borderColor: c.border, backgroundColor: c.surface },
          ]}
        />
        <FlatList
          data={rows}
          keyExtractor={(r) => ('game' in r ? `${r.liked ? 'liked:' : ''}${r.game.id}` : r.head)}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: space.lg, gap: 8, paddingBottom: insets.bottom + 40 }}
          ListHeaderComponent={
            any && !q ? (
              <Pressable onPress={() => onPick(null)} accessibilityRole="button" testID="pick-any">
                <LinearGradient
                  colors={STAGE}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.any}
                >
                  <Text style={{ fontSize: 30 }}>🎲</Text>
                  <View style={{ flex: 1 }}>
                    <Text variant="heading" style={styles.white}>
                      Any game
                    </Text>
                    <Text variant="meta" style={styles.white}>
                      The quickest way to an opponent
                    </Text>
                  </View>
                </LinearGradient>
              </Pressable>
            ) : undefined
          }
          ListEmptyComponent={
            <Text tone="muted" style={[styles.center, { padding: space.xl }]}>
              No game with this name
            </Text>
          }
          renderItem={({ item }) =>
            'game' in item ? (
              <Pressable
                onPress={() => onPick(item.game.id)}
                accessibilityRole="button"
                testID={`pick-${item.game.id}`}
                style={({ pressed }) => [
                  styles.pick,
                  {
                    borderColor: c.border,
                    backgroundColor: pressed ? alpha(c.accent, 0.12) : c.surface,
                  },
                ]}
              >
                <Text style={{ fontSize: 26 }}>{item.game.emoji}</Text>
                <Text variant="bodyStrong" style={{ flex: 1 }}>
                  {item.game.title}
                </Text>
                <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
              </Pressable>
            ) : (
              <View style={{ paddingTop: space.md }}>
                <Text variant="heading">{item.head}</Text>
                {item.sub ? (
                  <Text variant="meta" tone="muted">
                    {item.sub}
                  </Text>
                ) : null}
              </View>
            )
          }
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  begun: { borderRadius: 22, padding: space.lg, gap: 12 },
  white: { color: '#fff' },
  center: { textAlign: 'center' },
  top: {
    position: 'absolute',
    left: 12,
    right: 12,
    gap: 8,
    maxWidth: 480,
    alignSelf: 'center',
    zIndex: 60,
  },
  back: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.lg,
    backgroundColor: 'rgba(2,6,23,0.72)',
  },
  stage: {
    width: '100%',
    maxWidth: 440,
    borderRadius: 28,
    padding: space.xl,
    alignItems: 'center',
    gap: space.md,
  },
  radar: { width: 150, height: 150, alignItems: 'center', justifyContent: 'center' },
  ring: {
    position: 'absolute',
    width: 150,
    height: 150,
    borderRadius: 75,
    borderWidth: 3,
    borderColor: '#fff',
  },
  core: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  facts: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  fact: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
    backgroundColor: 'rgba(0,0,0,0.22)',
  },
  btn: {
    alignSelf: 'stretch',
    minHeight: 50,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: space.lg,
  },
  solid: { backgroundColor: '#fff' },
  line: { borderWidth: 1, borderColor: 'rgba(255,255,255,0.5)' },
  versus: { flexDirection: 'row', alignItems: 'flex-start', alignSelf: 'stretch', gap: 6 },
  vs: { color: '#fff', fontSize: 28, lineHeight: 34, fontWeight: '900', marginTop: 24 },
  side: { flex: 1, alignItems: 'center', gap: 6 },
  ready: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#059669',
    borderWidth: 2,
    borderColor: '#fff',
  },
  track: {
    alignSelf: 'stretch',
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.25)',
  },
  bar: { height: 8, borderRadius: 4, backgroundColor: '#fff' },
  pillWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 6,
    gap: 8,
    elevation: 8,
  },
  pillText: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 34 },
  pillX: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  note: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9, maxWidth: '90%' },
  waiting: {
    position: 'absolute',
    left: 12,
    right: 12,
    flexDirection: 'row',
    gap: 12,
    padding: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
    elevation: 10,
  },
  pickHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg },
  search: {
    marginHorizontal: space.lg,
    marginTop: space.md,
    height: 46,
    flexShrink: 0,
    borderWidth: 1,
    borderRadius: 23,
    paddingHorizontal: 18,
    fontSize: 16,
  },
  any: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: radius.lg,
    padding: space.lg,
  },
  pick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
});
