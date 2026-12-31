import {
  sceneHasTable,
  type Scene,
  type SceneButton,
  type SceneCell,
  type SceneGrid,
} from '@sampledge/contracts';
import { useEffect, useReducer, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Text } from '../Text';
import { useDeep } from '../../lib/gameLook';
import { SceneTable } from './CanvasBoard';
import type { SceneParts } from './canvasBoardTypes';
import { LookSwitch } from './LookSwitch';
import { SceneMarkView } from './SceneMarkView';
import { useFullView } from '../../lib/fullView';
import { playTune } from '../../lib/tune';

/** What the 3D table takes over until it says otherwise. */
const ALL: SceneParts = { prompt: false, hero: true, grids: true, buttons: true };

/**
 * Draws any Games hub scene on the phone (docs/games-hub.md): the same pure scene the web
 * draws, so every game plays the same everywhere.
 */
export function SceneView({
  scene,
  onAction,
  disabled,
  now,
  canvas,
  game,
  flat,
  deep: always,
}: {
  scene: Scene;
  /** Game id: gives the scene its 3D table and the 3D or 2D switch. */
  game?: string;
  /** The game's own flat board, for games that don't use the scene in 2D. */
  flat?: React.ReactNode;
  /** 3D whatever the setting (a chat card opened in 3D). */
  deep?: boolean;
  onAction: (a: unknown) => void;
  disabled?: boolean;
  now?: () => number;
  canvas?: React.ReactNode;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const act = (a: unknown) => {
    if (!disabled && a !== undefined) onAction(a);
  };
  const look = useDeep();
  const [flatOnly, setFlatOnly] = useState(false);
  const [parts, setParts] = useState(ALL);
  const table = !!game && !flatOnly && !scene.canvas && sceneHasTable(scene);
  const deep = table && (always ?? look.deep);
  const hides = (part: keyof SceneParts) => deep && parts[part];
  const tone =
    scene.statusTone === 'good'
      ? c.success
      : scene.statusTone === 'bad'
        ? c.danger
        : scene.statusTone === 'warn'
          ? c.warning
          : c.accent;
  if (flat && !deep) return <>{flat}</>;
  return (
    <View style={styles.wrap} testID="game-scene">
      {scene.sound ? <SceneTune sound={scene.sound} /> : null}
      {scene.status || scene.deadline ? (
        <View style={styles.row}>
          {scene.status ? (
            <View style={[styles.pill, { backgroundColor: alpha(tone, 0.15) }]}>
              <Text variant="label" style={{ color: tone, textAlign: 'center' }}>
                {scene.status}
              </Text>
            </View>
          ) : null}
          {scene.deadline ? <Countdown deadline={scene.deadline} now={now} /> : null}
        </View>
      ) : null}
      {scene.stats?.length ? (
        <View style={styles.row}>
          {scene.stats.map((s, i) => (
            <View
              key={i}
              style={[styles.stat, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
            >
              <Text variant="overline" tone="subtle">
                {s.label}
              </Text>
              <Text variant="title" style={s.color ? { color: s.color } : undefined}>
                {s.value}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {table && always === undefined ? <LookSwitch /> : null}
      {scene.prompt && !hides('prompt') ? (
        <View style={{ alignItems: 'center', gap: 2 }}>
          {scene.promptLabel ? (
            <Text variant="overline" tone="accent">
              {scene.promptLabel}
            </Text>
          ) : null}
          <Text variant="heading" style={{ textAlign: 'center' }}>
            {scene.prompt}
          </Text>
        </View>
      ) : null}
      {scene.clues?.length ? (
        <View
          style={{
            alignSelf: 'stretch',
            gap: 6,
            padding: 12,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: c.border,
            backgroundColor: c.surfaceRaised,
          }}
        >
          {scene.clues.map((line, i) => (
            <Text key={i}>{line}</Text>
          ))}
        </View>
      ) : null}
      {scene.mark ? <SceneMarkView mark={scene.mark} /> : null}
      {deep ? (
        <SceneTable
          game={game!}
          scene={scene}
          disabled={!!disabled}
          onAction={act}
          onShows={setParts}
          onFailed={() => setFlatOnly(true)}
        />
      ) : null}
      {scene.hero && !hides('hero') ? (
        <Pressable
          disabled={disabled || scene.hero.action === undefined}
          onPressIn={() => act(scene.hero?.action)}
          style={[styles.hero, { backgroundColor: scene.hero.bg ?? c.surfaceRaised }]}
          testID="game-hero"
        >
          <Text style={{ fontSize: 56, lineHeight: 64, color: scene.hero.fg }}>
            {scene.hero.text}
          </Text>
          {scene.hero.caption ? (
            <Text variant="bodyStrong" style={{ color: scene.hero.fg }}>
              {scene.hero.caption}
            </Text>
          ) : null}
        </Pressable>
      ) : null}
      {canvas && scene.canvas ? canvas : null}
      {hides('grids') ? null : scene.gridsSideBySide && scene.grids?.length === 2 ? (
        <View style={{ flexDirection: 'row', gap: 8, alignSelf: 'center' }}>
          {scene.grids.map((g, i) => (
            <Grid key={i} grid={g} onAction={act} disabled={disabled} count={2} half />
          ))}
        </View>
      ) : (
        scene.grids?.map((g, i) =>
          g.choice ? null : (
            <Grid
              key={i}
              grid={g}
              onAction={act}
              disabled={disabled}
              count={scene.grids!.length}
              max={scene.grids!.some((x) => x.choice) ? 170 : undefined}
            />
          ),
        )
      )}
      {!hides('grids') && scene.grids?.some((g) => g.choice) ? (
        <View style={styles.choices}>
          {scene.grids.map((g, i) => {
            if (!g.choice) return null;
            const { action, tone } = g.choice;
            const open = action !== undefined && !disabled;
            const col = tone === 'good' ? c.success : tone === 'bad' ? c.danger : c.border;
            return (
              <Pressable
                key={i}
                accessibilityRole="button"
                accessibilityLabel={`Answer ${g.label ?? ''}`}
                accessibilityState={{ disabled: !open }}
                disabled={!open}
                onPress={() => act(action)}
                testID="choice-board"
                style={[
                  styles.choice,
                  { borderColor: col, backgroundColor: tone ? alpha(col, 0.15) : c.surface },
                  !open && !tone && { opacity: 0.6 },
                ]}
              >
                <View
                  pointerEvents="none"
                  importantForAccessibility="no-hide-descendants"
                  accessibilityElementsHidden
                >
                  <Grid grid={g} onAction={act} disabled count={1} max={130} />
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {scene.buttons?.length && !hides('buttons') ? (
        <Buttons
          buttons={scene.buttons}
          layout={scene.buttonLayout}
          onAction={act}
          disabled={disabled}
        />
      ) : null}
      {scene.input ? <InputBox input={scene.input} onAction={act} disabled={disabled} /> : null}
      {scene.controls?.length ? (
        <View style={[styles.row, { flexWrap: 'wrap' }]}>
          {scene.controls.map((b, i) => (
            <Button
              key={`${b.label}-${i}`}
              title={b.label}
              kind={b.tone === 'primary' ? 'primary' : b.tone === 'bad' ? 'danger' : 'quiet'}
              disabled={disabled || b.disabled}
              onPress={() => act(b.action)}
            />
          ))}
        </View>
      ) : null}
      {scene.lines?.length ? (
        <View style={[styles.lines, { backgroundColor: alpha(c.surfaceRaised, 0.7) }]}>
          {scene.lines.slice(-6).map((l, i) => (
            <Text
              key={i}
              variant="body"
              tone={l.tone === 'muted' ? 'subtle' : 'default'}
              style={
                l.tone === 'good'
                  ? { color: c.success }
                  : l.tone === 'bad'
                    ? { color: c.danger }
                    : undefined
              }
            >
              {l.text}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Countdown({ deadline, now }: { deadline: number; now?: () => number }) {
  const { theme } = useTheme();
  const [, tick] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, []);
  const left = Math.max(0, Math.ceil((deadline - (now ? now() : Date.now())) / 1000));
  const col = left <= 5 ? theme.colors.danger : theme.colors.textMuted;
  return (
    <View style={[styles.pill, { backgroundColor: alpha(col, 0.15) }]}>
      <Text variant="label" style={{ color: col }}>
        ⏱ {left}s
      </Text>
    </View>
  );
}

function Grid({
  grid,
  onAction,
  disabled,
  count,
  half,
  max = 520,
}: {
  grid: SceneGrid;
  onAction: (a: unknown) => void;
  disabled?: boolean;
  count: number;
  /** One of two boards shown side by side. */
  half?: boolean;
  /** Widest the board may get. */
  max?: number;
}) {
  const { width, height } = useWindowDimensions();
  const [full] = useFullView();
  const { theme } = useTheme();
  const gap = grid.gap ?? 4;
  const avail = half
    ? Math.min((width - space.lg * 2 - 16) / 2, 260)
    : Math.min(width - space.lg * 2 - 8, max);
  const most = grid.big ? 96 : 60;
  const byHeight =
    grid.rows > 10
      ? Math.floor(
          (height * (count > 1 ? 0.3 : full ? 0.66 : 0.55) - gap * (grid.rows + 1)) / grid.rows,
        )
      : most;
  const cell = Math.max(
    grid.rows === 1 ? 6 : 12,
    Math.min(most, byHeight, Math.floor((avail - gap * (grid.cols + 1)) / grid.cols)),
  );
  const r = gap <= 2 ? 2 : cell < 26 ? 4 : 8;
  return (
    <View style={{ alignItems: 'center', gap: 4 }}>
      {grid.label ? (
        <Text variant="label" tone="muted">
          {grid.label}
        </Text>
      ) : null}
      <View
        testID="game-grid"
        style={{
          width: cell * grid.cols + gap * (grid.cols + 1),
          flexDirection: 'row',
          flexWrap: 'wrap',
          padding: gap / 2,
          borderRadius: radius.md,
          backgroundColor: grid.bg ?? theme.colors.surfaceRaised,
        }}
      >
        {grid.cells.map((c, i) => (
          <Cell
            key={i}
            c={c}
            size={cell}
            gap={gap}
            r={r}
            font={grid.fontScale ?? 0.5}
            onAction={onAction}
            disabled={disabled}
          />
        ))}
      </View>
    </View>
  );
}

function Cell({
  c,
  size,
  gap,
  r,
  font,
  onAction,
  disabled,
}: {
  c: SceneCell;
  size: number;
  gap: number;
  r: number;
  font: number;
  onAction: (a: unknown) => void;
  disabled?: boolean;
}) {
  const e = c.edges;
  return (
    <Pressable
      disabled={disabled || (c.action === undefined && c.alt === undefined)}
      onPress={() => c.action !== undefined && onAction(c.action)}
      onLongPress={() => c.alt !== undefined && onAction(c.alt)}
      style={{
        width: size,
        height: size,
        margin: gap / 2,
        borderRadius: c.round ? size / 2 : r,
        backgroundColor: c.bg ?? 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: c.dim ? 0.4 : 1,
        borderWidth: c.ring ? 3 : 0,
        borderColor: c.ring,
        borderTopWidth: e?.t ? 2 : c.ring ? 3 : 0,
        borderLeftWidth: e?.l ? 2 : c.ring ? 3 : 0,
        borderBottomWidth: e?.b ? 2 : c.ring ? 3 : 0,
        borderRightWidth: e?.r ? 2 : c.ring ? 3 : 0,
        ...(e && !c.ring ? { borderColor: '#0F172A' } : null),
      }}
    >
      {c.corner ? (
        <Text style={{ position: 'absolute', top: 0, left: 2, fontSize: 8, color: c.fg }}>
          {c.corner}
        </Text>
      ) : null}
      {c.text ? (
        <Text
          style={{
            fontSize: Math.round(size * font),
            lineHeight: Math.round(size * font * 1.2),
            color: c.fg,
            fontWeight: c.bold ? '700' : '500',
          }}
        >
          {c.text}
        </Text>
      ) : null}
    </Pressable>
  );
}

function Buttons({
  buttons,
  layout = 'grid',
  onAction,
  disabled,
}: {
  buttons: SceneButton[];
  layout?: Scene['buttonLayout'];
  onAction: (a: unknown) => void;
  disabled?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  if (layout === 'wheel') {
    const R = 82;
    return (
      <View style={[styles.wheel, { backgroundColor: c.surfaceRaised }]}>
        {buttons.map((b, i) => {
          const a = (i / buttons.length) * Math.PI * 2 - Math.PI / 2;
          return (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityLabel={b.label}
              accessibilityState={{ selected: !!b.selected }}
              disabled={disabled || b.disabled}
              onPress={() => onAction(b.action)}
              style={[
                styles.wheelKey,
                {
                  left: 110 + Math.cos(a) * R - 26,
                  top: 110 + Math.sin(a) * R - 26,
                  backgroundColor: b.selected ? '#FBBF24' : c.surface,
                  transform: [{ scale: b.selected ? 1.1 : 1 }],
                },
              ]}
            >
              <Text
                style={{ fontSize: 22, fontWeight: '800', color: b.selected ? '#0F172A' : c.text }}
              >
                {b.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    );
  }
  if (layout === 'pads')
    return (
      <View style={styles.pads}>
        {buttons.map((b, i) => (
          <Pressable
            key={i}
            accessibilityLabel={b.label}
            disabled={disabled || b.disabled}
            onPressIn={() => onAction(b.action)}
            style={[
              styles.pad,
              {
                backgroundColor: b.color,
                opacity: b.selected ? 1 : b.disabled ? 0.55 : 0.85,
                borderWidth: b.selected ? 4 : 0,
                borderColor: '#fff',
              },
            ]}
          />
        ))}
      </View>
    );
  return (
    <View
      style={
        layout === 'row'
          ? [styles.row, { flexWrap: 'wrap' }]
          : { gap: space.sm, alignSelf: 'stretch' }
      }
    >
      {buttons.map((b, i) => {
        const col =
          b.tone === 'good'
            ? c.success
            : b.tone === 'bad'
              ? c.danger
              : b.tone === 'primary'
                ? c.accent
                : null;
        return (
          <Pressable
            key={`${b.label}-${i}`}
            disabled={disabled || b.disabled}
            onPress={() => onAction(b.action)}
            style={[
              styles.btn,
              layout === 'row' && { minWidth: 44, alignItems: 'center' },
              {
                backgroundColor: b.color ?? (col ? alpha(col, 0.16) : c.surfaceRaised),
                borderColor: b.selected ? c.accent : (col ?? c.border),
              },
              (disabled || b.disabled) && { opacity: 0.55 },
            ]}
          >
            <Text
              variant="bodyStrong"
              style={b.color ? { color: '#fff' } : col ? { color: col } : undefined}
            >
              {b.label}
            </Text>
            {b.hint ? (
              <Text variant="meta" tone="muted">
                {b.hint}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

function InputBox({
  input,
  onAction,
  disabled,
}: {
  input: NonNullable<Scene['input']>;
  onAction: (a: unknown) => void;
  disabled?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const n = input.count ?? 1;
  const [vals, setVals] = useState<string[]>(() => Array(n).fill(''));
  const [pick, setPick] = useState<number | null>(null);
  useEffect(() => setVals(Array(n).fill('')), [n, input.key, input.placeholder]);
  const ready = vals.every((v) => v.trim()) && (!input.pickLabel || pick !== null);
  const send = () => {
    if (!ready || disabled) return;
    onAction({
      ...(input.extra ?? {}),
      [input.key]: input.count ? vals.map((v) => v.trim()) : vals[0]!.trim(),
      ...(input.pickLabel ? { pick } : {}),
    });
    setVals(Array(n).fill(''));
    setPick(null);
  };
  return (
    <View style={{ alignSelf: 'stretch', gap: space.sm }}>
      {vals.map((v, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          {input.pickLabel ? (
            <Pressable
              accessibilityLabel={`${input.pickLabel}: ${input.labels?.[i] ?? i + 1}`}
              onPress={() => setPick(i)}
              style={[
                styles.radio,
                { borderColor: c.accent, backgroundColor: pick === i ? c.accent : 'transparent' },
              ]}
            />
          ) : null}
          <TextInput
            value={v}
            editable={!disabled}
            maxLength={input.maxLength}
            multiline={input.multiline}
            placeholder={input.labels?.[i] ?? input.placeholder}
            placeholderTextColor={c.textSubtle}
            onChangeText={(t) => setVals((x) => x.map((y, j) => (j === i ? t : y)))}
            onSubmitEditing={send}
            style={[
              styles.input,
              {
                color: c.text,
                borderColor: c.border,
                backgroundColor: c.surfaceRaised,
                minHeight: input.multiline ? 64 : 44,
              },
            ]}
            testID="game-input"
          />
        </View>
      ))}
      {input.pickLabel ? (
        <Text variant="meta" tone="muted">
          {input.pickLabel}
        </Text>
      ) : null}
      <Button title={input.submitLabel ?? 'Send'} onPress={send} disabled={!ready || disabled} />
    </View>
  );
}

const styles = StyleSheet.create({
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  choice: { borderWidth: 2, borderRadius: 16, padding: 10, alignItems: 'center' },
  wheel: { width: 220, height: 220, borderRadius: 110, alignSelf: 'center' },
  wheelKey: {
    position: 'absolute',
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  wrap: { alignItems: 'center', gap: space.md, alignSelf: 'stretch' },
  row: { flexDirection: 'row', justifyContent: 'center', gap: space.sm },
  pill: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 6, flexShrink: 1 },
  stat: {
    minWidth: 72,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignItems: 'center',
  },
  hero: {
    alignSelf: 'stretch',
    minHeight: 170,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  lines: { alignSelf: 'stretch', borderRadius: radius.md, padding: space.md, gap: 4 },
  btn: { borderRadius: radius.md, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 10 },
  pads: { width: 260, flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center' },
  pad: { width: 120, height: 120, borderRadius: 20 },
  input: { flex: 1, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 12, fontSize: 16 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2 },
});

/** Plays a scene's tune once when it changes; the button plays it again. */
function SceneTune({ sound }: { sound: NonNullable<Scene['sound']> }) {
  useEffect(() => {
    playTune(sound.notes);
    // Only when the tune itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sound.id]);
  return (
    <Button
      title="Play again"
      icon="volume-high"
      kind="quiet"
      onPress={() => playTune(sound.notes)}
    />
  );
}
