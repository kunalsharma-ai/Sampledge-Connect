import { cardLinkPath, type CardLink, type SentCard } from '@sampledge/contracts';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Platform, Pressable, Share, StyleSheet, View } from 'react-native';
import type { SendableCard } from '../../lib/cardToSend';
import { useWorkspace } from '../../state/AppProvider';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Text } from '../Text';
import { CardStill } from './CardStill';
import { copyCard, sendCard } from './CardUses';
import { HtmlFrame } from './HtmlFrame';

const day = (iso: string) =>
  new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
const sendable = (c: { kind: string }): c is SendableCard => c.kind === 'card' || c.kind === 'html';

function useList<T>(path: 'sent' | 'links') {
  const { engine } = useWorkspace();
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(
    () =>
      void engine.creativeCall<T>('GET', path).then(
        (r) => {
          setData(r);
          setFailed(false);
        },
        () => setFailed(true),
      ),
    [engine, path],
  );
  useEffect(() => {
    load();
    return engine.events.on('creative', load);
  }, [engine, load]);
  return { engine, data, failed };
}
function Still({ card, width }: { card: SendableCard; width: number }) {
  return (
    <View style={{ width }}>
      {card.kind === 'card' ? (
        <CardStill card={card.card} width={width} />
      ) : (
        <HtmlFrame card={{ ...card.card, shape: 'card' }} still />
      )}
    </View>
  );
}
const Note = ({ text }: { text: string }) => (
  <Text tone="muted" style={{ textAlign: 'center', padding: 40 }}>
    {text}
  </Text>
);

/** Cards you sent in chats: tap to change a copy, or send the same one again. */
export function SentCards({
  conversationId,
  cell,
  cols,
}: {
  conversationId: string;
  cell: number;
  cols: number;
}) {
  const { data, failed } = useList<{ cards: SentCard[] }>('sent');
  const rows = (data?.cards ?? []).flatMap((s) =>
    sendable(s.creative) ? [{ ...s, creative: s.creative }] : [],
  );
  return (
    <FlatList
      key={cols}
      testID="sent-cards"
      data={rows}
      numColumns={cols}
      keyExtractor={(s) => s.messageId}
      initialNumToRender={cols * 3}
      windowSize={3}
      columnWrapperStyle={{ gap: 12, paddingHorizontal: space.lg }}
      contentContainerStyle={{ gap: 14, paddingBottom: space.xl }}
      ListEmptyComponent={
        <Note
          text={
            data
              ? 'Cards you send show up here, ready to use again.'
              : failed
                ? 'Your sent cards need a connection.'
                : 'Loading…'
          }
        />
      }
      renderItem={({ item: s }) => (
        <View style={{ width: cell, gap: 6 }}>
          <Pressable
            onPress={() => copyCard(s.creative, conversationId)}
            accessibilityRole="button"
            accessibilityLabel={`Use ${s.creative.card.title} again`}
          >
            <Still card={s.creative} width={cell} />
          </Pressable>
          <Text variant="label" numberOfLines={1}>
            {s.creative.card.title}
          </Text>
          <Text variant="meta" tone="muted">
            {day(s.sentAt)}
          </Text>
          <Button
            kind="quiet"
            icon="send"
            title="Send"
            onPress={() => sendCard(s.creative, conversationId)}
          />
        </View>
      )}
    />
  );
}

/** Links and emails you made, how they did, and the switch to turn each one off. */
export function SharedCards() {
  const { engine, data, failed } = useList<{ links: CardLink[] }>('links');
  const c = useTheme().theme.colors;
  const [error, setError] = useState<string | null>(null);
  return (
    <FlatList
      testID="shared-cards"
      data={data?.links ?? []}
      keyExtractor={(l) => l.code}
      windowSize={5}
      contentContainerStyle={{ gap: 10, paddingHorizontal: space.lg, paddingBottom: space.xl }}
      ListHeaderComponent={
        error ? (
          <Text variant="meta" tone="danger">
            {error}
          </Text>
        ) : undefined
      }
      ListEmptyComponent={
        <Note
          text={
            data
              ? 'Links and emails you send from “More ways” are listed here.'
              : failed
                ? 'Shared cards need a connection.'
                : 'Loading…'
          }
        />
      }
      renderItem={({ item: l }) => {
        const url = engine.siteUrl(cardLinkPath(l.code));
        return (
          <View style={[styles.row, { borderColor: c.border }]}>
            {sendable(l.creative) ? <Still card={l.creative} width={54} /> : null}
            <View style={{ flex: 1, gap: 4 }}>
              <Text variant="label" numberOfLines={1}>
                {l.title}
                {l.email ? ` · ${l.email.name || l.email.to}` : ''}
              </Text>
              {l.email ? <EmailState link={l} /> : null}
              <Text variant="meta" tone="muted">
                {[
                  l.email ? null : `Link from ${day(l.createdAt)}`,
                  l.views ? `Opened ${l.views}×` : 'Not opened yet',
                  !l.open ? 'Turned off' : l.expiresAt ? `Until ${day(l.expiresAt)}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              {l.open ? (
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  <Button
                    kind="quiet"
                    title="Share"
                    onPress={() =>
                      void Share.share(Platform.OS === 'ios' ? { url } : { message: url }).catch(
                        () => undefined,
                      )
                    }
                  />
                  <Button
                    kind="quiet"
                    title="Open"
                    onPress={() => void WebBrowser.openBrowserAsync(url)}
                  />
                  <Button
                    kind="danger"
                    title={l.email?.status === 'scheduled' ? 'Cancel' : 'Turn off'}
                    accessibilityLabel={`Turn off ${l.title}`}
                    onPress={() =>
                      void engine.creativeCall('DELETE', `links/${l.code}`).then(
                        () => setError(null),
                        (e: Error) => setError(e.message),
                      )
                    }
                  />
                </View>
              ) : null}
            </View>
          </View>
        );
      }}
    />
  );
}

export function EmailState({ link }: { link: CardLink }) {
  const c = useTheme().theme.colors;
  const e = link.email!;
  const when = new Date(e.sendAt).toLocaleString([], {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
  return (
    <Text
      variant="meta"
      style={{
        color: e.status === 'sent' ? c.success : e.status === 'failed' ? c.danger : c.textMuted,
      }}
    >
      {e.status === 'sent'
        ? 'Email sent'
        : e.status === 'failed'
          ? `Not sent: ${e.error ?? 'try again'}`
          : e.status === 'cancelled'
            ? 'Cancelled'
            : e.error
              ? `Trying again ${when}`
              : `Goes ${when}`}
    </Text>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: space.md,
    padding: space.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
  },
});
