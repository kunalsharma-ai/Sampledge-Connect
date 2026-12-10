import { Ionicons } from '@expo/vector-icons';
import {
  CHAT_THEMES,
  DEFAULT_CHAT_BACKGROUND_ADJUST,
  chatThemeAllowed,
  customImagesAllowed,
  isMyChatTheme,
  myChatTheme,
  newMyChatThemeId,
  type ChatBackgroundAdjust,
  type ChatThemeChoice,
  type ChatThemeId,
  type ChatThemePolicy,
  type ChatThemeState,
  type CustomChatTheme,
  shareableChatTheme,
} from '@sampledge/contracts';
import * as ImagePicker from 'expo-image-picker';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { Button } from '../../components/Button';
import { PhotoBackdrop } from '../../components/ChatBackdrop';
import { ChatPreview, ColorRow, LookTile } from '../../components/ChatThemeBits';
import { Glass } from '../../components/Glass';
import { OptionSheet } from '../../components/MessageLifecycle';
import { Screen } from '../../components/Screen';
import { Slider } from '../../components/Slider';
import { Text } from '../../components/Text';
import { confirmThen } from '../../lib/confirm';
import { prepareThemePicture, useChatImageSlot } from '../../lib/chatImageStore';
import { CATEGORY_LABEL, chatLook, choiceFor, themeGroups } from '../../lib/chatTheme';
import { useApp, useWorkspace } from '../../state/AppProvider';
import { conversationTitle, useConversations, usePeople, useTenantRole } from '../../state/hooks';
import { useChatTheme } from '../../state/useChatTheme';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

type Tab = 'library' | 'solid' | 'gradient' | 'emoji' | 'picture' | 'mine' | 'chats';
const TABS: { key: Tab; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'library', label: 'Library', icon: 'grid-outline' },
  { key: 'solid', label: 'Solid', icon: 'water-outline' },
  { key: 'gradient', label: 'Gradient', icon: 'color-filter-outline' },
  { key: 'emoji', label: 'Emoji', icon: 'happy-outline' },
  { key: 'picture', label: 'Picture', icon: 'image-outline' },
  { key: 'mine', label: 'My themes', icon: 'heart-outline' },
  { key: 'chats', label: 'Chats', icon: 'chatbubbles-outline' },
];

const SWATCHES = [
  '#FFFFFF',
  '#F3F4F6',
  '#0B0B0F',
  '#1F2937',
  '#2563EB',
  '#1E3A8A',
  '#38BDF8',
  '#14B8A6',
  '#10B981',
  '#A7F3D0',
  '#65A30D',
  '#EF4444',
  '#7F1D1D',
  '#EC4899',
  '#FBCFE8',
  '#8B5CF6',
  '#DDD6FE',
  '#FACC15',
  '#FEF3C7',
  '#F97316',
  '#FDBA74',
  '#E9DCC6',
  '#6F4E37',
  '#0F172A',
] as const;
const GRADIENT_STARTERS: { name: string; colors: string[]; angle: number }[] = [
  { name: 'Indigo dream', colors: ['#6366F1', '#A855F7', '#EC4899'], angle: 160 },
  { name: 'Lagoon', colors: ['#06B6D4', '#3B82F6'], angle: 135 },
  { name: 'Sunset', colors: ['#F97316', '#EC4899', '#8B5CF6'], angle: 180 },
  { name: 'Mint', colors: ['#A7F3D0', '#5EEAD4'], angle: 160 },
  { name: 'Black gold', colors: ['#0B0B0F', '#3F2E12', '#B8860B'], angle: 160 },
  { name: 'Peach', colors: ['#FED7AA', '#FBCFE8'], angle: 135 },
];
const ANGLES = [0, 45, 90, 135, 160, 180, 225, 270];
const EMOJI_QUICK = [
  '😀',
  '😍',
  '😂',
  '🥳',
  '😎',
  '💙',
  '❤️',
  '✨',
  '🌸',
  '🌿',
  '🌙',
  '⭐',
  '☀️',
  '🌊',
  '🍕',
  '☕',
  '🎉',
  '🎈',
  '🐶',
  '🐱',
  '⚽',
  '🏀',
  '✈️',
  '🚀',
  '💼',
  '📚',
  '🎵',
  '🎨',
  '🔥',
  '💎',
];

/**
 * Chat themes, WhatsApp-style: a big library, solid colours, gradients, emoji, your own
 * picture, My themes, and a different theme for any chat. Everything here is personal (nobody
 * else's view changes), works offline and follows you to every device.
 */
