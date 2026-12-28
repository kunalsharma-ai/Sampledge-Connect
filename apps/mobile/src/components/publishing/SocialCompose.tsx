import { Ionicons } from '@expo/vector-icons';
import {
  SOCIAL_FORMATS,
  SOCIAL_FORMAT_INFO,
  SOCIAL_PLATFORM_BY_ID,
  adaptSocialPost,
  checkSocialTarget,
  mergeSocialVariant,
  socialFullText,
  socialLength,
  socialRatioLabel,
  type ConnectedSocialAccount,
  type SocialAccountOptions,
  type SocialFormat,
  type SocialLibraryItem,
  type SocialLibraryKind,
  type SocialMediaMeta,
  type SocialReviewer,
  type SocialVariant,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { Button } from '../Button';
import { Chips } from '../Chips';
import { Screen } from '../Screen';
import { PlatformMark } from '../SocialMark';
import { Text } from '../Text';
import { PillButton } from '../community/HubBits';
import { CategoryField, Page } from './SocialBits';
import { ReviewerPicker, SocialFitCard } from './SocialFit';
import { SocialLibraryList } from './SocialLibrary';
import { MomentPick } from '../community/Moment';
import { Choice } from '../voice/VoiceBits';
import {
  cropSocialPhoto,
  pickSocialMedia,
  useSocialApi,
  useSocialOverview,
  useSocialSpace,
} from '../../lib/socialPublishing';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

type Media = SocialMediaMeta & { localUri?: string; url?: string | null };
/** One account's own version; its files keep where they are on the phone. */
type Variant = Omit<SocialVariant, 'media'> & { media?: Media[] };
const plain = ({ localUri: _l, url: _u, ...m }: Media): SocialMediaMeta => m;
type When = 'now' | 'hour' | 'tomorrow' | 'monday' | 'pick';

function at(w: When): string | null {
  if (w === 'now') return null;
  const d = new Date();
  if (w === 'hour') return new Date(d.getTime() + 3600e3).toISOString();
  if (w === 'tomorrow' || w === 'pick') d.setDate(d.getDate() + 1);
  if (w === 'monday') d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7));
  d.setHours(9, 0, 0, 0);
  return d.toISOString();
}

