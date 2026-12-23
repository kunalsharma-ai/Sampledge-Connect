import {
  HOLIDAY_COUNTRIES,
  INDIA_REGIONS,
  MOVABLE_DATES_LAST_YEAR,
  SPECIAL_DAY_CATEGORIES,
  featureUsable,
  specialDayDef,
  type CalendyPrefs,
} from '@sampledge/contracts';
import { ScrollView, View } from 'react-native';
import { KindLegend, Pills, Stepper, SwitchRow } from '../../components/Calendy';
import { ConnectivityBanner } from '../../components/Connectivity';
import { Glass } from '../../components/Glass';
import { useMyEntitlements } from '../../components/PlanBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { clockText, useCalendy } from '../../state/useCalendy';
import { space } from '../../theme/themes';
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
  return (
    <Screen edges={['bottom']}>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 80 }}>
        <ConnectivityBanner />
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
          The calendar
        </Text>
        <Glass style={{ paddingHorizontal: space.md }}>
          <SwitchRow
            title="Show my work meetings"
            hint="From Calendar & Meetings"
            value={p.layers.meetings}
            onChange={(on) => set({ layers: { ...p.layers, meetings: on } })}
          />
          <SwitchRow
            title="Show birthdays"
            hint="Of people who share theirs with you"
            value={p.layers.birthdays}
            onChange={(on) => set({ layers: { ...p.layers, birthdays: on } })}
          />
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
    </Screen>
  );
}

export default withSection('my-calendy', CalendySettings);
