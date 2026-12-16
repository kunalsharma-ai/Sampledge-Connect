import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Switch, Vibration, View } from 'react-native';
import Animated from 'react-native-reanimated';
import {
  NOTIFICATION_ACCENTS,
  NOTIFICATION_APPEAR_DELAYS,
  NOTIFICATION_BACKGROUNDS,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CORNERS,
  NOTIFICATION_ENTER_ANIMATIONS,
  NOTIFICATION_EXIT_ANIMATIONS,
  NOTIFICATION_FREQUENCIES,
  NOTIFICATION_LOOK_PRESETS,
  NOTIFICATION_PREVIEW_INFO,
  NOTIFICATION_PREVIEW_MODES,
  NOTIFICATION_SPEEDS,
  NOTIFICATION_STACKING,
  NOTIFICATION_STYLE_INFO,
  NOTIFICATION_STYLES,
  NOTIFICATION_TONES,
  NotificationLookSchema,
  QUIET_SCHEDULES_MAX,
  SOUND_PROFILES,
  VIBRATION_PATTERNS,
  VIBRATION_PATTERN_MS,
  isMutedNow,
  previewModeFor,
  shapePreview,
  soundProfilePatch,
  type NotificationCategory,
  type NotificationLook,
  type NotificationPreviewMode,
  type QuietSchedule,
} from '@sampledge/contracts';
import { Glass } from '../../components/Glass';
import { PopupCard } from '../../components/notifications/PopupCard';
import { Screen } from '../../components/Screen';
import { Slider } from '../../components/Slider';
import { Text } from '../../components/Text';
import { studioEvents, sampleFor } from '../../lib/notificationStudio';
import { playOnce } from '../../lib/ringtone';
import { useWorkspace } from '../../state/AppProvider';
import { useNotificationPrefs } from '../../state/useNotificationPrefs';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

type Tab = 'look' | 'text' | 'timing' | 'sounds' | 'quiet';
const TABS: { id: Tab; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'look', label: 'Look', icon: 'color-palette-outline' },
  { id: 'text', label: 'Text', icon: 'eye-outline' },
  { id: 'timing', label: 'Timing', icon: 'time-outline' },
  { id: 'sounds', label: 'Sounds', icon: 'musical-notes-outline' },
  { id: 'quiet', label: 'Mute', icon: 'moon-outline' },
];

/**
 * Notification studio on the phone (docs/notifications.md): pop-up position, size, style,
 * colours, corners and animation; how much they say; timing; sounds, profiles, your own tones
 * and vibration; mute and quiet periods. Live preview on top. Synced with every device.
 */
