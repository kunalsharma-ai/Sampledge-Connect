import { Ionicons } from '@expo/vector-icons';
import {
  CARD_AMBIENTS,
  CARD_DECORS,
  CARD_ENTRANCES,
  CARD_FRAMES,
  CARD_LAYERS_MAX,
  CARD_OBJECTS,
  CARD_OPENINGS,
  CARD_PATTERNS,
  CARD_SHAPES,
  CARD_TEXT_EFFECTS,
  CARD_TUNES,
  CREATIVE_IMAGE_MAX_BYTES,
  CardDesignSchema,
  EMOJI_EFFECTS,
  STUDIO_FONTS,
  cardPagesFor,
  cardText,
  type CardDesign,
  type CardLayer,
  type CardPage,
} from '@sampledge/contracts';
import {
  blankCard,
  cardDecorSvg,
  freeSpot,
  isDarkColor,
  withPages,
} from '@sampledge/contracts/card-studio';
import { searchEmojiLibrary } from '@sampledge/contracts/emoji-library';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { SvgXml } from 'react-native-svg';
import { Button } from '../../components/Button';
import { CardCanvas } from '../../components/creative/CardCanvas';
import { CardViewer } from '../../components/creative/CardStill';
import { EmojiArt } from '../../components/creative/EmojiArt';
import { Choice, Colors, Field, Step, firstName } from '../../components/creative/fields';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { localFileSize } from '../../lib/localFiles';
import { useWorkspace } from '../../state/AppProvider';
import { usePeople } from '../../state/hooks';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

type Panel = 'text' | 'emoji' | 'photo' | 'shapes' | '3d' | 'paper' | 'effects';
const PANELS: { id: Panel; name: string }[] = [
  { id: 'text', name: 'Text' },
  { id: 'emoji', name: 'Emoji' },
  { id: 'photo', name: 'Photo' },
  { id: 'shapes', name: 'Decorations' },
  { id: '3d', name: '3D' },
  { id: 'paper', name: 'Background' },
  { id: 'effects', name: 'Effects' },
];
const TEXTS = [
  { id: 'Headline', font: 'playfair-display', weight: 700, size: 40, fx: 'none' },
  { id: 'Bold', font: 'poppins', weight: 900, size: 38, fx: 'block' },
  { id: 'Gold', font: 'cinzel', weight: 700, size: 34, fx: 'gold' },
  { id: 'Script', font: 'great-vibes', weight: 400, size: 48, fx: 'none' },
  { id: 'Neon', font: 'righteous', weight: 400, size: 38, fx: 'neon' },
  { id: 'Message', font: 'dm-sans', weight: 400, size: 16, fx: 'none' },
];