/** Create or edit a post for many accounts (docs/social-publishing.md). */
export function SocialCompose() {
  const { theme } = useTheme();
  const c = theme.colors;
  const {
    id: from,
    copy,
    at: day,
    item,
    words,
  } = useLocalSearchParams<{
    id?: string;
    copy?: string;
    at?: string;
    /** Something from the library to start with. */
    item?: string;
    /** Suggested words that replace the caption. */
    words?: string;
  }>();
  // A copy starts from a post without changing it.
  const id = copy ? undefined : from;
  const { home } = useSocialSpace();
  const api = useSocialApi();
  const { data: ov } = useSocialOverview();
  const [format, setFormat] = useState<SocialFormat>('image');
  const [caption, setCaption] = useState('');
  const [tags, setTags] = useState('');
  const [title, setTitle] = useState('');
  const [link, setLink] = useState('');
  const [media, setMedia] = useState<Media[]>([]);
  const [picked, setPicked] = useState<Record<string, Variant>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [opts, setOpts] = useState<Record<string, SocialAccountOptions>>({});
  const [when, setWhen] = useState<When>(day ? 'pick' : 'now');
  const [scheduledAt, setScheduledAt] = useState<string | null>(day ?? null);
  // Undefined until chosen: the company page's channel.
  const [channel, setChannel] = useState<string | null | undefined>(undefined);
  const company = ov?.company;
  const channelId = channel === undefined ? (company?.channelId ?? null) : channel;
  const [uploading, setUploading] = useState(0);
  const [busy, setBusy] = useState<'draft' | 'publish' | null>(null);
  const [category, setCategory] = useState('');
  const [reviewers, setReviewers] = useState<SocialReviewer[]>([]);
  const [library, setLibrary] = useState<SocialLibraryKind | null>(null);
  const [adapting, setAdapting] = useState(false);
  const [adapted, setAdapted] = useState<{
    before: Record<string, Variant>;
    notes: { account: ConnectedSocialAccount; changes: string[] }[];
  } | null>(null);

  // Editing a draft or a scheduled post.
  useEffect(() => {
    if (!from) return;
    api.get(from).then(
      (p) => {
        setFormat(p.format);
        setCaption(words ?? p.caption);
        setCategory(p.category ?? '');
        if (!copy) setReviewers(p.approval?.reviewers ?? []);
        setTags(p.hashtags.map((t) => `#${t}`).join(' '));
        setTitle(p.title);
        setLink(p.link ?? '');
        setMedia(p.media);
        setPicked(Object.fromEntries(p.targets.map((t) => [t.accountId, t.variant ?? {}])));
        if (p.company) setChannel(p.company.hubChannelId);
        if (p.scheduledAt && !copy) {
          setScheduledAt(p.scheduledAt);
          setWhen('pick');
        }
      },
      (e: Error) => Alert.alert('Couldn’t open the post', e.message),
    );
  }, [api, from, copy, words]);

  const use = (i: SocialLibraryItem) => {
    if (i.media) {
      setMedia((l) => [...l, i.media!]);
      setFormat((f) =>
        f === 'text' || f === 'link'
          ? i.media!.mimeType.startsWith('video/')
            ? 'short_video'
            : 'image'
          : f,
      );
    }
    if (i.text) setCaption((t) => (t.trim() ? `${t.trimEnd()}\n\n${i.text}` : i.text));
    setTags((t) =>
      [...new Set([...t.split(/[\s,]+/), ...i.hashtags.map((x) => `#${x}`)])]
        .filter(Boolean)
        .join(' '),
    );
    setLibrary(null);
    void api.changeKept(i.id, { used: true }).catch(() => undefined);
  };
  const started = useRef(false);
  useEffect(() => {
    if (!item || started.current) return;
    started.current = true;
    api.library().then(
      (l) => {
        const i = l.items.find((x) => x.id === item);
        if (i) use(i);
      },
      (e: Error) => Alert.alert('Couldn’t open the library', e.message),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, item]);

  const hashtags = useMemo(
    () =>
      tags
        .split(/[\s,]+/)
        .map((t) => t.replace(/^#+/, ''))
        .filter(Boolean),
    [tags],
  );
  const suggested = (company?.hashtags ?? []).filter((t) => !hashtags.includes(t)).slice(0, 8);
  const accounts = ov?.accounts.filter((a) => a.status === 'connected') ?? [];
  const main = company ? 'Company accounts' : 'My accounts';
  const brands = [...new Set(accounts.map((a) => a.brand ?? main))];
  const base = { format, caption, hashtags, title, link: link.trim() || null, media };

  const pick = async () => {
    for (const f of await pickSocialMedia()) {
      setUploading((n) => n + 1);
      try {
        const m = await api.upload(f.meta, f.uri);
        setMedia((cur) => [...cur, { ...m, localUri: f.uri }]);
      } catch (e) {
        Alert.alert('Upload failed', (e as Error).message);
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  /** Makes the post fit every chosen account by its platform's limits, and says what changed. */
  const adaptAll = async () => {
    setAdapting(true);
    const before = picked;
    const next = { ...picked };
    const notes: { account: ConnectedSocialAccount; changes: string[] }[] = [];
    try {
      for (const a of chosen) {
        const v = picked[a.id] ?? {};
        const input = mergeSocialVariant(base, v);
        const r = adaptSocialPost(a.platform, { ...input, options: v.options });
        const changes = [...r.changes];
        let files: Media[] | null = r.variant.media ?? null;
        if (r.crop) {
          const cut: Media[] = [];
          for (const m of files ?? (input.media as Media[])) {
            const uri = m.localUri ?? m.url;
            if (!uri || !m.mimeType.startsWith('image/')) {
              cut.push(m);
              continue;
            }
            const f = await cropSocialPhoto(uri, r.crop);
            const meta = await api.upload(
              {
                fileName: `photo-${a.platform}.jpg`,
                mimeType: 'image/jpeg',
                sizeBytes: 0,
                width: f.width,
                height: f.height,
                durationMs: null,
              },
              f.uri,
            );
            cut.push({ ...meta, localUri: f.uri });
          }
          files = cut;
          changes.push(`Cropped the photos to ${socialRatioLabel(r.crop)}`);
        }
        if (!changes.length) continue;
        next[a.id] = { ...v, ...r.variant, ...(files ? { media: files } : {}) };
        notes.push({ account: a, changes });
      }
      setPicked(next);
      setAdapted({ before, notes });
    } catch (e) {
      Alert.alert('Couldn’t adapt it', (e as Error).message);
    }
    setAdapting(false);
  };

  const toggle = (a: ConnectedSocialAccount) =>
    setPicked((cur) => {
      const next = { ...cur };
      if (next[a.id]) delete next[a.id];
      else next[a.id] = {};
      return next;
    });
  const setVariant = (accountId: string, v: Partial<Variant>) =>
    setPicked((cur) => ({ ...cur, [accountId]: { ...cur[accountId], ...v } }));
  const setOption = (accountId: string, key: string, value: unknown) =>
    setPicked((cur) => ({
      ...cur,
      [accountId]: {
        ...cur[accountId],
        options: { ...(cur[accountId]?.options ?? {}), [key]: value as never },
      },
    }));

  const issuesFor = (a: ConnectedSocialAccount) => {
    const v = picked[a.id] ?? {};
    const merged = mergeSocialVariant(base, v);
    return checkSocialTarget(a.platform, { ...merged, options: v.options });
  };
  const chosen = accounts.filter((a) => picked[a.id]);
  const blocked = chosen.filter((a) => issuesFor(a).some((i) => i.level === 'error'));

  const save = async (draft: boolean) => {
    if (!draft && !chosen.length)
      return Alert.alert('Choose where to publish', 'Pick at least one account.');
    if (!draft && blocked.length)
      return Alert.alert(
        'Fix these first',
        blocked
          .map((a) => `${a.name}: ${issuesFor(a).find((i) => i.level === 'error')?.message}`)
          .join('\n'),
      );
    setBusy(draft ? 'draft' : 'publish');
    const body = {
      format,
      caption,
      hashtags,
      title,
      link: link.trim() || null,
      media: media.map(plain),
      targets: chosen.map((a) => {
        const v = picked[a.id]!;
        return {
          accountId: a.id,
          variant: v.media ? { ...v, media: v.media.map(plain) } : v,
        };
      }),
      scheduledAt: when === 'now' ? null : (scheduledAt ?? at(when)),
      draft,
      category: category.trim() || null,
      reviewerIds: company ? [] : reviewers.map((r) => r.userId),
      hubChannelId: company ? channelId : null,
    };
    try {
      if (id) await api.update(id, body);
      else await api.compose(body);
      router.replace({
        pathname: home,
        params: {
          tab: 'posts',
          ...((company?.approval || reviewers.length) && !draft ? { list: 'review' } : {}),
        },
      });
    } catch (e) {
      Alert.alert('Not sent', (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const input = [
    styles.input,
    { borderColor: c.border, color: c.text, backgroundColor: c.surface },
  ];
  const needsTitle =
    chosen.some((a) => SOCIAL_PLATFORM_BY_ID[a.platform].fields.some((f) => f.key === 'title')) ||
    ['long_video', 'live'].includes(format);

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: id ? 'Edit post' : 'Create a post' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 140 }}
        testID="publishing-compose"
      >
        <Block title="1. What are you posting?">
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <Chips
              options={SOCIAL_FORMATS.map((f) => ({ key: f, label: SOCIAL_FORMAT_INFO[f].label }))}
              selected={[format]}
              onToggle={setFormat}
              label="Format"
            />
          </ScrollView>
          <Text variant="meta" tone="muted">
            {SOCIAL_FORMAT_INFO[format].hint}
          </Text>
        </Block>

        {SOCIAL_FORMAT_INFO[format].media !== 'none' ? (
          <Block title="2. Photos and videos">
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8 }}
            >
              {media.map((m, i) => (
                <View key={m.attachmentId}>
                  {m.mimeType.startsWith('image/') && (m.localUri || m.url) ? (
                    <Image source={{ uri: (m.localUri ?? m.url)! }} style={styles.media} />
                  ) : (
                    <View
                      style={[styles.media, styles.center, { backgroundColor: c.surfaceSunken }]}
                    >
                      <Ionicons name="videocam" size={28} color={c.textMuted} />
                    </View>
                  )}
                  <Pressable
                    style={styles.remove}
                    accessibilityLabel="Remove"
                    onPress={() => setMedia((cur) => cur.filter((_, j) => j !== i))}
                  >
                    <Ionicons name="close" size={14} color="#fff" />
                  </Pressable>
                </View>
              ))}
              <Pressable
                onPress={() => void pick()}
                style={[styles.media, styles.center, styles.add, { borderColor: c.border }]}
              >
                <Ionicons
                  name={uploading ? 'cloud-upload-outline' : 'add'}
                  size={26}
                  color={c.accent}
                />
                <Text variant="meta" tone="accent">
                  {uploading ? 'Uploading…' : 'Add'}
                </Text>
              </Pressable>
            </ScrollView>
            <Text variant="meta" tone="muted">
              Videos are sent as they are; the server doesn’t re-encode them.
            </Text>
          </Block>
        ) : null}

        <Block title="3. Caption">
          {needsTitle ? (
            <TextInput
              placeholder="Title (YouTube, Reddit, Pinterest, Twitch…)"
              placeholderTextColor={c.textSubtle}
              value={title}
              onChangeText={setTitle}
              style={input}
              maxLength={300}
            />
          ) : null}
          <TextInput
            placeholder="Write your caption once. You can change it for any account below."
            placeholderTextColor={c.textSubtle}
            value={caption}
            onChangeText={setCaption}
            multiline
            style={[input, { minHeight: 120, textAlignVertical: 'top' }]}
          />
          <TextInput
            placeholder="#hashtags separated by spaces"
            placeholderTextColor={c.textSubtle}
            value={tags}
            onChangeText={setTags}
            autoCapitalize="none"
            style={input}
          />
          {suggested.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <Chips
                options={suggested.map((t) => ({ key: t, label: `#${t}` }))}
                selected={[]}
                onToggle={(t) => setTags(`${tags.trim()} #${t}`.trim())}
                label="Hashtags used before"
              />
            </ScrollView>
          ) : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {(
              [
                ['caption', 'Templates', 'chatbox-ellipses-outline'],
                ['hashtags', 'Hashtags', 'pricetags-outline'],
                ['media', 'Library', 'images-outline'],
              ] as const
            ).map(([kind, label, icon]) => (
              <PillButton key={kind} icon={icon} title={label} onPress={() => setLibrary(kind)} />
            ))}
          </View>
          <TextInput
            placeholder="Link (optional)"
            placeholderTextColor={c.textSubtle}
            value={link}
            onChangeText={setLink}
            autoCapitalize="none"
            keyboardType="url"
            style={input}
          />
        </Block>

        <Block title="4. Where to publish">
          {!accounts.length && company && !company.manager ? (
            <Text tone="muted">
              No accounts connected yet. Ask the people who run this hub to connect them.
            </Text>
          ) : !accounts.length ? (
            <Button
              kind="quiet"
              icon="link-outline"
              title="Connect your accounts first"
              onPress={() => router.replace({ pathname: home, params: { tab: 'accounts' } })}
            />
          ) : null}
          {chosen.length ? (
            <Button
              kind="quiet"
              icon="color-wand-outline"
              title="Adapt for every platform"
              busy={adapting}
              disabled={!!uploading || (!caption.trim() && !media.length)}
              onPress={() => void adaptAll()}
            />
          ) : null}
          {adapted ? (
            <View
              style={[styles.target, { borderColor: alpha(c.accent, 0.5) }]}
              accessibilityLiveRegion="polite"
              testID="social-adapted"
            >
              {adapted.notes.map((n) => (
                <Text key={n.account.id} variant="meta">
                  {SOCIAL_PLATFORM_BY_ID[n.account.platform].name}: {n.changes.join('. ')}.
                </Text>
              ))}
              {adapted.notes.length ? (
                <Text
                  variant="label"
                  tone="accent"
                  accessibilityRole="button"
                  onPress={() => {
                    setPicked(adapted.before);
                    setAdapted(null);
                  }}
                >
                  Undo
                </Text>
              ) : (
                <Text variant="meta">It already fits everywhere. Nothing was changed.</Text>
              )}
            </View>
          ) : null}
          {brands.map((b) => (
            <View key={b} style={{ gap: 8 }}>
              <Text variant="overline" tone="subtle">
                {b}
              </Text>
              {accounts
                .filter((a) => (a.brand ?? main) === b)
                .map((a) => {
                  const p = SOCIAL_PLATFORM_BY_ID[a.platform];
                  const on = !!picked[a.id];
                  const v = picked[a.id] ?? {};
                  const issues = on ? issuesFor(a) : [];
                  const err = issues.find((i) => i.level === 'error');
                  const merged = mergeSocialVariant(base, v);
                  const len = socialLength(socialFullText(merged, a.platform), a.platform);
                  const fields = p.fields.filter((f) => !f.formats || f.formats.includes(format));
                  return (
                    <View
                      key={a.id}
                      style={[
                        styles.target,
                        {
                          borderColor: on ? alpha('#C026D3', 0.6) : c.border,
                          backgroundColor: c.surfaceRaised,
                        },
                      ]}
                    >
                      <Pressable
                        onPress={() => toggle(a)}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: on }}
                        accessibilityLabel={`Publish to ${a.name}`}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
                      >
                        <Ionicons
                          name={on ? 'checkbox' : 'square-outline'}
                          size={22}
                          color={on ? '#C026D3' : c.textMuted}
                        />
                        <PlatformMark id={a.platform} size={30} />
                        <View style={{ flex: 1 }}>
                          <Text variant="label">{a.name}</Text>
                          <Text variant="meta" tone="muted" numberOfLines={1}>
                            {p.name}
                            {p.formats[format] ? ` · as ${p.formats[format]}` : ''}
                          </Text>
                        </View>
                        {on ? (
                          <Text
                            variant="meta"
                            style={{
                              color: err ? c.danger : len > p.limits.textMax ? c.danger : c.success,
                            }}
                          >
                            {err ? 'Fix' : `${len}/${p.limits.textMax}`}
                          </Text>
                        ) : null}
                      </Pressable>
                      {issues.map((i, k) => (
                        <Text
                          key={k}
                          variant="meta"
                          style={{
                            color:
                              i.level === 'error'
                                ? c.danger
                                : i.level === 'warning'
                                  ? c.warning
                                  : c.textMuted,
                          }}
                        >
                          {i.level === 'error' ? '⛔ ' : i.level === 'warning' ? '⚠️ ' : 'ℹ️ '}
                          {i.message}
                        </Text>
                      ))}
                      {on ? (
                        <Pressable
                          onPress={() => {
                            setOpen(open === a.id ? null : a.id);
                            if (!opts[a.id] && fields.some((f) => f.dynamic))
                              api.options(a.id).then(
                                (o) => setOpts((cur) => ({ ...cur, [a.id]: o })),
                                () => undefined,
                              );
                          }}
                        >
                          <Text variant="label" tone="accent">
                            Customise for {p.name} {open === a.id ? '▴' : '▾'}
                          </Text>
                        </Pressable>
                      ) : null}
                      {on && open === a.id ? (
                        <View style={{ gap: 8 }}>
                          <TextInput
                            placeholder={`Caption for ${p.name} (empty = main caption)`}
                            placeholderTextColor={c.textSubtle}
                            value={v.caption ?? ''}
                            onChangeText={(t) => setVariant(a.id, { caption: t || undefined })}
                            multiline
                            style={[input, { minHeight: 80, textAlignVertical: 'top' }]}
                          />
                          {fields.map((f) => {
                            const val = f.key === 'title' ? v.title : v.options?.[f.key];
                            const choices = f.dynamic
                              ? (opts[a.id]?.fields[f.key] ?? [])
                              : (f.options ?? []);
                            if (f.type === 'boolean')
                              return (
                                <View
                                  key={f.key}
                                  style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
                                >
                                  <Switch
                                    value={val === true}
                                    onValueChange={(x) => setOption(a.id, f.key, x)}
                                  />
                                  <Text variant="meta" style={{ flex: 1 }}>
                                    {f.label}
                                  </Text>
                                </View>
                              );
                            if (f.type === 'select')
                              return (
                                <View key={f.key} style={{ gap: 4 }}>
                                  <Text variant="meta" tone="muted">
                                    {f.label}
                                    {f.required ? ' (required)' : ''}
                                  </Text>
                                  {choices.length ? (
                                    <Chips
                                      options={choices.map((o) => ({
                                        key: o.value,
                                        label: o.label,
                                      }))}
                                      selected={typeof val === 'string' ? [val] : []}
                                      onToggle={(k) => setOption(a.id, f.key, k)}
                                      label={f.label}
                                    />
                                  ) : (
                                    <Text variant="meta" tone="subtle">
                                      Loading choices…
                                    </Text>
                                  )}
                                </View>
                              );
                            return (
                              <TextInput
                                key={f.key}
                                placeholder={`${f.label}${f.required ? ' (required)' : ''}`}
                                placeholderTextColor={c.textSubtle}
                                value={
                                  Array.isArray(val)
                                    ? val.join(', ')
                                    : typeof val === 'string'
                                      ? val
                                      : ''
                                }
                                onChangeText={(t) =>
                                  f.key === 'title'
                                    ? setVariant(a.id, { title: t || undefined })
                                    : setOption(
                                        a.id,
                                        f.key,
                                        f.type === 'tags'
                                          ? t
                                              .split(',')
                                              .map((x) => x.trim())
                                              .filter(Boolean)
                                          : t,
                                      )
                                }
                                style={input}
                              />
                            );
                          })}
                        </View>
                      ) : null}
                    </View>
                  );
                })}
            </View>
          ))}
        </Block>

        <SocialFitCard input={base} />

        <Block title="5. When">
          <Chips
            options={[
              { key: 'now', label: 'Now' },
              { key: 'hour', label: 'In 1 hour' },
              { key: 'tomorrow', label: 'Tomorrow 9:00' },
              { key: 'monday', label: 'Monday 9:00' },
              { key: 'pick', label: 'Day and time' },
            ]}
            selected={[when]}
            onToggle={(w: When) => {
              setWhen(w);
              setScheduledAt(w === 'pick' ? (scheduledAt ?? at(when) ?? at('tomorrow')) : null);
            }}
            label="When"
          />
          {when === 'pick' && scheduledAt ? (
            <MomentPick day="Goes out on" value={scheduledAt} onChange={setScheduledAt} />
          ) : null}
          {when !== 'now' ? (
            <Text variant="meta" tone="muted">
              Publishes {new Date(scheduledAt ?? at(when)!).toLocaleString()} even if your phone is
              off.
            </Text>
          ) : null}
        </Block>

        <Block title="Organise">
          <CategoryField value={category} onChange={setCategory} />
          {ov && !company ? <ReviewerPicker picked={reviewers} onChange={setReviewers} /> : null}
          {reviewers.length ? (
            <Text variant="meta" tone="muted">
              It goes out once one of them approves it.
            </Text>
          ) : null}
        </Block>

        {company?.channels.length ? (
          <Block title="In SampConnect">
            <Choice
              label="Also show it in a channel"
              value={channelId ?? ''}
              options={[
                { id: '', label: 'Don’t show it' },
                ...company.channels.map((x) => ({ id: x.channelId, label: x.name })),
              ]}
              onChange={(v) => setChannel(v || null)}
            />
            <Text variant="meta" tone="muted">
              Everyone who follows the channel sees it once it is published.
            </Text>
          </Block>
        ) : null}
        {company?.approval ? (
          <Text variant="meta" tone="muted">
            A manager reads it first. It goes out once it is approved.
          </Text>
        ) : null}

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button
            kind="quiet"
            icon="save-outline"
            title="Save draft"
            busy={busy === 'draft'}
            onPress={() => void save(true)}
            style={{ flex: 1 }}
          />
          <Button
            icon="paper-plane-outline"
            title={
              company?.approval || reviewers.length
                ? 'Send for approval'
                : when === 'now'
                  ? `Publish${chosen.length ? ` to ${chosen.length}` : ''}`
                  : 'Schedule'
            }
            busy={busy === 'publish'}
            disabled={!!uploading}
            onPress={() => void save(false)}
            style={{ flex: 1 }}
          />
        </View>
      </ScrollView>
      {library ? (
        <Page title="From your library" onClose={() => setLibrary(null)}>
          <ScrollView contentContainerStyle={{ padding: space.lg }}>
            <SocialLibraryList start={library} text={caption} hashtags={hashtags} onUse={use} />
          </ScrollView>
        </Page>
      ) : null}
    </Screen>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={[styles.block, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}>
      <Text variant="bodyStrong">{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.md,
    gap: space.sm,
  },
  input: {
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  media: { width: 84, height: 84, borderRadius: radius.lg },
  center: { alignItems: 'center', justifyContent: 'center' },
  add: { borderWidth: 1.5, borderStyle: 'dashed' },
  remove: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 10,
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  target: { borderWidth: 1, borderRadius: radius.lg, padding: 10, gap: 6 },
});
