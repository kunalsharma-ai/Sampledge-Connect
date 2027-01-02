import { Ionicons } from '@expo/vector-icons';
import {
  VOICE_FILES_MAX,
  VOICE_STAGES,
  VOICE_STAGE_LABELS,
  VOICE_STATUS_LABELS,
  VOICE_TEXT_MAX,
  clearFormatting,
  parseBlocks,
  parseFormatting,
  toggleFormatting,
  toggleLines,
  voiceFileRefusal,
  type FormatMarker,
  type LineFormat,
  type VoiceFile,
  type VoiceFileRules,
  type VoiceKind,
  type VoiceStage,
  type VoiceStatus,
  type VoiceSummary,
} from '@sampledge/contracts';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { keepPickedFile } from '../../lib/localFiles';
import type { VoiceFiles } from '../../state/useVoice';
import { alpha, weights, radius, space, type as typeScale } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { GradientIcon } from '../../ui/GradientIcon';
import { formatBytes, iconFor } from '../Attachments';
import { CODE_INPUT_FONT } from '../CodeSnippet';
import { Text } from '../Text';
import { openAddress } from '../../lib/openAddress';

type IconName = keyof typeof Ionicons.glyphMap;

/** The same colours as the web's tiles (voice-ui.tsx KIND_LOOK). */
export const KIND_LOOK: Record<VoiceKind, { icon: IconName; colors: [string, string] }> = {
  feedback: { icon: 'megaphone', colors: ['#A52C4C', '#C2492F'] },
  question: { icon: 'help-circle', colors: ['#017149', '#0C7B50'] },
  idea: { icon: 'bulb', colors: ['#A14A06', '#A16207'] },
  issue: { icon: 'bug', colors: ['#97400D', '#A04819'] },
  kudos: { icon: 'heart', colors: ['#BE185D', '#DB2C5F'] },
};

export function KindIcon({
  kind,
  icon,
  size = 40,
}: {
  kind: VoiceKind;
  icon?: IconName;
  size?: number;
}) {
  const l = KIND_LOOK[kind];
  return <GradientIcon icon={icon ?? l.icon} colors={l.colors} size={size} />;
}

export function VoiceCard({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useTheme().theme.colors;
  return (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }, style]}>
      {children}
    </View>
  );
}

type Tone = 'accent' | 'success' | 'warning' | 'danger' | 'muted';
export function Pill({ icon, text, tone }: { icon?: IconName; text: string; tone: Tone }) {
  const c = useTheme().theme.colors;
  const color = tone === 'muted' ? c.textMuted : c[tone];
  return (
    <View
      style={[styles.pill, { backgroundColor: alpha(color, 0.14), borderColor: alpha(color, 0.4) }]}
    >
      {icon ? <Ionicons name={icon} size={12} color={color} /> : null}
      {/* The words keep the text colour: a tinted pill alone is too faint to read. */}
      <Text variant="meta" style={{ fontWeight: weights.semibold }}>
        {text}
      </Text>
    </View>
  );
}

const STATUS: Record<VoiceStatus, [IconName, Tone]> = {
  open: ['radio-button-on', 'accent'],
  in_progress: ['eye', 'warning'],
  needs_info: ['hourglass', 'danger'],
  answered: ['chatbubble-ellipses', 'success'],
  resolved: ['checkmark-circle', 'success'],
  closed: ['lock-closed', 'muted'],
};
export const StatusPill = ({ status }: { status: VoiceStatus }) => (
  <Pill icon={STATUS[status][0]} tone={STATUS[status][1]} text={VOICE_STATUS_LABELS[status]} />
);

const STAGE: Record<VoiceStage, [IconName, Tone]> = {
  new: ['sparkles', 'muted'],
  under_review: ['eye', 'warning'],
  planned: ['calendar', 'accent'],
  in_development: ['hammer', 'accent'],
  testing: ['flask', 'warning'],
  released: ['rocket', 'success'],
  not_planned: ['remove-circle', 'muted'],
};
export const StagePill = ({ stage }: { stage: VoiceStage }) => (
  <Pill icon={STAGE[stage][0]} tone={STAGE[stage][1]} text={VOICE_STAGE_LABELS[stage]} />
);