export default function NotificationStudioScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const [prefs, save] = useNotificationPrefs();
  const [tab, setTab] = useState<Tab>('look');
  const [cat, setCat] = useState<NotificationCategory>('messages');
  const muted = isMutedNow(prefs);
  return (
    <Screen edges={['bottom']}>
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 120 }}
        stickyHeaderIndices={[0]}
      >
        <View style={{ backgroundColor: c.background, paddingBottom: space.sm, gap: space.sm }}>
          <Preview category={cat} />
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Pressable
              onPress={() => {
                const next = NOTIFICATION_CATEGORIES.filter((x) => x.id !== 'calls');
                const i = next.findIndex((x) => x.id === cat);
                setCat(next[(i + 1) % next.length]!.id);
              }}
              style={[styles.btn, { borderColor: c.border, flex: 1 }]}
              accessibilityRole="button"
            >
              <Ionicons name="swap-horizontal" size={16} color={c.text} />
              <Text variant="label">Next kind</Text>
            </Pressable>
            <Pressable
              onPress={() => studioEvents.emit('test', { category: cat, ...sampleFor(cat) })}
              style={[styles.btn, { backgroundColor: c.accent, borderColor: c.accent, flex: 1.4 }]}
              accessibilityRole="button"
              testID="studio-test-popup"
            >
              <Ionicons name="sparkles" size={16} color={c.onAccent} />
              <Text variant="label" tone="onAccent">
                Real test pop-up
              </Text>
            </Pressable>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: space.xs }}
          >
            {TABS.map((t) => {
              const on = tab === t.id;
              return (
                <Pressable
                  key={t.id}
                  onPress={() => setTab(t.id)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  testID={`studio-tab-${t.id}`}
                  style={[
                    styles.tab,
                    { backgroundColor: on ? c.text : c.surfaceRaised, borderColor: c.border },
                  ]}
                >
                  <Ionicons name={t.icon} size={15} color={on ? c.background : c.textMuted} />
                  <Text variant="label" style={{ color: on ? c.background : c.textMuted }}>
                    {t.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
        {muted ? (
          <Glass>
            <View style={[styles.row, { gap: space.sm }]}>
              <Ionicons name="notifications-off" size={18} color="#F59E0B" />
              <Text variant="meta" style={{ flex: 1 }}>
                {prefs.mutedUntil && Date.parse(prefs.mutedUntil) > Date.now()
                  ? `Muted until ${new Date(prefs.mutedUntil).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}`
                  : 'A quiet period is on now'}
                . Priority people still get through.
              </Text>
              {prefs.mutedUntil ? (
                <Pressable onPress={() => save({ mutedUntil: null })} accessibilityRole="button">
                  <Text variant="label" tone="accent">
                    Unmute
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </Glass>
        ) : null}
        {tab === 'look' ? <LookTab /> : null}
        {tab === 'text' ? <TextTab /> : null}
        {tab === 'timing' ? <TimingTab /> : null}
        {tab === 'sounds' ? <SoundsTab /> : null}
        {tab === 'quiet' ? <QuietTab /> : null}
        <WhereItWorks />
      </ScrollView>
    </Screen>
  );
}

function Preview({ category }: { category: NotificationCategory }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [prefs] = useNotificationPrefs();
  const look = prefs.look;
  const [run, setRun] = useState(0);
  const sig = JSON.stringify(look);
  useEffect(() => setRun((r) => r + 1), [sig]);
  const sample = sampleFor(category);
  const text = shapePreview(
    previewModeFor(prefs, category, { isGroup: category === 'groups' }),
    { category, ...sample },
    prefs.content,
  );
  const justify =
    look.position === 'top' ? 'flex-start' : look.position === 'bottom' ? 'flex-end' : 'center';
  return (
    <View
      style={[
        styles.phone,
        { borderColor: c.border, backgroundColor: c.surface, justifyContent: justify },
      ]}
      testID="studio-preview"
    >
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {[0, 1, 2, 3, 4].map((i) => (
          <View key={i} style={[styles.ghost, { top: 18 + i * 34, backgroundColor: c.border }]} />
        ))}
      </View>
      <Animated.View key={run} style={{ padding: space.sm }}>
        <PopupCard
          data={{
            category,
            title: text.title,
            body: text.body,
            count: look.grouping === 'chat' ? 2 : 1,
          }}
          look={look}
          progress={prefs.timing.autoDismiss ? 0.6 : null}
          onClose={() => undefined}
          actions={[
            { label: 'Reply', icon: 'open-outline', onPress: () => undefined },
            { label: 'Mute 1 h', icon: 'notifications-off-outline', onPress: () => undefined },
          ]}
        />
      </Animated.View>
    </View>
  );
}

// -------------------------------------------------------------------------------------------

function Section({
  title,
  hint,
  scope,
  children,
  testID,
}: {
  title: string;
  hint?: string;
  scope?: 'app' | 'push' | 'device';
  children: React.ReactNode;
  testID?: string;
}) {
  return (
    <View style={{ gap: space.xs }} testID={testID}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}>
        <Text variant="bodyStrong">{title}</Text>
        {scope ? <Scope kind={scope} /> : null}
      </View>
      {hint ? (
        <Text variant="meta" tone="muted">
          {hint}
        </Text>
      ) : null}
      <View style={{ marginTop: 4 }}>{children}</View>
    </View>
  );
}

function Scope({ kind }: { kind: 'app' | 'push' | 'device' }) {
  const m = {
    app: { label: 'In the app', color: '#10B981', icon: 'sparkles' as const },
    push: { label: 'Outside the app', color: '#0EA5E9', icon: 'phone-portrait-outline' as const },
    device: {
      label: 'Needs device permission',
      color: '#F59E0B',
      icon: 'settings-outline' as const,
    },
  }[kind];
  return (
    <View style={[styles.scope, { backgroundColor: `${m.color}22` }]}>
      <Ionicons name={m.icon} size={11} color={m.color} />
      <Text style={{ color: m.color, fontSize: 11, fontWeight: '700' }}>{m.label}</Text>
    </View>
  );
}

function Chips<T extends string | number>({
  value,
  options,
  onChange,
  render,
}: {
  value: T;
  options: readonly T[];
  onChange: (v: T) => void;
  render?: (v: T) => string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={styles.chips}>
      {options.map((o) => {
        const on = value === o;
        const label = render ? render(o) : String(o);
        return (
          <Pressable
            key={String(o)}
            onPress={() => onChange(o)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            aria-checked={on}
            style={[
              styles.chip,
              {
                borderColor: on ? c.accent : c.border,
                backgroundColor: on ? c.accent : 'transparent',
              },
            ]}
          >
            <Text variant="meta" tone={on ? 'onAccent' : 'default'}>
              {label.charAt(0).toUpperCase() + label.slice(1)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Toggle({
  title,
  hint,
  value,
  onChange,
}: {
  title: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={styles.row}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong">{title}</Text>
        {hint ? (
          <Text variant="meta" tone="muted">
            {hint}
          </Text>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        accessibilityLabel={title}
        trackColor={{ true: c.accent, false: c.border }}
      />
    </View>
  );
}

function SliderRow({
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit: string;
  onChange: (v: number) => void;
}) {
  return (
    <View style={[styles.row, { gap: space.sm }]}>
      <Text variant="label" style={{ width: 96 }}>
        {label}
      </Text>
      <View style={{ flex: 1 }}>
        <Slider
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={onChange}
          label={label}
          valueText={`${value}${unit}`}
        />
      </View>
      <Text variant="meta" tone="muted" style={{ width: 48, textAlign: 'right' }}>
        {value}
        {unit}
      </Text>
    </View>
  );
}

// -------------------------------------------------------------------------------------------

function LookTab() {
  const [prefs, save] = useNotificationPrefs();
  const { theme } = useTheme();
  const c = theme.colors;
  const look = prefs.look;
  const set = (p: Partial<NotificationLook>) => save({ look: p });
  const defaults = NotificationLookSchema.parse({});
  return (
    <View style={{ gap: space.lg }}>
      <Section title="Quick looks" scope="app">
        <Chips
          value={
            NOTIFICATION_LOOK_PRESETS.find(
              (p) => JSON.stringify({ ...defaults, ...p.look }) === JSON.stringify(look),
            )?.id ?? ''
          }
          options={NOTIFICATION_LOOK_PRESETS.map((p) => p.id)}
          render={(id) => NOTIFICATION_LOOK_PRESETS.find((p) => p.id === id)!.name}
          onChange={(id) =>
            save({
              look: { ...defaults, ...NOTIFICATION_LOOK_PRESETS.find((p) => p.id === id)!.look },
            })
          }
        />
      </Section>
      <Section
        title="Position"
        hint="Where pop-ups appear on screen."
        scope="app"
        testID="look-position"
      >
        <Chips
          value={look.position}
          options={['top', 'middle', 'bottom'] as const}
          onChange={(v) => set({ position: v })}
        />
      </Section>
      <Section title="Size" scope="app">
        <Chips
          value={look.size}
          options={['small', 'medium', 'large', 'custom'] as const}
          onChange={(v) => set({ size: v })}
        />
        {look.size === 'custom' ? (
          <SliderRow
            label="Custom size"
            value={look.scale}
            min={70}
            max={160}
            step={5}
            unit="%"
            onChange={(v) => set({ scale: v })}
          />
        ) : null}
      </Section>
      <Section title="Style" scope="app" testID="look-style">
        <Chips
          value={look.style}
          options={NOTIFICATION_STYLES}
          render={(v) => NOTIFICATION_STYLE_INFO[v].name}
          onChange={(v) => set({ style: v })}
        />
        <Text variant="meta" tone="muted" style={{ marginTop: 6 }}>
          {NOTIFICATION_STYLE_INFO[look.style].description}
        </Text>
      </Section>
      <Section title="Background, transparency and colour" scope="app">
        <Chips
          value={look.background}
          options={NOTIFICATION_BACKGROUNDS}
          onChange={(v) => set({ background: v })}
        />
        <SliderRow
          label="Transparency"
          value={look.opacity}
          min={40}
          max={100}
          step={2}
          unit="%"
          onChange={(v) => set({ opacity: v })}
        />
        <View style={styles.chips}>
          {NOTIFICATION_ACCENTS.map((a) => {
            const on = look.accent === a;
            return (
              <Pressable
                key={a}
                onPress={() => set({ accent: a })}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={
                  a === 'category' ? 'Each kind’s colour' : a === 'theme' ? 'Theme colour' : a
                }
                style={[
                  styles.swatch,
                  {
                    backgroundColor: a.startsWith('#') ? a : a === 'theme' ? c.accent : '#8B5CF6',
                    borderColor: on ? c.text : 'transparent',
                    width: a.startsWith('#') ? 30 : undefined,
                    paddingHorizontal: a.startsWith('#') ? 0 : 10,
                  },
                ]}
              >
                {!a.startsWith('#') ? (
                  <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>
                    {a === 'category' ? 'Per kind' : 'Theme'}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </Section>
      <Section title="Corners" scope="app">
        <Chips
          value={look.corners}
          options={NOTIFICATION_CORNERS}
          onChange={(v) => set({ corners: v })}
        />
      </Section>
      <Section title="Animation" hint="Off when Reduce motion is on." scope="app">
        <Text variant="meta" tone="muted">
          Enter
        </Text>
        <Chips
          value={look.enter}
          options={NOTIFICATION_ENTER_ANIMATIONS}
          onChange={(v) => set({ enter: v })}
        />
        <Text variant="meta" tone="muted" style={{ marginTop: 6 }}>
          Leave
        </Text>
        <Chips
          value={look.exit}
          options={NOTIFICATION_EXIT_ANIMATIONS}
          onChange={(v) => set({ exit: v })}
        />
        <Text variant="meta" tone="muted" style={{ marginTop: 6 }}>
          Speed
        </Text>
        <Chips
          value={look.speed}
          options={NOTIFICATION_SPEEDS}
          onChange={(v) => set({ speed: v })}
        />
      </Section>
      <Section title="Stacking and grouping" scope="app">
        <Chips
          value={look.stacking}
          options={NOTIFICATION_STACKING}
          render={(v) => ({ stack: 'Stack', replace: 'One at a time', pile: 'Pile' })[v]}
          onChange={(v) => set({ stacking: v })}
        />
        {look.stacking !== 'replace' ? (
          <SliderRow
            label="At once"
            value={look.maxVisible}
            min={1}
            max={5}
            unit=""
            onChange={(v) => set({ maxVisible: v })}
          />
        ) : null}
        <Chips
          value={look.grouping}
          options={['off', 'chat', 'kind'] as const}
          render={(v) => ({ off: 'Separately', chat: 'By chat or person', kind: 'By kind' })[v]}
          onChange={(v) => set({ grouping: v })}
        />
      </Section>
      <Glass>
        <Toggle title="Photo" value={look.showAvatar} onChange={(v) => set({ showAvatar: v })} />
        <Toggle
          title="Time bar"
          value={look.showProgress}
          onChange={(v) => set({ showProgress: v })}
        />
        <Toggle
          title="Quick actions"
          hint="Reply / Open and Mute 1 h"
          value={look.showActions}
          onChange={(v) => set({ showActions: v })}
        />
      </Glass>
    </View>
  );
}

function PreviewModes({
  value,
  onChange,
  withSame,
}: {
  value: NotificationPreviewMode | 'same';
  onChange: (v: NotificationPreviewMode | 'same') => void;
  withSame?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const opts = [...(withSame ? (['same'] as const) : []), ...NOTIFICATION_PREVIEW_MODES];
  return (
    <Glass>
      {opts.map((m, i) => {
        const on = value === m;
        return (
          <Pressable
            key={m}
            onPress={() => onChange(m)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            aria-checked={on}
            style={[
              styles.row,
              i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
            ]}
          >
            <Ionicons
              name={on ? 'radio-button-on' : 'radio-button-off'}
              size={20}
              color={on ? c.accent : c.textSubtle}
            />
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">
                {m === 'same' ? 'Same as in the app' : NOTIFICATION_PREVIEW_INFO[m].name}
              </Text>
              <Text variant="meta" tone="muted" numberOfLines={1}>
                {m === 'same' ? 'Follows the choice above' : NOTIFICATION_PREVIEW_INFO[m].example}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </Glass>
  );
}

function TextTab() {
  const [prefs, save] = useNotificationPrefs();
  const ct = prefs.content;
  return (
    <View style={{ gap: space.lg }}>
      <Section
        title="In the app"
        hint="How much a pop-up says while SampConnect is open."
        scope="app"
      >
        <PreviewModes
          value={ct.previewMode}
          onChange={(v) => save({ content: { previewMode: v as NotificationPreviewMode } })}
        />
      </Section>
      <Section
        title="Outside the app"
        hint="Lock screen and notification centre. Your phone can hide even more: iPhone Settings → Notifications → Show Previews; Android → Lock screen → Sensitive notifications."
        scope="push"
      >
        <PreviewModes
          withSame
          value={ct.pushPreviewMode}
          onChange={(v) => save({ content: { pushPreviewMode: v } })}
        />
      </Section>
      <Glass>
        <Toggle
          title="Say what media was sent"
          hint="Off: just “📎 Media”."
          value={ct.mediaPreviews}
          onChange={(v) => save({ content: { mediaPreviews: v } })}
        />
        <Toggle
          title="Group message text"
          hint="Off: only “New group message”."
          value={ct.groupPreviews}
          onChange={(v) => save({ content: { groupPreviews: v } })}
        />
        <Toggle
          title="Show sensitive text"
          hint="Codes, passwords, card numbers."
          value={ct.sensitivePreviews}
          onChange={(v) => save({ content: { sensitivePreviews: v } })}
        />
      </Glass>
      <Text variant="meta" tone="muted">
        Hide notifications from someone: open their profile or the chat menu, or add them on the web
        under Text and privacy. They aren’t told.
        {ct.hiddenSenderIds.length ? ` Hidden now: ${ct.hiddenSenderIds.length}.` : ''}
      </Text>
    </View>
  );
}

function TimingTab() {
  const [prefs, save] = useNotificationPrefs();
  const t = prefs.timing;
  return (
    <View style={{ gap: space.lg }}>
      <Section title="How quickly they appear" scope="app">
        <Chips
          value={t.appearDelayMs}
          options={NOTIFICATION_APPEAR_DELAYS}
          render={(v) => (v === 0 ? 'Instantly' : `${v / 1000} s`)}
          onChange={(v) => save({ timing: { appearDelayMs: v } })}
        />
      </Section>
      <Section title="How long they stay" scope="app" testID="timing-duration">
        <SliderRow
          label="Stay for"
          value={t.durationSeconds}
          min={2}
          max={60}
          unit=" s"
          onChange={(v) => save({ timing: { durationSeconds: v } })}
        />
        <Glass>
          <Toggle
            title="Close by themselves"
            hint="Off: they stay until you close them."
            value={t.autoDismiss}
            onChange={(v) => save({ timing: { autoDismiss: v } })}
          />
        </Glass>
      </Section>
      <Section
        title="How often"
        hint="At most one pop-up and push per chat or person in this time; the rest wait in Notifications."
        scope="push"
      >
        <Chips
          value={t.frequency}
          options={NOTIFICATION_FREQUENCIES}
          render={(v) =>
            ({
              instant: 'Every one',
              '1m': '1 / min',
              '5m': '1 / 5 min',
              '15m': '1 / 15 min',
              '60m': '1 / hour',
            })[v]
          }
          onChange={(v) => save({ timing: { frequency: v } })}
        />
      </Section>
      <Section
        title="Remind me again"
        hint="Unread direct messages and mentions notify you again."
        scope="push"
      >
        <Glass>
          <Toggle
            title="Repeat reminders"
            value={t.repeat.enabled}
            onChange={(v) => save({ timing: { repeat: { ...t.repeat, enabled: v } } })}
          />
        </Glass>
        {t.repeat.enabled ? (
          <>
            <SliderRow
              label="Every"
              value={t.repeat.everyMinutes}
              min={1}
              max={60}
              unit=" min"
              onChange={(v) => save({ timing: { repeat: { ...t.repeat, everyMinutes: v } } })}
            />
            <SliderRow
              label="Times"
              value={t.repeat.times}
              min={1}
              max={5}
              unit="×"
              onChange={(v) => save({ timing: { repeat: { ...t.repeat, times: v } } })}
            />
          </>
        ) : null}
      </Section>
    </View>
  );
}

function SoundsTab() {
  const [prefs, save] = useNotificationPrefs();
  const { engine } = useWorkspace();
  const { theme } = useTheme();
  const c = theme.colors;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [fallback, setFallback] = useState<string>('tone-pop');
  const profiles = [...SOUND_PROFILES, ...prefs.soundProfiles];
  return (
    <View style={{ gap: space.lg }}>
      <Glass>
        <Toggle
          title="Notification sounds"
          value={prefs.sounds}
          onChange={(v) => save({ sounds: v, activeSoundProfile: null })}
        />
        <Toggle title="Vibrate" value={prefs.vibrate} onChange={(v) => save({ vibrate: v })} />
      </Glass>
      <SliderRow
        label="Volume"
        value={prefs.volume}
        min={0}
        max={100}
        step={5}
        unit="%"
        onChange={(v) => save({ volume: v })}
      />
      <Section
        title="Vibration pattern"
        hint="In the app. With SampConnect closed the phone uses its own vibration."
        scope="app"
      >
        <Chips
          value={prefs.vibration}
          options={VIBRATION_PATTERNS}
          onChange={(v) => {
            save({ vibration: v });
            if (Platform.OS !== 'web' && v !== 'off') Vibration.vibrate(VIBRATION_PATTERN_MS[v]);
          }}
        />
      </Section>
      <Section title="Sound profiles" hint="Every tone, the volume and vibration in one tap.">
        <Glass>
          {profiles.map((p, i) => {
            const on = prefs.activeSoundProfile === p.id;
            return (
              <Pressable
                key={p.id}
                onPress={() => save(soundProfilePatch(p))}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                style={[
                  styles.row,
                  i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
                ]}
              >
                <Ionicons
                  name={on ? 'checkmark-circle' : 'musical-notes-outline'}
                  size={20}
                  color={on ? c.accent : c.textSubtle}
                />
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{p.name}</Text>
                  <Text variant="meta" tone="muted">
                    {p.sounds ? `${p.volume}% volume` : 'Silent'}
                    {p.vibrate ? ' · vibrate' : ''}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </Glass>
      </Section>
      <Section
        title="My tones"
        hint="Upload a short sound (400 KB). It plays inside SampConnect on every device; with the app closed, the built-in tone you pick plays instead."
        scope="app"
      >
        <Glass>
          {prefs.customTones.map((t, i) => (
            <View
              key={t.id}
              style={[
                styles.row,
                i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
              ]}
            >
              <Pressable
                onPress={() => playOnce(engine.serverUrl(t.url), prefs.volume)}
                accessibilityRole="button"
                accessibilityLabel={`Play ${t.name}`}
              >
                <Ionicons name="play-circle" size={26} color={c.accent} />
              </Pressable>
              <Text variant="bodyStrong" style={{ flex: 1 }}>
                {t.name}
              </Text>
              <Pressable
                onPress={() => void engine.deleteNotificationTone(t.id)}
                accessibilityRole="button"
                accessibilityLabel={`Delete ${t.name}`}
              >
                <Ionicons name="trash-outline" size={18} color={c.textSubtle} />
              </Pressable>
            </View>
          ))}
          <View
            style={[
              styles.row,
              prefs.customTones.length > 0 && {
                borderTopWidth: StyleSheet.hairlineWidth,
                borderTopColor: c.border,
              },
            ]}
          >
            <Pressable
              disabled={busy}
              onPress={async () => {
                setErr(null);
                const r = await DocumentPicker.getDocumentAsync({
                  type: 'audio/*',
                  copyToCacheDirectory: true,
                });
                const a = r.canceled ? null : r.assets[0];
                if (!a) return;
                setBusy(true);
                try {
                  await engine.uploadNotificationTone(
                    a.uri,
                    a.mimeType ?? 'audio/mpeg',
                    a.name.replace(/\.[^.]+$/, ''),
                    fallback,
                  );
                } catch (e) {
                  setErr(e instanceof Error ? e.message : 'Couldn’t add the tone');
                } finally {
                  setBusy(false);
                }
              }}
              style={[styles.btn, { backgroundColor: c.accent, borderColor: c.accent, flex: 1 }]}
              accessibilityRole="button"
            >
              <Ionicons name="cloud-upload-outline" size={16} color={c.onAccent} />
              <Text variant="label" tone="onAccent">
                {busy ? 'Adding…' : 'Upload a tone'}
              </Text>
            </Pressable>
          </View>
        </Glass>
        <Text variant="meta" tone="muted" style={{ marginTop: 6 }}>
          Outside the app it plays as
        </Text>
        <Chips
          value={fallback}
          options={NOTIFICATION_TONES.map((t) => t.id)}
          render={(id) => NOTIFICATION_TONES.find((t) => t.id === id)!.name}
          onChange={setFallback}
        />
        {err ? (
          <Text variant="meta" tone="danger">
            {err}
          </Text>
        ) : null}
      </Section>
      <Text variant="meta" tone="muted">
        Pick each kind’s tone, preview, priority and vibration in Settings → Notifications.
      </Text>
    </View>
  );
}

const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function QuietTab() {
  const [prefs, save] = useNotificationPrefs();
  const { theme } = useTheme();
  const c = theme.colors;
  const until = (ms: number) => new Date(Date.now() + ms).toISOString();
  const tomorrow8 = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(8, 0, 0, 0);
    return d.toISOString();
  };
  const list = prefs.quietSchedules;
  const update = (q: QuietSchedule) =>
    save({ quietSchedules: list.map((x) => (x.id === q.id ? q : x)) });
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  return (
    <View style={{ gap: space.lg }}>
      <Section
        title="Mute notifications"
        hint="Priority people still get through."
        scope="push"
        testID="mute"
      >
        <View style={styles.chips}>
          {(
            [
              ['15 min', () => until(15 * 60_000)],
              ['1 hour', () => until(3_600_000)],
              ['8 hours', () => until(8 * 3_600_000)],
              ['Until 8:00 tomorrow', tomorrow8],
              ['1 week', () => until(7 * 86_400_000)],
            ] as const
          ).map(([label, at]) => (
            <Pressable
              key={label}
              onPress={() => save({ mutedUntil: at() })}
              style={[styles.chip, { borderColor: c.border }]}
              accessibilityRole="button"
            >
              <Text variant="meta">{label}</Text>
            </Pressable>
          ))}
        </View>
        <Glass>
          <Toggle
            title="Mute calls too"
            value={prefs.muteCalls}
            onChange={(v) => save({ muteCalls: v })}
          />
        </Glass>
      </Section>
      <Section
        title="Quiet periods"
        hint="No pop-ups, sounds or notifications in these hours."
        scope="push"
        testID="quiet-schedules"
      >
        {list.map((q) => (
          <Glass key={q.id}>
            <View style={[styles.row, { gap: space.sm }]}>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">{q.name}</Text>
                <Text variant="meta" tone="muted">
                  {q.start} – {q.end} · {q.timeZone}
                </Text>
              </View>
              <Switch
                value={q.enabled}
                onValueChange={(v) => update({ ...q, enabled: v })}
                trackColor={{ true: c.accent, false: c.border }}
                accessibilityLabel={`${q.name} on`}
              />
              <Pressable
                onPress={() => save({ quietSchedules: list.filter((x) => x.id !== q.id) })}
                accessibilityRole="button"
                accessibilityLabel={`Delete ${q.name}`}
              >
                <Ionicons name="trash-outline" size={18} color={c.textSubtle} />
              </Pressable>
            </View>
            <View style={[styles.chips, { paddingHorizontal: space.lg, paddingBottom: space.md }]}>
              {DAYS.map((d, i) => {
                const on = q.days.includes(i);
                return (
                  <Pressable
                    key={i}
                    onPress={() =>
                      update({
                        ...q,
                        days: on ? q.days.filter((x) => x !== i) : [...q.days, i].sort(),
                      })
                    }
                    style={[styles.day, { backgroundColor: on ? c.accent : c.surfaceRaised }]}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                  >
                    <Text variant="meta" tone={on ? 'onAccent' : 'muted'}>
                      {d}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Glass>
        ))}
        {list.length < QUIET_SCHEDULES_MAX ? (
          <View style={styles.chips}>
            {[
              { name: 'Sleep', days: [0, 1, 2, 3, 4, 5, 6], start: '22:30', end: '07:00' },
              { name: 'Focus time', days: [1, 2, 3, 4, 5], start: '10:00', end: '12:00' },
              { name: 'Weekend', days: [0, 6], start: '00:00', end: '23:59' },
            ].map((t) => (
              <Pressable
                key={t.name}
                onPress={() =>
                  save({
                    quietSchedules: [
                      ...list,
                      { id: `q-${Date.now().toString(36)}`, enabled: true, timeZone: tz, ...t },
                    ],
                  })
                }
                style={[styles.chip, { borderColor: c.border, borderStyle: 'dashed' }]}
                accessibilityRole="button"
              >
                <Text variant="meta">+ {t.name}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </Section>
      <Glass>
        <Toggle
          title="Calls ring through do not disturb"
          value={prefs.callsBypassDnd}
          onChange={(v) => save({ callsBypassDnd: v })}
        />
      </Glass>
    </View>
  );
}

function WhereItWorks() {
  return (
    <Glass>
      <View style={{ padding: space.lg, gap: space.sm }} testID="where-it-works">
        <Text variant="bodyStrong">Where each setting works</Text>
        <Scope kind="app" />
        <Text variant="meta" tone="muted">
          Pop-ups SampConnect shows while it’s open: position, size, style, colours, animation,
          duration, stacking, your own tones and vibration pattern.
        </Text>
        <Scope kind="push" />
        <Text variant="meta" tone="muted">
          What SampConnect sends when it’s closed: whether it’s sent, how much text it carries, mute
          and quiet periods, priority and the tone.
        </Text>
        <Scope kind="device" />
        <Text variant="meta" tone="muted">
          Your phone decides if SampConnect may notify, how system banners look and where they
          appear, lock-screen previews, Focus / Do not disturb and the vibration when the app is
          closed. Change those in the phone’s Settings → Notifications → SampConnect.
        </Text>
      </View>
    </Glass>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  chip: {
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  btn: {
    height: 42,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  phone: {
    height: 210,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  ghost: { position: 'absolute', left: 16, right: 16, height: 18, borderRadius: 6, opacity: 0.5 },
  scope: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  swatch: {
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  day: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
});
