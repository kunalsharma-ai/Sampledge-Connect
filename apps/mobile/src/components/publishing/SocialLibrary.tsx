import { Ionicons } from '@expo/vector-icons';
import {
  SOCIAL_LIBRARY_INFO,
  SOCIAL_LIBRARY_KINDS,
  socialTags,
  type SocialLibraryItem,
  type SocialLibraryKind,
} from '@sampledge/contracts';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { confirmThen } from '../../lib/confirm';
import { pickSocialMedia, useSocialApi, useSocialLibrary } from '../../lib/socialPublishing';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Field } from '../ChannelBits';
import { Chips } from '../Chips';
import { Text } from '../Text';
import { CategoryField, Page } from './SocialBits';
import { Card } from './SocialTabs';

/** Files, caption templates and hashtag collections to use again. */
export function SocialLibraryList({
  start = 'media',
  text = '',
  hashtags = [],
  onUse,
}: {
  start?: SocialLibraryKind;
  /** What is being written, to keep it. */
  text?: string;
  hashtags?: string[];
  onUse: (item: SocialLibraryItem) => void;
}) {
  const c = useTheme().theme.colors;
  const api = useSocialApi();
  const { data, error, reload } = useSocialLibrary();
  const [kind, setKind] = useState(start);
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<SocialLibraryItem | 'new' | null>(null);
  const [adding, setAdding] = useState(false);
  const info = SOCIAL_LIBRARY_INFO[kind];
  const all = data?.items.filter((i) => i.kind === kind) ?? [];
  const words = q.trim().toLowerCase();
  const shown = all.filter(
    (i) =>
      !words ||
      `${i.name} ${i.text} ${i.hashtags.join(' ')} ${i.category ?? ''}`
        .toLowerCase()
        .includes(words),
  );
  const add = async () => {
    if (kind !== 'media') return setEditing('new');
    setAdding(true);
    try {
      for (const f of await pickSocialMedia()) {
        const media = await api.upload(f.meta, f.uri);
        const name = f.meta.fileName.replace(/\.[^.]+$/, '').slice(0, 80) || 'File';
        await api.keep({ kind: 'media', name, media });
      }
    } catch (e) {
      Alert.alert('Couldn’t add it', (e as Error).message);
    }
    setAdding(false);
    void reload();
  };
  return (
    <View style={{ gap: space.md }} testID="social-library">
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <Chips
          label="Library"
          options={SOCIAL_LIBRARY_KINDS.map((k) => ({
            key: k,
            label: `${SOCIAL_LIBRARY_INFO[k].label} (${data?.items.filter((i) => i.kind === k).length ?? 0})`,
          }))}
          selected={[kind]}
          onToggle={setKind}
        />
      </ScrollView>
      <Button
        kind="quiet"
        icon="add"
        title={kind === 'media' ? 'Add files' : `New ${info.one.toLowerCase()}`}
        busy={adding}
        onPress={() => void add()}
      />
      {all.length > 5 ? <Field label="Search the library" value={q} onChangeText={setQ} /> : null}
      {error && !data ? <Text tone="danger">{error}</Text> : null}
      {!data && !error ? <ActivityIndicator color={c.accent} /> : null}
      {data && !shown.length ? (
        <Text tone="muted">{all.length ? 'Nothing found.' : `${info.hint}.`}</Text>
      ) : null}
      <View style={kind === 'media' ? styles.tiles : { gap: space.md }}>
        {shown.map((i) => (
          <View key={i.id} style={kind === 'media' ? styles.tile : undefined}>
            <Card>
              {kind === 'media' ? (
                i.media?.url && i.media.mimeType.startsWith('image/') ? (
                  <Image
                    source={{ uri: i.media.url }}
                    style={styles.picture}
                    accessibilityIgnoresInvertColors
                  />
                ) : (
                  <View
                    style={[styles.picture, styles.center, { backgroundColor: c.surfaceSunken }]}
                  >
                    <Ionicons name="videocam" size={28} color={c.textMuted} />
                  </View>
                )
              ) : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Text variant="label" numberOfLines={1} style={{ flex: 1 }}>
                  {i.name}
                </Text>
                {i.can.edit ? (
                  <>
                    <Pressable
                      onPress={() => setEditing(i)}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${i.name}`}
                    >
                      <Ionicons name="create-outline" size={18} color={c.textMuted} />
                    </Pressable>
                    <Pressable
                      onPress={() =>
                        confirmThen(
                          `Delete ${i.name}?`,
                          'It leaves the library. Posts that already use it keep it.',
                          'Delete',
                          () =>
                            void api
                              .dropKept(i.id)
                              .then(reload, (e: Error) =>
                                Alert.alert('Couldn’t delete it', e.message),
                              ),
                        )
                      }
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`Delete ${i.name}`}
                    >
                      <Ionicons name="trash-outline" size={18} color={c.textMuted} />
                    </Pressable>
                  </>
                ) : null}
              </View>
              {i.text ? (
                <Text numberOfLines={4} tone="muted">
                  {i.text}
                </Text>
              ) : null}
              {i.hashtags.length ? (
                <Text tone="accent" numberOfLines={3}>
                  {i.hashtags.map((t) => `#${t}`).join(' ')}
                </Text>
              ) : null}
              <Text variant="meta" tone="subtle">
                {[
                  i.category,
                  i.uses ? `Used ${i.uses} ${i.uses === 1 ? 'time' : 'times'}` : 'Not used yet',
                  i.byName && `Added by ${i.byName}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              <Button
                kind="quiet"
                title="Use in a post"
                style={{ marginTop: space.sm }}
                onPress={() => onUse(i)}
              />
            </Card>
          </View>
        ))}
      </View>
      {editing ? (
        <KeepPage
          kind={kind}
          item={editing === 'new' ? null : editing}
          text={text}
          hashtags={hashtags}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            void reload();
          }}
        />
      ) : null}
    </View>
  );
}

/** Writes or changes one thing in the library. */
function KeepPage({
  kind,
  item,
  text: startText,
  hashtags: startTags,
  onClose,
  onDone,
}: {
  kind: SocialLibraryKind;
  item: SocialLibraryItem | null;
  text: string;
  hashtags: string[];
  onClose: () => void;
  onDone: () => void;
}) {
  const api = useSocialApi();
  const [name, setName] = useState(item?.name ?? '');
  const [text, setText] = useState(item?.text ?? (kind === 'caption' ? startText : ''));
  const [tags, setTags] = useState((item?.hashtags ?? startTags).map((t) => `#${t}`).join(' '));
  const [category, setCategory] = useState(item?.category ?? '');
  const [busy, setBusy] = useState(false);
  const hashtags = socialTags(tags.split(/[\s,]+/));
  const ready =
    !!name.trim() &&
    (kind === 'caption' ? !!text.trim() : kind === 'hashtags' ? hashtags.length > 0 : true);
  const save = async () => {
    setBusy(true);
    const b = { name, text, hashtags, category: category.trim() || null };
    try {
      if (item) await api.changeKept(item.id, b);
      else await api.keep({ kind, ...b });
      onDone();
    } catch (e) {
      Alert.alert('Couldn’t save it', (e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Page
      title={`${item ? 'Edit' : 'New'} ${SOCIAL_LIBRARY_INFO[kind].one.toLowerCase()}`}
      onClose={onClose}
    >
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg }}
        keyboardShouldPersistTaps="handled"
      >
        <Field label="Name" value={name} maxLength={80} autoCorrect onChangeText={setName} />
        {kind === 'caption' ? (
          <Field
            label="The words to start from"
            value={text}
            multiline
            maxLength={10_000}
            autoCorrect
            onChangeText={setText}
          />
        ) : null}
        {kind === 'media' ? null : (
          <Field
            label={kind === 'hashtags' ? 'Hashtags' : 'Hashtags to add with it (optional)'}
            value={tags}
            multiline={kind === 'hashtags'}
            autoCapitalize="none"
            placeholder="#one #two #three"
            onChangeText={setTags}
          />
        )}
        <CategoryField value={category} onChange={setCategory} />
        <Button title="Save" disabled={!ready} busy={busy} onPress={() => void save()} />
      </ScrollView>
    </Page>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { flexGrow: 1, flexBasis: '46%', maxWidth: '50%' },
  picture: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md, marginBottom: 6 },
  center: { alignItems: 'center', justifyContent: 'center' },
});
