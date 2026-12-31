import { DIFFICULTIES, DIFFICULTY_LABELS, HUB_GAME_BY_ID, isLiveGame, practiceNames, type Difficulty } from '@sampledge/contracts'; // prettier-ignore
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { LiveBoard } from '../../components/games/CanvasBoard';
import {
  FullViewBars,
  FullViewButton,
  fullBoard,
  fullContent,
} from '../../components/games/FullView';
import { useFullView } from '../../lib/fullView';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

/** A live game against the computer, on this phone only: nothing is sent and nothing counts. */
function Practice() {
  const { game } = useLocalSearchParams<{ game: string }>();
  const { theme } = useTheme();
  const c = theme.colors;
  const { height } = useWindowDimensions();
  const [full] = useFullView();
  const [level, setLevel] = useState<Difficulty>('easy');
  const [scrollOn, setScrollOn] = useState(true);
  if (!isLiveGame(game)) return null;
  return (
    <Screen edges={full ? ['top', 'bottom'] : ['bottom']}>
      <Stack.Screen options={{ title: `${HUB_GAME_BY_ID[game]!.title}: play with computer` }} />
      <FullViewBars />
      <ScrollView
        contentContainerStyle={full ? fullContent : { padding: space.lg, gap: space.md }}
        scrollEnabled={scrollOn}
        testID="live-practice"
      >
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {DIFFICULTIES.map((d) => (
            <Pressable
              key={d}
              onPress={() => setLevel(d)}
              accessibilityRole="radio"
              accessibilityState={{ checked: d === level }}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: radius.pill,
                borderWidth: 1,
                borderColor: d === level ? c.accent : c.border,
                backgroundColor: d === level ? c.accent : c.surfaceRaised,
              }}
            >
              <Text variant="label" style={{ color: d === level ? c.onAccent : c.text }}>
                {DIFFICULTY_LABELS[d]}
              </Text>
            </Pressable>
          ))}
          <FullViewButton style={{ marginLeft: 'auto' }} />
        </View>
        <View style={full && fullBoard}>
          <LiveBoard
            key={`${level}:${full}`}
            game={game}
            seat={0}
            names={practiceNames(game)}
            practice={level}
            maxHeight={Math.round(height * (full ? 0.74 : 0.58))}
            onHold={(on) => setScrollOn(!on)}
          />
        </View>
        <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
          Games against the computer don’t count for SampCoins or rankings.
        </Text>
      </ScrollView>
    </Screen>
  );
}
export default withSection('games', Practice);
