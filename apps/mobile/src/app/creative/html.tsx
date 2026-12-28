import {
  EMPTY_CREATIVE_PREFS,
  HTML_CARD_MAX,
  HTML_SHAPES,
  HtmlCardSchema,
  htmlCardEmail,
  htmlCardText,
  pushCreativeRecent,
  type HtmlCard,
} from '@sampledge/contracts';
import {
  HTML_START,
  HTML_TEMPLATES,
  buildHtmlCard,
  cleanHtml,
  htmlParts,
  importHtml,
  setHtmlColor,
  setHtmlImage,
  setHtmlText,
} from '@sampledge/contracts/html-studio';
import * as DocumentPicker from 'expo-document-picker';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { BrandField } from '../../components/creative/BrandField';
import { sendCard } from '../../components/creative/CardUses';
import { Choice, Colors, Field, firstName } from '../../components/creative/fields';
import { HtmlViewer } from '../../components/creative/HtmlBubble';
import { HtmlFrame } from '../../components/creative/HtmlFrame';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { cardToSend } from '../../lib/cardToSend';
import { uploadCardPhoto } from '../../lib/creativePhoto';
import { readFileBytes, shareDocument, writeCacheFile } from '../../lib/localFiles';
import { useWorkspace } from '../../state/AppProvider';
import { conversationTitle, useConversation, usePeople } from '../../state/hooks';
import { useAppearanceChoice } from '../../state/useAppearanceChoice';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

type Panel = 'words' | 'pictures' | 'colours' | 'code';

