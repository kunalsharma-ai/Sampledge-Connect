import { Ionicons } from '@expo/vector-icons';
import {
  choiceAllowed,
  featureUsable,
  STUDIO_ANIM_GROUP_LABELS,
  STUDIO_ANIM_GROUPS,
  STUDIO_ANIMATIONS,
  STUDIO_BOX_LABELS,
  STUDIO_BOXES,
  STUDIO_COLORS,
  STUDIO_EFFECTS,
  STUDIO_FILL_PRESETS,
  STUDIO_FONT_CATEGORIES,
  STUDIO_FONT_CATEGORY_LABELS,
  STUDIO_FONTS,
  STUDIO_PARTICLE_LABELS,
  STUDIO_PARTICLES,
  STUDIO_PATTERNS,
  STUDIO_TEMPLATE_CATEGORIES,
  STUDIO_TEMPLATE_CATEGORY_LABELS,
  STUDIO_TEMPLATES,
  StudioDesignSchema,
  studioDesignUses,
  studioEffect,
  StudioLayerSchema,
  studioLayerId,
  studioTextLayer,
  type SavedStudioDesign,
  type StudioAnim,
  type StudioAnimGroup,
  type StudioDesign,
  type StudioFill,
  type StudioFontCategory,
  type StudioLayer,
  type StudioTemplateCategory,
  type StudioTextStyle,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack } from 'expo-router';
import { type ElementRef, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { Button } from '../../../components/Button';
import { useMyEntitlements } from '../../../components/PlanBits';
import { Screen } from '../../../components/Screen';
import { Slider } from '../../../components/Slider';
import { StudioView } from '../../../components/studio/StudioView';
import type { StudioExportFormat, StudioViewHandle } from '../../../components/studio/types';
import { Text } from '../../../components/Text';
import { shareDocument } from '../../../lib/localFiles';
import { cacheFile } from '../../../lib/scanCard';
import { getStudioDraft, setStudioDraft } from '../../../lib/studioDraft';
import { useWorkspace } from '../../../state/AppProvider';
import { useNet } from '../../../state/useNetwork';
import { alpha, radius, space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';

type Tool =
  'templates' | 'text' | 'colour' | 'animate' | 'background' | 'stickers' | 'layers' | 'export';
const TOOLS: {
  key: Tool;
  label: string;
  icon: keyof typeof import('@expo/vector-icons').Ionicons.glyphMap;
}[] = [
  { key: 'templates', label: 'Templates', icon: 'albums-outline' },
  { key: 'text', label: 'Text', icon: 'text-outline' },
  { key: 'colour', label: 'Colour', icon: 'color-palette-outline' },
  { key: 'animate', label: 'Animate', icon: 'sparkles-outline' },
  { key: 'background', label: 'Background', icon: 'image-outline' },
  { key: 'stickers', label: 'Stickers', icon: 'happy-outline' },
  { key: 'layers', label: 'Layers', icon: 'layers-outline' },
  { key: 'export', label: 'Export', icon: 'share-outline' },
];

const STICKERS =
  '✨ 🔥 💖 🎉 🎊 🎈 🎁 🎂 🥳 😍 😎 🤩 😂 🥰 👏 🙌 👋 💯 ⭐ 🌟 💫 ⚡ 🌈 ☀️ 🌙 🌸 🌺 🌴 🍀 🍕 ☕ 🍰 🎵 🎧 📣 📢 💼 📈 🚀 💡 🏆 🎯 ✅ ❤️ 💜 💙 💚 🧡 🪔 🎄 🎃 🕌 🛕 🪅 🇮🇳 📍 ⏰ 📅 💬'.split(
    ' ',
  );

/** A premium effect brings its own look, so the old outline/glow/shadow/3D don't mix in. */
const PLAIN_LOOK = { outline: null, glow: null, shadow: null, depth: null } as const;

const TEMPLATES = STUDIO_TEMPLATES.map((t) => ({
  ...t,
  parsed: StudioDesignSchema.parse(t.design),
}));
const START = TEMPLATES.find((t) => t.id === 'gradient-hello')!.parsed;
const PHASE: Record<Exclude<StudioAnimGroup, 'premium'>, 'in' | 'loop' | 'out'> = {
  entrance: 'in',
  continuous: 'loop',
  exit: 'out',
};

/** Fresh layer ids so a template used twice never shares ids with the first copy. */
const fresh = (d: StudioDesign): StudioDesign =>
  StudioDesignSchema.parse({ ...d, layers: d.layers.map((l) => ({ ...l, id: studioLayerId() })) });

function Swatch({
  fill,
  on,
  onPress,
  label,
}: {
  fill: StudioFill;
  on?: boolean;
  onPress: () => void;
  label: string;
}) {
  const { theme } = useTheme();
  const ring = {
    borderColor: on ? theme.colors.accent : theme.colors.border,
    borderWidth: on ? 3 : 1,
  };
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!on }}
    >
      {fill.k === 'grad' ? (
        <LinearGradient
          colors={fill.stops as unknown as [string, string, ...string[]]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.swatch, ring]}
        />
      ) : (
        <View
          style={[
            styles.swatch,
            ring,
            { backgroundColor: fill.k === 'solid' ? fill.c : 'transparent' },
          ]}
        />
      )}
    </Pressable>
  );
}

