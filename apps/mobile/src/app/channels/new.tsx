import { Ionicons } from '@expo/vector-icons';
import {
  HUB_CHANNEL_TYPE_INFO,
  HUB_TYPE_VISIBILITY,
  hubDefaultRules,
  uuidv7,
  type HubHome,
  type HubVisibility,
  type SetGroupIconRequest,
} from '@sampledge/contracts';
import { router, Stack } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import Animated, { FadeInRight } from 'react-native-reanimated';
import { Button } from '../../components/Button';
import {
  DetailFields,
  LookFields,
  RuleFields,
  tagsOf,
  type ChannelDraft,
} from '../../components/community/ChannelForm';
import { TYPE_ICON } from '../../components/community/HubBits';
import type { GroupIconDraft } from '../../components/GroupIcon';
import { PeoplePicker } from '../../components/PeoplePicker';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { channelNameError } from '../../lib/access';
import { useDirectory } from '../../state/hooks';
import { useHubActions, useHubRead } from '../../state/useCommunityHub';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';
import { LogoLoader } from '../../components/AnimatedLogo';

const STEPS = ['Kind', 'Details', 'Look', 'Rules', 'People'];
const ACCESS: Record<HubVisibility, string> = {
  open: 'Open: everyone at work can find, read and follow it',
  invite: 'By invitation: only the people you add can see it',
};

