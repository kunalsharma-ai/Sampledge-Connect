import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import {
  ANNOUNCEMENT_LANGUAGES,
  ANNOUNCEMENT_LANGUAGE_NAMES,
  CALLING_SOUNDS,
  DEFAULT_CALL_SOUND_PREFS,
  MISSED_SOUNDS,
  RINGTONES,
  announcementLanguage,
  callSoundName,
  type CallAnnouncementId,
  type CallSoundPrefs,
} from '@sampledge/contracts';
import { NoiseLevelPicker } from '../../calls/NoiseCancellation';
import { useI18n } from '@sampledge/i18n/react';
import { Glass } from '../../components/Glass';
import { Screen } from '../../components/Screen';
import { Slider } from '../../components/Slider';
import { Text } from '../../components/Text';
import { playAnnouncement, playOnce, stopAnnouncement } from '../../lib/ringtone';
import { useCallSounds } from '../../state/useCallSounds';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

type Key =
  | 'voice'
  | 'video'
  | 'groupVoice'
  | 'groupVideo'
  | 'business'
  | 'missed'
  | 'ringbackTone'
  | 'busyTone'
  | 'waitingTone'
  | 'endSound'
  | 'announceLanguage'
  | 'announceVoice'
  | 'announceSpeed'
  | 'showBusyTo';

type Row = { key: Key; title: string; hint: string };

/** Calling sounds: what you hear when you call someone (docs/call-status.md). */
const CALLING_ROWS: Row[] = [
  { key: 'ringbackTone', title: 'Ringback tone', hint: 'While the other person’s phone rings' },
  { key: 'busyTone', title: 'Busy tone', hint: 'Before “busy on another call”' },
  { key: 'waitingTone', title: 'Call waiting tone', hint: 'A second call while you are on a call' },
  { key: 'endSound', title: 'Call ending sound', hint: 'When a call ends' },
];
const VOICE_ROWS: Row[] = [
  { key: 'announceLanguage', title: 'Language', hint: 'English, Hindi and more' },
  { key: 'announceVoice', title: 'Voice', hint: 'Female or male' },
  { key: 'announceSpeed', title: 'Speaking speed', hint: 'Normal or a little slower' },
];
const PRIVACY_ROWS: Row[] = [
  {
    key: 'showBusyTo',
    title: 'Tell callers I’m busy',
    hint: 'Others hear “not answering” instead',
  },
];
const PREVIEWS: { id: CallAnnouncementId; label: string }[] = [
  { id: 'no_answer', label: 'Not answering' },
  { id: 'busy', label: 'Busy' },
  { id: 'offline', label: 'Offline' },
  { id: 'unreachable', label: 'Unreachable' },
  { id: 'failed', label: 'Failed' },
];

const ROWS: Row[] = [
  { key: 'voice', title: 'Voice calls', hint: 'One-to-one voice calls' },
  { key: 'video', title: 'Video calls', hint: 'One-to-one video calls' },
  { key: 'groupVoice', title: 'Group voice calls', hint: 'Groups and channels' },
  { key: 'groupVideo', title: 'Group video calls', hint: 'Groups and channels' },
  { key: 'business', title: 'Business calls', hint: 'Calls in your organization’s workspace' },
  { key: 'missed', title: 'Missed calls', hint: 'Plays once when a call rings out' },
];

/**
 * Ringtones and call sounds: a ringtone per kind of call with preview, the missed-call sound,
 * volume, vibration, mute incoming calls, the calling tone and restore defaults. Saved to the
 * account (works offline), so every device rings the same way. Works in both the work and the
 * personal (SampConnect Network) account.
 */