/** Change an HTML card without code (or with), then save or send it. */
export default function HtmlEditor() {
  const p = useLocalSearchParams<{
    conversationId: string;
    replyTo?: string;
    template?: string;
    itemId?: string;
    start?: 'upload' | 'write';
    /** Start from the card handed over by lib/cardToSend. */
    copy?: string;
  }>();
  const { engine, selfId } = useWorkspace();
  const c = useTheme().theme.colors;
  const { appearance, choose } = useAppearanceChoice();
  const nameOf = usePeople();
  const conv = useConversation(p.conversationId);
  const myName = firstName(nameOf(selfId, { asWritten: true }));
  const theirs = conv?.kind === 'dm' ? firstName(conversationTitle(conv, nameOf, selfId)) : '';
  const [card, setCard] = useState<HtmlCard | null>(() => {
    const given = p.copy ? cardToSend() : null;
    if (given?.kind === 'html') return { ...given.card, to: '', from: '' };
    const t = HTML_TEMPLATES.find((x) => x.id === p.template);
    if (t) return buildHtmlCard(t.occasion.id, t.layout);
    return p.start === 'write'
      ? { title: 'My HTML card', html: HTML_START, shape: 'card', to: '', from: '' }
      : null;
  });
  const [panel, setPanel] = useState<Panel>(p.start === 'write' ? 'code' : 'words');
  const [removed, setRemoved] = useState<string[]>([]);
  const [viewing, setViewing] = useState(false);
  const [busy, setBusy] = useState<'send' | 'save' | 'share' | 'photo' | 'open' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [color, setColor] = useState<string | null>(null);

  useEffect(() => {
    if (!p.itemId) return;
    void engine.creativeItems().then((list) => {
      const mine = list.find((x) => x.id === p.itemId);
      if (mine?.kind === 'html') setCard({ ...mine.data, to: '' });
    });
  }, [engine, p.itemId]);
  // Names arrive a moment after the screen: fill the ones still empty.
  const ready = !!card;
  useEffect(() => {
    setCard((x) => x && { ...x, to: x.to || theirs, from: x.from || myName });
  }, [myName, theirs, ready]);

  const open = async () => {
    const r = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
    if (r.canceled) {
      if (!card) router.back();
      return;
    }
    setBusy('open');
    setError(null);
    try {
      const files = await Promise.all(
        r.assets.map(async (a) => ({ name: a.name, bytes: await readFileBytes(a.uri) })),
      );
      let n = 0;
      const got = await importHtml(files, async (x) => {
        const file = await writeCacheFile(`card-${Date.now()}-${n++}.${x.type.slice(6)}`, x.bytes);
        return (await uploadCardPhoto(engine, file, 1280)).url;
      });
      if (!got.html) throw new Error('There is nothing to show in this file.');
      if (got.html.length > HTML_CARD_MAX)
        throw new Error('This page is too long for a card. Keep it under 60,000 characters.');
      setRemoved(got.removed);
      setCard({
        title: got.title || files[0]!.name.replace(/\.\w+$/, '').slice(0, 80) || 'My HTML card',
        html: got.html,
        shape: 'card',
        to: theirs,
        from: myName,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy(null);
  };
  const asked = useRef(false);
  useEffect(() => {
    if (p.start !== 'upload' || asked.current) return;
    asked.current = true;
    void open();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const source = card?.html ?? '';
  const clean = useMemo(() => cleanHtml(source), [source]);
  const parts = useMemo(() => htmlParts(clean.html), [clean.html]);
  const shown = useMemo(() => card && { ...card, html: clean.html }, [card, clean.html]);
  if (!card || !shown)
    return (
      <Screen edges={['bottom']}>
        <View style={{ padding: 32, gap: 16 }}>
          <Text tone="muted" style={{ textAlign: 'center' }}>
            {busy === 'open'
              ? 'Reading your files…'
              : p.start === 'upload'
                ? 'Choose an HTML file with its CSS and pictures, or a ZIP file.'
                : 'Loading the card…'}
          </Text>
          {error ? <Text style={{ color: c.danger, textAlign: 'center' }}>{error}</Text> : null}
          {p.start === 'upload' ? (
            <Button title="Choose files" busy={busy === 'open'} onPress={() => void open()} />
          ) : null}
        </View>
      </Screen>
    );
  const set = (part: Partial<HtmlCard>) => {
    setError(null);
    setCard({ ...card, ...part });
  };
  const act = async (what: 'send' | 'save' | 'share') => {
    const ok = HtmlCardSchema.safeParse(shown);
    if (!ok.success) return setError(ok.error.issues[0]?.message ?? 'Check the card');
    setBusy(what);
    setError(null);
    try {
      if (what === 'share') {
        const page = htmlCardEmail(ok.data, {
          site: engine.siteUrl(''),
          media: (x) => engine.serverUrl(x),
        });
        const uri = await writeCacheFile(`${ok.data.title}.html`, new TextEncoder().encode(page));
        await shareDocument(uri, 'text/html', ok.data.title);
      } else if (what === 'save') {
        await engine.saveCreativeItem(
          { kind: 'html', name: ok.data.title.slice(0, 60), data: ok.data },
          p.itemId,
        );
        return router.back();
      } else {
        await engine.send(p.conversationId, htmlCardText(ok.data), {
          creative: { kind: 'html', card: ok.data },
          replyTo: p.replyTo || null,
        });
        const ref = p.itemId ? `c:${p.itemId}` : p.template ? `h:${p.template}` : null;
        if (ref)
          choose({
            creative: pushCreativeRecent(appearance.creative ?? EMPTY_CREATIVE_PREFS, ref),
          });
        return router.dismiss(p.copy ? 1 : 2);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy(null);
  };
  const swap = async (i: number) => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (r.canceled || !r.assets[0]) return;
    setBusy('photo');
    try {
      const { url } = await uploadCardPhoto(engine, r.assets[0].uri, 1280);
      set({ html: setHtmlImage(clean.html, i, url) });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy(null);
  };
  const leftOut = [...new Set([...removed, ...clean.removed])];
  return (
    <Screen edges={['bottom']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={96}
      >
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: 'row', gap: space.lg, alignItems: 'center' }}>
            <View style={{ width: 150 }}>
              <HtmlFrame card={shown} still />
            </View>
            <View style={{ flex: 1, gap: 10 }}>
              <Button title="Preview" icon="play" onPress={() => setViewing(true)} />
              <Button
                title="Share as a file"
                kind="quiet"
                busy={busy === 'share'}
                onPress={() => void act('share')}
              />
            </View>
          </View>
          {leftOut.length ? (
            <Text variant="meta" tone="muted" testID="html-removed">
              Left out to keep everyone safe: {leftOut.join(', ')}.
            </Text>
          ) : null}
          <Choice
            list={[
              { id: 'words', name: 'Words' },
              { id: 'pictures', name: 'Pictures' },
              { id: 'colours', name: 'Colours' },
              { id: 'code', name: 'HTML code' },
            ]}
            value={panel}
            onChange={setPanel}
          />
          {panel === 'words' ? (
            <>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <Field
                  label="To"
                  value={card.to}
                  maxLength={60}
                  placeholder="Their name"
                  testID="html-to"
                  onChangeText={(to) => set({ to })}
                />
                <Field
                  label="From"
                  value={card.from}
                  maxLength={80}
                  placeholder="Your name"
                  onChangeText={(from) => set({ from })}
                />
              </View>
              {parts.texts.map((t, i) => (
                <Field
                  key={i}
                  tall
                  label={`Text ${i + 1}`}
                  value={t.replaceAll('\u200b', '')}
                  testID={`html-text-${i}`}
                  onChangeText={(x) => set({ html: setHtmlText(clean.html, i, x) })}
                  height={t.length > 45 ? 96 : 46}
                />
              ))}
              <Field
                label="Card name"
                tall
                height={46}
                value={card.title}
                maxLength={80}
                onChangeText={(title) => set({ title })}
              />
              <Choice
                label="Shape"
                list={HTML_SHAPES}
                value={card.shape}
                onChange={(shape) => set({ shape })}
              />
              <BrandField value={card.brand} onChange={(brand) => set({ brand })} />
            </>
          ) : panel === 'pictures' ? (
            parts.images.length ? (
              parts.images.map((x, i) => (
                <View key={i} style={[styles.picture, { borderColor: c.border }]}>
                  <Image
                    source={{
                      uri: x.src.startsWith('/creative/')
                        ? engine.siteUrl(x.src)
                        : engine.serverUrl(x.src),
                    }}
                    contentFit="contain"
                    accessibilityLabel={x.alt || `Picture ${i + 1}`}
                    style={{ width: 64, height: 64 }}
                  />
                  <Button
                    style={{ flex: 1 }}
                    kind="quiet"
                    title="Use my photo or logo"
                    busy={busy === 'photo'}
                    disabled={!!busy}
                    onPress={() => void swap(i)}
                  />
                </View>
              ))
            ) : (
              <Text tone="muted">This card has no pictures to swap.</Text>
            )
          ) : panel === 'colours' ? (
            <>
              <Colors
                label="Used in this card. Tap one to change it."
                colors={parts.colors}
                value={color ?? ''}
                onChange={setColor}
              />
              {color ? (
                <Colors
                  label="Change it to"
                  value=""
                  onChange={(to) => {
                    set({ html: setHtmlColor(clean.html, color, to) });
                    setColor(to);
                  }}
                />
              ) : null}
            </>
          ) : (
            <>
              <Field
                label="HTML code"
                tall
                height={320}
                value={card.html}
                testID="html-code"
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                onChangeText={(html) => {
                  setRemoved([]);
                  set({ html });
                }}
              />
              <Text variant="meta" tone="muted">
                HTML and CSS, with animations. Scripts, links and pictures from other sites don’t
                work in cards.
              </Text>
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
            title="Save"
            kind="quiet"
            busy={busy === 'save'}
            disabled={!!busy}
            onPress={() => void act('save')}
          />
          <Button
            style={{ flex: 1 }}
            title="More ways"
            kind="quiet"
            disabled={!!busy}
            onPress={() => {
              const ok = HtmlCardSchema.safeParse(shown);
              if (ok.success) sendCard({ kind: 'html', card: ok.data }, p.conversationId);
              else setError(ok.error.issues[0]?.message ?? 'Check the card');
            }}
          />
          <Button
            style={{ flex: 1 }}
            title="Send"
            accessibilityLabel="Send card"
            busy={busy === 'send'}
            disabled={!!busy}
            onPress={() => void act('send')}
          />
        </View>
      </KeyboardAvoidingView>
      {viewing ? <HtmlViewer card={shown} onClose={() => setViewing(false)} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { padding: space.lg, gap: space.lg },
  picture: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
  },
  foot: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