/** The card creator on the phone: drag, pinch and turn on the card, choose the rest below. */
export default function CardDesigner() {
  const p = useLocalSearchParams<{
    conversationId: string;
    replyTo?: string;
    start?: string;
    itemId?: string;
    /** Opened from the writing screen, one step further from the chat. */
    deep?: string;
  }>();
  const { engine, selfId } = useWorkspace();
  const nameOf = usePeople();
  const c = useTheme().theme.colors;
  const { height } = useWindowDimensions();
  const [past, setPast] = useState<{ list: CardDesign[]; at: number }>(() => {
    let start: CardDesign | null = null;
    try {
      const r = p.start ? CardDesignSchema.safeParse(JSON.parse(p.start)) : null;
      start = r?.success ? r.data : null;
    } catch {
      start = null;
    }
    return {
      list: [start ?? { ...blankCard(), from: firstName(nameOf(selfId, { asWritten: true })) }],
      at: 0,
    };
  });
  const card = past.list[past.at]!;
  const [pageNo, setPage] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>('text');
  const [query, setQuery] = useState('');
  const [viewing, setViewing] = useState(false);
  const [busy, setBusy] = useState<'save' | 'send' | 'photo' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const n = Math.min(pageNo, card.pages.length - 1);
  const page = card.pages[n]!;
  const layer = page.layers.find((l) => l.id === picked) ?? null;

  const change = (next: CardDesign) => {
    setError(null);
    setPast((x) => {
      const list = [...x.list.slice(0, x.at + 1), next].slice(-60);
      return { list, at: list.length - 1 };
    });
  };
  const setPageOf = (part: Partial<CardPage>) =>
    change({ ...card, pages: card.pages.map((x, i) => (i === n ? { ...x, ...part } : x)) });
  const setLayer = (id: string, part: Partial<CardLayer>) =>
    setPageOf({
      layers: page.layers.map((l) => (l.id === id ? ({ ...l, ...part } as CardLayer) : l)),
    });
  const add = (raw: Record<string, unknown>) => {
    if (page.layers.length >= CARD_LAYERS_MAX)
      return setError(`Up to ${CARD_LAYERS_MAX} things on a page`);
    const id = `n${Date.now().toString(36)}`.slice(-12);
    const made = CardDesignSchema.safeParse({
      ...card,
      opening: 'none',
      pages: [{ ...page, layers: [{ ...freeSpot(page), ...raw, id }] }],
    });
    if (!made.success) return;
    setPageOf({ layers: [...page.layers, made.data.pages[0]!.layers[0]!] });
    setPicked(id);
  };
  const addPhoto = async (back: boolean) => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    const a = r.canceled ? null : r.assets[0];
    if (!a) return;
    setBusy('photo');
    try {
      // Drawn again smaller, which also drops place and camera details.
      const k = Math.min(1, (back ? 1280 : 900) / Math.max(a.width, a.height));
      const img = await ImageManipulator.manipulate(a.uri)
        .resize({ width: Math.round(a.width * k), height: Math.round(a.height * k) })
        .renderAsync();
      const { uri } = await img.saveAsync({ compress: 0.88, format: SaveFormat.WEBP });
      const size = await localFileSize(uri);
      if (!size || size > CREATIVE_IMAGE_MAX_BYTES) throw new Error('Pictures can be up to 5 MB.');
      const url = await engine.uploadCreative(
        { fileName: 'photo.webp', mimeType: 'image/webp', sizeBytes: size },
        uri,
      );
      if (back) setPageOf({ img: url });
      else
        add({ k: 'pic', img: url, w: 190, ratio: Math.min(4, Math.max(0.2, a.height / a.width)) });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy(null);
  };
  const finish = async (what: 'save' | 'send') => {
    const ok = CardDesignSchema.safeParse(card);
    if (!ok.success) return setError(ok.error.issues[0]?.message ?? 'Check the card');
    setBusy(what);
    try {
      if (what === 'save') {
        await engine.saveCreativeItem(
          { kind: 'card', name: ok.data.title.slice(0, 60), data: ok.data },
          p.itemId,
        );
        router.dismiss(p.deep ? 2 : 1);
      } else {
        await engine.send(p.conversationId, cardText(ok.data), {
          creative: { kind: 'card', card: ok.data },
          replyTo: p.replyTo || null,
        });
        router.dismiss(p.deep ? 3 : 2);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(null);
    }
  };
  const emoji = useMemo(() => searchEmojiLibrary(query.trim() || 'celebration', '3d', 60), [query]);
  const tool = (
    icon: keyof typeof Ionicons.glyphMap,
    label: string,
    press: () => void,
    off = false,
  ) => (
    <Pressable
      onPress={press}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={{ padding: 8, opacity: off ? 0.35 : 1 }}
    >
      <Ionicons name={icon} size={22} color={c.text} />
    </Pressable>
  );
  const box = [styles.tile, { backgroundColor: c.surfaceRaised, borderColor: c.border }];
  const canvasWidth = Math.min(330, Math.max(190, (height - 470) * 0.75));

  return (
    <Screen edges={['bottom']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={96}
      >
        <View style={styles.bar}>
          {tool('arrow-undo', 'Undo', () => setPast((x) => ({ ...x, at: x.at - 1 })), !past.at)}
          {tool(
            'arrow-redo',
            'Redo',
            () => setPast((x) => ({ ...x, at: x.at + 1 })),
            past.at >= past.list.length - 1,
          )}
          <View style={{ flex: 1, alignItems: 'center' }}>
            {card.pages.length > 1 ? (
              <Choice
                list={[
                  { id: '0', name: 'Front' },
                  { id: '1', name: 'Inside' },
                ]}
                value={String(n)}
                onChange={(x) => {
                  setPage(Number(x));
                  setPicked(null);
                }}
              />
            ) : null}
          </View>
          {tool('play-circle-outline', 'Preview', () => setViewing(true))}
        </View>
        <View style={{ width: canvasWidth, alignSelf: 'center', paddingBottom: 10 }}>
          <CardCanvas
            card={card}
            page={n}
            selected={picked}
            onSelect={setPicked}
            onChange={(id, { scale = 1, ...at }) => {
              const l = page.layers.find((x) => x.id === id);
              if (!l) return;
              setLayer(id, {
                ...at,
                w: Math.max(10, Math.min(720, Math.round(l.w * scale))),
                ...(l.k === 'text' && scale !== 1
                  ? { size: Math.max(6, Math.min(140, Math.round(l.size * scale * 10) / 10)) }
                  : {}),
                ...(l.k === 'decor' && l.h
                  ? { h: Math.max(4, Math.min(480, Math.round(l.h * scale))) }
                  : {}),
              } as Partial<CardLayer>);
            }}
          />
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }}
          contentContainerStyle={{ padding: 8, paddingHorizontal: space.lg }}
        >
          <View style={{ flexDirection: 'row', flexWrap: 'nowrap' }}>
            <Choice
              list={PANELS}
              value={layer ? null : panel}
              onChange={(x) => {
                setPanel(x);
                setPicked(null);
              }}
            />
          </View>
        </ScrollView>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
        >
          {layer ? (
            <LayerForm
              layer={layer}
              set={(part) => setLayer(layer.id, part)}
              tools={
                <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
                  {tool('arrow-up', 'Bring forward', () =>
                    setPageOf({ layers: [...page.layers.filter((l) => l.id !== layer.id), layer] }),
                  )}
                  {tool('arrow-down', 'Send back', () =>
                    setPageOf({ layers: [layer, ...page.layers.filter((l) => l.id !== layer.id)] }),
                  )}
                  {tool('copy-outline', 'Duplicate', () =>
                    add({ ...layer, x: layer.x + 14, y: layer.y + 14 }),
                  )}
                  {tool('trash-outline', 'Delete', () => {
                    setPageOf({ layers: page.layers.filter((l) => l.id !== layer.id) });
                    setPicked(null);
                  })}
                </View>
              }
            />
          ) : panel === 'text' ? (
            <View style={styles.wrap}>
              {TEXTS.map((t) => (
                <Pressable
                  key={t.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Add ${t.id.toLowerCase()} text`}
                  onPress={() =>
                    add({
                      k: 'text',
                      text: t.id === 'Message' ? 'Write your message here.' : 'Your headline',
                      font: t.font,
                      weight: t.weight,
                      size: t.size,
                      fx: t.fx,
                      w: 300,
                      line: 1.2,
                      color: isDarkColor(page.colors[0]!) ? '#ffffff' : '#2b2140',
                    })
                  }
                  style={box}
                >
                  <Text variant="bodyStrong">{t.id}</Text>
                </Pressable>
              ))}
            </View>
          ) : panel === 'emoji' ? (
            <>
              <Field
                tall={false}
                label="Search"
                value={query}
                onChangeText={setQuery}
                placeholder="diya, rose, cake…"
              />
              <View style={styles.wrap}>
                {emoji.map((x) => (
                  <Pressable
                    key={x.e}
                    onPress={() => add({ k: 'art', e: x.e, s: x.animated ? 'anim' : '3d', w: 90 })}
                    accessibilityRole="button"
                    accessibilityLabel={`Add ${x.name}`}
                    style={{ padding: 4 }}
                  >
                    <EmojiArt emoji={x.e} style="3d" size={42} />
                  </Pressable>
                ))}
              </View>
            </>
          ) : panel === 'photo' ? (
            <>
              <Button
                title="Add a photo or logo"
                icon="image-outline"
                kind="quiet"
                busy={busy === 'photo'}
                onPress={() => void addPhoto(false)}
              />
              <Text variant="meta" tone="muted">
                Photos need a connection.
              </Text>
            </>
          ) : panel === 'shapes' ? (
            <View style={styles.wrap}>
              {CARD_DECORS.map((d) => {
                const wide = ['divider', 'flourish', 'ribbon', 'panel'].includes(d.id);
                const l = {
                  k: 'decor',
                  d: d.id,
                  color: card.accent,
                  w: wide ? 200 : 110,
                  ...(d.id === 'panel' ? { h: 90 } : {}),
                } as const;
                return (
                  <Pressable
                    key={d.id}
                    onPress={() => add(l)}
                    accessibilityRole="button"
                    accessibilityLabel={`Add ${d.name.toLowerCase()}`}
                    style={box}
                  >
                    <SvgXml
                      xml={cardDecorSvg({
                        ...l,
                        id: 'x',
                        x: 0,
                        y: 0,
                        rot: 0,
                        move: 'none',
                        enter: 'none',
                        alpha: 1,
                      })}
                      width={64}
                      height={34}
                    />
                    <Text variant="meta" tone="muted">
                      {d.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : panel === '3d' ? (
            <View style={styles.wrap}>
              {CARD_OBJECTS.map((o) => (
                <Pressable
                  key={o.id}
                  onPress={() =>
                    add({
                      k: 'obj',
                      o: o.id,
                      a: card.accent,
                      b: card.accent2,
                      w: 200,
                      e: ['🎉', '💖', '🎁', '🌟'],
                    })
                  }
                  accessibilityRole="button"
                  accessibilityLabel={`Add 3D ${o.name.toLowerCase()}`}
                  style={box}
                >
                  <EmojiArt emoji={o.still} style="3d" size={36} />
                  <Text variant="meta" tone="muted">
                    {o.name}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : panel === 'paper' ? (
            <>
              <Colors
                label="Colour"
                value={page.colors[0]!}
                onChange={(x) => setPageOf({ colors: [x, ...page.colors.slice(1)] })}
              />
              <Colors
                label="Fades into"
                value={page.colors[1] ?? page.colors[0]!}
                onChange={(x) => setPageOf({ colors: [page.colors[0]!, x] })}
              />
              <Choice
                label="Pattern"
                list={CARD_PATTERNS}
                value={page.pattern}
                onChange={(pattern) => setPageOf({ pattern })}
              />
              {page.pattern === 'none' ? null : (
                <Colors
                  label="Pattern colour"
                  value={page.ink}
                  onChange={(ink) => setPageOf({ ink })}
                />
              )}
              <Choice
                label="Frame"
                list={CARD_FRAMES}
                value={page.frame}
                onChange={(x) => setPageOf({ frame: x })}
              />
              {page.frame === 'none' ? null : (
                <Colors
                  label="Frame colour"
                  value={page.frameColor}
                  onChange={(frameColor) => setPageOf({ frameColor })}
                />
              )}
              <Button
                title={page.img ? 'Change the photo' : 'Use a photo'}
                kind="quiet"
                busy={busy === 'photo'}
                onPress={() => void addPhoto(true)}
              />
              {page.img ? (
                <Button
                  title="Remove the photo"
                  kind="quiet"
                  onPress={() => setPageOf({ img: undefined })}
                />
              ) : null}
            </>
          ) : (
            <>
              <Field
                tall={false}
                label="Card name"
                value={card.title}
                maxLength={80}
                testID="editor-name"
                onChangeText={(title) => change({ ...card, title })}
              />
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <Field
                  label="To"
                  value={card.to}
                  maxLength={60}
                  onChangeText={(to) => change({ ...card, to })}
                />
                <Field
                  label="From"
                  value={card.from}
                  maxLength={80}
                  onChangeText={(x) => change({ ...card, from: x })}
                />
              </View>
              <Choice
                label="How it opens"
                list={CARD_OPENINGS}
                value={card.opening}
                onChange={(o) => {
                  change(withPages(card, o, cardPagesFor(o)));
                  setPage(0);
                }}
              />
              <Choice
                label="Over the card"
                list={CARD_AMBIENTS}
                value={card.ambient}
                onChange={(ambient) =>
                  change({
                    ...card,
                    ambient,
                    ambientArt:
                      ambient === 'fall'
                        ? ['🌸']
                        : ambient === 'rise'
                          ? ['❤️', '🎈']
                          : card.ambientArt,
                  })
                }
              />
              <Choice
                label="Music"
                list={CARD_TUNES}
                value={card.tune}
                onChange={(tune) => change({ ...card, tune })}
              />
              <Colors
                label="Envelope, box and confetti"
                value={card.accent}
                onChange={(accent) => change({ ...card, accent })}
              />
            </>
          )}
        </ScrollView>
        {error ? (
          <Text variant="meta" style={{ color: c.danger, paddingHorizontal: space.lg }}>
            {error}
          </Text>
        ) : null}
        <View style={[styles.foot, { borderColor: c.border }]}>
          <Button
            style={{ flex: 1 }}
            title="Save template"
            kind="quiet"
            busy={busy === 'save'}
            disabled={!!busy}
            onPress={() => void finish('save')}
          />
          <Button
            style={{ flex: 1 }}
            title="Send"
            busy={busy === 'send'}
            disabled={!!busy}
            onPress={() => void finish('send')}
          />
        </View>
      </KeyboardAvoidingView>
      {viewing ? <CardViewer card={card} onClose={() => setViewing(false)} /> : null}
    </Screen>
  );
}

function LayerForm({
  layer: l,
  set,
  tools,
}: {
  layer: CardLayer;
  set: (part: Partial<CardLayer>) => void;
  tools: React.ReactNode;
}) {
  return (
    <>
      {tools}
      {l.k === 'text' ? (
        <>
          <Field
            label="Words"
            tall
            value={l.text}
            maxLength={600}
            testID="layer-text"
            onChangeText={(text) => set({ text })}
          />
          <Colors label="Colour" value={l.color} onChange={(color) => set({ color })} />
          <Choice
            label="Font"
            list={STUDIO_FONTS.map((f) => ({ id: f.id, name: f.label }))}
            value={l.font}
            onChange={(font) => set({ font })}
          />
          <Choice
            label="Effect"
            list={CARD_TEXT_EFFECTS}
            value={l.fx}
            onChange={(fx) => set({ fx })}
          />
          <Choice
            label="Line up"
            list={[
              { id: 'left', name: 'Left' },
              { id: 'center', name: 'Centre' },
              { id: 'right', name: 'Right' },
            ]}
            value={l.align}
            onChange={(align) => set({ align })}
          />
          <Choice
            list={[
              { id: 'bold', name: 'Bold' },
              { id: 'plain', name: 'Regular' },
            ]}
            value={l.weight >= 700 ? 'bold' : 'plain'}
            onChange={(x) => set({ weight: x === 'bold' ? 700 : 400 })}
          />
          <Step
            label="Size"
            value={l.size}
            by={2}
            min={8}
            max={120}
            onChange={(size) => set({ size })}
          />
          <Step
            label="Line spacing"
            value={l.line}
            by={0.1}
            min={0.8}
            max={2.2}
            onChange={(line) => set({ line })}
          />
        </>
      ) : l.k === 'pic' ? (
        <Choice
          label="Shape"
          list={CARD_SHAPES}
          value={l.shape}
          onChange={(shape) => set({ shape })}
        />
      ) : l.k === 'decor' ? (
        <>
          <Colors label="Colour" value={l.color} onChange={(color) => set({ color })} />
          <Step
            label="Strength"
            value={l.alpha}
            by={0.1}
            min={0.1}
            max={1}
            onChange={(alpha) => set({ alpha })}
          />
          {l.d === 'panel' ? (
            <Step
              label="Height"
              value={l.h ?? l.w}
              by={10}
              min={4}
              max={480}
              onChange={(h) => set({ h })}
            />
          ) : null}
        </>
      ) : l.k === 'obj' ? (
        <>
          <Colors label="Main colour" value={l.a} onChange={(a) => set({ a })} />
          <Colors label="Second colour" value={l.b} onChange={(b) => set({ b })} />
        </>
      ) : null}
      <Step label="Width" value={l.w} by={10} min={10} max={480} onChange={(w) => set({ w })} />
      <Choice
        label="Appears"
        list={CARD_ENTRANCES}
        value={l.enter}
        onChange={(enter) => set({ enter })}
      />
      <Choice
        label="Keeps moving"
        list={EMOJI_EFFECTS}
        value={l.move}
        onChange={(move) => set({ move })}
      />
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.md,
    paddingVertical: 4,
  },
  body: { padding: space.lg, gap: space.lg },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: {
    minWidth: 96,
    minHeight: 58,
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    padding: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
  },
  foot: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
