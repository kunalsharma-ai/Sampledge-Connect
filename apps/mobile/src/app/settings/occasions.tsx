import {
  DEFAULT_LAUNCH_GREETING,
  DEFAULT_SEASON_PREFS,
  calendyDate,
  offeredSeasons,
  seasonPeriod,
  type LaunchGreetingPrefs,
  type SeasonPrefs,
} from '@sampledge/contracts';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Button } from '../../components/Button';
import { Pills, SwitchRow } from '../../components/Calendy';
import { Screen } from '../../components/Screen';
import { SeasonScene } from '../../components/SeasonLayer';
import { Text } from '../../components/Text';
import { requestWelcome } from '../../lib/welcome';
import { useActiveSeason, useSeasonStore } from '../../state/seasons';
import { useAppearanceChoice } from '../../state/useAppearanceChoice';
import { DEVICE_ZONE, dayText } from '../../state/useCalendy';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

const short = (d: string) => dayText(d, { day: 'numeric', month: 'short' });

/** Settings → Appearance → Occasion themes and greeting (docs/occasion-themes.md). */
export default function OccasionsScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { appearance, choose } = useAppearanceChoice();
  const store = useSeasonStore();
  const active = useActiveSeason();
  const { width } = useWindowDimensions();
  const cell = (Math.min(width, 720) - space.lg * 2 - space.md) / 2;
  const s: SeasonPrefs = { ...DEFAULT_SEASON_PREFS, ...appearance.season };
  const g: LaunchGreetingPrefs = { ...DEFAULT_LAUNCH_GREETING, ...appearance.launchGreeting };
  const { policy, countries } = store.rules;
  const offered = store.themes ? offeredSeasons(policy) : [];
  const today = calendyDate(new Date(), DEVICE_ZONE);
  const season = (p: Partial<SeasonPrefs>) => choose({ season: { ...s, ...p } });
  const greet = (p: Partial<LaunchGreetingPrefs>) => choose({ launchGreeting: { ...g, ...p } });
  const mode = s.theme === 'auto' || s.theme === 'off' ? s.theme : 'pick';
  return (
    <Screen edges={['bottom']}>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 80 }}>
        <Text variant="heading">Occasion themes</Text>
        {offered.length ? (
          <>
            <Text tone="muted">
              A light festive look around festivals and national days. It never covers or blocks
              anything.
            </Text>
            <Pills
              radio
              label="Occasion themes"
              options={[
                { id: 'auto', label: 'Automatic' },
                { id: 'pick', label: 'I choose' },
                { id: 'off', label: 'Off' },
              ]}
              picked={[mode]}
              onToggle={(v) =>
                season({ theme: v === 'pick' ? (active?.season.id ?? offered[0]!.id) : v })
              }
            />
            <Text variant="meta" tone="muted">
              {mode === 'off'
                ? 'No occasion themes.'
                : active
                  ? `Showing now: ${active.season.emoji} ${active.season.name}`
                  : 'Nothing right now. The next one starts by itself.'}
            </Text>
            <View style={styles.grid}>
              {offered.map((x) => {
                const on = active?.season.id === x.id;
                const period = seasonPeriod(x.id, today, policy, countries[0]);
                return (
                  <Pressable
                    key={x.id}
                    onPress={() => season({ theme: x.id })}
                    testID={`season-${x.id}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: s.theme === x.id }}
                    accessibilityLabel={x.name}
                    style={[
                      styles.card,
                      {
                        width: cell,
                        backgroundColor: c.surface,
                        borderColor: on ? c.accent : c.border,
                        borderWidth: on ? 2 : 1,
                      },
                    ]}
                  >
                    <SeasonScene season={x} motion="off" width={cell} height={118} small />
                    <Text style={{ fontSize: 24, lineHeight: 30 }}>{x.emoji}</Text>
                    <Text variant="label" numberOfLines={2}>
                      {x.name}
                    </Text>
                    <Text variant="meta" tone="muted">
                      {period ? `${short(period.from)} to ${short(period.to)}` : 'Any time'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text variant="bodyStrong">Theme animation</Text>
            <Pills
              radio
              label="Theme animation"
              options={[
                { id: 'full', label: 'Full' },
                { id: 'calm', label: 'Calm' },
                { id: 'off', label: 'Still' },
              ]}
              picked={[s.motion]}
              onToggle={(v) => season({ motion: v as SeasonPrefs['motion'] })}
            />
            <SwitchRow
              title="Match app colours"
              hint="Wear the occasion’s colours while it lasts. Your own colours stay saved and come back after."
              value={s.colours}
              onChange={(on) => season({ colours: on })}
            />
          </>
        ) : (
          <Text tone="muted">Occasion themes are turned off on SampConnect right now.</Text>
        )}
        <Text variant="heading" style={{ marginTop: space.md }}>
          Greeting when SampConnect opens
        </Text>
        <Text tone="muted">
          A short welcome animation with the logo, your name and the time of day. Festivals,
          birthdays and new achievements get their own. Tap anywhere to skip it.
        </Text>
        <Pills
          radio
          label="Greeting when SampConnect opens"
          options={[
            { id: 'open', label: 'Every time' },
            { id: 'daily', label: 'Once a day' },
            { id: 'off', label: 'Off' },
          ]}
          picked={[g.show]}
          onToggle={(v) => greet({ show: v as LaunchGreetingPrefs['show'] })}
        />
        {g.show !== 'off' ? (
          <>
            <Pills
              radio
              label="Greeting animation"
              options={[
                { id: 'full', label: 'Animated' },
                { id: 'calm', label: 'Simple' },
              ]}
              picked={[g.motion]}
              onToggle={(v) => greet({ motion: v as LaunchGreetingPrefs['motion'] })}
            />
            <Button
              title="Show me"
              kind="quiet"
              icon="play"
              onPress={() => requestWelcome('preview')}
            />
            <Button
              title="Show the full introduction"
              kind="quiet"
              icon="sparkles"
              onPress={() => requestWelcome('intro')}
            />
            <SwitchRow
              title="Welcome sound"
              hint="A soft chime with the animation. Quiet while notifications are muted."
              value={!!g.sound}
              onChange={(sound) => greet({ sound })}
            />
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  card: {
    minHeight: 118,
    borderRadius: radius.lg,
    padding: space.md,
    paddingTop: space.lg,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
});
