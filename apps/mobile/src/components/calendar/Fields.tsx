import { Ionicons } from '@expo/vector-icons';
import {
  CALENDY_COLORS,
  CALENDY_FILE_MAX_BYTES,
  CALENDY_FREQUENCIES,
  CALENDY_MAX_FILES,
  CALENDY_MAX_REMINDERS,
  CALENDY_REMINDER_PRESETS,
  COUNTRY_CODES,
  addDaysYmd,
  calendyReminderLabel,
  countryFlag,
  countryName,
  describeCalendyRepeat,
  type CalendyFile,
  type CalendyPrefs,
  type CalendyRepeat,
} from '@sampledge/contracts';
import * as DocumentPicker from 'expo-document-picker';
import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { openEventFile } from '../../lib/calendarFiles';
import { useWorkspace } from '../../state/AppProvider';
import { useOnline } from '../../state/useWorld';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { DatePick, Pills, Stepper } from '../Calendy';
import { Text } from '../Text';

/** The parts of a form that a personal event and a published one share. */

const FREQ_LABEL = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' };
const FREQ_UNIT = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' };
const WEEK = [
  [1, 'Mon'],
  [2, 'Tue'],
  [3, 'Wed'],
  [4, 'Thu'],
  [5, 'Fri'],
  [6, 'Sat'],
  [0, 'Sun'],
] as const;
const UNITS = [
  { id: 1, label: 'minutes', name: 'minute' },
  { id: 60, label: 'hours', name: 'hour' },
  { id: 1440, label: 'days', name: 'day' },
  { id: 10_080, label: 'weeks', name: 'week' },
];

export function FieldHead({ children }: { children: string }) {
  return (
    <Text variant="overline" tone="subtle" style={{ marginTop: space.sm }}>
      {children}
    </Text>
  );
}

export function FormInput({
  label,
  style,
  ...rest
}: { label: string } & ComponentProps<typeof TextInput>) {
  const c = useTheme().theme.colors;
  return (
    <TextInput
      placeholder={label}
      placeholderTextColor={c.textSubtle}
      accessibilityLabel={label}
      {...rest}
      style={[
        styles.input,
        { color: c.text, borderColor: c.border, backgroundColor: c.surfaceSunken },
        rest.multiline && { minHeight: 80, textAlignVertical: 'top' },
        style,
      ]}
    />
  );
}

export function RepeatFields({
  date,
  value: repeat,
  onChange,
  prefs,
}: {
  date: string;
  value: CalendyRepeat | null;
  onChange: (r: CalendyRepeat | null) => void;
  prefs: Pick<CalendyPrefs, 'weekStart' | 'weekendDays'>;
}) {
  const set = (patch: Partial<CalendyRepeat>) => repeat && onChange({ ...repeat, ...patch });
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const ends = repeat?.endsOn ? 'on' : repeat?.endsAfter ? 'after' : 'never';
  return (
    <>
      <FieldHead>Repeat</FieldHead>
      <Pills
        radio
        label="Repeat"
        options={[
          { id: 'none', label: 'Never' },
          ...CALENDY_FREQUENCIES.map((f) => ({ id: f as string, label: FREQ_LABEL[f] })),
        ]}
        picked={[repeat?.frequency ?? 'none']}
        onToggle={(f) =>
          onChange(
            f === 'none' ? null : { frequency: f as CalendyRepeat['frequency'], interval: 1 },
          )
        }
      />
      {repeat ? (
        <View style={{ gap: space.md }}>
          <View style={styles.line}>
            <Stepper
              value={repeat.interval}
              min={1}
              max={99}
              say={`Every ${repeat.interval === 1 ? '' : `${repeat.interval} `}${FREQ_UNIT[repeat.frequency]}${repeat.interval === 1 ? '' : 's'}`}
              onChange={(interval) => set({ interval })}
            />
          </View>
          {repeat.frequency === 'weekly' ? (
            <Pills
              label="On these days"
              options={WEEK.map(([id, label]) => ({ id: id as number, label }))}
              picked={repeat.weekdays ?? [weekday]}
              onToggle={(d) => {
                const days = repeat.weekdays ?? [weekday];
                const next = days.includes(d) ? days.filter((x) => x !== d) : [...days, d];
                if (next.length) set({ weekdays: next });
              }}
            />
          ) : null}
          <Pills
            radio
            label="Ends"
            options={[
              { id: 'never', label: 'No end' },
              { id: 'on', label: 'Until a date' },
              { id: 'after', label: 'A number of times' },
            ]}
            picked={[ends]}
            onToggle={(k) =>
              set({
                endsOn: k === 'on' ? addDaysYmd(date, 90) : undefined,
                endsAfter: k === 'after' ? 10 : undefined,
              })
            }
          />
          {repeat.endsOn ? (
            <DatePick
              label="Until"
              value={repeat.endsOn}
              min={date}
              prefs={prefs}
              onChange={(endsOn) => set({ endsOn })}
            />
          ) : repeat.endsAfter ? (
            <View style={styles.line}>
              <Stepper
                value={repeat.endsAfter}
                min={2}
                max={999}
                say={`${repeat.endsAfter} times`}
                onChange={(endsAfter) => set({ endsAfter })}
              />
            </View>
          ) : null}
          <Text variant="meta" tone="muted">
            {describeCalendyRepeat(repeat, date)}
          </Text>
        </View>
      ) : null}
    </>
  );
}

