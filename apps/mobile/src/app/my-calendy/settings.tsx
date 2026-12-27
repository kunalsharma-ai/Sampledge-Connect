import {
  CALENDY_BACKDROPS,
  CALENDY_LAYERS,
  CALENDY_LOOKS,
  CLOCK_STYLES,
  HOLIDAY_COUNTRIES,
  INDIA_REGIONS,
  MOVABLE_DATES_LAST_YEAR,
  SPECIAL_DAY_CATEGORIES,
  featureUsable,
  specialDayDef,
  timeZoneName,
  type CalendarOrgPolicy,
  type CalendyPrefs,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Button } from '../../components/Button';
import { KindLegend, Pills, Stepper, SwitchRow } from '../../components/Calendy';
import {
  CountriesField,
  NoteBar,
  ReminderFields,
  type Note,
} from '../../components/calendar/Fields';
import { ConnectivityBanner } from '../../components/Connectivity';
import { Glass } from '../../components/Glass';
import { useMyEntitlements } from '../../components/PlanBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { TimeZoneSheet } from '../../components/TimeZoneSheet';
import { useWorkspace } from '../../state/AppProvider';
import { DEVICE_ZONE, clockText, useCalendy } from '../../state/useCalendy';
import { useWorldOptions } from '../../state/useWorld';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const flip = <T,>(l: T[], x: T) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]);