export default function CallSoundsSettings() {
  const { theme } = useTheme();
  const c = theme.colors;
  const [prefs, save] = useCallSounds();
  const [open, setOpen] = useState<Key | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const stop = useRef<() => void>(() => undefined);
  useEffect(() => () => stop.current(), []);
  const { language } = useI18n();
  const valueName = (key: Key) => {
    const v = String(prefs[key]);
    return options(key).find((o) => o.id === v)?.name ?? callSoundName(v);
  };
  const playable = (key: Key, id: string) =>
    id !== 'none' &&
    id !== 'same' &&
    !['announceLanguage', 'announceVoice', 'announceSpeed', 'showBusyTo'].includes(key);
  const speak = (id: CallAnnouncementId) => {
    stop.current();
    setPlaying(`announce:${id}`);
    playAnnouncement({
      key: null,
      outcome: id,
      prefs: { ...prefs, announce: true },
      appLanguage: language,
      onDone: () => setPlaying(null),
    });
    stop.current = () => {
      stopAnnouncement();
      setPlaying(null);
    };
  };
  const preview = (id: string) => {
    stop.current();
    if (id === 'none' || id === 'same' || playing === id) return setPlaying(null);
    stop.current = playOnce(id, prefs.volume);
    setPlaying(id);
  };

  const named = (
    list: readonly { id: string; name: string; description: string }[],
    none?: string,
  ) => [
    ...list.map((s) => ({ id: s.id, name: s.name, description: s.description })),
    ...(none ? [{ id: 'none', name: none, description: '' }] : []),
  ];
  const options = (key: Key): { id: string; name: string; description: string }[] =>
    key === 'ringbackTone'
      ? named(CALLING_SOUNDS.ringback)
      : key === 'busyTone'
        ? named(CALLING_SOUNDS.busy, 'None')
        : key === 'waitingTone'
          ? named(CALLING_SOUNDS.waiting, 'None')
          : key === 'endSound'
            ? named(CALLING_SOUNDS.end, 'None')
            : key === 'announceLanguage'
              ? [
                  {
                    id: 'auto',
                    name: 'Automatic',
                    description: `Your app language (${ANNOUNCEMENT_LANGUAGE_NAMES[announcementLanguage('auto', language)]})`,
                  },
                  ...ANNOUNCEMENT_LANGUAGES.map((l) => ({
                    id: l,
                    name: ANNOUNCEMENT_LANGUAGE_NAMES[l],
                    description: '',
                  })),
                ]
              : key === 'announceVoice'
                ? [
                    { id: 'female', name: 'Female voice', description: '' },
                    { id: 'male', name: 'Male voice', description: 'French has one voice' },
                  ]
                : key === 'announceSpeed'
                  ? [
                      { id: 'normal', name: 'Normal', description: '' },
                      { id: 'slow', name: 'A little slower', description: '' },
                    ]
                  : key === 'showBusyTo'
                    ? [
                        { id: 'everyone', name: 'Everyone', description: '' },
                        { id: 'contacts', name: 'People I chat with', description: '' },
                        { id: 'nobody', name: 'Nobody', description: 'They hear “not answering”' },
                      ]
                    : key === 'missed'
                      ? [
                          ...MISSED_SOUNDS.map((s) => ({
                            id: s.id,
                            name: s.name,
                            description: s.description,
                          })),
                          { id: 'none', name: 'None', description: '' },
                        ]
                      : [
                          ...(key === 'business'
                            ? [
                                {
                                  id: 'same',
                                  name: 'Same as personal',
                                  description: 'Use the voice, video or group choice',
                                },
                              ]
                            : []),
                          ...RINGTONES.map((s) => ({
                            id: s.id,
                            name: s.name,
                            description: s.description,
                          })),
                          {
                            id: 'none',
                            name: 'None (silent)',
                            description: 'Shows the call without sound',
                          },
                        ];

  const pickRows = (rows: Row[]) => (
    <>
      {rows.map((r, i) => (
        <View
          key={r.key}
          style={
            i ? { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border } : undefined
          }
        >
          <Pressable
            style={styles.row}
            accessibilityRole="button"
            accessibilityLabel={`${r.title}: ${valueName(r.key)}`}
            onPress={() => setOpen(open === r.key ? null : r.key)}
          >
            <View style={{ flex: 1 }}>
              <Text variant="label">{r.title}</Text>
              <Text variant="meta" tone="muted">
                {r.hint}
              </Text>
            </View>
            <Text variant="meta" style={{ color: c.accent }}>
              {valueName(r.key)}
            </Text>
            <Ionicons
              name={open === r.key ? 'chevron-up' : 'chevron-down'}
              size={16}
              color={c.textMuted}
            />
          </Pressable>
          {open === r.key
            ? options(r.key).map((o) => {
                const selected = prefs[r.key] === o.id;
                return (
                  <Pressable
                    key={o.id}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    aria-checked={selected}
                    style={[styles.option, selected && { backgroundColor: c.surfaceRaised }]}
                    onPress={() => {
                      save({ [r.key]: o.id } as Partial<CallSoundPrefs>);
                      if (playable(r.key, o.id)) preview(o.id);
                    }}
                  >
                    <Ionicons
                      name={selected ? 'radio-button-on' : 'radio-button-off'}
                      size={18}
                      color={selected ? c.accent : c.textMuted}
                    />
                    <View style={{ flex: 1 }}>
                      <Text>{o.name}</Text>
                      {o.description ? (
                        <Text variant="meta" tone="muted">
                          {o.description}
                        </Text>
                      ) : null}
                    </View>
                    {playable(r.key, o.id) ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Play ${o.name}`}
                        hitSlop={8}
                        onPress={() => preview(o.id)}
                      >
                        <Ionicons
                          name={playing === o.id ? 'stop-circle' : 'play-circle'}
                          size={28}
                          color={c.accent}
                        />
                      </Pressable>
                    ) : null}
                  </Pressable>
                );
              })
            : null}
        </View>
      ))}
    </>
  );

  return (
    <Screen edges={[]}>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 80 }}>
        <Text tone="muted">
          SampConnect’s own ringtones. Pick one for each kind of call; tap play to hear it. Saved to
          your account and used on all your devices.
        </Text>
        <Glass style={[styles.card, { padding: space.md, gap: space.sm }]}>
          <Text variant="label">Noise cancellation</Text>
          <Text variant="meta" tone="muted">
            Cleans background noise out of your microphone in voice and video calls, on this phone
            only (no AI service, nothing recorded). Runs before any voice effect. Saved to your
            account.
          </Text>
          <NoiseLevelPicker accent={c.accent} onAccent={c.onAccent} muted={c.textMuted} />
        </Glass>
        <Glass style={styles.card}>
          {ROWS.map((r, i) => (
            <View
              key={r.key}
              style={
                i ? { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border } : undefined
              }
            >
              <Pressable
                style={styles.row}
                accessibilityRole="button"
                accessibilityLabel={`${r.title}: ${callSoundName(prefs[r.key])}`}
                onPress={() => setOpen(open === r.key ? null : r.key)}
              >
                <View style={{ flex: 1 }}>
                  <Text variant="label">{r.title}</Text>
                  <Text variant="meta" tone="muted">
                    {r.hint}
                  </Text>
                </View>
                <Text variant="meta" style={{ color: c.accent }}>
                  {callSoundName(prefs[r.key])}
                </Text>
                <Ionicons
                  name={open === r.key ? 'chevron-up' : 'chevron-down'}
                  size={16}
                  color={c.textMuted}
                />
              </Pressable>
              {open === r.key
                ? options(r.key).map((o) => {
                    const selected = prefs[r.key] === o.id;
                    return (
                      <Pressable
                        key={o.id}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        aria-checked={selected}
                        style={[styles.option, selected && { backgroundColor: c.surfaceRaised }]}
                        onPress={() => {
                          save({ [r.key]: o.id } as Partial<CallSoundPrefs>);
                          preview(o.id);
                        }}
                      >
                        <Ionicons
                          name={selected ? 'radio-button-on' : 'radio-button-off'}
                          size={18}
                          color={selected ? c.accent : c.textMuted}
                        />
                        <View style={{ flex: 1 }}>
                          <Text>{o.name}</Text>
                          {o.description ? (
                            <Text variant="meta" tone="muted">
                              {o.description}
                            </Text>
                          ) : null}
                        </View>
                        {o.id !== 'none' && o.id !== 'same' ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Play ${o.name}`}
                            hitSlop={8}
                            onPress={() => preview(o.id)}
                          >
                            <Ionicons
                              name={playing === o.id ? 'stop-circle' : 'play-circle'}
                              size={28}
                              color={c.accent}
                            />
                          </Pressable>
                        ) : null}
                      </Pressable>
                    );
                  })
                : null}
            </View>
          ))}
        </Glass>
        <Glass style={styles.card}>{pickRows(ROWS)}</Glass>

        <Glass style={[styles.card, { padding: space.md, gap: space.md }]}>
          <Slider
            label="Ringtone volume"
            value={prefs.volume}
            min={0}
            max={100}
            step={5}
            valueText={`${prefs.volume}%`}
            onChange={(v) => save({ volume: Math.round(v) })}
          />
          <Toggle
            title="Vibrate when ringing"
            value={prefs.vibrate}
            onChange={(v) => save({ vibrate: v })}
          />
          <Toggle
            title="Mute incoming calls"
            hint="Calls still show, without sound"
            value={prefs.muteIncoming}
            onChange={(v) => save({ muteIncoming: v })}
          />
          <Toggle
            title="Calling tone"
            hint="A soft tone while the other side rings"
            value={prefs.ringback}
            onChange={(v) => save({ ringback: v })}
          />
        </Glass>

        <Text variant="label">Calling sounds</Text>
        <Text tone="muted">What you hear when you call someone.</Text>
        <Glass style={styles.card}>{pickRows(CALLING_ROWS)}</Glass>

        <Text variant="label">Voice announcements</Text>
        <Text tone="muted">
          When someone doesn’t pick up, is busy, offline or unreachable, or your call can’t connect,
          a friendly recorded voice tells you. Declined calls only show “Call declined”.
        </Text>
        <Glass style={[styles.card, { padding: space.md, gap: space.md }]}>
          <Toggle
            title="Voice announcements"
            value={prefs.announce}
            onChange={(v) => save({ announce: v })}
          />
          <Slider
            label="Announcement volume"
            value={prefs.announceVolume}
            min={0}
            max={100}
            step={5}
            valueText={`${prefs.announceVolume}%`}
            onChange={(v) => save({ announceVolume: Math.round(v) })}
          />
        </Glass>
        <Glass style={styles.card}>{pickRows(VOICE_ROWS)}</Glass>
        <View style={styles.previews}>
          {PREVIEWS.map((p) => (
            <Pressable
              key={p.id}
              accessibilityRole="button"
              accessibilityLabel={`Listen: ${p.label}`}
              onPress={() => (playing === `announce:${p.id}` ? stop.current() : speak(p.id))}
              style={[styles.pill, { borderColor: c.border }]}
            >
              <Ionicons
                name={playing === `announce:${p.id}` ? 'stop-circle' : 'play-circle'}
                size={18}
                color={c.accent}
              />
              <Text variant="meta">{p.label}</Text>
            </Pressable>
          ))}
        </View>

        <Text variant="label">Calling privacy</Text>
        <Text tone="muted">
          What callers are told when you can’t pick up. Offline or unreachable follows who may see
          when you’re online; nobody is ever told you ignored a call.
        </Text>
        <Glass style={styles.card}>{pickRows(PRIVACY_ROWS)}</Glass>
        <Glass style={[styles.card, { padding: space.md, gap: space.md }]}>
          <Toggle
            title="Show “Call declined” to callers"
            hint="Off: it keeps ringing for them and ends as “not answering”"
            value={prefs.showDeclined}
            onChange={(v) => save({ showDeclined: v })}
          />
          <Toggle
            title="Call waiting"
            hint="A second call rings softly during a call. Off: callers hear “busy”"
            value={prefs.callWaiting}
            onChange={(v) => save({ callWaiting: v })}
          />
          <Toggle
            title="Voice messages after missed calls"
            hint="People you chat with can leave you a voice message when you don’t pick up"
            value={prefs.voicemail !== 'nobody'}
            onChange={(v) => save({ voicemail: v ? 'everyone' : 'nobody' })}
          />
        </Glass>

        <Pressable
          accessibilityRole="button"
          style={[styles.button, { borderColor: c.border }]}
          onPress={() => save(DEFAULT_CALL_SOUND_PREFS)}
        >
          <Ionicons name="refresh" size={16} color={c.text} />
          <Text variant="label">Restore default ringtones</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          style={[styles.button, { borderColor: c.border }]}
          onPress={() => router.push('/settings/call-test')}
        >
          <Ionicons name="pulse" size={16} color={c.text} />
          <Text variant="label">Test calls on this phone</Text>
        </Pressable>
      </ScrollView>
    </Screen>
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
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <View style={{ flex: 1 }}>
        <Text variant="label">{title}</Text>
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
        aria-checked={value}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: 10,
    paddingHorizontal: space.md,
  },
  previews: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
});