export function ReminderFields({
  value,
  onChange,
  allDay,
  label = 'Remind me',
}: {
  value: number[];
  onChange: (m: number[]) => void;
  allDay: boolean;
  label?: string;
}) {
  const [custom, setCustom] = useState<{ n: number; unit: number } | null>(null);
  const toggle = (m: number) => {
    if (value.includes(m)) onChange(value.filter((x) => x !== m));
    else if (value.length < CALENDY_MAX_REMINDERS) onChange([...value, m].sort((a, b) => a - b));
  };
  return (
    <>
      <FieldHead>{label}</FieldHead>
      <Pills
        label={label}
        options={[...new Set([...CALENDY_REMINDER_PRESETS, ...value])]
          .filter((m) => !allDay || m % 1440 === 0 || value.includes(m))
          .sort((a, b) => a - b)
          .map((m) => ({ id: m, label: calendyReminderLabel(m, allDay) }))}
        picked={value}
        onToggle={toggle}
      />
      {custom ? (
        <View style={{ gap: space.sm }}>
          <View style={styles.line}>
            <Stepper
              value={custom.n}
              min={1}
              max={Math.min(99, Math.floor(40_320 / custom.unit))}
              say={`${custom.n} ${UNITS.find((u) => u.id === custom.unit)!.name}${custom.n === 1 ? '' : 's'} before`}
              onChange={(n) => setCustom({ ...custom, n })}
            />
            <Button
              title="Add"
              kind="quiet"
              onPress={() => {
                const m = custom.n * custom.unit;
                if (!value.includes(m)) toggle(m);
                setCustom(null);
              }}
            />
          </View>
          <Pills
            radio
            label="Unit"
            options={UNITS}
            picked={[custom.unit]}
            onToggle={(unit) =>
              setCustom({ unit, n: Math.min(custom.n, Math.floor(40_320 / unit)) })
            }
          />
        </View>
      ) : value.length < CALENDY_MAX_REMINDERS ? (
        <Button
          title="Custom reminder"
          kind="quiet"
          icon="add"
          onPress={() => setCustom({ n: 2, unit: 60 })}
        />
      ) : null}
    </>
  );
}

export function ColorFields({
  value,
  first,
  onChange,
}: {
  value: string;
  first: string;
  onChange: (c: string) => void;
}) {
  const c = useTheme().theme.colors;
  return (
    <View style={styles.colors} accessibilityRole="radiogroup" accessibilityLabel="Colour">
      {[...new Set([first, ...CALENDY_COLORS])].map((x) => (
        <Pressable
          key={x}
          onPress={() => onChange(x)}
          accessibilityRole="radio"
          accessibilityState={{ checked: value === x }}
          accessibilityLabel={`Colour ${x}`}
          style={[
            styles.color,
            { backgroundColor: x, borderColor: value === x ? c.text : 'transparent' },
          ]}
        >
          {value === x ? <Ionicons name="checkmark" size={16} color="#fff" /> : null}
        </Pressable>
      ))}
    </View>
  );
}