function Pill({
  label,
  on,
  onPress,
  locked,
}: {
  label: string;
  on?: boolean;
  onPress: () => void;
  locked?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={
        locked
          ? () => Alert.alert('Not in your plan', `${label} isn’t included in your plan.`)
          : onPress
      }
      accessibilityRole="button"
      accessibilityState={{ selected: !!on, disabled: !!locked }}
      accessibilityLabel={locked ? `${label}, locked by your plan` : label}
      style={[
        styles.pill,
        {
          backgroundColor: on ? c.accent : c.surfaceRaised,
          borderColor: on ? c.accent : c.border,
          opacity: locked ? 0.5 : 1,
        },
      ]}
    >
      {locked ? <Ionicons name="lock-closed" size={12} color={c.textMuted} /> : null}
      <Text variant="label" style={{ color: on ? c.onAccent : c.text }}>
        {label}
      </Text>
    </Pressable>
  );
}

function Row({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: space.xs }}>
      <Text variant="overline" tone="muted">
        {title}
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {children}
      </ScrollView>
    </View>
  );
}

/**
 * Text & Status Studio on the phone (docs/text-studio.md): the same designs, fonts, colours,
 * animations and templates as the web studio, drawn by the same renderer.
 */
export default function StatusStudio() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const { e } = useMyEntitlements();
  const rights = useMemo(
    () => ({
      studio: featureUsable(e, 'creative.studio'),
      exportOk: featureUsable(e, 'creative.export'),
      font: (id: string) => choiceAllowed(e, 'creative.fonts', id),
      anim: (id: string) => choiceAllowed(e, 'creative.animations', id),
    }),
    [e],
  );
  const drafts = useNet<SavedStudioDesign[]>('/v1/studio/designs');

  const [design, setDesign] = useState<StudioDesign>(() => getStudioDraft() ?? fresh(START));
  const [past, setPast] = useState<StudioDesign[]>([]);
  const [future, setFuture] = useState<StudioDesign[]>([]);
  const [selected, setSelected] = useState<string | null>(
    design.layers.find((l) => l.kind === 'text')?.id ?? null,
  );
  const [tool, setTool] = useState<Tool>('templates');
  const [category, setCategory] = useState<StudioTemplateCategory | 'all'>('all');
  const [fontCat, setFontCat] = useState<StudioFontCategory | 'all'>('all');
  const [animGroup, setAnimGroup] = useState<StudioAnimGroup>('entrance');
  const [busy, setBusy] = useState<string | null>(null);
  const lastKey = useRef<string | null>(null);
  const view = useRef<StudioViewHandle>(null);
  const textInput = useRef<ElementRef<typeof TextInput>>(null);

  const layer = design.layers.find((l) => l.id === selected) ?? null;

  /** Every change goes through here so Undo works; slider drags with the same key merge. */
  const commit = (next: StudioDesign, key?: string) => {
    if (!key || key !== lastKey.current) {
      setPast((p) => [...p.slice(-49), design]);
      setFuture([]);
    }
    lastKey.current = key ?? null;
    setDesign(next);
  };
  const patchLayer = (f: (l: StudioLayer) => StudioLayer, key?: string) =>
    layer &&
    commit({ ...design, layers: design.layers.map((l) => (l.id === layer.id ? f(l) : l)) }, key);
  const setStyle = (s: Partial<StudioTextStyle>, key?: string) =>
    patchLayer((l) => ({ ...l, style: { ...l.style, ...s } }), key);
  const setAnim = (a: Partial<StudioAnim>, key?: string) => {
    patchLayer((l) => ({ ...l, anim: { ...l.anim, ...a } }), key);
    setTimeout(() => view.current?.replay(), 40);
  };
  const undo = () => {
    const prev = past.at(-1);
    if (!prev) return;
    setPast(past.slice(0, -1));
    setFuture([design, ...future]);
    lastKey.current = null;
    setDesign(prev);
  };
  const redo = () => {
    const next = future[0];
    if (!next) return;
    setFuture(future.slice(1));
    setPast([...past, design]);
    lastKey.current = null;
    setDesign(next);
  };
  const addLayer = (l: StudioLayer) => {
    if (design.layers.length >= 24)
      return Alert.alert('Too many layers', 'A design holds up to 24 layers.');
    commit({ ...design, layers: [...design.layers, l] });
    setSelected(l.id);
  };
  const useTemplate = (d: StudioDesign) => {
    const next = fresh(d);
    commit(next);
    setSelected(next.layers.find((l) => l.kind === 'text')?.id ?? null);
  };

  const allowed = (d: StudioDesign) => {
    const u = studioDesignUses(d);
    return u.fonts.every(rights.font) && u.animations.every(rights.anim);
  };

  const saveDraft = async (kind: 'draft' | 'template') => {
    const name =
      (design.layers.find((l) => l.kind === 'text')?.text ?? 'Design')
        .split('\n')[0]!
        .slice(0, 60) || 'Design';
    await engine.netAct({
      method: 'POST',
      path: '/v1/studio/designs',
      body: { kind, name, design },
      label: kind === 'draft' ? 'Studio draft' : 'Studio template',
      scopes: [],
    });
    Alert.alert(
      kind === 'draft' ? 'Draft saved' : 'Saved to My templates',
      'You’ll find it under Templates on any device.',
    );
    setTimeout(() => void drafts.reload(), 800);
  };

  const exportAs = async (format: StudioExportFormat) => {
    if (!rights.exportOk)
      return Alert.alert('Not in your plan', 'Exporting designs isn’t included in your plan.');
    setBusy(format);
    try {
      const { dataUrl, mime } = await view.current!.exportAs(format, format === 'gif' ? 540 : 1080);
      const ext = mime.includes('png')
        ? 'png'
        : mime.includes('jpeg')
          ? 'jpg'
          : mime.includes('gif')
            ? 'gif'
            : mime.includes('mp4')
              ? 'mp4'
              : 'webm';
      const name = `sampconnect-design-${Date.now()}.${ext}`;
      const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
      if (Platform.OS === 'web') {
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = name;
        a.click();
      } else await shareDocument(cacheFile(name, b64), mime, 'Save or share your design');
    } catch (err) {
      Alert.alert('Export didn’t work', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const done = () => {
    if (!design.layers.some((l) => l.kind === 'text' && l.text.trim()))
      return Alert.alert(
        'Add some text',
        'A status design needs at least one text box with words in it.',
      );
    if (!allowed(design))
      return Alert.alert(
        'Not in your plan',
        'This design uses fonts or effects your plan doesn’t include.',
      );
    setStudioDraft(design);
    router.back();
  };

  const header = (
    <View style={styles.headerRow}>
      <Pressable
        onPress={undo}
        disabled={!past.length}
        accessibilityRole="button"
        accessibilityLabel="Undo"
        hitSlop={8}
      >
        <Ionicons name="arrow-undo" size={22} color={past.length ? c.text : c.textSubtle} />
      </Pressable>
      <Pressable
        onPress={redo}
        disabled={!future.length}
        accessibilityRole="button"
        accessibilityLabel="Redo"
        hitSlop={8}
      >
        <Ionicons name="arrow-redo" size={22} color={future.length ? c.text : c.textSubtle} />
      </Pressable>
      <Pressable
        onPress={done}
        accessibilityRole="button"
        accessibilityLabel="Use this design"
        hitSlop={8}
      >
        <Text variant="bodyStrong" tone="accent">
          Use
        </Text>
      </Pressable>
    </View>
  );

  if (e && !rights.studio)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: 'Studio' }} />
        <View style={{ padding: space.lg, gap: space.md }}>
          <Text variant="heading">Studio isn’t in your plan</Text>
          <Text tone="muted">
            Ask your workspace owner about plans that include the Text & Status Studio.
          </Text>
        </View>
      </Screen>
    );

  const textLayer = layer?.kind === 'text' ? layer : null;
  const fonts = STUDIO_FONTS.filter((f) => fontCat === 'all' || f.category === fontCat);

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Studio', headerRight: () => header }} />
      <View style={[styles.stage, { backgroundColor: c.surfaceSunken }]}>
        <StudioView
          ref={view}
          design={design}
          edit
          playing
          loop
          selectedId={selected}
          onSelect={setSelected}
          onTransform={(id, p) => {
            const l = design.layers.find((x) => x.id === id);
            if (!l || l.locked) return;
            commit(
              { ...design, layers: design.layers.map((x) => (x.id === id ? { ...x, ...p } : x)) },
              `move-${id}`,
            );
          }}
          onEditText={(id) => {
            setSelected(id);
            setTool('text');
            setTimeout(() => textInput.current?.focus(), 80);
          }}
          style={styles.canvas}
        />
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0 }}
        contentContainerStyle={[styles.row, styles.tools]}
      >
        {TOOLS.map((t) => (
          <Pressable
            key={t.key}
            onPress={() => setTool(t.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: tool === t.key }}
            style={[styles.tool, tool === t.key && { backgroundColor: alpha(c.accent, 0.14) }]}
          >
            <Ionicons name={t.icon} size={20} color={tool === t.key ? c.accent : c.textMuted} />
            <Text variant="meta" style={{ color: tool === t.key ? c.accent : c.textMuted }}>
              {t.label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.panel}
        keyboardShouldPersistTaps="handled"
      >
        {tool === 'templates' ? (
          <>
            <Row title="Category">
              <Pill
                label={`All ${TEMPLATES.length}`}
                on={category === 'all'}
                onPress={() => setCategory('all')}
              />
              {STUDIO_TEMPLATE_CATEGORIES.map((k) => (
                <Pill
                  key={k}
                  label={STUDIO_TEMPLATE_CATEGORY_LABELS[k]}
                  on={category === k}
                  onPress={() => setCategory(k)}
                />
              ))}
            </Row>
            <View style={styles.grid}>
              {TEMPLATES.filter((t) => category === 'all' || t.category === category).map((t) => (
                <Pill
                  key={t.id}
                  label={t.label}
                  locked={!allowed(t.parsed)}
                  onPress={() => useTemplate(t.parsed)}
                />
              ))}
            </View>
            {drafts.data?.length ? (
              <Row title="My drafts and templates">
                {drafts.data.map((s) => (
                  <Pill
                    key={s.designId}
                    label={`${s.kind === 'template' ? '★ ' : ''}${s.name}`}
                    onPress={() => useTemplate(s.design)}
                  />
                ))}
              </Row>
            ) : null}
            <View style={styles.row}>
              <Button
                title="Save draft"
                kind="quiet"
                icon="save-outline"
                onPress={() => void saveDraft('draft')}
              />
              <Button
                title="Save as template"
                kind="quiet"
                icon="star-outline"
                onPress={() => void saveDraft('template')}
              />
            </View>
          </>
        ) : tool === 'stickers' ? (
          <>
            <Button
              title="Add text"
              icon="add"
              onPress={() =>
                addLayer(studioTextLayer('Your text', { y: 700, anim: { in: 'pop-in' } }))
              }
            />
            <View style={styles.grid}>
              {STICKERS.map((s) => (
                <Pressable
                  key={s}
                  onPress={() =>
                    addLayer(
                      StudioLayerSchema.parse({
                        id: studioLayerId(),
                        kind: 'sticker',
                        x: 540,
                        y: 700,
                        w: 220,
                        h: 220,
                        text: s,
                        anim: { in: 'pop-in', loop: 'float' },
                      }),
                    )
                  }
                  accessibilityRole="button"
                  accessibilityLabel={`Add ${s}`}
                  style={styles.emoji}
                >
                  <Text style={{ fontSize: 28 }}>{s}</Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : tool === 'background' ? (
          <>
            <Row title="Colour or gradient">
              {[
                ...STUDIO_FILL_PRESETS.map((p) => p.fill),
                ...STUDIO_COLORS.dark.map((h) => ({ k: 'solid', c: h }) as StudioFill),
              ].map((f, i) => (
                <Swatch
                  key={i}
                  fill={f}
                  label={`Background ${i + 1}`}
                  on={JSON.stringify(f) === JSON.stringify(design.background.fill)}
                  onPress={() =>
                    commit({ ...design, background: { ...design.background, fill: f } })
                  }
                />
              ))}
            </Row>
            <Row title="Pattern">
              {STUDIO_PATTERNS.map((p) => (
                <Pill
                  key={p}
                  label={p === 'none' ? 'None' : p[0]!.toUpperCase() + p.slice(1)}
                  on={design.background.pattern === p}
                  onPress={() =>
                    commit({ ...design, background: { ...design.background, pattern: p } })
                  }
                />
              ))}
            </Row>
            <Row title="Moving effects">
              {STUDIO_PARTICLES.map((p) => (
                <Pill
                  key={p}
                  label={STUDIO_PARTICLE_LABELS[p]}
                  on={design.background.particles === p}
                  onPress={() =>
                    commit({ ...design, background: { ...design.background, particles: p } })
                  }
                />
              ))}
            </Row>
            <View style={styles.switchRow}>
              <Text>Move the background slowly</Text>
              <Switch
                value={design.background.animated}
                onValueChange={(v) =>
                  commit({ ...design, background: { ...design.background, animated: v } })
                }
              />
            </View>
            <Slider
              label="Status length"
              value={design.duration / 1000}
              min={2}
              max={30}
              step={1}
              valueText={`${design.duration / 1000} seconds`}
              onChange={(v) => commit({ ...design, duration: v * 1000 }, 'duration')}
            />
          </>
        ) : tool === 'layers' ? (
          [...design.layers].reverse().map((l) => {
            const i = design.layers.indexOf(l);
            const move = (to: number) => {
              const arr = [...design.layers];
              arr.splice(i, 1);
              arr.splice(to, 0, l);
              commit({ ...design, layers: arr });
            };
            const set = (p: Partial<StudioLayer>) =>
              commit({
                ...design,
                layers: design.layers.map((x) => (x.id === l.id ? { ...x, ...p } : x)),
              });
            return (
              <Pressable
                key={l.id}
                onPress={() => setSelected(l.id)}
                style={[
                  styles.layerRow,
                  {
                    borderColor: l.id === selected ? c.accent : c.border,
                    backgroundColor: c.surfaceRaised,
                  },
                ]}
              >
                <Text numberOfLines={1} style={{ flex: 1 }}>
                  {l.kind === 'shape' ? `Shape: ${l.shape}` : l.text || 'Text'}
                </Text>
                <Pressable
                  onPress={() => i < design.layers.length - 1 && move(i + 1)}
                  accessibilityLabel="Bring forward"
                  hitSlop={6}
                >
                  <Ionicons name="chevron-up" size={20} color={c.textMuted} />
                </Pressable>
                <Pressable
                  onPress={() => i > 0 && move(i - 1)}
                  accessibilityLabel="Send backward"
                  hitSlop={6}
                >
                  <Ionicons name="chevron-down" size={20} color={c.textMuted} />
                </Pressable>
                <Pressable
                  onPress={() => set({ hidden: !l.hidden })}
                  accessibilityLabel={l.hidden ? 'Show' : 'Hide'}
                  hitSlop={6}
                >
                  <Ionicons
                    name={l.hidden ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color={c.textMuted}
                  />
                </Pressable>
                <Pressable
                  onPress={() => set({ locked: !l.locked })}
                  accessibilityLabel={l.locked ? 'Unlock' : 'Lock'}
                  hitSlop={6}
                >
                  <Ionicons
                    name={l.locked ? 'lock-closed' : 'lock-open-outline'}
                    size={20}
                    color={c.textMuted}
                  />
                </Pressable>
                <Pressable
                  onPress={() => addLayer({ ...l, id: studioLayerId(), x: l.x + 40, y: l.y + 40 })}
                  accessibilityLabel="Duplicate"
                  hitSlop={6}
                >
                  <Ionicons name="copy-outline" size={20} color={c.textMuted} />
                </Pressable>
                <Pressable
                  onPress={() =>
                    design.layers.length > 1 &&
                    commit({ ...design, layers: design.layers.filter((x) => x.id !== l.id) })
                  }
                  accessibilityLabel="Delete"
                  hitSlop={6}
                >
                  <Ionicons name="trash-outline" size={20} color={c.danger} />
                </Pressable>
              </Pressable>
            );
          })
        ) : tool === 'export' ? (
          <>
            <Text tone="muted">
              Saved at full quality in the shape you chose. GIF and video play the animation once.
            </Text>
            {(
              [
                ['png', 'Picture (PNG)'],
                ['jpg', 'Picture (JPG)'],
                ['gif', 'Animated GIF'],
                ['video', 'Video'],
              ] as const
            ).map(([f, label]) => (
              <Button
                key={f}
                title={label}
                kind="quiet"
                icon="download-outline"
                busy={busy === f}
                disabled={!!busy}
                onPress={() => void exportAs(f)}
              />
            ))}
          </>
        ) : !layer ? (
          <Text tone="muted">Tap a text, sticker or shape on the design to change it.</Text>
        ) : tool === 'text' ? (
          <>
            {layer.kind !== 'shape' ? (
              <TextInput
                ref={textInput}
                value={layer.text}
                onChangeText={(t) =>
                  patchLayer((l) => ({ ...l, text: t, runs: [] }), `text-${layer.id}`)
                }
                multiline
                maxLength={500}
                accessibilityLabel="Text"
                style={[
                  styles.input,
                  { color: c.text, borderColor: c.border, backgroundColor: c.surfaceRaised },
                ]}
              />
            ) : null}
            {textLayer ? (
              <>
                <Row title="Font style">
                  <Pill label="All" on={fontCat === 'all'} onPress={() => setFontCat('all')} />
                  {STUDIO_FONT_CATEGORIES.map((k) => (
                    <Pill
                      key={k}
                      label={STUDIO_FONT_CATEGORY_LABELS[k]}
                      on={fontCat === k}
                      onPress={() => setFontCat(k)}
                    />
                  ))}
                </Row>
                <Row title="Font">
                  {fonts.map((f) => (
                    <Pill
                      key={f.id}
                      label={f.label}
                      locked={!rights.font(f.id)}
                      on={textLayer.style.font === f.id}
                      onPress={() => setStyle({ font: f.id })}
                    />
                  ))}
                </Row>
                <Row title="Weight and style">
                  {[300, 400, 600, 700, 900].map((w) => (
                    <Pill
                      key={w}
                      label={String(w)}
                      on={textLayer.style.weight === w}
                      onPress={() => setStyle({ weight: w })}
                    />
                  ))}
                  <Pill
                    label="Italic"
                    on={textLayer.style.italic}
                    onPress={() => setStyle({ italic: !textLayer.style.italic })}
                  />
                  <Pill
                    label="Underline"
                    on={textLayer.style.underline}
                    onPress={() => setStyle({ underline: !textLayer.style.underline })}
                  />
                </Row>
                <Row title="Align and case">
                  {(['left', 'center', 'right'] as const).map((a) => (
                    <Pill
                      key={a}
                      label={a[0]!.toUpperCase() + a.slice(1)}
                      on={textLayer.style.align === a}
                      onPress={() => setStyle({ align: a })}
                    />
                  ))}
                  {(['none', 'upper', 'lower', 'title'] as const).map((k) => (
                    <Pill
                      key={k}
                      label={
                        k === 'none'
                          ? 'As typed'
                          : k === 'upper'
                            ? 'ABC'
                            : k === 'lower'
                              ? 'abc'
                              : 'Abc'
                      }
                      on={textLayer.style.case === k}
                      onPress={() => setStyle({ case: k })}
                    />
                  ))}
                </Row>
                <Slider
                  label="Size"
                  value={textLayer.style.size}
                  min={24}
                  max={300}
                  step={2}
                  valueText={`${textLayer.style.size}`}
                  onChange={(v) => setStyle({ size: v }, 'size')}
                />
                <Slider
                  label="Letter spacing"
                  value={textLayer.style.letterSpacing}
                  min={-0.1}
                  max={1}
                  step={0.02}
                  valueText={textLayer.style.letterSpacing.toFixed(2)}
                  onChange={(v) => setStyle({ letterSpacing: v }, 'ls')}
                />
                <Slider
                  label="Curve"
                  value={textLayer.style.curve}
                  min={-100}
                  max={100}
                  step={5}
                  centered
                  valueText={`${textLayer.style.curve}`}
                  onChange={(v) => setStyle({ curve: v }, 'curve')}
                />
                <Row title="Text box">
                  {STUDIO_BOXES.map((b) => (
                    <Pill
                      key={b}
                      label={STUDIO_BOX_LABELS[b]}
                      on={textLayer.style.box === b}
                      onPress={() => setStyle({ box: b })}
                    />
                  ))}
                </Row>
              </>
            ) : null}
            <Slider
              label="Rotate"
              value={layer.rotation}
              min={-180}
              max={180}
              step={1}
              centered
              valueText={`${Math.round(layer.rotation)}°`}
              onChange={(v) => patchLayer((l) => ({ ...l, rotation: v }), 'rot')}
            />
          </>
        ) : tool === 'colour' ? (
          <>
            <Row title="Gradients and metallics">
              {STUDIO_FILL_PRESETS.map((p) => (
                <Swatch
                  key={p.id}
                  fill={p.fill}
                  label={p.label}
                  on={JSON.stringify(layer.style.fill) === JSON.stringify(p.fill)}
                  onPress={() => setStyle({ fill: p.fill })}
                />
              ))}
            </Row>
            {(Object.keys(STUDIO_COLORS) as (keyof typeof STUDIO_COLORS)[]).map((g) => (
              <Row key={g} title={`${g[0]!.toUpperCase()}${g.slice(1)} colours`}>
                {STUDIO_COLORS[g].map((h) => (
                  <Swatch
                    key={h}
                    fill={{ k: 'solid', c: h }}
                    label={h}
                    on={layer.style.fill.k === 'solid' && layer.style.fill.c === h}
                    onPress={() => setStyle({ fill: { k: 'solid', c: h } })}
                  />
                ))}
              </Row>
            ))}
            {textLayer ? (
              <>
                <Row title="Glow">
                  <Pill
                    label="None"
                    on={!textLayer.style.glow}
                    onPress={() => setStyle({ glow: null })}
                  />
                  {STUDIO_COLORS.neon.map((h) => (
                    <Swatch
                      key={h}
                      fill={{ k: 'solid', c: h }}
                      label={`Glow ${h}`}
                      on={textLayer.style.glow?.c === h}
                      onPress={() =>
                        setStyle({ glow: { c: h, size: textLayer.style.glow?.size ?? 24 } })
                      }
                    />
                  ))}
                </Row>
                <Row title="Outline">
                  <Pill
                    label="None"
                    on={!textLayer.style.outline}
                    onPress={() => setStyle({ outline: null })}
                  />
                  {['#000000', '#FFFFFF', '#7C3AED', '#F43F5E', '#0EA5E9'].map((h) => (
                    <Swatch
                      key={h}
                      fill={{ k: 'solid', c: h }}
                      label={`Outline ${h}`}
                      on={textLayer.style.outline?.c === h}
                      onPress={() =>
                        setStyle({ outline: { c: h, w: textLayer.style.outline?.w ?? 4 } })
                      }
                    />
                  ))}
                </Row>
                <Row title="Shadow and 3D">
                  <Pill
                    label="No shadow"
                    on={!textLayer.style.shadow}
                    onPress={() => setStyle({ shadow: null })}
                  />
                  <Pill
                    label="Soft shadow"
                    on={!!textLayer.style.shadow}
                    onPress={() => setStyle({ shadow: { c: '#00000099', blur: 18, x: 0, y: 8 } })}
                  />
                  <Pill
                    label="No 3D"
                    on={!textLayer.style.depth}
                    onPress={() => setStyle({ depth: null })}
                  />
                  <Pill
                    label="3D"
                    on={!!textLayer.style.depth}
                    onPress={() => setStyle({ depth: { c: '#1E1B4B', d: 12 } })}
                  />
                </Row>
              </>
            ) : null}
            <Slider
              label="Opacity"
              value={layer.style.opacity}
              min={0.1}
              max={1}
              step={0.05}
              valueText={`${Math.round(layer.style.opacity * 100)}%`}
              onChange={(v) => setStyle({ opacity: v }, 'op')}
            />
          </>
        ) : (
          <>
            <Row title="Gallery">
              {STUDIO_ANIM_GROUPS.map((g) => (
                <Pill
                  key={g}
                  label={STUDIO_ANIM_GROUP_LABELS[g]}
                  on={animGroup === g}
                  onPress={() => setAnimGroup(g)}
                />
              ))}
            </Row>
            <View style={styles.grid}>
              {animGroup === 'premium' ? (
                <>
                  <Pill
                    label="None"
                    on={!layer.anim.effect}
                    onPress={() => setAnim({ effect: null })}
                  />
                  {STUDIO_EFFECTS.map((fx) => (
                    <Pill
                      key={fx.id}
                      label={fx.label}
                      locked={!rights.anim(fx.id)}
                      on={layer.anim.effect === fx.id}
                      onPress={() => {
                        const x = studioEffect(fx.id)!;
                        patchLayer((l) => ({
                          ...l,
                          style:
                            l.kind === 'text' ? { ...l.style, ...PLAIN_LOOK, ...x.look } : l.style,
                          anim: {
                            ...l.anim,
                            effect: x.id,
                            in: x.in ?? null,
                            loop: x.loop ?? null,
                            particles: x.particles ?? 'none',
                          },
                        }));
                        setTimeout(() => view.current?.replay(), 40);
                      }}
                    />
                  ))}
                </>
              ) : (
                <>
                  <Pill
                    label="None"
                    on={!layer.anim[PHASE[animGroup]]}
                    onPress={() => setAnim({ [PHASE[animGroup]]: null })}
                  />
                  {STUDIO_ANIMATIONS.filter((a) => a.phase === PHASE[animGroup]).map((a) => (
                    <Pill
                      key={a.id}
                      label={a.label}
                      locked={!rights.anim(a.id)}
                      on={layer.anim[PHASE[animGroup]] === a.id}
                      onPress={() => setAnim({ [PHASE[animGroup]]: a.id, effect: null })}
                    />
                  ))}
                </>
              )}
            </View>
            <Row title="Animate by">
              {(['auto', 'block', 'word', 'letter'] as const).map((u) => (
                <Pill
                  key={u}
                  label={
                    u === 'auto'
                      ? 'Auto'
                      : u === 'block'
                        ? 'Whole text'
                        : u === 'word'
                          ? 'Word'
                          : 'Letter'
                  }
                  on={layer.anim.unit === u}
                  onPress={() => setAnim({ unit: u })}
                />
              ))}
            </Row>
            <Slider
              label="Speed"
              value={layer.anim.speed}
              min={0.25}
              max={4}
              step={0.25}
              valueText={`${layer.anim.speed}× length`}
              onChange={(v) => setAnim({ speed: v }, 'speed')}
            />
            <Slider
              label="Strength"
              value={layer.anim.intensity}
              min={0}
              max={2}
              step={0.1}
              valueText={layer.anim.intensity.toFixed(1)}
              onChange={(v) => setAnim({ intensity: v }, 'int')}
            />
            <Slider
              label="Start after"
              value={layer.anim.delay / 1000}
              min={0}
              max={10}
              step={0.1}
              valueText={`${(layer.anim.delay / 1000).toFixed(1)} s`}
              onChange={(v) => setAnim({ delay: Math.round(v * 1000) }, 'delay')}
            />
            <View style={styles.switchRow}>
              <Text>Keep the movement going</Text>
              <Switch
                value={layer.anim.loopForever}
                onValueChange={(v) => setAnim({ loopForever: v })}
              />
            </View>
            <Button
              title="Play again"
              kind="quiet"
              icon="refresh"
              onPress={() => view.current?.replay()}
            />
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  stage: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: space.sm,
    height: '46%',
  },
  canvas: { height: '100%', borderRadius: radius.lg },
  tools: { paddingHorizontal: space.md, paddingVertical: space.xs },
  tool: {
    alignItems: 'center',
    paddingHorizontal: space.sm,
    paddingVertical: 6,
    borderRadius: radius.md,
    gap: 2,
  },
  panel: { padding: space.md, gap: space.md, paddingBottom: 60 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  swatch: { width: 36, height: 36, borderRadius: 18 },
  emoji: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  input: {
    minHeight: 70,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: space.sm,
    fontSize: 16,
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  layerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.sm,
    borderRadius: radius.md,
    borderWidth: 1,
  },
});
