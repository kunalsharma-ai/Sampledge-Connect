import {
  ACHIEVEMENT_CATEGORIES,
  BIRTHDAY_THEMES,
  CARD_TEMPLATES,
  MILESTONE_RULES,
  type CelebrationPolicy,
  type CelebrationState,
  type WishReport,
} from '@sampledge/contracts';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Switch, View } from 'react-native';
import { Button } from '../../components/Button';
import { Chips } from '../../components/Chips';
import { HeaderTitleWithHelp } from '../../components/FeatureHelp';
import { Glass } from '../../components/Glass';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useWorkspace } from '../../state/AppProvider';
import { useCelebrationActions, useCelebrations } from '../../state/useCelebrations';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { OwnerOnly } from '../../components/OwnerOnly';
import { withSection } from '../../ui/section';

/**
 * Administration → Celebrations: birthdays, reminders, takeover, wall, card templates,
 * achievement categories, automatic milestones and reported wishes. Custom templates and
 * categories are added on the web; they show here and can be hidden.
 */
function CelebrationsAdminScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const actions = useCelebrationActions();
  const { data } = useCelebrations<CelebrationState>('/v1/celebrations/policy', [
    'policy',
    'prefs',
  ]);
  const { data: reports } = useCelebrations<{ items: WishReport[] }>(
    '/v1/celebrations/admin/reports',
    ['reports'],
  );
  const [draft, setDraft] = useState<CelebrationPolicy | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const blocked = engine.serverActionBlocker();
  useEffect(() => {
    if (data) setDraft(data.policy);
  }, [data]);
  if (!draft) return <Screen edges={['bottom']}>{null}</Screen>;
  const set = (p: Partial<CelebrationPolicy>) => setDraft({ ...draft, ...p });
  const flip = <K extends 'hiddenTemplates' | 'hiddenCategories' | 'disabledMilestones'>(
    k: K,
    id: string,
  ) => {
    const list = draft[k] as string[];
    set({
      [k]: list.includes(id) ? list.filter((x) => x !== id) : [...list, id],
    } as Partial<CelebrationPolicy>);
  };
  const toggle = (label: string, value: boolean, on: (v: boolean) => void, hint?: string) => (
    <View style={styles.row} key={label}>
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{label}</Text>
        {hint ? (
          <Text variant="meta" tone="muted">
            {hint}
          </Text>
        ) : null}
      </View>
      <Switch value={value} onValueChange={on} accessibilityLabel={label} />
    </View>
  );
  const dirty = JSON.stringify(draft) !== JSON.stringify(data?.policy);
  const open = (reports?.items ?? []).filter((r) => r.status === 'open');
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen
        options={{
          title: 'Celebrations',
          headerTitle: () => <HeaderTitleWithHelp title="Celebrations" id="celebrations" />,
        }}
      />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 80 }}>
        <Glass style={{ padding: space.md, gap: space.md }}>
          {toggle(
            'Birthdays',
            draft.birthdaysEnabled,
            (v) => set({ birthdaysEnabled: v }),
            'Reminders, birthday pages and the wishes wall.',
          )}
          {toggle('Remind the day before', draft.notifyDayBefore, (v) =>
            set({ notifyDayBefore: v }),
          )}
          {toggle('Push notifications', draft.pushEnabled, (v) => set({ pushEnabled: v }))}
          {toggle('Birthday Home takeover', draft.takeoverEnabled, (v) =>
            set({ takeoverEnabled: v }),
          )}
          {toggle('Wishes wall', draft.wallEnabled, (v) => set({ wallEnabled: v }))}
          {toggle('Video wishes', draft.videoWishesEnabled, (v) => set({ videoWishesEnabled: v }))}
          {toggle('Achievements on profiles', draft.achievementsEnabled, (v) =>
            set({ achievementsEnabled: v }),
          )}
          {toggle('Automatic milestones', draft.milestonesEnabled, (v) =>
            set({ milestonesEnabled: v }),
          )}
        </Glass>
        <Text variant="label">Reminder time (each person’s local time)</Text>
        <Chips
          label="Reminder time"
          options={[7, 8, 9, 10, 12].map((h) => ({ key: String(h), label: `${h}:00` }))}
          selected={[String(draft.notifyHour)]}
          onToggle={(v) => set({ notifyHour: Number(v) })}
        />
        <Text variant="label">Who hears about a birthday</Text>
        <Chips
          label="Audience"
          options={[
            { key: 'organization', label: 'Everyone in the organization' },
            { key: 'department', label: 'Same department' },
          ]}
          selected={[draft.workAudience]}
          onToggle={(v) => set({ workAudience: v as CelebrationPolicy['workAudience'] })}
        />
        <Text variant="label">Celebration lasts</Text>
        <Chips
          label="Duration"
          options={[24, 48, 72].map((h) => ({
            key: String(h),
            label: h === 24 ? 'One day' : `${h / 24} days`,
          }))}
          selected={[String(draft.celebrationHours)]}
          onToggle={(v) =>
            set({ celebrationHours: Number(v) as CelebrationPolicy['celebrationHours'] })
          }
        />
        <Text variant="label">Birthday themes</Text>
        <Chips
          label="Themes"
          multi
          options={BIRTHDAY_THEMES.map((t) => ({ key: t.id as string, label: t.name }))}
          selected={draft.themes.length ? draft.themes : BIRTHDAY_THEMES.map((t) => t.id)}
          onToggle={(id) => {
            const all = draft.themes.length ? draft.themes : BIRTHDAY_THEMES.map((t) => t.id);
            const next = all.includes(id as never)
              ? all.filter((x) => x !== id)
              : [...all, id as never];
            if (next.length) set({ themes: next });
          }}
        />
        <Text variant="label">Card templates offered</Text>
        <Chips
          label="Templates"
          multi
          options={CARD_TEMPLATES.map((t) => ({ key: t.id as string, label: t.name }))}
          selected={CARD_TEMPLATES.filter((t) => !draft.hiddenTemplates.includes(t.id)).map(
            (t) => t.id,
          )}
          onToggle={(id) => flip('hiddenTemplates', id)}
        />
        <Text variant="label">Achievement categories</Text>
        <Chips
          label="Categories"
          multi
          options={ACHIEVEMENT_CATEGORIES.map((x) => ({
            key: x.id as string,
            label: `${x.emoji} ${x.name}`,
          }))}
          selected={ACHIEVEMENT_CATEGORIES.filter(
            (x) => !draft.hiddenCategories.includes(x.id),
          ).map((x) => x.id)}
          onToggle={(id) => flip('hiddenCategories', id)}
        />
        <Text variant="label">Automatic milestones</Text>
        <Chips
          label="Milestones"
          multi
          options={MILESTONE_RULES.map((m) => ({
            key: m.id as string,
            label: `${m.emoji} ${m.title}`,
          }))}
          selected={MILESTONE_RULES.filter((m) => !draft.disabledMilestones.includes(m.id)).map(
            (m) => m.id,
          )}
          onToggle={(id) => flip('disabledMilestones', id)}
        />
        {note || blocked ? (
          <Text variant="meta" style={{ color: note ? c.success : c.warning }}>
            {note ?? `${blocked} Rules are kept on the server.`}
          </Text>
        ) : null}
        <Button
          title="Save"
          disabled={!dirty || !!blocked}
          onPress={() =>
            void actions.policy(draft).then(() => setNote('Saved. Everyone’s apps update now.'))
          }
        />
        <Text variant="heading">Reported wishes · {open.length}</Text>
        {open.length ? (
          open.map((r) => (
            <Glass key={r.reportId} style={{ padding: space.md, gap: space.sm }}>
              <Text variant="meta" tone="muted">
                {r.reporterName} reported ({r.reason}) a wish by {r.wish.authorName}
              </Text>
              <Text variant="body">{r.wish.text || '🎴 A card'}</Text>
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <Button
                  title="Remove"
                  kind="danger"
                  onPress={() => void actions.resolveReport(r.reportId, 'remove')}
                />
                <Button
                  title="Dismiss"
                  kind="quiet"
                  onPress={() => void actions.resolveReport(r.reportId, 'dismiss')}
                />
              </View>
            </Glass>
          ))
        ) : (
          <Text variant="body" tone="muted">
            Nothing to review.
          </Text>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});

/** Owner only: members and admins can't open it by a link either. */
function CelebrationsAdmin() {
  return (
    <OwnerOnly needs={['tenant.manage']}>
      <CelebrationsAdminScreen />
    </OwnerOnly>
  );
}

export default withSection('admin', CelebrationsAdmin);