/** Documents of an event, each one tap to open. */
export function FileLinks({ files }: { files?: CalendyFile[] }) {
  const { engine } = useWorkspace();
  const c = useTheme().theme.colors;
  const [error, setError] = useState<string | null>(null);
  if (!files?.length) return null;
  return (
    <View style={{ gap: space.xs }}>
      {files.map((f) => (
        <Pressable
          key={f.fileId}
          accessibilityRole="button"
          accessibilityLabel={`Open ${f.fileName}`}
          onPress={() => {
            setError(null);
            void engine
              .calendyFile(f.fileId)
              .then((x) => openEventFile(x, f.fileName, f.mimeType))
              .catch((e: Error) => setError(e.message));
          }}
          style={[styles.file, { borderColor: c.border, backgroundColor: c.surface }]}
        >
          <Ionicons name="document-attach-outline" size={18} color={c.accent} />
          <Text style={{ flex: 1 }} numberOfLines={1}>
            {f.fileName}
          </Text>
          <Text variant="meta" tone="muted">
            {sizeText(f.sizeBytes)}
          </Text>
        </Pressable>
      ))}
      {error ? (
        <Text variant="meta" tone="danger">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
const sizeText = (n: number) =>
  n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`;

export function FilesField({
  value,
  onChange,
}: {
  value: CalendyFile[];
  onChange: (f: CalendyFile[]) => void;
}) {
  const { engine } = useWorkspace();
  const online = useOnline();
  const c = useTheme().theme.colors;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pick = async () => {
    const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
    const a = r.canceled ? null : r.assets[0];
    if (!a) return;
    if ((a.size ?? 0) > CALENDY_FILE_MAX_BYTES) return setError('Files can be up to 10 MB');
    setBusy(true);
    setError(null);
    try {
      const f = await engine.calendyUpload(a.name, a.mimeType ?? 'application/octet-stream', a.uri);
      onChange([...value, f]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <FieldHead>Files</FieldHead>
      {value.map((f) => (
        <View key={f.fileId} style={[styles.file, { borderColor: c.border }]}>
          <Ionicons name="document-attach-outline" size={18} color={c.accent} />
          <Text style={{ flex: 1 }} numberOfLines={1}>
            {f.fileName}
          </Text>
          <Pressable
            onPress={() => onChange(value.filter((x) => x !== f))}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Remove ${f.fileName}`}
          >
            <Ionicons name="close" size={18} color={c.textMuted} />
          </Pressable>
        </View>
      ))}
      {value.length < CALENDY_MAX_FILES ? (
        <Button
          title={online ? 'Add a file' : 'Files need a connection'}
          kind="quiet"
          icon="attach"
          busy={busy}
          disabled={!online}
          onPress={() => void pick()}
        />
      ) : null}
      {error ? (
        <Text variant="meta" tone="danger">
          {error}
        </Text>
      ) : null}
    </>
  );
}

