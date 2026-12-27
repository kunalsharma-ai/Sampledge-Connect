import { PROJECT_ROLES, type Project, type ProjectRole } from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { Chips } from '../../components/Chips';
import { PeoplePicker } from '../../components/PeoplePicker';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { PROJECT_ROLE_HINT, PROJECT_ROLE_LABEL } from '../../lib/projects';
import { useWorkspace } from '../../state/AppProvider';
import { useDirectory } from '../../state/hooks';
import { projectPath, useProjects } from '../../state/useProjects';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

/** Adds people to a project, as admins, members or guests. */
function AddToProject() {
  const t = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const project = useProjects().items?.find((p) => p.projectId === id);
  const people = useDirectory();
  const [selected, setSelected] = useState<string[]>([]);
  const [role, setRole] = useState<ProjectRole>('member');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const blocked = engine.serverActionBlocker();

  const add = async () => {
    setBusy(true);
    setError(null);
    let left = selected;
    try {
      for (const u of selected) {
        await engine.workServer<Project>('PUT', projectPath(id, u), { role });
        left = left.filter((x) => x !== u);
      }
      router.back();
    } catch (e) {
      // The ones already added stay added; the rest stay picked for another try.
      setSelected(left);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      engine.events.emit('project', { projectId: id });
      setBusy(false);
    }
  };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: t('Add people') }} />
      <View style={{ flex: 1, paddingHorizontal: space.lg, paddingTop: space.md }}>
        <PeoplePicker
          people={people}
          selected={selected}
          onChange={setSelected}
          exclude={project?.members.map((m) => m.userId) ?? []}
          header={
            <View style={{ gap: 6 }}>
              <Chips
                label={t('Add as')}
                options={PROJECT_ROLES.map((r) => ({ key: r, label: t(PROJECT_ROLE_LABEL[r]) }))}
                selected={[role]}
                onToggle={setRole}
              />
              <Text variant="meta" tone="subtle">
                {t(PROJECT_ROLE_HINT[role])}
              </Text>
              {error || blocked ? (
                <Text variant="meta" tone="danger" accessibilityLiveRegion="polite">
                  {error ?? blocked}
                </Text>
              ) : null}
            </View>
          }
        />
      </View>
      <View style={[styles.footer, { borderTopColor: c.border, backgroundColor: c.background }]}>
        <Button
          title={selected.length ? t('Add {count}', { count: selected.length }) : t('Add')}
          onPress={() => void add()}
          busy={busy}
          disabled={!!blocked || !project?.canManage || !selected.length}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: {
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});

export default withSection('projects', AddToProject);