export default function ChatThemeScreen() {
  const params = useLocalSearchParams<{ conversationId?: string; title?: string }>();
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine, selfId } = useWorkspace();
  useApp();
  const role = useTenantRole();
  const isAdmin = role === 'owner' || role === 'admin';
  const { state, lookFor, ctx } = useChatTheme();
  const [tab, setTab] = useState<Tab>('library');
  const [scope, setScope] = useState<string | null>(params.conversationId ?? null);
  const [candidate, setCandidate] = useState<ChatThemeChoice | null>(null);
  const [draft, setDraft] = useState<CustomChatTheme | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const { conversations } = useConversations();
  const nameOf = usePeople();
  const titleOf = (id: string) => {
    const conv = conversations.find((x) => x.conversationId === id);
    return conv ? conversationTitle(conv, nameOf, selfId) : (params.title ?? 'This chat');
  };

  const current: ChatThemeChoice | null = state
    ? scope
      ? (state.perChat?.[scope] ?? null)
      : state.themeId
    : null;
  const inUse = state
    ? scope
      ? (state.perChat?.[scope] ?? state.effective)
      : state.effective
    : 'default';
  const previewLook = useMemo(() => {
    if (draft)
      return chatLook(`my:${draft.id}`, c, theme.dark, {
        ...ctx,
        mine: [draft, ...(ctx.mine ?? [])],
      });
    return lookFor(candidate ?? inUse);
  }, [draft, candidate, inUse, lookFor, c, theme.dark, ctx]);

  if (!state)
    return (
      <Screen edges={['bottom']}>
        <View style={{ padding: space.lg }}>
          <Text tone="muted">
            {engine.serverActionBlocker()
              ? `${engine.serverActionBlocker()} Your chat themes load the first time you are online.`
              : 'Loading your chat themes…'}
          </Text>
        </View>
      </Screen>
    );

  const favourites = state.favourites ?? [];
  const mine = state.mine ?? [];
  const selected = draft ? `my:${draft.id}` : (candidate ?? inUse);
  const isFav = favourites.includes(selected as ChatThemeChoice);
  const say = (ok: boolean, text: string) => setNote({ ok, text });

  const scopeConv = scope ? conversations.find((x) => x.conversationId === scope) : undefined;
  const canShare =
    !!scopeConv &&
    (scopeConv.kind === 'dm' || scopeConv.myRole === 'owner' || scopeConv.myRole === 'moderator');
  const apply = async (how?: 'me' | 'both') => {
    // One chat: ask whether it is just for me or for everyone in it.
    if (scope && !how) {
      setAsking(true);
      return;
    }
    setNote(null);
    let choice = candidate ?? inUse;
    if (draft) {
      const saved = { ...draft, updatedAt: new Date().toISOString() };
      await engine.changeChatTheme({ op: 'saveMine', theme: saved });
      choice = `my:${saved.id}` as ChatThemeChoice;
      setDraft(null);
    }
    if (scope && how === 'both') {
      const def = shareableChatTheme(choice, [...(draft ? [draft] : []), ...mine]);
      if (!def) return say(false, 'This theme can’t be shared.');
      try {
        await engine.setSharedTheme(scope, def);
      } catch (e) {
        return say(false, (e as Error).message);
      }
      if (state.perChat?.[scope])
        await engine.changeChatTheme({ op: 'chat', conversationId: scope, themeId: null });
      setCandidate(null);
      return say(
        true,
        scopeConv?.kind === 'dm'
          ? `Theme shared with ${titleOf(scope)}. They see it on all their devices and got a notice.`
          : `Theme set for everyone in ${titleOf(scope)}. They got a notice.`,
      );
    }
    if (scope) await engine.changeChatTheme({ op: 'chat', conversationId: scope, themeId: choice });
    else
      await engine.setChatTheme(
        isMyChatTheme(choice) ? choice : choiceFor(choice, state.policy, state.themeId),
      );
    setCandidate(null);
    say(
      true,
      scope
        ? `Theme set for ${titleOf(scope)}. Only you see it.`
        : 'Theme set for all chats. Chats with their own theme keep it.',
    );
  };
  const reset = async () => {
    setDraft(null);
    setCandidate(null);
    if (scope) await engine.changeChatTheme({ op: 'chat', conversationId: scope, themeId: null });
    else await engine.setChatTheme(null);
    say(true, scope ? 'This chat uses your all-chats theme again.' : 'Back to the default theme.');
  };
  const toggleFavourite = () => {
    const id = selected as ChatThemeChoice;
    void engine.changeChatTheme({
      op: 'favourites',
      favourites: favourites.includes(id)
        ? favourites.filter((f) => f !== id)
        : [id, ...favourites],
    });
  };
  const startDraft = (name: string, background: CustomChatTheme['background']) => {
    const now = new Date().toISOString();
    setCandidate(null);
    setDraft({
      id: newMyChatThemeId(),
      name,
      background,
      bubbles: {},
      createdAt: now,
      updatedAt: now,
    });
  };
  const pick = (id: ChatThemeChoice) => {
    setDraft(null);
    setCandidate(id);
    setNote(null);
  };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: scope ? 'Chat theme for this chat' : 'Chat themes' }} />
      <OptionSheet
        visible={asking}
        title={scope ? `Share this theme with ${titleOf(scope)}?` : ''}
        detail="Would you like to share this chat theme with the other participant?"
        onClose={() => setAsking(false)}
        options={[
          {
            key: 'me',
            icon: 'person-outline',
            label: 'Apply only for me',
            detail: 'Only you see it. Nobody is told.',
            testID: 'apply-only-me',
            onPress: () => {
              setAsking(false);
              void apply('me');
            },
          },
          {
            key: 'both',
            icon: 'people-outline',
            label: scopeConv && scopeConv.kind !== 'dm' ? 'Apply for everyone' : 'Apply for both',
            detail: !canShare
              ? 'Only group admins can change the theme for everyone.'
              : 'They see it on all their devices and get a notice. Anyone with their own theme for this chat keeps it.',
            disabled: !canShare,
            testID: 'apply-for-both',
            onPress: () => {
              setAsking(false);
              void apply('both');
            },
          },
        ]}
      />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 96 }}>
        <Glass>
          <View style={{ padding: space.md, gap: space.sm }}>
            <Text variant="label" tone="muted">
              Apply to
            </Text>
            <View style={styles.chips}>
              <Chip
                label="All chats"
                on={!scope}
                onPress={() => setScope(null)}
                testID="scope-all"
              />
              {params.conversationId ? (
                <Chip
                  label={titleOf(params.conversationId)}
                  on={scope === params.conversationId}
                  onPress={() => setScope(params.conversationId!)}
                  testID="scope-chat"
                />
              ) : null}
              {scope && scope !== params.conversationId ? (
                <Chip label={titleOf(scope)} on onPress={() => undefined} />
              ) : null}
            </View>
            <Text variant="meta" tone="muted">
              Personal: only you see your themes. They follow you to all your devices.
            </Text>
          </View>
        </Glass>

        <ChatPreview look={previewLook} title={scope ? titleOf(scope) : 'Aarav Kapoor'} />
        <View style={styles.actions}>
          <Button
            title={scope ? 'Apply to this chat' : 'Apply to all chats'}
            onPress={() => void apply()}
            style={{ flex: 1 }}
            disabled={!draft && !candidate}
          />
          <Pressable
            onPress={toggleFavourite}
            disabled={!!draft}
            accessibilityRole="button"
            accessibilityLabel={isFav ? 'Remove from favourites' : 'Add to favourites'}
            style={[styles.iconBtn, { borderColor: c.border }]}
            testID="favourite"
          >
            <Ionicons
              name={isFav ? 'star' : 'star-outline'}
              size={20}
              color={isFav ? '#FBBF24' : c.text}
            />
          </Pressable>
          <Pressable
            onPress={() => void reset()}
            accessibilityRole="button"
            accessibilityLabel={scope ? 'Reset this chat' : 'Reset to default'}
            style={[styles.iconBtn, { borderColor: c.border }]}
            testID="reset-theme"
          >
            <Ionicons name="refresh" size={20} color={c.text} />
          </Pressable>
        </View>
        {note ? (
          <Text variant="meta" tone={note.ok ? 'muted' : 'danger'} accessibilityLiveRegion="polite">
            {note.text}
          </Text>
        ) : null}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8 }}
        >
          {TABS.filter((t) => !(t.key === 'chats' && scope)).map((t) => (
            <Chip
              key={t.key}
              label={t.label}
              icon={t.icon}
              on={tab === t.key}
              onPress={() => setTab(t.key)}
              testID={`tab-${t.key}`}
            />
          ))}
        </ScrollView>

        {tab === 'library' ? (
          <LibraryTab
            state={state}
            selected={selected}
            inUse={inUse}
            lookFor={lookFor}
            onPick={pick}
            onCustomise={(id) =>
              startDraft(`${CHAT_THEMES.find((t) => t.id === id)?.name ?? 'Theme'} (mine)`, {
                kind: 'preset',
                presetId: id,
              })
            }
            isAdmin={isAdmin}
          />
        ) : null}
        {tab === 'solid' ? (
          <SolidTab
            state={state}
            selected={selected}
            inUse={inUse}
            lookFor={lookFor}
            onPick={pick}
            draft={draft}
            setDraft={setDraft}
            start={startDraft}
          />
        ) : null}
        {tab === 'gradient' ? (
          <GradientTab draft={draft} setDraft={setDraft} start={startDraft} />
        ) : null}
        {tab === 'emoji' ? (
          <EmojiTab
            state={state}
            selected={selected}
            inUse={inUse}
            lookFor={lookFor}
            onPick={pick}
            draft={draft}
            setDraft={setDraft}
            start={startDraft}
          />
        ) : null}
        {tab === 'picture' ? (
          <PictureTab
            allowed={customImagesAllowed(state.policy)}
            onReady={(imageId) =>
              startDraft('My picture', {
                kind: 'image',
                imageId,
                adjust: DEFAULT_CHAT_BACKGROUND_ADJUST,
              })
            }
            draft={draft}
            setDraft={setDraft}
            say={say}
          />
        ) : null}
        {draft && draft.background.kind !== 'image' ? (
          <BubbleEditor draft={draft} setDraft={setDraft} />
        ) : null}
        {tab === 'mine' ? (
          <MineTab
            mine={mine}
            selected={selected}
            inUse={inUse}
            lookFor={lookFor}
            onPick={pick}
            onEdit={(t) => {
              setCandidate(null);
              setDraft(t);
              setTab(
                t.background.kind === 'image'
                  ? 'picture'
                  : t.background.kind === 'emoji'
                    ? 'emoji'
                    : t.background.kind === 'gradient'
                      ? 'gradient'
                      : t.background.kind === 'solid'
                        ? 'solid'
                        : 'library',
              );
            }}
            onDelete={(t) =>
              confirmThen(
                'Delete this theme?',
                `“${t.name}” is removed from all your devices.`,
                'Delete',
                () => void engine.changeChatTheme({ op: 'deleteMine', id: t.id }),
              )
            }
          />
        ) : null}
        {tab === 'chats' && !scope ? (
          <ChatsTab
            state={state}
            lookFor={lookFor}
            titleOf={titleOf}
            conversations={conversations.map((x) => x.conversationId)}
            onChange={(id) => {
              setScope(id);
              setTab('library');
            }}
            onReset={(id) =>
              void engine.changeChatTheme({ op: 'chat', conversationId: id, themeId: null })
            }
            onResetAll={() =>
              confirmThen(
                'Reset all chats?',
                'Every chat goes back to your all-chats theme.',
                'Reset',
                () => void engine.changeChatTheme({ op: 'resetChats' }),
              )
            }
          />
        ) : null}
        <OlderPictureRow />
        {isAdmin ? <AdminRules state={state} /> : null}
      </ScrollView>
    </Screen>
  );
}

