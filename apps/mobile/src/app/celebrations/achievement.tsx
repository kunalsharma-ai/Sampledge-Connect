import {
  ACHIEVEMENT_VISIBILITIES,
  offeredCategories,
  type AchievementList,
  type AchievementVisibility,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Button } from '../../components/Button';
import { AchievementItem } from '../../components/Celebrations';
import { Chips } from '../../components/Chips';
import { HeaderTitleWithHelp } from '../../components/FeatureHelp';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import {
  useCelebrationActions,
  useCelebrationState,
  useCelebrations,
} from '../../state/useCelebrations';
import { radius, space, type as typeScale } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

const VIS: Record<AchievementVisibility, string> = {
  public: 'Everyone',
  connections: 'Connections',
  private: 'Only me',
};
const today = () => new Date().toISOString().slice(0, 10);

/** Add or edit an achievement (milestones the app awarded: only who can see them). */
function AchievementEditor() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { theme } = useTheme();
  const c = theme.colors;
  const { policy } = useCelebrationState();
  const actions = useCelebrationActions();
  const { data } = useCelebrations<AchievementList>('/v1/celebrations/achievements', [
    'achievements',
  ]);
  const editing = id ? data?.items.find((a) => a.id === id) : undefined;
  const cats = offeredCategories(policy);
  const [f, setF] = useState({
    title: '',
    description: '',
    date: today(),
    category: cats[0]?.id ?? 'professional',
    visibility: 'public' as AchievementVisibility,
  });
  useEffect(() => {
    if (editing)
      setF({
        title: editing.title,
        description: editing.description,
        date: editing.date,
        category: editing.category,
        visibility: editing.visibility,
      });
  }, [editing]);
  const milestone = editing && editing.kind !== 'user';
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(f.date) && f.title.trim().length > 0;
  const save = async () => {
    if (milestone) await actions.updateAchievement(editing.id, { visibility: f.visibility });
    else if (editing)
      await actions.updateAchievement(editing.id, {
        title: f.title.trim(),
        description: f.description.trim(),
        date: f.date,
        category: f.category,
        visibility: f.visibility,
      });
    else
      await actions.addAchievement({
        title: f.title.trim(),
        description: f.description.trim(),
        date: f.date,
        category: f.category,
        visibility: f.visibility,
        imageUrl: null,
      });
    router.back();
  };
  const input = [
    typeScale.body,
    styles.input,
    { color: c.text, backgroundColor: c.surfaceSunken, borderColor: c.border },
  ];
  const title = editing ? 'Edit achievement' : 'New achievement';
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen
        options={{
          title,
          headerTitle: () => <HeaderTitleWithHelp title={title} id="celebrations" />,
        }}
      />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 80 }}
        keyboardShouldPersistTaps="handled"
      >
        {milestone ? (
          <>
            <AchievementItem a={editing} policy={policy} />
            <Text variant="body" tone="muted">
              SampConnect recognised this one. You can choose who sees it.
            </Text>
          </>
        ) : (
          <>
            <Text variant="label">Title</Text>
            <TextInput
              value={f.title}
              onChangeText={(v) => setF({ ...f, title: v })}
              maxLength={120}
              placeholder="Promoted to Team Lead"
              placeholderTextColor={c.textSubtle}
              accessibilityLabel="Title"
              style={input}
            />
            <Text variant="label">Category</Text>
            <Chips
              label="Category"
              options={cats.map((x) => ({ key: x.id, label: `${x.emoji} ${x.name}` }))}
              selected={[f.category]}
              onToggle={(v) => setF({ ...f, category: v })}
            />
            <Text variant="label">Date (YYYY-MM-DD)</Text>
            <TextInput
              value={f.date}
              onChangeText={(v) => setF({ ...f, date: v })}
              maxLength={10}
              keyboardType="numbers-and-punctuation"
              accessibilityLabel="Date"
              style={input}
            />
            <Text variant="label">Description</Text>
            <TextInput
              value={f.description}
              onChangeText={(v) => setF({ ...f, description: v })}
              multiline
              maxLength={1000}
              accessibilityLabel="Description"
              style={[input, { minHeight: 90, textAlignVertical: 'top' }]}
            />
          </>
        )}
        <Text variant="label">Who can see it</Text>
        <Chips
          label="Who can see it"
          options={ACHIEVEMENT_VISIBILITIES.map((v) => ({ key: v, label: VIS[v] }))}
          selected={[f.visibility]}
          onToggle={(v) => setF({ ...f, visibility: v })}
        />
        <Button
          title="Save"
          icon="checkmark"
          onPress={() => void save()}
          disabled={!milestone && !valid}
        />
        {editing ? (
          <View>
            <Button
              title="Remove"
              kind="danger"
              icon="trash-outline"
              onPress={() =>
                Alert.alert('Remove this achievement?', undefined, [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Remove',
                    style: 'destructive',
                    onPress: () =>
                      void actions.removeAchievement(editing.id).then(() => router.back()),
                  },
                ])
              }
            />
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 10,
  },
});

export default withSection('celebrations', AchievementEditor);
