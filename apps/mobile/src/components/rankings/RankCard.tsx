import {
  BRAIN_CATEGORY_BY_ID,
  RANKING_INFO,
  type BrainCategoryId,
  type RankingBoardId,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRanking } from '../../lib/rankings';
import { space } from '../../theme/themes';
import { NonRedeemable } from '../rewards/Policy';
import { Text } from '../Text';
import { BOARD_LOOK, Face, PERIOD_WORD, hasPoints, openRankings, rankLine } from './Kit';

/**
 * Your place in this section and who leads it, on top of the section (docs/rankings.md → The
 * card). One tap opens the whole board. Shows nothing where rankings are off or don't load.
 */
export function RankCard({
  board,
  game,
  skill,
  slim = false,
}: {
  board: RankingBoardId;
  game?: string;
  skill?: string;
  /** One line, above a page that needs its room. */
  slim?: boolean;
}) {
  const { data } = useRanking(`card ${board} ${game ?? ''} ${skill ?? ''}`, (api) =>
    api.card({ board, game, skill }),
  );
  if (!data) return null;
  const info = RANKING_INFO[board];
  const what = skill
    ? (BRAIN_CATEGORY_BY_ID[skill as BrainCategoryId]?.short ?? info.title)
    : info.title;
  return (
    <LinearGradient
      colors={BOARD_LOOK[board]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={slim ? styles.slim : styles.card}
      testID={`rank-card-${board}`}
    >
      <Pressable
        onPress={() => openRankings({ board, game, skill })}
        accessibilityRole="button"
        accessibilityLabel={`${what} ranking. ${data.me ? `You are number ${data.me.rank}. ` : ''}${rankLine(data)}. Open`}
        style={styles.body}
      >
        <Text style={slim ? styles.emojiSlim : styles.emoji}>{info.emoji}</Text>
        <View style={{ flex: 1, minWidth: 0 }}>
          {slim ? null : (
            <Text variant="meta" style={styles.white} numberOfLines={1}>
              {what} ranking · {PERIOD_WORD[data.period]}
            </Text>
          )}
          <Text variant={slim ? 'label' : 'title'} style={[styles.white, { fontWeight: '800' }]}>
            {data.me ? `You are #${data.me.rank}` : 'Join the ranking'}
            {data.percent !== null ? ` · Top ${data.percent}%` : ''}
          </Text>
          <Text variant={slim ? 'meta' : 'label'} style={styles.white}>
            {rankLine(data)}
          </Text>
        </View>
        <View style={styles.faces}>
          {data.top.slice(0, 3).map((p, i) => (
            <View key={p.id} style={i ? { marginLeft: -10 } : null}>
              <Face p={p} size={slim ? 28 : 36} />
            </View>
          ))}
        </View>
        <Text style={[styles.white, { fontSize: 22, lineHeight: 28 }]}>›</Text>
      </Pressable>
      {hasPoints(board) && !slim ? (
        <View style={styles.label}>
          <NonRedeemable onColour about={board === 'games' ? 'games' : 'all'} />
        </View>
      ) : null}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 24, overflow: 'hidden' },
  slim: { overflow: 'hidden' },
  body: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    minHeight: 48,
  },
  emoji: { fontSize: 36, lineHeight: 46 },
  emojiSlim: { fontSize: 24, lineHeight: 32 },
  white: { color: '#fff' },
  faces: { flexDirection: 'row' },
  label: { paddingHorizontal: space.md, paddingBottom: space.md, alignItems: 'flex-start' },
});