function Chip({
  label,
  on,
  onPress,
  icon,
  testID,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  testID?: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      aria-selected={on}
      testID={testID}
      style={[
        styles.chip,
        { borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accent : 'transparent' },
      ]}
    >
      {icon ? <Ionicons name={icon} size={14} color={on ? c.onAccent : c.textMuted} /> : null}
      <Text variant="label" style={{ color: on ? c.onAccent : c.text }} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

type LookFor = ReturnType<typeof useChatTheme>['lookFor'];
interface PickProps {
  state: ChatThemeState;
  selected: string;
  inUse: string;
  lookFor: LookFor;
  onPick: (id: ChatThemeChoice) => void;
}
interface DraftProps {
  draft: CustomChatTheme | null;
  setDraft: (d: CustomChatTheme | null) => void;
  start: (name: string, background: CustomChatTheme['background']) => void;
}

function Grid({
  ids,
  state,
  selected,
  inUse,
  lookFor,
  onPick,
}: PickProps & { ids: readonly ChatThemeChoice[] }) {
  return (
    <View style={styles.grid}>
      {ids.map((id) => {
        const custom = isMyChatTheme(id) ? myChatTheme(state.mine ?? [], id) : null;
        const meta = CHAT_THEMES.find((t) => t.id === id);
        const locked = !custom && !chatThemeAllowed(id as ChatThemeId, state.policy);
        return (
          <LookTile
            key={id}
            look={lookFor(id)}
            name={custom?.name ?? meta?.name ?? id}
            detail={locked ? 'Not offered by your organization' : meta?.description}
            selected={selected === id}
            inUse={inUse === id}
            favourite={(state.favourites ?? []).includes(id)}
            locked={locked}
            onPress={() => !locked && onPick(id)}
          />
        );
      })}
    </View>
  );
}

function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <View style={{ gap: space.sm }}>
      <Text variant="bodyStrong">{title}</Text>
      {hint ? (
        <Text variant="meta" tone="muted">
          {hint}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

function LibraryTab(p: PickProps & { onCustomise: (id: ChatThemeId) => void; isAdmin: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<string>('all');
  const groups = themeGroups(p.state.policy);
  const query = q.trim().toLowerCase();
  const match = (t: { name: string; description: string; category: string }) =>
    !query ||
    t.name.toLowerCase().includes(query) ||
    t.description.toLowerCase().includes(query) ||
    CATEGORY_LABEL[t.category as keyof typeof CATEGORY_LABEL].toLowerCase().includes(query);
  const presetSelected = !isMyChatTheme(p.selected) ? (p.selected as ChatThemeId) : null;
  return (
    <View style={{ gap: space.md }}>
      <View style={[styles.search, { borderColor: c.border, backgroundColor: c.surfaceSunken }]}>
        <Ionicons name="search" size={16} color={c.textSubtle} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Search themes: ocean, gold, hearts…"
          placeholderTextColor={c.textSubtle}
          accessibilityLabel="Search themes"
          style={{ flex: 1, color: c.text, paddingVertical: 8 }}
          testID="theme-search"
        />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6 }}
      >
        {['all', 'favourites', ...groups.map((g) => g.category)].map((k) => (
          <Chip
            key={k}
            label={
              k === 'all'
                ? 'All'
                : k === 'favourites'
                  ? `★ Favourites`
                  : CATEGORY_LABEL[k as keyof typeof CATEGORY_LABEL]
            }
            on={cat === k}
            onPress={() => setCat(k)}
            testID={`cat-${k}`}
          />
        ))}
      </ScrollView>
      {cat === 'favourites' ? (
        (p.state.favourites ?? []).length ? (
          <Grid {...p} ids={p.state.favourites ?? []} />
        ) : (
          <Text tone="muted">Tap the star under the preview to keep themes here.</Text>
        )
      ) : (
        groups
          .filter((g) => cat === 'all' || g.category === cat)
          .map((g) => {
            const ids = g.themes.filter(match).map((t) => t.id);
            if (!ids.length) return null;
            return (
              <Section key={g.category} title={g.label}>
                <Grid {...p} ids={ids} />
              </Section>
            );
          })
      )}
      {presetSelected ? (
        <Button
          title="Customise bubble colours"
          kind="quiet"
          icon="color-palette-outline"
          onPress={() => p.onCustomise(presetSelected)}
        />
      ) : null}
    </View>
  );
}

function SolidTab(p: PickProps & DraftProps) {
  const ids = CHAT_THEMES.filter((t) => t.category === 'solid').map((t) => t.id);
  const d = p.draft?.background.kind === 'solid' ? p.draft : null;
  return (
    <View style={{ gap: space.lg }}>
      <Section title="Solid colours" hint="Plain and calm. Bubbles pick readable colours for you.">
        <Grid {...p} ids={ids} />
      </Section>
      <Section title="Any colour" hint="Choose a swatch or type a HEX code.">
        {d && d.background.kind === 'solid' ? (
          <ColorRow
            label="Background"
            value={d.background.color}
            swatches={SWATCHES}
            onChange={(color) => p.setDraft({ ...d, background: { kind: 'solid', color } })}
            testID="solid-color"
          />
        ) : (
          <Button
            title="Make a colour of my own"
            kind="quiet"
            icon="add"
            onPress={() => p.start('My colour', { kind: 'solid', color: '#2563EB' })}
          />
        )}
      </Section>
    </View>
  );
}

function GradientTab(p: DraftProps) {
  const d = p.draft?.background.kind === 'gradient' ? p.draft : null;
  const g = d?.background.kind === 'gradient' ? d.background : null;
  const set = (patch: Partial<{ colors: string[]; angle: number }>) =>
    d && g && p.setDraft({ ...d, background: { ...g, ...patch } });
  return (
    <View style={{ gap: space.lg }}>
      <Section
        title="Gradients"
        hint="Start from one of these, then change any colour or the direction."
      >
        <View style={styles.chips}>
          {GRADIENT_STARTERS.map((s) => (
            <Pressable
              key={s.name}
              onPress={() =>
                p.start(s.name, { kind: 'gradient', colors: s.colors, angle: s.angle })
              }
              accessibilityRole="button"
              accessibilityLabel={`Start from ${s.name}`}
              style={styles.starter}
            >
              <View style={[styles.starterSwatch, { backgroundColor: s.colors[0] }]}>
                <View
                  style={[styles.starterHalf, { backgroundColor: s.colors[s.colors.length - 1] }]}
                />
              </View>
              <Text variant="meta">{s.name}</Text>
            </Pressable>
          ))}
        </View>
      </Section>
      {g ? (
        <Section title="Your gradient">
          {g.colors.map((col, i) => (
            <ColorRow
              key={i}
              label={`Colour ${i + 1}`}
              value={col}
              swatches={SWATCHES.slice(0, 12)}
              onChange={(v) => set({ colors: g.colors.map((x, k) => (k === i ? v : x)) })}
            />
          ))}
          <View style={styles.chips}>
            {g.colors.length < 4 ? (
              <Button
                title="Add colour"
                kind="quiet"
                icon="add"
                onPress={() => set({ colors: [...g.colors, '#F59E0B'] })}
              />
            ) : null}
            {g.colors.length > 2 ? (
              <Button
                title="Remove last"
                kind="quiet"
                icon="remove"
                onPress={() => set({ colors: g.colors.slice(0, -1) })}
              />
            ) : null}
          </View>
          <Text variant="label">Direction</Text>
          <View style={styles.chips}>
            {ANGLES.map((a) => (
              <Chip key={a} label={`${a}°`} on={g.angle === a} onPress={() => set({ angle: a })} />
            ))}
          </View>
        </Section>
      ) : (
        <Button
          title="Make a gradient"
          kind="quiet"
          icon="add"
          onPress={() =>
            p.start('My gradient', { kind: 'gradient', colors: ['#6366F1', '#EC4899'], angle: 160 })
          }
        />
      )}
    </View>
  );
}

function EmojiTab(p: PickProps & DraftProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const ids = CHAT_THEMES.filter((t) => t.category === 'emoji').map((t) => t.id);
  const d = p.draft?.background.kind === 'emoji' ? p.draft : null;
  const e = d?.background.kind === 'emoji' ? d.background : null;
  const [typed, setTyped] = useState('');
  const set = (patch: Partial<NonNullable<typeof e>>) =>
    d && e && p.setDraft({ ...d, background: { ...e, ...patch } });
  return (
    <View style={{ gap: space.lg }}>
      <Section title="Emoji themes" hint="Playful patterns made of emoji.">
        <Grid {...p} ids={ids} />
      </Section>
      {e ? (
        <Section
          title="Your emoji pattern"
          hint="Up to 12 emoji, a background colour and how busy it looks."
        >
          <View style={styles.chips}>
            {EMOJI_QUICK.map((g) => {
              const on = e.emojis.includes(g);
              return (
                <Pressable
                  key={g}
                  onPress={() =>
                    set({
                      emojis: on ? e.emojis.filter((x) => x !== g) : [...e.emojis, g].slice(-12),
                    })
                  }
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  aria-checked={on}
                  style={[
                    styles.emoji,
                    {
                      borderColor: on ? c.accent : c.border,
                      backgroundColor: on ? alpha(c.accent, 0.15) : 'transparent',
                    },
                  ]}
                >
                  <Text style={{ fontSize: 20 }}>{g}</Text>
                </Pressable>
              );
            })}
          </View>
          <View
            style={[styles.search, { borderColor: c.border, backgroundColor: c.surfaceSunken }]}
          >
            <TextInput
              value={typed}
              onChangeText={setTyped}
              onSubmitEditing={() => {
                const add = [...typed].filter((x) => x.trim());
                if (add.length) set({ emojis: [...e.emojis, ...add].slice(-12) });
                setTyped('');
              }}
              placeholder="Or type any emoji and press enter"
              placeholderTextColor={c.textSubtle}
              style={{ flex: 1, color: c.text, paddingVertical: 8 }}
            />
          </View>
          <ColorRow
            label="Background"
            value={e.color}
            swatches={SWATCHES}
            onChange={(color) => set({ color })}
          />
          <View style={styles.chips}>
            {(['sparse', 'normal', 'dense'] as const).map((k) => (
              <Chip
                key={k}
                label={k === 'sparse' ? 'Few' : k === 'normal' ? 'Some' : 'Lots'}
                on={e.density === k}
                onPress={() => set({ density: k })}
              />
            ))}
          </View>
        </Section>
      ) : (
        <Button
          title="Make an emoji pattern"
          kind="quiet"
          icon="add"
          onPress={() =>
            p.start('My emoji', {
              kind: 'emoji',
              emojis: ['😀', '💙', '✨'],
              color: '#DBEAFE',
              density: 'normal',
            })
          }
        />
      )}
    </View>
  );
}

function PictureTab({
  allowed,
  onReady,
  draft,
  setDraft,
  say,
}: {
  allowed: boolean;
  onReady: (imageId: string) => void;
  draft: CustomChatTheme | null;
  setDraft: (d: CustomChatTheme | null) => void;
  say: (ok: boolean, text: string) => void;
}) {
  const { engine } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const blocked = engine.serverActionBlocker();
  const bg = draft?.background.kind === 'image' ? draft.background : null;
  const adjust = (patch: Partial<ChatBackgroundAdjust>) =>
    draft &&
    bg &&
    setDraft({ ...draft, background: { ...bg, adjust: { ...bg.adjust, ...patch } } });
  if (!allowed)
    return (
      <Text tone="muted">Your organization has turned off own pictures for chat backgrounds.</Text>
    );
  const pick = async () => {
    setBusy(true);
    try {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      if (r.canceled || !r.assets[0]) return;
      const a = r.assets[0];
      const file = await prepareThemePicture({ uri: a.uri, width: a.width, height: a.height });
      const up = await engine.uploadChatThemeImage(file.uri);
      onReady(up.imageId);
      say(true, 'Picture ready. Adjust it, then apply.');
    } catch (e) {
      say(false, e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: space.lg }}>
      <Section
        title="Your own picture"
        hint="JPG, PNG, WEBP or HEIC from your photos. It is shrunk on the phone, saved to your account and shown on all your devices. Nothing is stretched: the picture always covers the chat."
      >
        <Button
          title={
            blocked ? 'Needs a connection' : bg ? 'Choose another picture' : 'Choose a picture'
          }
          icon="image-outline"
          onPress={() => void pick()}
          busy={busy}
          disabled={!!blocked}
        />
      </Section>
      {bg ? (
        <Section
          title="Adjust"
          hint="Zoom and move the picture, then soften it so messages stay easy to read."
        >
          <Slider
            label="Zoom"
            value={bg.adjust.zoom}
            min={1}
            max={3}
            step={0.1}
            valueText={`${bg.adjust.zoom.toFixed(1)}×`}
            onChange={(v) => adjust({ zoom: v })}
          />
          <Slider
            label="Left to right"
            value={bg.adjust.focusX}
            min={0}
            max={1}
            step={0.05}
            valueText={`${Math.round(bg.adjust.focusX * 100)}%`}
            onChange={(v) => adjust({ focusX: v })}
          />
          <Slider
            label="Top to bottom"
            value={bg.adjust.focusY}
            min={0}
            max={1}
            step={0.05}
            valueText={`${Math.round(bg.adjust.focusY * 100)}%`}
            onChange={(v) => adjust({ focusY: v })}
          />
          <Slider
            label="Brightness"
            value={bg.adjust.brightness}
            min={-1}
            max={1}
            step={0.05}
            centered
            valueText={`${Math.round(bg.adjust.brightness * 100)}`}
            onChange={(v) => adjust({ brightness: v })}
          />
          <Slider
            label="Blur"
            value={bg.adjust.blur}
            min={0}
            max={24}
            step={1}
            valueText={`${bg.adjust.blur}px`}
            onChange={(v) => adjust({ blur: v })}
          />
          <Slider
            label="Wash (dark or light overlay)"
            value={bg.adjust.dim}
            min={0}
            max={0.8}
            step={0.05}
            valueText={`${Math.round(bg.adjust.dim * 100)}%`}
            onChange={(v) => adjust({ dim: v })}
          />
          <Slider
            label="Picture strength"
            value={bg.adjust.opacity}
            min={0.2}
            max={1}
            step={0.05}
            valueText={`${Math.round(bg.adjust.opacity * 100)}%`}
            onChange={(v) => adjust({ opacity: v })}
          />
        </Section>
      ) : null}
    </View>
  );
}

function BubbleEditor({
  draft,
  setDraft,
}: {
  draft: CustomChatTheme;
  setDraft: (d: CustomChatTheme) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const b = draft.bubbles ?? {};
  const set = (k: keyof typeof b, v: string) => setDraft({ ...draft, bubbles: { ...b, [k]: v } });
  return (
    <Glass>
      <View style={{ padding: space.md, gap: space.md }}>
        <Text variant="bodyStrong">Bubble colours</Text>
        <TextInput
          value={draft.name}
          onChangeText={(name) => setDraft({ ...draft, name: name.slice(0, 40) })}
          accessibilityLabel="Theme name"
          style={[
            styles.nameInput,
            { borderColor: c.border, color: c.text, backgroundColor: c.surfaceSunken },
          ]}
        />
        <ColorRow
          label="Your messages"
          value={b.own ?? c.bubbleOwn}
          swatches={SWATCHES.slice(4, 20)}
          onChange={(v) => set('own', v)}
        />
        <ColorRow
          label="Their messages"
          value={b.other ?? c.bubbleOther}
          swatches={SWATCHES}
          onChange={(v) => set('other', v)}
        />
        <ColorRow
          label="Text in their messages"
          value={b.otherText ?? c.text}
          swatches={['#FFFFFF', '#0B1220', '#1F2937', '#F3F4F6']}
          onChange={(v) => set('otherText', v)}
        />
        <ColorRow
          label="Accent (links, ticks)"
          value={b.accent ?? c.accent}
          swatches={SWATCHES.slice(4, 20)}
          onChange={(v) => set('accent', v)}
        />
        <Text variant="meta" tone="muted">
          Colours that would be hard to read are adjusted automatically.
        </Text>
      </View>
    </Glass>
  );
}

function MineTab({
  mine,
  selected,
  inUse,
  lookFor,
  onPick,
  onEdit,
  onDelete,
}: {
  mine: CustomChatTheme[];
  selected: string;
  inUse: string;
  lookFor: LookFor;
  onPick: (id: ChatThemeChoice) => void;
  onEdit: (t: CustomChatTheme) => void;
  onDelete: (t: CustomChatTheme) => void;
}) {
  if (!mine.length)
    return (
      <Text tone="muted">
        Themes you make (colours, gradients, emoji and pictures) are kept here and on all your
        devices.
      </Text>
    );
  return (
    <View style={styles.grid}>
      {mine.map((t) => {
        const id = `my:${t.id}` as ChatThemeChoice;
        return (
          <View key={t.id} style={{ width: '48%', gap: 6 }}>
            <View>
              <LookTile
                fill
                look={lookFor(id)}
                name={t.name}
                selected={selected === id}
                inUse={inUse === id}
                onPress={() => onPick(id)}
              />
            </View>
            <View style={styles.chips}>
              <Button
                title="Edit"
                kind="quiet"
                onPress={() => onEdit(t)}
                style={{ paddingVertical: 4, paddingHorizontal: 10 }}
              />
              <Button
                title="Delete"
                kind="danger"
                onPress={() => onDelete(t)}
                style={{ paddingVertical: 4, paddingHorizontal: 10 }}
              />
            </View>
          </View>
        );
      })}
    </View>
  );
}

function ChatsTab({
  state,
  lookFor,
  titleOf,
  conversations,
  onChange,
  onReset,
  onResetAll,
}: {
  state: ChatThemeState;
  lookFor: LookFor;
  titleOf: (id: string) => string;
  conversations: string[];
  onChange: (id: string) => void;
  onReset: (id: string) => void;
  onResetAll: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const per = state.perChat ?? {};
  const ids = [...new Set([...Object.keys(per), ...conversations])];
  return (
    <Section title="Individual chats" hint="Give any chat its own look. Only you see it.">
      {ids.map((id) => {
        const own = per[id];
        const look = lookFor(own ?? state.effective);
        return (
          <View key={id} style={[styles.chatRow, { borderColor: c.border }]}>
            <View style={[styles.chatSwatch, { backgroundColor: look.base }]}>
              <View
                style={{
                  width: 14,
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: look.bubbleOwn,
                  alignSelf: 'flex-end',
                }}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="label" numberOfLines={1}>
                {titleOf(id)}
              </Text>
              <Text variant="meta" tone="muted" numberOfLines={1}>
                {own
                  ? (myChatTheme(state.mine ?? [], own)?.name ??
                    CHAT_THEMES.find((t) => t.id === own)?.name ??
                    own)
                  : 'Uses your all-chats theme'}
              </Text>
            </View>
            <Button
              title="Change"
              kind="quiet"
              onPress={() => onChange(id)}
              style={{ paddingVertical: 4, paddingHorizontal: 10 }}
            />
            {own ? (
              <Pressable
                onPress={() => onReset(id)}
                accessibilityRole="button"
                accessibilityLabel={`Reset ${titleOf(id)}`}
              >
                <Ionicons name="refresh" size={18} color={c.textMuted} />
              </Pressable>
            ) : null}
          </View>
        );
      })}
      {Object.keys(per).length ? (
        <Button title="Reset all chats" kind="danger" onPress={onResetAll} />
      ) : null}
    </Section>
  );
}

/** A picture kept on this phone from before pictures synced: still shown, editable there. */
function OlderPictureRow() {
  const { theme } = useTheme();
  const c = theme.colors;
  const image = useChatImageSlot(null);
  if (!image) return null;
  return (
    <Glass>
      <Pressable
        onPress={() => router.push('/chat-background')}
        accessibilityRole="button"
        accessibilityLabel="Picture on this phone, edit"
        style={styles.ownRow}
      >
        <View style={[styles.ownThumb, { borderColor: c.border }]}>
          <PhotoBackdrop image={image} base={c.background} testID="own-picture-thumb" />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">Picture on this phone</Text>
          <Text variant="meta" tone="muted">
            An older picture kept only on this phone. Choosing a theme for all chats replaces it;
            use Picture above to save one to your account.
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
      </Pressable>
    </Glass>
  );
}

/** Owners and admins: the organization default, which themes people may choose, own pictures. */
function AdminRules({ state }: { state: ChatThemeState }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const policy = state.policy;
  const [managing, setManaging] = useState(false);
  const [draft, setDraft] = useState<ChatThemePolicy>(policy);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const blocked = engine.serverActionBlocker();
  useEffect(() => setDraft(policy), [policy]);
  const changed = JSON.stringify(draft) !== JSON.stringify(policy);
  const save = async () => {
    setBusy(true);
    try {
      await engine.setChatThemePolicy(draft);
      setNote({ ok: true, text: 'Chat theme rules saved. Everyone’s devices update now.' });
      setManaging(false);
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };
  const ticked = (id: ChatThemeId) => !draft.allowed || draft.allowed.includes(id);
  return (
    <Glass>
      <View style={{ padding: space.lg, gap: space.md }}>
        <View style={styles.rowBetween}>
          <Text variant="bodyStrong">Organization rules</Text>
          <Button
            title={managing ? 'Done' : 'Manage'}
            kind="quiet"
            onPress={() => setManaging((m) => !m)}
            style={{ paddingVertical: 6, paddingHorizontal: space.md }}
          />
        </View>
        <Text variant="meta" tone="muted">
          Default for everyone: {CHAT_THEMES.find((t) => t.id === draft.defaultThemeId)?.name}.{' '}
          {draft.allowed
            ? `People can choose ${draft.allowed.length} of ${CHAT_THEMES.length} themes.`
            : 'People can choose any theme.'}{' '}
          {customImagesAllowed(draft) ? 'Own pictures allowed.' : 'Own pictures off.'}
        </Text>
        {managing ? (
          <>
            <View style={styles.chips}>
              <Chip
                label="Any theme"
                on={!draft.allowed}
                onPress={() => setDraft({ ...draft, allowed: null })}
              />
              <Chip
                label="Only the ticked themes"
                on={!!draft.allowed}
                onPress={() =>
                  setDraft({ ...draft, allowed: policy.allowed ?? [draft.defaultThemeId] })
                }
              />
            </View>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text variant="label">Let people use their own pictures</Text>
                <Text variant="meta" tone="muted">
                  Turning this off hides pictures in everyone’s chat themes.
                </Text>
              </View>
              <Switch
                value={customImagesAllowed(draft)}
                onValueChange={(on) => setDraft({ ...draft, allowCustomImages: on })}
                accessibilityLabel="Let people use their own pictures"
                trackColor={{ true: c.accent, false: c.border }}
              />
            </View>
            <Text variant="meta" tone="muted">
              Tap themes to offer or hide them. Long-press one to make it the default.
            </Text>
            <View style={styles.chips}>
              {CHAT_THEMES.map((t) => {
                const on = ticked(t.id);
                return (
                  <Pressable
                    key={t.id}
                    onPress={() => {
                      const all = draft.allowed ?? CHAT_THEMES.map((x) => x.id);
                      const next = all.includes(t.id)
                        ? all.filter((x) => x !== t.id)
                        : [...all, t.id];
                      setDraft({ ...draft, allowed: next.length ? next : [draft.defaultThemeId] });
                    }}
                    onLongPress={() =>
                      setDraft({
                        defaultThemeId: t.id,
                        allowed: draft.allowed ? [...new Set([t.id, ...draft.allowed])] : null,
                        allowCustomImages: draft.allowCustomImages,
                      })
                    }
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    aria-checked={on}
                    style={[
                      styles.ruleChip,
                      {
                        borderColor: on ? c.accent : c.border,
                        backgroundColor: on ? alpha(c.accent, 0.12) : 'transparent',
                      },
                    ]}
                  >
                    <Text variant="meta" style={{ color: on ? c.text : c.textSubtle }}>
                      {draft.defaultThemeId === t.id ? '★ ' : ''}
                      {t.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Button
              title={blocked ? 'Needs a connection' : 'Save rules'}
              onPress={() => void save()}
              busy={busy}
              disabled={!!blocked || !changed}
            />
          </>
        ) : null}
        {note ? (
          <Text variant="meta" tone={note.ok ? 'muted' : 'danger'}>
            {note.text}
          </Text>
        ) : null}
      </View>
    </Glass>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.md,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  iconBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: space.md,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
  },
  starter: { alignItems: 'center', gap: 4, width: 92 },
  starterSwatch: { width: 64, height: 64, borderRadius: 16, overflow: 'hidden' },
  starterHalf: { position: 'absolute', right: 0, bottom: 0, width: 64, height: 32, opacity: 0.85 },
  emoji: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameInput: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 8,
  },
  chatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  chatSwatch: { width: 40, height: 40, borderRadius: 10, padding: 6, justifyContent: 'flex-end' },
  ownRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  ownThumb: {
    width: 56,
    height: 56,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  ruleChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
});