export interface Choice {
  id: string;
  label: string;
}
/** A button that opens a list to choose from, with search when it is long. */
export function ChoiceButton({
  title,
  options,
  value,
  onPick,
  active,
  testID,
}: {
  title: string;
  options: Choice[];
  value?: string;
  onPick: (id: string) => void;
  /** Coloured: it narrows what is shown. */
  active?: boolean;
  testID?: string;
}) {
  const c = useTheme().theme.colors;
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const words = q.trim().toLowerCase();
  const close = () => {
    setOpen(false);
    setQ('');
  };
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${title}: ${options.find((o) => o.id === value)?.label ?? ''}`}
        testID={testID}
        style={[
          styles.choice,
          {
            borderColor: active ? c.accent : c.border,
            backgroundColor: active ? alpha(c.accent, 0.14) : c.surface,
          },
        ]}
      >
        <Text variant="label" numberOfLines={1} style={{ maxWidth: 170 }}>
          {options.find((o) => o.id === value)?.label ?? title}
        </Text>
        <Ionicons name="chevron-down" size={14} color={c.textMuted} />
      </Pressable>
      <Modal
        visible={open}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={close}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: c.background }} edges={['top', 'bottom']}>
          <View style={styles.sheetHead}>
            <Text variant="title">{title}</Text>
            <Pressable
              onPress={close}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <Ionicons name="close" size={24} color={c.text} />
            </Pressable>
          </View>
          {options.length > 14 ? (
            <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
              <FormInput label="Search" value={q} onChangeText={setQ} autoCorrect={false} />
            </View>
          ) : null}
          <FlatList
            data={words ? options.filter((o) => o.label.toLowerCase().includes(words)) : options}
            keyExtractor={(o) => o.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 40 }}
            renderItem={({ item: o }) => (
              <Pressable
                onPress={() => {
                  onPick(o.id);
                  close();
                }}
                accessibilityRole="radio"
                accessibilityLabel={o.label}
                accessibilityState={{ checked: o.id === value }}
                style={[styles.option, { borderColor: c.border }]}
              >
                <Text style={{ flex: 1 }}>{o.label}</Text>
                {o.id === value ? <Ionicons name="checkmark" size={20} color={c.accent} /> : null}
              </Pressable>
            )}
          />
        </SafeAreaView>
      </Modal>
    </>
  );
}

export const COUNTRIES: Choice[] = COUNTRY_CODES.map((c) => ({
  id: c as string,
  name: countryName(c),
}))
  .sort((a, b) => a.name.localeCompare(b.name))
  .map((c) => ({ id: c.id, label: `${countryFlag(c.id)} ${c.name}` }));

/** Countries to add and take away; none = the whole world. */
export function CountriesField({
  label,
  value,
  onChange,
  max = 30,
}: {
  label: string;
  value: string[];
  onChange: (codes: string[]) => void;
  max?: number;
}) {
  const c = useTheme().theme.colors;
  return (
    <View style={{ gap: space.sm }}>
      <FieldHead>{label}</FieldHead>
      <View style={styles.line}>
        {value.map((x) => (
          <Pressable
            key={x}
            onPress={() => onChange(value.filter((y) => y !== x))}
            accessibilityRole="button"
            accessibilityLabel={`Remove ${countryName(x)}`}
            style={[styles.choice, { borderColor: c.border, backgroundColor: c.surfaceRaised }]}
          >
            <Text variant="label">
              {countryFlag(x)} {countryName(x)}
            </Text>
            <Ionicons name="close" size={14} color={c.textMuted} />
          </Pressable>
        ))}
        {value.length < max ? (
          <ChoiceButton
            title="Add a country"
            options={COUNTRIES.filter((x) => !value.includes(x.id))}
            onPick={(x) => onChange([...value, x])}
          />
        ) : null}
      </View>
    </View>
  );
}

export interface Note {
  text: string;
  bad?: boolean;
  action?: { label: string; go: () => void };
}
/** A short word at the bottom about what just happened; it goes away by itself. */
export function NoteBar({ note, onClose }: { note: Note | null; onClose: () => void }) {
  const c = useTheme().theme.colors;
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(onClose, note.action || note.bad ? 7000 : 3500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note]);
  if (!note) return null;
  return (
    <Animated.View
      entering={FadeInDown.duration(180)}
      exiting={FadeOutDown.duration(140)}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[
        styles.note,
        { bottom: insets.bottom + 16, backgroundColor: note.bad ? c.danger : '#111827' },
      ]}
    >
      <Text style={{ color: '#fff', flex: 1 }}>{note.text}</Text>
      {note.action ? (
        <Pressable
          onPress={() => {
            note.action!.go();
            onClose();
          }}
          hitSlop={8}
          accessibilityRole="button"
        >
          <Text variant="bodyStrong" style={{ color: '#FDE68A' }}>
            {note.action.label}
          </Text>
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

/** An icon and a line of text, for the facts of an event. */
export function Fact({
  icon,
  children,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  children: ReactNode;
}) {
  const c = useTheme().theme.colors;
  return (
    <View style={{ flexDirection: 'row', gap: space.sm }}>
      <Ionicons name={icon} size={18} color={c.textMuted} style={{ marginTop: 2 }} />
      <Text style={{ flex: 1 }}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 12,
    fontSize: 15,
  },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  colors: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
  color: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  file: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 11,
  },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: space.lg,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  note: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderRadius: radius.lg,
    paddingHorizontal: space.lg,
    paddingVertical: 13,
    boxShadow: '0 6px 20px rgba(0,0,0,0.3)',
    elevation: 8,
  },
});
