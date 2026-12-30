import { Ionicons } from '@expo/vector-icons';
import {
  BRAIN_GAMES,
  HUB_GAMES,
  PARTY_MAX,
  anyGameById,
  cleanRoomCode,
  hubGameTitle,
  isPartyCode,
  partySizes,
  roomGame,
  sectionOfGame,
  teamGame,
  type GamingParty,
  type HubGame,
  type MyParty,
  type OnlinePlayer,
  type PartyInvite,
  type PartyInviteRequest,
  type PartyMember,
  type PlayFriend,
} from '@sampledge/contracts';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { AppState, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { confirmThen } from '../../../lib/confirm';
import { useGamesApi } from '../../../lib/gamesHub';
import {
  openMatchRoom,
  useMatchFinder,
  type MatchFinderValue,
  type MatchSection,
} from '../../../lib/matchFinder';
import { radius, space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';
import { PersonAvatar } from '../../Avatar';
import { Button } from '../../Button';
import { Text } from '../../Text';
import { Sheet, roomModeLabel } from './Battle';
import { GamePicker, STAGE, StageButton } from './MatchLayer';
import { DOT, LABEL } from './Online';
import { PlayerFace } from './PlayerFace';

/**
 * Gaming Party on the phone (docs/multiplayer.md → Gaming Party), the same as on the web: people
 * who stay together from one game to the next. Who is in it and what it plays is the server's word.
 */
const ALL = [...HUB_GAMES, ...BRAIN_GAMES] as HubGame[];
/** What this many people can play together, people who know each other or not. */
const partyGames = (section: MatchSection, people: number): HubGame[] =>
  ALL.filter(
    (g) =>
      sectionOfGame(g.id) === section &&
      roomGame(g, false) &&
      partySizes(g, people, teamGame(g)).length > 0,
  );

/** The party when it opened a room you are not in, and you didn't put the call away. */
export function partyCall(f: MatchFinderValue): GamingParty | null {
  const p = f.party?.party;
  const r = p?.room;
  return r && r.status === 'lobby' && !r.joined && r.players < r.max && !f.later.includes(r.roomId)
    ? p!
    : null;
}

/** Every party action: the answer is the newest party, a problem is said once. */
function usePartyActions() {
  const f = useMatchFinder();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setParty = f?.setParty;
  const run = useCallback(
    async (get: () => Promise<MyParty>) => {
      setBusy(true);
      setError(null);
      try {
        setParty?.(await get());
        return true;
      } catch (e) {
        setError((e as Error).message);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [setParty],
  );
  return { run, busy, error };
}

/** `onLeave`: this stands in a sheet, which closes when a game opens. */
export function PartyPanel({ section, onLeave }: { section: MatchSection; onLeave?: () => void }) {
  const api = useGamesApi();
  const f = useMatchFinder();
  const { theme } = useTheme();
  const c = theme.colors;
  const { run, busy, error } = usePartyActions();
  const [code, setCode] = useState('');
  const setParty = f?.setParty;
  // The news normally comes by itself; this also keeps "online" and "playing" fresh.
  useEffect(() => {
    if (!setParty) return;
    const load = () => {
      if (AppState.currentState === 'active')
        void api.match
          .party()
          .then(setParty)
          .catch(() => undefined);
    };
    load();
    const id = setInterval(load, 10_000);
    return () => clearInterval(id);
  }, [api, setParty]);
  const mine = f?.party;
  if (!mine) return <Text tone="muted">Opening your party…</Text>;
  if (mine.party) return <Together party={mine.party} section={section} onLeave={onLeave} />;
  const clean = cleanRoomCode(code);
  return (
    <View style={{ gap: space.md }} testID="party-none">
      {mine.invites.map((i) => (
        <View
          key={i.id}
          style={[styles.row, { borderColor: c.accent, backgroundColor: c.background }]}
        >
          <PlayerFace avatar={i.from.avatar} name={i.from.name} size={42} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong" numberOfLines={1}>
              {i.from.name}
            </Text>
            <Text variant="meta" tone="muted">
              invites you · {people(i.size)}
            </Text>
          </View>
          <Small
            title="Join"
            disabled={busy}
            onPress={() => void run(() => api.match.partyAnswer(i.id, 'accept'))}
          />
          <Icon
            name="close"
            label={`Say no to ${i.from.name}`}
            disabled={busy}
            onPress={() => void run(() => api.match.partyAnswer(i.id, 'decline'))}
          />
        </View>
      ))}
      <Text tone="muted">
        Make a group once and play one game after another together. It stays until you leave it.
      </Text>
      <Button
        title="Start a party"
        icon="people"
        busy={busy}
        onPress={() => void run(() => api.match.partyCreate())}
      />
      <Text variant="label">Have a party code?</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput
          value={code}
          onChangeText={(t) => setCode(t.toUpperCase().slice(0, 12))}
          placeholder="ABCD234"
          placeholderTextColor={c.textSubtle}
          autoCapitalize="characters"
          autoCorrect={false}
          accessibilityLabel="Party code"
          style={[styles.code, { color: c.text, borderColor: c.border }]}
          testID="party-code"
        />
        <Button
          title="Join"
          busy={busy}
          disabled={!isPartyCode(clean)}
          onPress={() => void run(() => api.match.partyJoin(clean))}
        />
      </View>
      {error ? <Text tone="danger">{error}</Text> : null}
    </View>
  );
}
const people = (n: number) => `${n} player${n === 1 ? '' : 's'} in the party`;

function Together({
  party: p,
  section,
  onLeave,
}: {
  party: GamingParty;
  section: MatchSection;
  onLeave?: () => void;
}) {
  const api = useGamesApi();
  const f = useMatchFinder()!;
  const { theme } = useTheme();
  const c = theme.colors;
  const { run, busy, error } = usePartyActions();
  const [box, setBox] = useState<'invite' | MatchSection | null>(null);
  const [game, setGame] = useState<HubGame | null>(null);
  const [copied, setCopied] = useState(false);
  const lead = p.members.some((m) => m.me && m.leader);
  const leader = p.members.find((m) => m.leader);
  const n = p.members.length;
  const start = async (g: HubGame, s: { size: number; teams: boolean }) => {
    setGame(null);
    if (await f.partyPlay({ game: g.id, ...s })) onLeave?.();
  };
  const pick = (id: string | null) => {
    setBox(null);
    const g = id ? anyGameById(id) : null;
    if (!g) return;
    const sizes = partySizes(g, n, teamGame(g));
    if (sizes.length === 1) void start(g, sizes[0]!);
    else setGame(g);
  };
  const r = p.room;
  return (
    <View style={{ gap: space.md }} testID="party">
      {r ? (
        <LinearGradient
          colors={STAGE}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.stage}
        >
          <View style={styles.line}>
            <Text style={{ fontSize: 30, lineHeight: 38 }}>{anyGameById(r.game)?.emoji}</Text>
            <View style={{ flex: 1 }}>
              <Text variant="heading" style={styles.white}>
                {hubGameTitle(r.game)}
              </Text>
              <Text variant="meta" style={styles.white}>
                {r.status === 'active' ? 'Playing now' : `${r.players} of ${r.max} are in the room`}
              </Text>
            </View>
          </View>
          {r.joined || (r.status === 'lobby' && r.players < r.max) ? (
            <StageButton
              solid
              title={r.joined ? 'Go back' : 'Join'}
              icon="enter"
              onPress={() => {
                if (!r.joined) return void f.partyEnter().then((ok) => ok && onLeave?.());
                onLeave?.();
                openMatchRoom(r.roomId);
              }}
              testID="party-enter"
            />
          ) : null}
        </LinearGradient>
      ) : null}
      {p.members.map((m) => (
        <Member
          key={m.key}
          m={m}
          lead={lead}
          busy={busy}
          onOpen={() => {
            onLeave?.();
            f.setProfile({ key: m.me ? null : m.key, section });
          }}
          onAct={(action) => void run(() => api.match.partyMember(m.key, action))}
        />
      ))}
      {p.invited.map((i) => (
        <View key={i.key} style={[styles.row, styles.dashed, { borderColor: c.border }]}>
          <PlayerFace avatar={i.avatar} name={i.name} size={42} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong" numberOfLines={1}>
              {i.name}
            </Text>
            <Text variant="meta" tone="muted">
              Invited…
            </Text>
          </View>
          {lead ? (
            <Icon
              name="close"
              label={`Take the invitation to ${i.name} back`}
              disabled={busy}
              onPress={() => void run(() => api.match.partyMember(i.key, 'remove'))}
            />
          ) : null}
        </View>
      ))}
      {n < PARTY_MAX ? (
        <Button title="Invite" icon="person-add" kind="quiet" onPress={() => setBox('invite')} />
      ) : null}
      {!lead ? (
        <Text tone="muted">{leader?.name} leads the party and picks the game.</Text>
      ) : n > 1 ? (
        <>
          <Button title="Play a game" icon="play" onPress={() => setBox('games')} />
          <Button
            title="Play in Brain Arena"
            icon="bulb"
            kind="quiet"
            onPress={() => setBox('brain')}
          />
        </>
      ) : (
        <Text tone="muted">Invite somebody, then pick the first game.</Text>
      )}
      <View style={styles.line}>
        <View style={{ flex: 1 }}>
          <Text variant="meta" tone="muted">
            Party code
          </Text>
          <Text style={[styles.codeText, { color: c.text }]} selectable testID="party-code-text">
            {p.code}
          </Text>
        </View>
        <Icon
          name={copied ? 'checkmark' : 'copy'}
          label={copied ? 'Code copied' : 'Copy the code'}
          onPress={() => void Clipboard.setStringAsync(p.code).then(() => setCopied(true))}
        />
        <Icon
          name="log-out-outline"
          label="Leave the party"
          disabled={busy}
          onPress={() =>
            confirmThen(
              'Leave this party?',
              n > 1
                ? 'The others stay together. You can come back with the party code or an invitation.'
                : 'You are the last one, so the party ends.',
              'Leave',
              () => void run(() => api.match.partyLeave()),
            )
          }
        />
      </View>
      {error ? <Text tone="danger">{error}</Text> : null}
      {box === 'invite' ? (
        <InviteSheet party={p} section={section} onClose={() => setBox(null)} />
      ) : box ? (
        <GamePicker
          section={box}
          title={`What do the ${n} of you play?`}
          any={false}
          games={partyGames(box, n)}
          onClose={() => setBox(null)}
          onPick={pick}
        />
      ) : null}
      {game ? (
        <Sheet
          title={`${game.emoji} ${game.title}`}
          onClose={() => setGame(null)}
          testID="party-size"
        >
          {partySizes(game, n, teamGame(game)).map((s) => {
            const free = s.size - n;
            return (
              <Button
                key={`${s.size}-${s.teams}`}
                kind={!free && !s.teams ? 'primary' : 'quiet'}
                title={
                  free
                    ? `${roomModeLabel({ mode: s.teams ? 'teams' : 'group', max: s.size })}, ${free} place${free === 1 ? '' : 's'} free`
                    : s.teams
                      ? `Two teams, ${roomModeLabel({ mode: 'teams', max: s.size })}`
                      : 'Just us'
                }
                onPress={() => void start(game, s)}
              />
            );
          })}
          <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
            With free places you can let other players in from the room.
          </Text>
        </Sheet>
      ) : null}
    </View>
  );
}

function Member({
  m,
  lead,
  busy,
  onOpen,
  onAct,
}: {
  m: PartyMember;
  lead: boolean;
  busy: boolean;
  onOpen: () => void;
  onAct: (a: 'remove' | 'lead') => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View
      style={[styles.row, { borderColor: c.border, backgroundColor: c.background }]}
      testID="party-member"
    >
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={m.me ? 'My gaming profile' : `Gaming profile of ${m.name}`}
        style={[styles.line, { flex: 1 }]}
      >
        <View>
          <PlayerFace avatar={m.avatar} name={m.name} size={42} />
          <View
            style={[styles.state, { backgroundColor: DOT[m.state], borderColor: c.background }]}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {m.leader ? '👑 ' : ''}
            {m.me ? 'You' : m.name}
          </Text>
          <Text variant="meta" tone="muted" numberOfLines={1}>
            {m.state === 'playing' && m.game ? `Playing ${hubGameTitle(m.game)}` : LABEL[m.state]}
          </Text>
        </View>
      </Pressable>
      {lead && !m.me ? (
        <>
          <Icon
            name="ribbon-outline"
            label={`Let ${m.name} lead the party`}
            disabled={busy}
            onPress={() => onAct('lead')}
          />
          <Icon
            name="person-remove-outline"
            label={`Take ${m.name} out of the party`}
            disabled={busy}
            onPress={() => onAct('remove')}
          />
        </>
      ) : null}
    </View>
  );
}

function InviteSheet({
  party: p,
  section,
  onClose,
}: {
  party: GamingParty;
  section: MatchSection;
  onClose: () => void;
}) {
  const api = useGamesApi();
  const { theme } = useTheme();
  const c = theme.colors;
  const { run, busy, error } = usePartyActions();
  const [q, setQ] = useState('');
  const [players, setPlayers] = useState<OnlinePlayer[]>([]);
  const [friends, setFriends] = useState<PlayFriend[]>([]);
  const [asked, setAsked] = useState<string[]>([]);
  const word = q.trim();
  useEffect(() => {
    let live = true;
    const load = () =>
      void api.match
        .players(section, word)
        .then((l) => live && setPlayers(l.players))
        .catch(() => undefined);
    const first = setTimeout(load, word ? 300 : 0);
    const id = setInterval(load, 8_000);
    return () => {
      live = false;
      clearTimeout(first);
      clearInterval(id);
    };
  }, [api, section, word]);
  useEffect(() => {
    let live = true;
    void api.match
      .friends()
      .then((f) => live && setFriends(f.people))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api]);
  const inIt = new Set([...p.members, ...p.invited].map((m) => m.key));
  const free = players.filter((x) => !inIt.has(x.key)).slice(0, 20);
  const known = friends
    .filter((x) => !word || x.displayName.toLowerCase().includes(word.toLowerCase()))
    .slice(0, 20);
  const row = (
    key: string,
    face: ReactNode,
    name: string,
    sub: string,
    ask: PartyInviteRequest,
  ) => (
    <View key={key} style={[styles.row, { borderColor: c.border, backgroundColor: c.background }]}>
      {face}
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {name}
        </Text>
        <Text variant="meta" tone="muted" numberOfLines={1}>
          {sub}
        </Text>
      </View>
      {asked.includes(key) ? (
        <Text variant="label" tone="accent">
          Invited
        </Text>
      ) : (
        <Small
          title="Invite"
          disabled={busy}
          onPress={() =>
            void run(() => api.match.partyInvite(ask)).then(
              (ok) => ok && setAsked((a) => [...a, key]),
            )
          }
        />
      )}
    </View>
  );
  return (
    <Sheet title="Invite to your party" onClose={onClose} testID="party-invite-sheet">
      <TextInput
        value={q}
        onChangeText={(t) => setQ(t.slice(0, 40))}
        placeholder="Find a player by name"
        placeholderTextColor={c.textSubtle}
        accessibilityLabel="Find a player by name"
        autoCorrect={false}
        style={[styles.search, { color: c.text, borderColor: c.border }]}
      />
      {error ? <Text tone="danger">{error}</Text> : null}
      <Text variant="bodyStrong">{word ? 'Players' : 'Online now'}</Text>
      {free.length ? (
        free.map((x) =>
          row(
            x.key,
            <PlayerFace avatar={x.avatar} name={x.name} size={40} />,
            x.name,
            LABEL[x.state],
            { key: x.key },
          ),
        )
      ) : (
        <Text tone="muted">
          {word ? 'No player with this name.' : 'No other player is online right now.'}
        </Text>
      )}
      {known.length ? <Text variant="bodyStrong">Your connections</Text> : null}
      {known.map((x) =>
        row(
          x.userId,
          <PersonAvatar userId={x.userId} name={x.displayName} uri={x.avatarUrl} size={40} />,
          x.displayName,
          x.state === 'offline' ? 'Offline: they get a notification' : 'Online',
          { userId: x.userId },
        ),
      )}
      <Text variant="meta" tone="muted">
        Or share the party code {p.code}.
      </Text>
    </Sheet>
  );
}

// ---------------------------------------------------------------- above every screen

/** Somebody invites you into their party. */
export function PartyInviteCard({ invite: i }: { invite: PartyInvite }) {
  const api = useGamesApi();
  const f = useMatchFinder()!;
  const [busy, setBusy] = useState(false);
  const answer = async (a: 'accept' | 'decline' | 'block') => {
    setBusy(true);
    try {
      f.setParty(await api.match.partyAnswer(i.id, a));
    } catch (e) {
      f.say((e as Error).message);
      f.putAway(i.id);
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
      testID="party-invitation"
    >
      <View style={styles.line}>
        <PlayerFace avatar={i.from.avatar} name={i.from.name} size={48} />
        <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
          <Text variant="heading" style={styles.white} numberOfLines={1}>
            {i.from.name}
          </Text>
          <Text style={styles.white}>invites you to a Gaming Party 🎉</Text>
          <Text variant="meta" style={styles.white}>
            {people(i.size)}
          </Text>
        </View>
        <Icon white name="close" label="Later" onPress={() => f.putAway(i.id)} />
      </View>
      <StageButton
        solid
        title="Join"
        icon="checkmark"
        disabled={busy}
        onPress={() => void answer('accept')}
        testID="party-accept"
      />
      <View style={styles.line}>
        <View style={{ flex: 1 }}>
          <StageButton
            title="No, thanks"
            disabled={busy}
            onPress={() => void answer('decline')}
            testID="party-decline"
          />
        </View>
        <Icon
          white
          name="ban"
          label={`Block ${i.from.name}`}
          disabled={busy}
          onPress={() => void answer('block')}
        />
      </View>
    </LinearGradient>
  );
}

/** Your party opened a room and you are not in it. */
export function PartyCallCard({ party: p }: { party: GamingParty }) {
  const f = useMatchFinder()!;
  const r = p.room!;
  return (
    <LinearGradient
      colors={STAGE}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.stage}
      testID="party-call"
    >
      <View style={styles.line}>
        <Text style={{ fontSize: 34, lineHeight: 44 }}>{anyGameById(r.game)?.emoji}</Text>
        <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
          <Text variant="heading" style={styles.white}>
            Your party plays {hubGameTitle(r.game)}
          </Text>
          <Text variant="meta" style={styles.white}>
            {p.members.find((m) => m.leader)?.name} opened the room
          </Text>
        </View>
        <Icon white name="close" label="Not now" onPress={() => f.putAway(r.roomId)} />
      </View>
      <StageButton
        solid
        title="Join"
        icon="enter"
        onPress={() => void f.partyEnter()}
        testID="party-call-join"
      />
    </LinearGradient>
  );
}

function Small({
  title,
  onPress,
  disabled,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      hitSlop={6}
      style={[styles.small, { backgroundColor: c.accent, opacity: disabled ? 0.5 : 1 }]}
    >
      <Text variant="label" style={{ color: c.onAccent }}>
        {title}
      </Text>
    </Pressable>
  );
}
function Icon({
  name,
  label,
  onPress,
  disabled,
  white,
}: {
  name: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  white?: boolean;
}) {
  const { theme } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={[styles.icon, { opacity: disabled ? 0.5 : 1 }]}
    >
      <Ionicons name={name} size={20} color={white ? '#fff' : theme.colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  white: { color: '#fff' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  dashed: { borderStyle: 'dashed' },
  stage: { borderRadius: 22, padding: space.lg, gap: 12 },
  state: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 13,
    height: 13,
    borderRadius: 7,
    borderWidth: 2,
  },
  small: { borderRadius: 999, paddingHorizontal: 14, minHeight: 36, justifyContent: 'center' },
  icon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  code: {
    flex: 1,
    minWidth: 0,
    height: 48,
    borderWidth: 1,
    borderRadius: radius.md,
    textAlign: 'center',
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: 4,
  },
  codeText: { fontSize: 22, lineHeight: 30, fontWeight: '800', letterSpacing: 4 },
  search: { height: 46, borderWidth: 1, borderRadius: 23, paddingHorizontal: 18, fontSize: 16 },
});
