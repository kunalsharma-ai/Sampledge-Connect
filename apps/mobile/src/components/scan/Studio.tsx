import { Ionicons } from '@expo/vector-icons';
import {
  CAPTION_SUGGESTIONS,
  QR_CENTERS,
  QR_EYE_BALLS,
  QR_EYE_FRAMES,
  QR_FONTS,
  QR_FRAMES,
  QR_MODULE_STYLES,
  QR_PATTERNS,
  QR_TEMPLATE_CATEGORIES,
  QR_TEMPLATES,
  checkScannability,
  qrTemplate,
  type MyCard,
  type QrDesign,
  type QrFill,
  type QrTemplateCategory,
} from '@sampledge/contracts';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { cardSvg, decodesTo, pngOf, type PngSource } from '../../lib/scanCard';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Chips } from '../Chips';
import { Glass } from '../Glass';
import { Text } from '../Text';
import { QrCardView } from './QrCardView';

const SWATCHES = [
  '#000000',
  '#0B1B3F',
  '#1E3A8A',
  '#1D4ED8',
  '#0E7490',
  '#047857',
  '#14532D',
  '#3F2A06',
  '#7C2D12',
  '#9F1239',
  '#831843',
  '#6B21A8',
  '#4338CA',
  '#334155',
  '#FFFFFF',
  '#F5F1E8',
  '#FDE047',
  '#FACC15',
  '#F97316',
  '#DB2777',
  '#A855F7',
  '#22D3EE',
  '#34D399',
  '#A3E635',
];

export const LABEL: Record<string, string> = {
  square: 'Square',
  rounded: 'Rounded',
  dots: 'Dots',
  classy: 'Classy',
  diamond: 'Diamond',
  bars: 'Bars',
  circle: 'Circle',
  leaf: 'Leaf',
  none: 'None',
  card: 'Card',
  badge: 'Badge',
  bubble: 'Bubble',
  ticket: 'Ticket',
  polaroid: 'Polaroid',
  grid: 'Grid',
  diagonal: 'Stripes',
  waves: 'Waves',
  confetti: 'Confetti',
  photo: 'My photo',
  logo: 'SampConnect logo',
  initials: 'Initials',
  sans: 'Modern',
  serif: 'Elegant',
  mono: 'Tech',
  professional: 'Professional',
  minimal: 'Minimal',
  creative: 'Creative',
  modern: 'Modern',
  premium: 'Premium',
};
const opt = <K extends string>(keys: readonly K[], font = false) =>
  keys.map((key) => ({ key, label: font && key === 'rounded' ? 'Friendly' : (LABEL[key] ?? key) }));

