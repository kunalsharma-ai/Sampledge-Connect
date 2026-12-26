import { router, usePathname, type Href } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Text } from '../components/Text';
import { CREATE_GROUPS, createActionsFor, type CreateAction } from '../lib/createActions';
import { useFeatureShown } from '../lib/features';
import { voiceSectionOfPath } from '../lib/voiceSection';
import { useApp } from '../state/AppProvider';
import { space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { GradientIcon } from './GradientIcon';
import { PressableScale } from './PressableScale';

/** The actions you can create here, grouped, as tappable 3D icon tiles. */
export function CreateGrid({ onPicked }: { onPicked?: () => void }) {
  const { space: where, sessionState } = useApp();
  const { reducedMotion } = useTheme();
  const path = usePathname();
  const voice = useFeatureShown('voice.hub');
  const actions = createActionsFor(where, sessionState === 'demo').filter(
    (a) => a.id !== 'feedback' || voice,
  );
  const groups = (Object.keys(CREATE_GROUPS) as CreateAction['group'][])
    .map((g) => ({ g, items: actions.filter((a) => a.group === g) }))
    .filter((x) => x.items.length);
  let i = 0;
  return (
    <View style={{ gap: space.lg }}>
      {groups.map(({ g, items }) => (
        <View key={g} style={{ gap: space.sm }}>
          <Text variant="overline" tone="subtle">
            {CREATE_GROUPS[g]}
          </Text>
          <View style={styles.grid}>
            {items.map((a) => (
              <Animated.View
                key={a.id}
                style={styles.cell}
                entering={reducedMotion ? undefined : FadeInDown.delay(30 * i++).springify()}
              >
                <PressableScale
                  haptic
                  onPress={() => {
                    onPicked?.();
                    router.push(
                      (a.id === 'feedback'
                        ? `${a.href}&section=${voiceSectionOfPath(path) ?? ''}`
                        : a.href) as Href,
                    );
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${a.title}. ${a.hint}`}
                  style={styles.tile}
                >
                  <GradientIcon section={a.section} icon={a.icon} size={52} />
                  <Text variant="label" numberOfLines={1} style={{ textAlign: 'center' }}>
                    {a.title}
                  </Text>
                  <Text
                    variant="meta"
                    tone="subtle"
                    numberOfLines={2}
                    style={{ textAlign: 'center', fontSize: 11, lineHeight: 14 }}
                  >
                    {a.hint}
                  </Text>
                </PressableScale>
              </Animated.View>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -space.xs },
  cell: { width: '33.333%', padding: space.xs },
  tile: { alignItems: 'center', gap: 6, paddingVertical: space.sm, paddingHorizontal: 2 },
});