/** My Calendar → Settings. Each change is saved at once and follows you to every device. */
function CalendySettings() {
  const calendy = useCalendy();
  const { e: plan } = useMyEntitlements();
  const p = calendy.prefs;
  const set = (patch: Partial<CalendyPrefs>) => void calendy.actions.prefs(patch);
  const r = p.specialReminders;
  const world = featureUsable(plan, 'calendar.world');
  const c = useTheme().theme.colors;
  const [zones, setZones] = useState(false);
  const look = (patch: Partial<CalendyPrefs['look']>) => set({ look: { ...p.look, ...patch } });
  const clock = (patch: Partial<CalendyPrefs['clock']>) => set({ clock: { ...p.clock, ...patch } });
  return (
    <Screen edges={['bottom']}>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 80 }}>
        <ConnectivityBanner />
        <Text variant="heading">Look</Text>
        <Text variant="bodyStrong">Colours of the clock</Text>
        <View
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}
          accessibilityRole="radiogroup"
          accessibilityLabel="Colours of the clock"
        >
          {CALENDY_LOOKS.map((l) => (
            <Pressable
              key={l.id}
              onPress={() => look({ theme: l.id })}
              accessibilityRole="radio"
              accessibilityLabel={l.label}
              accessibilityState={{ checked: p.look.theme === l.id }}
              style={{ alignItems: 'center', gap: 3 }}
            >
              <View
                style={{
                  borderWidth: 2,
                  borderRadius: 13,
                  padding: 2,
                  borderColor: p.look.theme === l.id ? c.text : 'transparent',
                }}
              >
                <LinearGradient
                  colors={l.colors ?? ['#1E3A8A', '#0EA5E9', '#F59E0B']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={{ width: 84, height: 42, borderRadius: 9 }}
                />
              </View>
              <Text variant="meta">{l.label}</Text>
            </Pressable>
          ))}
        </View>
        <Text variant="bodyStrong">Clock</Text>
        <Pills
          radio
          label="Clock"
          options={CLOCK_STYLES.map((x) => ({ id: x.id, label: x.label }))}
          picked={[p.clock.style]}
          onToggle={(style) => clock({ style })}
        />
        <Text variant="bodyStrong">Background of the calendar</Text>
        <Pills
          radio
          label="Background of the calendar"
          options={CALENDY_BACKDROPS.map((b) => ({
            id: b,
            label: b[0]!.toUpperCase() + b.slice(1),
          }))}
          picked={[p.look.backdrop]}
          onToggle={(backdrop) => look({ backdrop })}
        />
        <Glass style={{ paddingHorizontal: space.md }}>
          <SwitchRow
            title="Compact"
            hint="More on the screen, with less space around it"
            value={p.look.compact}
            onChange={(compact) => look({ compact })}
          />
        </Glass>

        <Text variant="heading" style={{ marginTop: space.md }}>
          Time and dates
        </Text>
        <Text variant="bodyStrong">Hours</Text>
        <Pills
          radio
          label="Hours"
          options={[
            { id: 'auto', label: 'Like this device' },
            { id: '12', label: '12 hours (AM/PM)' },
            { id: '24', label: '24 hours' },
          ]}
          picked={[p.clock.hours as string]}
          onToggle={(hours) => clock({ hours: hours as typeof p.clock.hours })}
        />
        <Text variant="bodyStrong">Dates</Text>
        <Pills
          radio
          label="Dates"
          options={[
            { id: 'auto', label: 'Like this device' },
            { id: 'dmy', label: 'Day, month, year' },
            { id: 'mdy', label: 'Month, day, year' },
            { id: 'ymd', label: 'Year, month, day' },
          ]}
          picked={[p.look.dates as string]}
          onToggle={(dates) => look({ dates: dates as typeof p.look.dates })}
        />
        <Glass style={{ paddingHorizontal: space.md }}>
          <SwitchRow
            title="Follow this device’s time zone"
            hint="Off: always show one time zone, also when you travel"
            value={!p.fixedZone}
            onChange={(on) => set({ fixedZone: on ? null : DEVICE_ZONE })}
          />
        </Glass>
        {p.fixedZone ? (
          <Button
            title={timeZoneName(p.fixedZone)}
            kind="quiet"
            icon="earth-outline"
            onPress={() => setZones(true)}
          />
        ) : null}

        <Text variant="heading" style={{ marginTop: space.md }}>
          Reminders
        </Text>
        <ReminderFields
          label="New events start with"
          allDay={false}
          value={p.defaultReminders}
          onChange={(defaultReminders) => set({ defaultReminders })}
        />
        <Glass style={{ paddingHorizontal: space.md }}>
          <SwitchRow
            title="Email me my reminders too"
            hint="As well as in the app"
            value={p.emailReminders}
            onChange={(emailReminders) => set({ emailReminders })}
          />
        </Glass>
        {world ? (
          <CountriesField
            label="Public events from (none = the whole world)"
            value={p.worldCountries}
            onChange={(worldCountries) => set({ worldCountries })}
          />
        ) : null}
        {world ? <OrgRules /> : null}
        {featureUsable(plan, 'calendar.special_days') ? (
          <>
            <Text variant="heading">Festivals and special days</Text>
            <KindLegend />
            <Glass style={{ paddingHorizontal: space.md }}>
              {SPECIAL_DAY_CATEGORIES.map((c) => (
                <SwitchRow
                  key={c.id}
                  title={c.label}
                  hint={c.hint}
                  left={
                    <View
                      style={{
                        width: 12,
                        height: 12,
                        borderRadius: 6,
                        backgroundColor: c.color,
                      }}
                    />
                  }
                  value={p.categories[c.id] !== false}
                  onChange={(on) => set({ categories: { ...p.categories, [c.id]: on } })}
                />
              ))}
            </Glass>
            <Text variant="bodyStrong">Countries whose holidays you follow</Text>
            <Pills
              label="Countries"
              options={HOLIDAY_COUNTRIES.map((c) => ({ id: c.code, label: `${c.flag} ${c.name}` }))}
              picked={p.countries}
              onToggle={(c) => {
                const next = flip(p.countries, c);
                if (next.length) set({ countries: next });
              }}
            />
            {p.countries.includes('IN') && p.categories.regional !== false ? (
              <>
                <Text variant="bodyStrong">
                  Regions of India ({p.regions.length ? 'only these' : 'all'})
                </Text>
                <Pills
                  label="Regions of India"
                  options={INDIA_REGIONS.map((x) => ({ id: x.id, label: x.label }))}
                  picked={p.regions}
                  onToggle={(x) => set({ regions: flip(p.regions, x) })}
                />
              </>
            ) : null}
            {p.hidden.length ? (
              <>
                <Text variant="bodyStrong">Days you hid (tap to show again)</Text>
                <Pills
                  label="Days you hid"
                  options={p.hidden.map((id) => ({ id, label: specialDayDef(id)?.name ?? id }))}
                  picked={[]}
                  onToggle={(id) => set({ hidden: p.hidden.filter((x) => x !== id) })}
                />
              </>
            ) : null}
            <Text variant="bodyStrong">Tell me about special days</Text>
            <Pills
              radio
              label="Tell me about special days"
              options={[
                { id: 'major', label: 'The big ones' },
                { id: 'all', label: 'All of them' },
                { id: 'off', label: 'Never' },
              ]}
              picked={[r.scope]}
              onToggle={(scope) =>
                set({ specialReminders: { ...r, scope: scope as typeof r.scope } })
              }
            />
            {r.scope !== 'off' ? (
              <>
                <Pills
                  label="When"
                  options={[
                    { id: 7, label: 'A week before' },
                    { id: 1, label: 'The day before' },
                    { id: 0, label: 'On the day' },
                  ]}
                  picked={r.daysBefore}
                  onToggle={(d) => {
                    const next = flip(r.daysBefore, d);
                    if (next.length) set({ specialReminders: { ...r, daysBefore: next } });
                  }}
                />
                <View style={{ alignItems: 'flex-start' }}>
                  <Stepper
                    value={r.hour}
                    min={0}
                    max={23}
                    say={`At ${clockText(`${String(r.hour).padStart(2, '0')}:00`)}`}
                    onChange={(hour) => set({ specialReminders: { ...r, hour } })}
                  />
                </View>
              </>
            ) : null}
          </>
        ) : null}
        <Text variant="heading" style={{ marginTop: space.md }}>
          Calendars shown
        </Text>
        <Text variant="meta" tone="muted">
          Switching one off only hides it. Nothing is deleted.
        </Text>
        <Glass style={{ paddingHorizontal: space.md }}>
          {CALENDY_LAYERS.filter(
            (l) => world || ['personal', 'meetings', 'birthdays', 'journey'].includes(l.id),
          ).map((l) => {
            const id = l.id as keyof typeof p.layers;
            return (
              <SwitchRow
                key={id}
                title={l.label}
                hint={l.hint}
                left={
                  <View
                    style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: l.color }}
                  />
                }
                value={p.layers[id]}
                onChange={(on) => set({ layers: { ...p.layers, [id]: on } })}
              />
            );
          })}
        </Glass>
        <Text variant="bodyStrong">Week starts on</Text>
        <Pills
          radio
          label="Week starts on"
          options={[1, 0, 6].map((d) => ({ id: d, label: DAYS[d]! }))}
          picked={[p.weekStart]}
          onToggle={(d) => set({ weekStart: d as CalendyPrefs['weekStart'] })}
        />
        <Text variant="bodyStrong">Weekend days</Text>
        <Pills
          label="Weekend days"
          options={[1, 2, 3, 4, 5, 6, 0].map((d) => ({ id: d, label: DAYS[d]!.slice(0, 3) }))}
          picked={p.weekendDays}
          onToggle={(d) => set({ weekendDays: flip(p.weekendDays, d) })}
        />
        <Text variant="meta" tone="subtle">
          Festivals that follow the moon are listed up to {MOVABLE_DATES_LAST_YEAR} and can move by
          a day where you live.
        </Text>
      </ScrollView>
      <TimeZoneSheet
        visible={zones}
        value={p.fixedZone ?? DEVICE_ZONE}
        onClose={() => setZones(false)}
        onPick={(fixedZone) => {
          set({ fixedZone });
          setZones(false);
        }}
      />
    </Screen>
  );
}

