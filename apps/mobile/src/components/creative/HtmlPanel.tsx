import {
  DEFAULT_GREETING_POLICY,
  GREETING_CATEGORIES,
  greetingAllowed,
  toggleCreativeFavourite,
  upcomingOccasions,
  type CreativePrefs,
  type GreetingPolicy,
} from '@sampledge/contracts';
import {
  HTML_LAYOUTS,
  HTML_TEMPLATES,
  searchHtmlTemplates,
  templateHtml,
  type HtmlTemplate,
} from '@sampledge/contracts/html-studio';
import { router } from 'expo-router';
import { memo, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { useLibraryVersion } from '../../lib/creativeLibrary';
import { useWorkspace } from '../../state/AppProvider';
import { space } from '../../theme/themes';
import { Button } from '../Button';
import { Text } from '../Text';
import { ChipRow } from './fields';
import { HtmlFrame } from './HtmlFrame';

/** HTML studio on the phone: ready-made HTML cards, and the way in for your own. */
export function HtmlPanel({
  typed,
  width,
  prefs,
  update,
  params,
}: {
  typed: string;
  width: number;
  prefs: CreativePrefs;
  update: (fn: (p: CreativePrefs) => CreativePrefs) => void;
  params: { conversationId: string; replyTo?: string };
}) {
  const { engine } = useWorkspace();
  const [policy, setPolicy] = useState<GreetingPolicy>(DEFAULT_GREETING_POLICY);
  const [view, setView] = useState('soon');
  const [layout, setLayout] = useState('');
  useEffect(() => {
    void engine.getGreetingPolicy().then(setPolicy);
    return engine.events.on('greetingPolicy', setPolicy);
  }, [engine]);
  const added = useLibraryVersion();
  const list = useMemo(() => {
    let l = HTML_TEMPLATES.filter((t) => greetingAllowed(policy, t.occasion.id));
    if (typed) l = searchHtmlTemplates(l, typed);
    else if (view === 'favourites') l = l.filter((t) => prefs.favourites.includes(`h:${t.id}`));
    else if (view === 'soon') {
      const soon = upcomingOccasions([...new Set(l.map((t) => t.occasion))]).map((o) => o.id);
      l = l
        .filter((t) => soon.includes(t.occasion.id))
        .sort((a, b) => soon.indexOf(a.occasion.id) - soon.indexOf(b.occasion.id));
    } else if (view !== 'all') l = l.filter((t) => t.occasion.category === view);
    if (layout) l = l.filter((t) => (layout === 'email' ? t.email : t.layout === layout));
    return l;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- new cards with every `added`
  }, [policy, typed, view, layout, prefs.favourites, added]);
  const cell = Math.floor((width - space.lg * 2 - 12) / 2);
  const go = (more: Record<string, string>) =>
    router.push({ pathname: '/creative/html', params: { ...params, ...more } });
  return (
    <FlatList
      data={list}
      numColumns={2}
      keyExtractor={(t) => t.id}
      keyboardShouldPersistTaps="handled"
      // Each tile is a web view: only those near the screen are kept.
      initialNumToRender={4}
      maxToRenderPerBatch={2}
      windowSize={3}
      removeClippedSubviews
      columnWrapperStyle={{ gap: 12, paddingHorizontal: space.lg }}
      contentContainerStyle={{ gap: 14, paddingBottom: space.xl }}
      ListHeaderComponent={
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: space.lg }}>
            <Button
              style={{ flex: 1 }}
              title="Upload HTML"
              onPress={() => go({ start: 'upload' })}
            />
            <Button
              style={{ flex: 1 }}
              kind="quiet"
              title="Write HTML"
              onPress={() => go({ start: 'write' })}
            />
          </View>
          {typed ? null : (
            <ChipRow
              list={[
                { id: 'soon', name: 'Coming up' },
                { id: 'favourites', name: 'Favourites' },
                { id: 'all', name: 'All' },
                ...GREETING_CATEGORIES.filter((x) => !policy.hiddenCategories.includes(x.id)),
              ]}
              value={view}
              onChange={setView}
            />
          )}
          <ChipRow
            list={[
              { id: '', name: 'Every layout' },
              { id: 'email', name: 'Good for email' },
              ...HTML_LAYOUTS,
            ]}
            value={layout}
            onChange={setLayout}
          />
        </View>
      }
      ListEmptyComponent={
        <Text tone="muted" style={{ textAlign: 'center', padding: 40 }}>
          {typed
            ? `No HTML cards match “${typed}”.`
            : 'Nothing here yet. Press and hold a card to add it to your favourites.'}
        </Text>
      }
      renderItem={({ item }) => (
        <Tile
          template={item}
          width={cell}
          fav={prefs.favourites.includes(`h:${item.id}`)}
          onPress={() => go({ template: item.id })}
          onHold={() => update((p) => toggleCreativeFavourite(p, `h:${item.id}`))}
        />
      )}
    />
  );
}

const Tile = memo(
  function Tile({
    template: t,
    width,
    fav,
    onPress,
    onHold,
  }: {
    template: HtmlTemplate;
    width: number;
    fav: boolean;
    onPress: () => void;
    onHold: () => void;
  }) {
    const card = useMemo(() => templateHtml(t, { to: 'Asha', from: 'Kabir' }), [t]);
    return (
      <Pressable
        onPress={onPress}
        onLongPress={onHold}
        accessibilityRole="button"
        accessibilityLabel={t.name}
        accessibilityHint="Press and hold to add it to your favourites"
        testID={`html-${t.id}`}
        style={{ width, gap: 4 }}
      >
        <HtmlFrame card={card} still />
        <Text variant="label" numberOfLines={1}>
          {fav ? '★ ' : ''}
          {t.occasion.name}
        </Text>
        <Text variant="meta" tone="muted" numberOfLines={1}>
          {HTML_LAYOUTS.find((l) => l.id === t.layout)?.name ?? t.name}
        </Text>
      </Pressable>
    );
  },
  (a, b) => a.template === b.template && a.width === b.width && a.fav === b.fav,
);
