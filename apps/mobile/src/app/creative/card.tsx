import {
  CARD_OPENINGS,
  CARD_STYLES,
  CARD_TUNES,
  CardDesignSchema,
  cardPagesFor,
  cardText,
  pushCreativeRecent,
  EMPTY_CREATIVE_PREFS,
  type CardDesign,
  type CardStyleId,
  type CardTextLayer,
} from '@sampledge/contracts';
import { buildCard, cardTemplate, templateCard, withPages } from '@sampledge/contracts/card-studio';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { BrandField } from '../../components/creative/BrandField';
import { sendCard } from '../../components/creative/CardUses';
import { CardStill, CardViewer } from '../../components/creative/CardStill';
import { Choice, Field, firstName } from '../../components/creative/fields';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { cardToSend } from '../../lib/cardToSend';
import { useWorkspace } from '../../state/AppProvider';
import { conversationTitle, useConversation, usePeople } from '../../state/hooks';
import { useAppearanceChoice } from '../../state/useAppearanceChoice';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

const TONES = { warm: 'Warm', formal: 'Formal', playful: 'Playful', poetic: 'Poetic' };

/** Fill in the names and words, choose how it opens and its music, then send. */
export default function CardWriter() {
  const p = useLocalSearchParams<{
    conversationId: string;
    replyTo?: string;
    template?: string;
    itemId?: string;
    /** Start from the card handed over by lib/cardToSend. */
    copy?: string;
  }>();
  const { engine, selfId } = useWorkspace();
  const nameOf = usePeople();
  const conv = useConversation(p.conversationId);
  const c = useTheme().theme.colors;
  const { appearance, choose } = useAppearanceChoice();
  const from = p.template ? cardTemplate(p.template) : null;
  /** A finished design keeps its layout: its texts are changed one by one. */
  const occasion = from && !from.design ? from.occasion : null;
  const myName = firstName(nameOf(selfId, { asWritten: true }));
  const [style, setStyle] = useState<CardStyleId>(from?.style ?? 'minimalist');
  const [card, setCard] = useState<CardDesign | null>(() => {
    const given = p.copy ? cardToSend() : null;
    if (given?.kind === 'card') return { ...given.card, to: '', from: myName };
    return from ? templateCard(from, { from: myName }) : null;
  });
  const [headline, setHeadline] = useState(card?.title ?? '');
  const [viewing, setViewing] = useState(false);
  const [busy, setBusy] = useState<'send' | 'save' | 'draft' | null>(null);
  const [isDraft, setIsDraft] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!p.itemId) return;
    void engine.creativeItems().then((list) => {
      const mine = list.find((x) => x.id === p.itemId);
      if (mine?.kind !== 'card') return;
      setCard({ ...mine.data, from: mine.data.from || myName });
      setIsDraft(!!mine.draft);
    });
  }, [engine, p.itemId, myName]);
  // Names arrive a moment after the screen: fill the ones still empty.
  useEffect(() => {
    const to = conv?.kind === 'dm' ? firstName(conversationTitle(conv, nameOf, selfId)) : '';
    setCard((x) => (x ? { ...x, to: x.to || to, from: x.from || myName } : x));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conv?.kind, conv && conversationTitle(conv, nameOf, selfId), myName]);

  const texts = useMemo(
    () =>
      (card?.pages ?? [])
        .flatMap((x) => x.layers)
        .filter((l): l is CardTextLayer => l.k === 'text'),
    [card],
  );
  if (!card)
    return (
      <Screen edges={['bottom']}>
        <Text tone="muted" style={{ padding: 40, textAlign: 'center' }}>
          Loading the card…
        </Text>
      </Screen>
    );
  const msg = texts.find((l) => l.id === 'msg')?.text ?? '';
  const set = (part: Partial<CardDesign>) => setCard({ ...card, ...part });
  /** Library cards are laid out again, so longer words still fit. */
  const words = (part: { title?: string; msg?: string }, next = style) => {
    setStyle(next);
    setCard({
      ...buildCard(occasion!.id, next, {
        title: part.title ?? card.title,
        msg: part.msg ?? msg,
        to: card.to,
        from: card.from,
      }),
      ...(card.brand ? { brand: card.brand } : {}),
      ...(next === style ? { opening: card.opening, tune: card.tune } : {}),
    });
  };
  const finish = async (what: 'send' | 'save' | 'draft') => {
    setError(null);
    const ok = CardDesignSchema.safeParse(card);
    if (!ok.success) return setError(ok.error.issues[0]?.message ?? 'Check the card');
    setBusy(what);
    try {
      if (what !== 'send') {
        await engine.saveCreativeItem(
          {
            kind: 'card',
            name: ok.data.title.slice(0, 60),
            data: ok.data,
            ...(what === 'draft' ? { draft: true } : {}),
          },
          p.itemId,
        );
        router.back();
      } else {
        await engine.send(p.conversationId, cardText(ok.data), {
          creative: { kind: 'card', card: ok.data },
          replyTo: p.replyTo || null,
        });
        choose({
          creative: pushCreativeRecent(
            appearance.creative ?? EMPTY_CREATIVE_PREFS,
            p.itemId ? `c:${p.itemId}` : `t:${occasion?.id}.${style}`,
          ),
        });
        // A draft has done its work once it is sent.
        if (isDraft) void engine.deleteCreativeItem(p.itemId!).catch(() => undefined);
        router.dismiss(p.copy ? 1 : 2);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(null);
    }
  };

  return (
    <Screen edges={['bottom']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={96}
      >
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: 'row', gap: space.lg, alignItems: 'center' }}>
            <CardStill card={card} width={150} page={card.pages.length - 1} />
            <View style={{ flex: 1, gap: 10 }}>
              <Button title="Preview" icon="play" onPress={() => setViewing(true)} />
              <Button
                title="Keep as a draft"
                kind="quiet"
                busy={busy === 'draft'}
                disabled={!!busy}
                onPress={() => void finish('draft')}
              />
              <Button
                title="Change design"
                kind="quiet"
                onPress={() =>
                  router.push({
                    pathname: '/creative/design',
                    params: {
                      conversationId: p.conversationId,
                      ...(p.replyTo ? { replyTo: p.replyTo } : {}),
                      ...(p.itemId ? { itemId: p.itemId } : {}),
                      start: JSON.stringify(card),
                      deep: '1',
                    },
                  })
                }
              />
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Field
              label="To"
              value={card.to}
              maxLength={60}
              placeholder="Their name"
              testID="card-to"
              onChangeText={(to) => set({ to })}
            />
            <Field
              label="From"
              value={card.from}
              maxLength={80}
              placeholder="Your name"
              onChangeText={(x) => set({ from: x })}
            />
          </View>
          {occasion ? (
            <>
              <Field
                label="Headline"
                tall={false}
                value={headline}
                maxLength={80}
                testID="card-title"
                onChangeText={(title) => {
                  setHeadline(title);
                  words({ title });
                }}
              />
              <Choice
                list={occasion.titles.map((t) => ({ id: t, name: t }))}
                value={card.title}
                onChange={(title) => {
                  setHeadline(title);
                  words({ title });
                }}
              />
              <Field
                label="Message"
                tall
                value={msg}
                maxLength={400}
                testID="card-message"
                onChangeText={(x) => words({ msg: x })}
              />
              <Choice
                list={occasion.messages.map((m) => ({ id: m.tone, name: TONES[m.tone] }))}
                value={occasion.messages.find((m) => m.text === msg)?.tone ?? null}
                onChange={(tone) =>
                  words({ msg: occasion.messages.find((m) => m.tone === tone)!.text })
                }
              />
              <Choice
                label="Style"
                list={CARD_STYLES.filter((s) => cardTemplate(`${occasion.id}.${s.id}`))}
                value={style}
                onChange={(s) => words({}, s)}
              />
            </>
          ) : (
            texts.map((l, i) => (
              <Field
                key={l.id}
                tall
                label={`Text ${i + 1}`}
                value={l.text}
                maxLength={600}
                onChangeText={(text) =>
                  set({
                    pages: card.pages.map((x) => ({
                      ...x,
                      layers: x.layers.map((y) =>
                        y.id === l.id && y.k === 'text' ? { ...y, text } : y,
                      ),
                    })),
                  })
                }
              />
            ))
          )}
          <Choice
            label="How it opens"
            list={CARD_OPENINGS.filter((o) => !occasion || o.pages === card.pages.length)}
            value={card.opening}
            onChange={(o) => setCard(withPages(card, o, cardPagesFor(o)))}
          />
          <Choice
            label="Music"
            list={CARD_TUNES}
            value={card.tune}
            onChange={(tune) => set({ tune })}
          />
          <BrandField value={card.brand} onChange={(brand) => set({ brand })} />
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
            onPress={() => void finish('save')}
          />
          <Button
            style={{ flex: 1 }}
            title="More ways"
            kind="quiet"
            disabled={!!busy}
            onPress={() => {
              const ok = CardDesignSchema.safeParse(card);
              if (ok.success) sendCard({ kind: 'card', card: ok.data }, p.conversationId);
              else setError(ok.error.issues[0]?.message ?? 'Check the card');
            }}
          />
          <Button
            style={{ flex: 1 }}
            title="Send"
            accessibilityLabel="Send card"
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

const styles = StyleSheet.create({
  body: { padding: space.lg, gap: space.lg },
  foot: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