/** + in Community Hub: a new channel in short steps, as on the web. */
function NewChannel() {
  const { theme, motion } = useTheme();
  const c = theme.colors;
  const act = useHubActions();
  const people = useDirectory();
  const { data: home } = useHubRead<HubHome>('');
  const clientId = useRef(uuidv7());
  const [step, setStep] = useState(0);
  const [d, setD] = useState<ChannelDraft>({
    type: 'community',
    name: '',
    about: '',
    category: 'other',
    tags: '',
    departmentId: null,
    rules: hubDefaultRules('community'),
    cover: 'indigo',
    coverUrl: null,
  });
  const set = (p: Partial<ChannelDraft>) => setD((x) => ({ ...x, ...p }));
  const [visibility, setVisibility] = useState<HubVisibility>('open');
  const [icon, setIcon] = useState<GroupIconDraft>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [team, setTeam] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!home)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: 'Create a channel' }} />
        <LogoLoader color={c.accent} style={{ marginTop: space.xxl }} />
      </Screen>
    );
  const next = async () => {
    setError(null);
    if (step === 1) {
      const name = d.name.trim();
      const bad = channelNameError(name);
      if (bad) return setError(bad);
      if (home.channels.some((x) => x.name.toLowerCase() === name.toLowerCase()))
        return setError('There is already a channel with that name.');
    }
    if (step < 4) return setStep(step + 1);
    setBusy(true);
    try {
      const made = await act.createChannel({
        clientId: clientId.current,
        type: d.type,
        visibility,
        name: d.name.trim(),
        about: d.about.trim(),
        category: d.category,
        tags: tagsOf(d.tags),
        cover: d.cover,
        coverImageId: d.coverImageId ?? null,
        departmentId: d.type === 'department' ? d.departmentId : null,
        ...(icon ? { icon: icon as SetGroupIconRequest } : {}),
        rules: d.rules,
        memberIds: picked,
        includeTeam: d.type === 'department' && !!d.departmentId && team,
      });
      router.replace({ pathname: '/channels/[id]', params: { id: made.channelId } });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };
  const body =
    step === 0 ? (
      <View style={{ gap: space.md }}>
        {home.create.types.map((t) => (
          <Pressable
            key={t}
            accessibilityRole="button"
            accessibilityLabel={HUB_CHANNEL_TYPE_INFO[t].label}
            accessibilityHint={HUB_CHANNEL_TYPE_INFO[t].hint}
            onPress={() => {
              set({ type: t, rules: hubDefaultRules(t) });
              setVisibility(HUB_TYPE_VISIBILITY[t][0]!);
              setStep(1);
            }}
            style={({ pressed }) => [
              styles.kind,
              {
                backgroundColor: c.surface,
                borderColor: step && d.type === t ? c.accent : c.border,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <View style={[styles.kindIcon, { backgroundColor: alpha(c.accent, 0.14) }]}>
              <Ionicons name={TYPE_ICON[t]} size={22} color={c.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">{HUB_CHANNEL_TYPE_INFO[t].label}</Text>
              <Text variant="label" tone="muted">
                {HUB_CHANNEL_TYPE_INFO[t].hint}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={c.textSubtle} />
          </Pressable>
        ))}
      </View>
    ) : step === 1 ? (
      <DetailFields d={d} set={set} departments={home.departments} />
    ) : step === 2 ? (
      <LookFields d={d} set={set} icon={icon} onIcon={setIcon} />
    ) : (
      <View style={{ gap: space.lg }}>
        <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
          <Text variant="label">Who can see it</Text>
          {HUB_TYPE_VISIBILITY[d.type].map((v) => (
            <Pressable
              key={v}
              onPress={() => setVisibility(v)}
              accessibilityRole="radio"
              accessibilityState={{ checked: visibility === v }}
              aria-checked={visibility === v}
              style={styles.radio}
            >
              <Ionicons
                name={visibility === v ? 'radio-button-on' : 'radio-button-off'}
                size={20}
                color={visibility === v ? c.accent : c.textMuted}
              />
              <Text style={{ flex: 1 }}>{ACCESS[v]}</Text>
            </Pressable>
          ))}
        </View>
        <RuleFields d={d} set={set} />
        {d.type === 'department' && d.departmentId ? (
          <View style={styles.radio}>
            <Text style={{ flex: 1 }}>Add everyone in this department</Text>
            <Switch
              value={team}
              onValueChange={setTeam}
              trackColor={{ true: c.accent }}
              accessibilityLabel="Add everyone in this department"
            />
          </View>
        ) : null}
      </View>
    );
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Create a channel' }} />
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.md, gap: 6 }}>
        <View style={{ flexDirection: 'row', gap: 5 }}>
          {STEPS.map((s, i) => (
            <View
              key={s}
              style={[styles.step, { backgroundColor: i <= step ? c.accent : alpha(c.text, 0.12) }]}
            />
          ))}
        </View>
        <Text variant="label" tone="muted">
          Step {step + 1} of {STEPS.length}: {STEPS[step]}
        </Text>
      </View>
      {step === 4 ? (
        <View style={{ flex: 1, padding: space.lg }}>
          <PeoplePicker
            people={people.filter((p) => p.userId !== home.me.userId)}
            selected={picked}
            onChange={setPicked}
          />
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: space.lg, paddingBottom: 40 }}
          keyboardShouldPersistTaps="handled"
        >
          <Animated.View key={step} entering={motion.base ? FadeInRight.duration(200) : undefined}>
            {body}
          </Animated.View>
        </ScrollView>
      )}
      {error ? (
        <Text tone="danger" accessibilityRole="alert" style={{ paddingHorizontal: space.lg }}>
          {error}
        </Text>
      ) : null}
      {step ? (
        <View style={styles.foot}>
          <Button
            title="Back"
            kind="quiet"
            disabled={busy}
            style={{ flex: 1 }}
            onPress={() => setStep(step - 1)}
          />
          <Button
            title={step === 4 ? 'Create channel' : 'Next'}
            busy={busy}
            style={{ flex: 2 }}
            onPress={() => void next()}
          />
        </View>
      ) : null}
    </Screen>
  );
}
export default withSection('channels', NewChannel);

const styles = StyleSheet.create({
  step: { flex: 1, height: 5, borderRadius: 3 },
  kind: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: space.md,
  },
  kindIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radio: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 },
  foot: { flexDirection: 'row', gap: space.sm, padding: space.lg },
});