const RULES = [
  {
    key: 'organization',
    title: 'Events for the whole organization',
    choices: [
      { id: 'admins', label: 'Admins' },
      { id: 'everyone', label: 'Everyone' },
    ],
  },
  {
    key: 'teams',
    title: 'Events for a team or department',
    choices: [
      { id: 'admins', label: 'Admins' },
      { id: 'members', label: 'Its members too' },
    ],
  },
  {
    key: 'public',
    title: 'Public events, outside the organization',
    choices: [
      { id: 'nobody', label: 'Nobody' },
      { id: 'admins', label: 'Admins' },
      { id: 'everyone', label: 'Everyone' },
    ],
  },
] as const;

/** Who may publish in this organization (Super Admins; docs/global-calendar.md). */
function OrgRules() {
  const { engine } = useWorkspace();
  const options = useWorldOptions();
  const [policy, setPolicy] = useState<CalendarOrgPolicy | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  if (!options.data?.canSetPolicy) return null;
  const now = policy ?? options.data.policy;
  const save = async (patch: Partial<CalendarOrgPolicy>) => {
    const next = { ...now, ...patch };
    setPolicy(next);
    try {
      await engine.calendyNow('PUT', '/v1/calendy/world/policy', next);
      setNote({ text: 'Saved for your organization' });
    } catch (e) {
      setPolicy(null);
      setNote({ text: (e as Error).message, bad: true });
    }
  };
  return (
    <View style={{ gap: space.md }} testID="calendy-org-rules">
      <Text variant="heading" style={{ marginTop: space.md }}>
        Who may publish here
      </Text>
      <Text variant="meta" tone="muted">
        For {options.data.organizationName ?? 'your organization'}. Only Super Admins see this.
      </Text>
      {RULES.map((r) => (
        <View key={r.key} style={{ gap: space.sm }}>
          <Text variant="bodyStrong">{r.title}</Text>
          <Pills
            radio
            label={r.title}
            options={[...r.choices] as { id: string; label: string }[]}
            picked={[now[r.key]]}
            onToggle={(id) => void save({ [r.key]: id })}
          />
        </View>
      ))}
      <NoteBar note={note} onClose={() => setNote(null)} />
    </View>
  );
}

export default withSection('my-calendy', CalendySettings);