/** How far an idea has come. */
export function StageBar({ stage }: { stage: VoiceStage }) {
  const c = useTheme().theme.colors;
  if (stage === 'not_planned') return null;
  const steps = VOICE_STAGES.filter((s) => s !== 'not_planned');
  const at = steps.indexOf(stage);
  return (
    <View
      style={{ flexDirection: 'row', gap: 4 }}
      accessibilityRole="progressbar"
      accessibilityLabel={`${VOICE_STAGE_LABELS[stage]}, step ${at + 1} of ${steps.length}`}
    >
      {steps.map((s, i) => (
        <View
          key={s}
          style={[styles.step, { backgroundColor: i <= at ? c.accent : alpha(c.text, 0.12) }]}
        />
      ))}
    </View>
  );
}

/** Formatted text, read the same way as in chats (packages/contracts formatting.ts). */
export function VoiceText({ text, muted = false }: { text: string; muted?: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const inline = (s: string) =>
    parseFormatting(s).map((f, i) => (
      <RNText
        key={i}
        onPress={f.href ? () => void openAddress(f.href!) : undefined}
        accessibilityRole={f.href ? 'link' : undefined}
        style={[
          f.bold && { fontWeight: weights.semibold },
          f.italic && { fontStyle: 'italic' },
          (f.underline || f.href) && { textDecorationLine: 'underline' },
          f.strike && { textDecorationLine: 'line-through' },
          f.highlight && { backgroundColor: alpha(c.warning, 0.35) },
          f.code && { fontFamily: CODE_INPUT_FONT, backgroundColor: alpha(c.textMuted, 0.15) },
          f.href ? { color: c.accent } : null,
        ]}
      >
        {f.text}
      </RNText>
    ));
  const tone = muted ? 'muted' : 'default';
  if (!text) return null;
  return (
    <View style={{ gap: 4 }}>
      {parseBlocks(text).map((b, i) =>
        b.kind === 'text' ? (
          <Text key={i} tone={tone}>
            {inline(b.text)}
          </Text>
        ) : b.kind === 'quote' ? (
          <View key={i} style={[styles.quote, { borderLeftColor: c.accent }]}>
            <Text tone={tone}>{inline(b.text)}</Text>
          </View>
        ) : (
          b.items.map((item, j) => (
            <View key={`${i}-${j}`} style={{ flexDirection: 'row', gap: 6 }}>
              <Text tone={tone} style={{ minWidth: 14 }}>
                {b.kind === 'bullets' ? '•' : `${b.start + j}.`}
              </Text>
              <Text tone={tone} style={{ flexShrink: 1 }}>
                {inline(item)}
              </Text>
            </View>
          ))
        ),
      )}
    </View>
  );
}

const TOOLS: [FormatMarker | LineFormat | 'clear', string, IconName | string, boolean][] = [
  ['**', 'Bold', 'B', false],
  ['_', 'Italic', 'I', false],
  ['++', 'Underline', 'U', false],
  ['==', 'Highlight', 'H', false],
  ['bullets', 'Bullets', 'list', true],
  ['numbers', 'Numbers', 'list-outline', true],
  ['quote', 'Quote', 'chatbox-outline', true],
  ['clear', 'Clear formatting', 'remove-circle-outline', true],
];

/** A text box with the chat's formatting marks and a preview of how it will look. */
export function VoiceEditor({
  value,
  onChange,
  label,
  placeholder,
  minHeight = 120,
  max = VOICE_TEXT_MAX,
  tools = true,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  placeholder?: string;
  minHeight?: number;
  max?: number;
  tools?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const sel = useRef({ start: 0, end: 0 });
  const [selection, setSelection] = useState<{ start: number; end: number } | undefined>();
  const [preview, setPreview] = useState(false);
  const apply = (f: (typeof TOOLS)[number][0]) => {
    const { start, end } = sel.current;
    const r =
      f === 'clear'
        ? clearFormatting(value, start, end)
        : f === 'bullets' || f === 'numbers' || f === 'quote'
          ? toggleLines(value, start, end, f)
          : toggleFormatting(value, start, end, f);
    if (r.text.length > max) return;
    onChange(r.text);
    // The caret is put back once, then left to the person.
    sel.current = { start: r.start, end: r.end };
    setSelection(sel.current);
    input.current?.focus();
  };
  return (
    <View style={[styles.editor, { borderColor: c.border, backgroundColor: c.surfaceSunken }]}>
      {preview ? (
        <View style={{ minHeight, padding: space.md }}>
          <VoiceText text={value} />
        </View>
      ) : (
        <TextInput
          ref={input}
          value={value}
          onChangeText={onChange}
          multiline
          maxLength={max}
          accessibilityLabel={label}
          placeholder={placeholder ?? label}
          placeholderTextColor={c.textSubtle}
          selection={selection}
          onSelectionChange={(e) => {
            sel.current = e.nativeEvent.selection;
            if (selection) setSelection(undefined);
          }}
          style={[
            typeScale.body,
            { color: c.text, minHeight, padding: space.md, textAlignVertical: 'top' },
          ]}
        />
      )}
      {tools || value ? (
        <View style={[styles.tools, { borderTopColor: c.border }]}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            style={{ flex: 1 }}
          >
            {tools && !preview
              ? TOOLS.map(([f, name, glyph, isIcon]) => (
                  <Pressable
                    key={name}
                    onPress={() => apply(f)}
                    accessibilityRole="button"
                    accessibilityLabel={name}
                    style={styles.tool}
                  >
                    {isIcon ? (
                      <Ionicons name={glyph as IconName} size={18} color={c.textMuted} />
                    ) : (
                      <Text
                        tone="muted"
                        style={[
                          name === 'Bold' && { fontWeight: weights.bold },
                          name === 'Italic' && { fontStyle: 'italic' },
                          name === 'Underline' && { textDecorationLine: 'underline' },
                          name === 'Highlight' && { backgroundColor: alpha(c.warning, 0.35) },
                        ]}
                      >
                        {glyph}
                      </Text>
                    )}
                  </Pressable>
                ))
              : null}
          </ScrollView>
          <Pressable
            onPress={() => setPreview(!preview)}
            disabled={!value.trim()}
            accessibilityRole="button"
            style={[styles.tool, { opacity: value.trim() ? 1 : 0.4 }]}
          >
            <Text variant="label" tone="accent">
              {preview ? 'Write' : 'Preview'}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

/** Pictures, screenshots, screen recordings and documents, with a preview of each. */
export function VoiceFilePicker({ files, rules }: { files: VoiceFiles; rules: VoiceFileRules }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [error, setError] = useState<string | null>(null);
  const add = async (
    list: { uri: string; name: string; type: string; size: number }[],
  ): Promise<void> => {
    setError(null);
    let room = VOICE_FILES_MAX - files.items.length;
    for (const f of list) {
      if (room-- <= 0) return setError(`You can add up to ${VOICE_FILES_MAX} files.`);
      const no = voiceFileRefusal({ fileName: f.name, mimeType: f.type, sizeBytes: f.size }, rules);
      if (no) setError(no);
      else void files.add({ ...f, uri: await keepPickedFile(f.uri, f.name) });
    }
  };
  const media = async () => {
    try {
      const r = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: [
          ...(rules.images ? (['images'] as const) : []),
          ...(rules.video ? (['videos'] as const) : []),
        ],
        allowsMultipleSelection: true,
        selectionLimit: VOICE_FILES_MAX - files.items.length,
        quality: 0.9,
      });
      if (r.canceled) return;
      await add(
        r.assets.map((a) => {
          const type = a.mimeType ?? (a.type === 'video' ? 'video/mp4' : 'image/jpeg');
          const ext = type === 'video/quicktime' ? 'mov' : (type.split('/')[1] ?? 'jpg');
          return {
            uri: a.uri,
            name: a.fileName ?? `${a.type === 'video' ? 'recording' : 'picture'}.${ext}`,
            type,
            size: a.fileSize ?? 1,
          };
        }),
      );
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const documents = async () => {
    try {
      const r = await DocumentPicker.getDocumentAsync({
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (r.canceled) return;
      await add(
        r.assets.map((a) => ({
          uri: a.uri,
          name: a.name,
          type: a.mimeType ?? 'application/octet-stream',
          size: a.size ?? 1,
        })),
      );
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const full = files.items.length >= VOICE_FILES_MAX;
  const button = (icon: IconName, text: string, run: () => Promise<void>) => (
    <Pressable
      onPress={() => void run()}
      disabled={full}
      accessibilityRole="button"
      style={[styles.add, { borderColor: c.border, opacity: full ? 0.5 : 1 }]}
    >
      <Ionicons name={icon} size={18} color={c.accent} />
      <Text variant="label">{text}</Text>
    </Pressable>
  );
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {rules.images || rules.video
          ? button('images-outline', rules.video ? 'Screenshot or video' : 'Screenshot', media)
          : null}
        {rules.documents ? button('document-attach-outline', 'File', documents) : null}
      </View>
      <Text variant="meta" tone="muted">
        Up to {VOICE_FILES_MAX} files, {rules.maxMb} MB each.
        {rules.video && Platform.OS !== 'web'
          ? ' To show a problem, record your screen with your phone and add the video.'
          : ''}
      </Text>
      {error ? (
        <Text variant="meta" tone="danger" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      {files.items.map((f) => (
        <View key={f.key} style={[styles.file, { borderColor: f.error ? c.danger : c.border }]}>
          {f.type.startsWith('image/') ? (
            <Image source={{ uri: f.uri }} style={styles.thumb} />
          ) : (
            <Ionicons name={iconFor(f.type)} size={22} color={c.accent} />
          )}
          <View style={{ flex: 1 }}>
            <Text variant="label" numberOfLines={1}>
              {f.name}
            </Text>
            <Text variant="meta" tone={f.error ? 'danger' : 'muted'}>
              {f.error ?? (f.id ? formatBytes(f.size) : 'Uploading')}
            </Text>
          </View>
          {!f.id && !f.error ? <ActivityIndicator size="small" color={c.accent} /> : null}
          <Pressable
            onPress={() => files.remove(f)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Remove ${f.name}`}
          >
            <Ionicons name="close" size={20} color={c.textMuted} />
          </Pressable>
        </View>
      ))}
    </View>
  );
}

export function VoiceFileList({
  files,
  absolute,
}: {
  files: VoiceFile[];
  /** Signed links come as paths of the server. */
  absolute: (url: string) => string;
}) {
  const c = useTheme().theme.colors;
  if (!files.length) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm }}>
      {files.map((f) => {
        const url = f.url ? absolute(f.url) : null;
        return (
          <Pressable
            key={f.attachmentId}
            disabled={!url}
            onPress={() => url && void openAddress(url)}
            accessibilityRole="link"
            accessibilityLabel={url ? `Open ${f.fileName}` : `${f.fileName} was deleted`}
            style={
              url && f.mimeType.startsWith('image/')
                ? undefined
                : [styles.file, { borderColor: c.border }]
            }
          >
            {url && f.mimeType.startsWith('image/') ? (
              <Image source={{ uri: url }} style={[styles.picture, { borderColor: c.border }]} />
            ) : (
              <>
                <Ionicons name={iconFor(f.mimeType)} size={20} color={c.accent} />
                <Text variant="label" numberOfLines={1} style={{ maxWidth: 200 }}>
                  {f.fileName}
                </Text>
                <Text variant="meta" tone="muted">
                  {url ? formatBytes(f.sizeBytes) : 'Deleted'}
                </Text>
              </>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

export function Stars({ value, onChange }: { value: number; onChange?: (v: number) => void }) {
  const c = useTheme().theme.colors;
  return (
    <View
      style={{ flexDirection: 'row', gap: onChange ? 8 : 1 }}
      accessibilityLabel={onChange ? 'Stars' : `${value} of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((n) => {
        const star = (
          <Ionicons
            name={n <= value ? 'star' : 'star-outline'}
            size={onChange ? 32 : 14}
            color={n <= value ? c.warning : c.textSubtle}
          />
        );
        return onChange ? (
          <Pressable
            key={n}
            onPress={() => onChange(n)}
            accessibilityRole="radio"
            accessibilityState={{ checked: value === n }}
            aria-checked={value === n}
            accessibilityLabel={`${n} ${n === 1 ? 'star' : 'stars'}`}
          >
            {star}
          </Pressable>
        ) : (
          <View key={n}>{star}</View>
        );
      })}
    </View>
  );
}

/** One of several choices, folded into a row until it is tapped. */
export function Choice<K extends string>({
  label,
  value,
  options,
  onChange,
  disabled = false,
}: {
  label: string;
  value: K;
  options: readonly { id: K; label: string }[];
  onChange: (v: K) => void;
  disabled?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 4 }}>
      <Text variant="label">{label}</Text>
      <View style={[styles.editor, { borderColor: c.border, backgroundColor: c.surfaceSunken }]}>
        <Pressable
          onPress={() => setOpen(!open)}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${options.find((o) => o.id === value)?.label ?? ''}`}
          accessibilityState={{ expanded: open, disabled }}
          aria-expanded={open}
          style={[styles.option, { opacity: disabled ? 0.5 : 1 }]}
        >
          <Text style={{ flex: 1 }} numberOfLines={1}>
            {options.find((o) => o.id === value)?.label ?? 'Choose one'}
          </Text>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={c.textMuted} />
        </Pressable>
        {open ? (
          <ScrollView
            style={{ maxHeight: 240 }}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
          >
            {options.map((o) => (
              <Pressable
                key={o.id}
                onPress={() => {
                  setOpen(false);
                  if (o.id !== value) onChange(o.id);
                }}
                accessibilityRole="radio"
                accessibilityState={{ checked: o.id === value }}
                aria-checked={o.id === value}
                style={[styles.option, { borderTopColor: c.border, borderTopWidth: HAIR }]}
              >
                <Text style={{ flex: 1 }}>{o.label}</Text>
                {o.id === value ? <Ionicons name="checkmark" size={18} color={c.accent} /> : null}
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
      </View>
    </View>
  );
}

export function SubmissionRow({
  s,
  onPress,
  team = false,
}: {
  s: VoiceSummary;
  onPress: () => void;
  team?: boolean;
}) {
  const c = useTheme().theme.colors;
  return (
    <Pressable
      onPress={onPress}
      testID="voice-row"
      accessibilityRole="button"
      accessibilityLabel={`${s.title}, ${VOICE_STATUS_LABELS[s.status]}${s.unread ? ', new' : ''}`}
      style={({ pressed }) => [
        styles.card,
        styles.row,
        {
          backgroundColor: c.surface,
          borderColor: s.unread ? c.accent : c.border,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <KindIcon kind={s.kind} />
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
          <Text variant="bodyStrong" numberOfLines={2} style={{ flex: 1 }}>
            {s.title}
          </Text>
          {s.unread ? <View style={[styles.dot, { backgroundColor: c.accent }]} /> : null}
        </View>
        <Text variant="meta" tone="muted" numberOfLines={2}>
          {s.latestReply
            ? `${s.latestReply.authorName}: ${s.latestReply.text || 'sent a file'}`
            : s.excerpt}
        </Text>
        <View style={styles.meta}>
          <StatusPill status={s.status} />
          {team && (s.escalated || s.priority === 'urgent') ? (
            <Pill icon="flame" text="Urgent" tone="danger" />
          ) : null}
          <Text variant="meta" tone="muted" style={{ flexShrink: 1 }}>
            {s.ref} · {team ? s.requesterName : s.categoryLabel} ·{' '}
            {new Date(s.createdAt).toLocaleDateString()}
          </Text>
          {s.stars ? <Stars value={s.stars} /> : null}
        </View>
      </View>
    </Pressable>
  );
}

export const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

const HAIR = StyleSheet.hairlineWidth;
const styles = StyleSheet.create({
  card: { borderWidth: HAIR, borderRadius: radius.lg, padding: space.md },
  row: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  dot: { width: 10, height: 10, borderRadius: 5 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    borderWidth: HAIR,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  step: { flex: 1, height: 5, borderRadius: 3 },
  quote: { borderLeftWidth: 3, paddingLeft: 8 },
  editor: { borderWidth: HAIR, borderRadius: radius.md, overflow: 'hidden' },
  tools: { flexDirection: 'row', alignItems: 'center', borderTopWidth: HAIR },
  tool: {
    minWidth: 40,
    height: 40,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 44,
    paddingHorizontal: space.md,
    paddingVertical: 8,
  },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    minHeight: 44,
  },
  file: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: HAIR,
    borderRadius: radius.md,
    padding: space.sm,
  },
  thumb: { width: 40, height: 40, borderRadius: 8 },
  picture: { width: 120, height: 90, borderRadius: radius.md, borderWidth: HAIR },
});