/** Templates, colours, shapes, frame, centre picture and caption, with a live scan check. */
export function Studio({
  card,
  onSave,
}: {
  card: MyCard;
  onSave: (design: QrDesign) => Promise<void>;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { width } = useWindowDimensions();
  const [draft, setDraft] = useState<QrDesign>(card.settings.design);
  const [cat, setCat] = useState<'all' | QrTemplateCategory>('all');
  const [saving, setSaving] = useState(false);
  const ref = useRef<PngSource>(null);
  const svg = useMemo(() => cardSvg(card, draft), [card, draft]);
  const check = useMemo(() => checkScannability(draft), [draft]);
  const changed = JSON.stringify(draft) !== JSON.stringify(card.settings.design);
  const set = (p: Partial<QrDesign>) => setDraft((d) => ({ ...d, ...p }));
  const previewW = Math.min(width - space.lg * 2 - 32, 300);
  const thumbW = 92;

  const save = async () => {
    setSaving(true);
    try {
      // Read the code back from the picture before keeping the design.
      if (ref.current) {
        const png = await pngOf(ref.current, svg, 720);
        const ok = await decodesTo(png, card.qrUrl);
        if (ok === false) {
          Alert.alert(
            'This design does not scan',
            'A phone camera could not read the code. Try a darker code colour or a lighter background.',
          );
          return;
        }
      }
      await onSave(draft);
    } catch (e) {
      Alert.alert('Could not save the design', e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const templates = QR_TEMPLATES.filter((t) => cat === 'all' || t.category === cat);

  return (
    <View style={{ gap: space.lg }}>
      <Glass style={{ padding: space.lg, alignItems: 'center', gap: space.md }}>
        <QrCardView ref={ref} card={svg} width={previewW} label="Design preview" />
        <ScanMeter score={check.score} ok={check.ok} />
        {check.issues.map((i) => (
          <Text
            key={i.message}
            variant="meta"
            tone={i.level === 'error' ? 'danger' : 'muted'}
            style={{ alignSelf: 'stretch' }}
          >
            {i.message}
          </Text>
        ))}
        <View style={{ flexDirection: 'row', gap: space.sm, alignSelf: 'stretch' }}>
          <Button
            title={changed ? 'Save design' : 'Saved'}
            icon="save-outline"
            onPress={() => void save()}
            busy={saving}
            disabled={!changed || !check.ok}
            style={{ flex: 1 }}
          />
          <Button
            title="Undo"
            kind="quiet"
            icon="arrow-undo-outline"
            onPress={() => setDraft(card.settings.design)}
            disabled={!changed}
          />
        </View>
        <Text variant="meta" tone="subtle" style={{ textAlign: 'center' }}>
          Your link stays the same. Only the look changes.
        </Text>
      </Glass>

      <Section title="Templates">
        <Chips
          label="Template style"
          options={[
            { key: 'all' as const, label: 'All' },
            ...QR_TEMPLATE_CATEGORIES.map((k) => ({ key: k, label: LABEL[k] ?? k })),
          ]}
          selected={[cat]}
          onToggle={(k) => setCat(k)}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={{ flexDirection: 'row', gap: space.sm, paddingVertical: space.xs }}>
            {templates.map((t) => {
              const on = draft.templateId === t.id;
              return (
                <Pressable
                  key={t.id}
                  onPress={() =>
                    setDraft({ ...t.design, caption: draft.caption || t.design.caption })
                  }
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  aria-checked={on}
                  accessibilityLabel={`${t.name}, ${LABEL[t.category]}`}
                  style={[
                    styles.thumb,
                    {
                      borderColor: on ? c.accent : c.border,
                      backgroundColor: on ? alpha(c.accent, 0.1) : 'transparent',
                    },
                  ]}
                >
                  <QrCardView card={cardSvg(card, t.design)} width={thumbW} label={t.name} />
                  <Text variant="meta" numberOfLines={1} style={{ width: thumbW }}>
                    {t.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      </Section>

      <Section title="Colours">
        <FillPicker label="Code" fill={draft.code} onChange={(code) => set({ code })} />
        <ColorRow
          label="Eyes (corners)"
          value={draft.eyeColor ?? draft.code.colors[0]}
          onChange={(eyeColor) => set({ eyeColor })}
          extra={
            draft.eyeColor ? (
              <Pressable onPress={() => set({ eyeColor: null })} accessibilityRole="button">
                <Text variant="meta" tone="accent">
                  Same as code
                </Text>
              </Pressable>
            ) : null
          }
        />
        <ColorRow label="Code background" value={draft.tile} onChange={(tile) => set({ tile })} />
        <FillPicker label="Card" fill={draft.canvas} onChange={(canvas) => set({ canvas })} />
        <ColorRow
          label="Text"
          value={draft.textColor}
          onChange={(textColor) => set({ textColor })}
        />
        <ColorRow
          label="Caption pill"
          value={draft.accent}
          onChange={(accent) => set({ accent })}
        />
      </Section>

      <Section title="Pattern">
        <Chips
          label="Background pattern"
          options={opt(QR_PATTERNS)}
          selected={[draft.pattern]}
          onToggle={(pattern) => set({ pattern })}
        />
        {draft.pattern !== 'none' ? (
          <ColorRow
            label="Pattern colour"
            value={draft.patternColor}
            onChange={(patternColor) => set({ patternColor })}
          />
        ) : null}
      </Section>

      <Section title="Shapes">
        <Text variant="label" tone="muted">
          Dots
        </Text>
        <Chips
          label="Module style"
          options={opt(QR_MODULE_STYLES)}
          selected={[draft.moduleStyle]}
          onToggle={(moduleStyle) => set({ moduleStyle })}
        />
        <Text variant="label" tone="muted">
          Corner frames
        </Text>
        <Chips
          label="Corner frame"
          options={opt(QR_EYE_FRAMES)}
          selected={[draft.eyeFrame]}
          onToggle={(eyeFrame) => set({ eyeFrame })}
        />
        <Text variant="label" tone="muted">
          Corner centres
        </Text>
        <Chips
          label="Corner centre"
          options={opt(QR_EYE_BALLS)}
          selected={[draft.eyeBall]}
          onToggle={(eyeBall) => set({ eyeBall })}
        />
      </Section>

      <Section title="Frame and centre">
        <Chips
          label="Frame"
          options={opt(QR_FRAMES)}
          selected={[draft.frame]}
          onToggle={(frame) => set({ frame })}
        />
        <Text variant="label" tone="muted">
          In the middle
        </Text>
        <Chips
          label="Centre picture"
          options={opt(QR_CENTERS)}
          selected={[draft.center]}
          onToggle={(center) => set({ center })}
        />
      </Section>

      <Section title="Caption and name">
        <TextInput
          value={draft.caption}
          onChangeText={(caption) => set({ caption: caption.slice(0, 28) })}
          placeholder="Scan to connect"
          placeholderTextColor={c.textSubtle}
          maxLength={28}
          accessibilityLabel="Caption"
          style={[styles.input, { color: c.text, borderColor: c.border }]}
        />
        <Chips
          label="Caption suggestions"
          options={CAPTION_SUGGESTIONS.map((s) => ({ key: s, label: s }))}
          selected={[draft.caption]}
          onToggle={(caption) => set({ caption })}
        />
        <View style={styles.switchRow}>
          <Text variant="body">Show my name</Text>
          <Switch
            value={draft.showName}
            onValueChange={(showName) => set({ showName })}
            accessibilityLabel="Show my name"
          />
        </View>
        <Text variant="label" tone="muted">
          Lettering
        </Text>
        <Chips
          label="Font"
          options={opt(QR_FONTS, true)}
          selected={[draft.font]}
          onToggle={(font) => set({ font })}
        />
        {qrTemplate(draft.templateId) ? (
          <Pressable
            onPress={() => setDraft(qrTemplate(draft.templateId)!.design)}
            accessibilityRole="button"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
          >
            <Ionicons name="refresh" size={14} color={c.accent} />
            <Text variant="label" tone="accent">
              Reset to {qrTemplate(draft.templateId)!.name}
            </Text>
          </Pressable>
        ) : null}
      </Section>
    </View>
  );
}

export function ScanMeter({ score, ok }: { score: number; ok: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const color = !ok ? c.danger : score >= 85 ? c.success : c.warning;
  return (
    <View style={{ alignSelf: 'stretch', gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Ionicons name={ok ? 'shield-checkmark' : 'warning'} size={16} color={color} />
        <Text variant="label" style={{ color, flex: 1 }}>
          {ok ? 'Scannable' : 'Not scannable yet'}
        </Text>
        <Text variant="meta" tone="muted">
          {score}/100
        </Text>
      </View>
      <View style={[styles.track, { backgroundColor: alpha(c.text, 0.1) }]}>
        <View style={[styles.bar, { width: `${score}%`, backgroundColor: color }]} />
      </View>
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Glass style={{ padding: space.lg, gap: space.md }}>
      <Text variant="heading">{title}</Text>
      {children}
    </Glass>
  );
}

function ColorRow({
  label,
  value,
  onChange,
  extra,
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
  extra?: React.ReactNode;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <View style={[styles.dot, { backgroundColor: value, borderColor: c.border }]} />
        <Text variant="label" style={{ flex: 1 }}>
          {label}
        </Text>
        {extra}
        <TextInput
          value={text}
          onChangeText={(t) => {
            setText(t);
            if (/^#[0-9a-f]{6}$/i.test(t)) onChange(t.toUpperCase());
          }}
          autoCapitalize="characters"
          maxLength={7}
          accessibilityLabel={`${label} hex`}
          style={[styles.hex, { color: c.text, borderColor: c.border }]}
        />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {SWATCHES.map((s) => {
            const on = s.toUpperCase() === value.toUpperCase();
            return (
              <Pressable
                key={s}
                onPress={() => {
                  setText(s);
                  onChange(s);
                }}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                aria-checked={on}
                accessibilityLabel={`${label} ${s}`}
                style={[
                  styles.swatch,
                  { backgroundColor: s, borderColor: on ? c.accent : alpha(c.text, 0.15) },
                  on && { borderWidth: 3 },
                ]}
              />
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

function FillPicker({
  label,
  fill,
  onChange,
}: {
  label: string;
  fill: QrFill;
  onChange: (f: QrFill) => void;
}) {
  return (
    <View style={{ gap: space.sm }}>
      <Chips
        label={`${label} fill`}
        options={[
          { key: 'solid' as const, label: `${label}: solid` },
          { key: 'linear' as const, label: 'Gradient' },
          { key: 'radial' as const, label: 'Glow' },
        ]}
        selected={[fill.type]}
        onToggle={(type) =>
          onChange({
            ...fill,
            type,
            colors: type === 'solid' ? [fill.colors[0], fill.colors[0]] : fill.colors,
            angle: type === 'linear' && fill.angle === 0 ? 135 : fill.angle,
          })
        }
      />
      <ColorRow
        label={fill.type === 'solid' ? `${label} colour` : `${label} from`}
        value={fill.colors[0]}
        onChange={(a) =>
          onChange({ ...fill, colors: [a, fill.type === 'solid' ? a : fill.colors[1]] })
        }
      />
      {fill.type !== 'solid' ? (
        <ColorRow
          label={`${label} to`}
          value={fill.colors[1]}
          onChange={(b) => onChange({ ...fill, colors: [fill.colors[0], b] })}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  thumb: { borderWidth: 1.5, borderRadius: radius.md, padding: 6, gap: 4 },
  input: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 10,
    fontSize: 15,
  },
  hex: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 4,
    width: 86,
    fontSize: 13,
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dot: { width: 18, height: 18, borderRadius: 9, borderWidth: 1 },
  swatch: { width: 28, height: 28, borderRadius: 14, borderWidth: 1 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  bar: { height: 6, borderRadius: 3 },
});
