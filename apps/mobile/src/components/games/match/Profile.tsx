import { anyGameById, hubGameTitle, type GamingProfile } from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { rankStep } from '../../../lib/playerRanks';
import { lastPlayed, useGamesApi } from '../../../lib/gamesHub';
import { useMatchFinder, type MatchSection } from '../../../lib/matchFinder';
import { radius, space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';
import { Text } from '../../Text';
import { Sheet } from './Battle';
import { STAGE, StageButton } from './MatchLayer';
import { LABEL } from './Online';
import { PlayerCard } from '../PlayerCard';
import { Medal } from '../Prize';
import { PlayerFace, recordLine } from './PlayerFace';

const RESULT = {
  win: { name: 'Won', color: '#047857' },
  loss: { name: 'Lost', color: '#B91C1C' },
  draw: { name: 'Draw', color: '#076340' },
};

/** The gaming profile (docs/multiplayer.md → Gaming profile): what a player did, by player name. */
export function GamingProfileSheet({
  player,
  section,
  onClose,
}: {
  /** Somebody from one of your lists; null: you. */
  player: string | null;
  section: MatchSection;
  onClose: () => void;
}) {
  const api = useGamesApi();
  const f = useMatchFinder();
  const { theme } = useTheme();
  const c = theme.colors;
  const [p, setP] = useState<GamingProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [invited, setInvited] = useState(false);
  useEffect(() => {
    let live = true;
    void api.match
      .profile(player)
      .then((x) => live && setP(x))
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [api, player]);
  const invite = async () => {
    setBusy(true);
    setError(null);
    try {
      f?.setParty(await api.match.partyInvite({ key: p!.key! }));
      setInvited(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const inParty = f?.party?.party?.members.some((m) => m.key === p?.key);
  const num = (value: string | number, label: string) => (
    <View style={[styles.num, { backgroundColor: c.surfaceRaised }]}>
      <Text variant="title">{value}</Text>
      <Text variant="meta" tone="muted">
        {label}
      </Text>
    </View>
  );
  const actions = p ? (
    <>
      {!p.me && p.open ? (
        <StageButton
          solid
          title="Challenge"
          icon="flash"
          onPress={() => {
            onClose();
            f?.setAsking({
              player: {
                key: p.key!,
                name: p.name,
                avatar: p.avatar,
                state: p.state ?? 'offline',
                game: null,
                likes: p.games.map((g) => g.game),
                open: p.open,
              },
              section,
            });
          }}
        />
      ) : null}
      {!p.me && !inParty ? (
        <StageButton
          title={invited ? 'Invited to your party' : 'Invite to party'}
          icon={invited ? 'checkmark' : 'person-add'}
          disabled={busy || invited}
          onPress={() => void invite()}
        />
      ) : null}
    </>
  ) : null;
  return (
    <Sheet title="Gaming profile" onClose={onClose} testID="gaming-profile">
      {error ? <Text tone="danger">{error}</Text> : null}
      {!p ? (
        error ? null : (
          <Text tone="muted">Opening the profile…</Text>
        )
      ) : (
        <>
          {p.card ? (
            <PlayerCard card={p.card} status={p.state ? LABEL[p.state] : null}>
              {actions}
            </PlayerCard>
          ) : (
            <LinearGradient
              colors={STAGE}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.stage}
            >
              <PlayerFace avatar={p.avatar} name={p.name} size={84} />
              <Text variant="title" style={[styles.white, { textAlign: 'center' }]}>
                {p.name}
              </Text>
              <Text variant="label" style={styles.white}>
                {[p.tier ? rankStep('games', p.tier).title : null, p.state ? LABEL[p.state] : null]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              {actions}
            </LinearGradient>
          )}
          {p.hidden ? (
            <Text tone="muted" style={{ textAlign: 'center' }}>
              This player keeps their results to themselves.
            </Text>
          ) : (
            <>
              <View style={styles.wrap}>
                {num(p.record.played, 'matches')}
                {num(p.record.wins, 'won')}
                {num(p.record.losses, 'lost')}
                {num(p.record.winRate === null ? '–' : `${p.record.winRate}%`, 'win rate')}
              </View>
              <Part title="Favourite games" empty={!p.games.length && 'No rated match yet.'}>
                {p.games.map((g) => (
                  <View key={g.game} style={[styles.row, { borderColor: c.border }]}>
                    <Text style={{ fontSize: 24, lineHeight: 32 }}>
                      {anyGameById(g.game)?.emoji}
                    </Text>
                    <View style={{ flex: 1 }}>
                      <Text variant="bodyStrong" numberOfLines={1}>
                        {hubGameTitle(g.game)}
                      </Text>
                      <Text variant="meta" tone="muted" numberOfLines={1}>
                        {rankStep('games', g.tier).title} · {recordLine(g)}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text variant="bodyStrong">{g.rating}</Text>
                      {g.rank ? (
                        <Text variant="meta" tone="muted">
                          Rank {g.rank}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                ))}
              </Part>
              {p.cups.gold + p.cups.silver + p.cups.bronze ? (
                <Part title="Cups">
                  <Text variant="heading">
                    🥇 {p.cups.gold} 🥈 {p.cups.silver} 🥉 {p.cups.bronze}
                  </Text>
                </Part>
              ) : null}
              <Part
                title={p.badgeCount ? `Badges (${p.badgeCount})` : 'Badges'}
                empty={!p.badges.length && 'No badge yet.'}
              >
                <View style={styles.wrap}>
                  {p.badges.map((b) => (
                    <View
                      key={b.id}
                      style={[styles.badge, { backgroundColor: c.surfaceRaised }]}
                      accessible
                      accessibilityLabel={`${b.title}. ${b.description}`}
                    >
                      <Medal id={b.id} emoji={b.emoji} />
                      <Text variant="meta" style={{ textAlign: 'center', fontWeight: '600' }}>
                        {b.title}
                      </Text>
                    </View>
                  ))}
                </View>
              </Part>
              <Part
                title="Last matches"
                empty={!p.recent.length && 'No match against another player yet.'}
              >
                {p.recent.map((r, i) => (
                  <View key={i} style={[styles.row, { borderColor: c.border }]}>
                    <View style={[styles.result, { backgroundColor: RESULT[r.result].color }]}>
                      <Text variant="label" style={styles.white}>
                        {RESULT[r.result].name}
                      </Text>
                    </View>
                    <Text style={{ flex: 1 }} numberOfLines={1}>
                      {anyGameById(r.game)?.emoji} {hubGameTitle(r.game)}
                      {r.players > 2 ? ` · ${r.players} players` : ''}
                    </Text>
                    <Text variant="meta" tone="muted">
                      {lastPlayed(r.at)}
                    </Text>
                  </View>
                ))}
              </Part>
              {p.me ? (
                <Text variant="meta" tone="muted">
                  Others see this by your player name, never who you played or your real name.
                  Switch “Show me on leaderboards” off in Games to keep your results to yourself.
                </Text>
              ) : null}
            </>
          )}
        </>
      )}
    </Sheet>
  );
}
function Part({
  title,
  empty,
  children,
}: {
  title: string;
  empty?: string | false;
  children?: ReactNode;
}) {
  return (
    <View style={{ gap: 8 }}>
      <Text variant="heading">{title}</Text>
      {empty ? <Text tone="muted">{empty}</Text> : children}
    </View>
  );
}

const styles = StyleSheet.create({
  white: { color: '#fff' },
  stage: { borderRadius: 24, padding: space.lg, gap: 10, alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  num: {
    flexGrow: 1,
    flexBasis: '44%',
    alignItems: 'center',
    borderRadius: radius.lg,
    paddingVertical: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  badge: { width: 96, borderRadius: 16, padding: 10, gap: 6, alignItems: 'center' },
  result: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2 },
});
