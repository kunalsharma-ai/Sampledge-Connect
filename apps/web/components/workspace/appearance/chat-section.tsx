'use client';
import * as React from 'react';
import {
  Heart,
  ImagePlus,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  CHAT_THEMES,
  CHAT_THEME_CATEGORY_LABELS,
  CHAT_THEME_IMAGE_ACCEPT,
  CHAT_THEME_IMAGE_PICK_MAX_BYTES,
  DEFAULT_CHAT_BACKGROUND_ADJUST,
  chatThemeAllowed,
  chatThemeImagePath,
  customImagesAllowed,
  isMyChatTheme,
  myChatTheme,
  newMyChatThemeId,
  type ChatBackgroundAdjust,
  type ChatThemeCategory,
  type ChatThemeChoice,
  type ChatThemeId,
  type Conversation,
  type CustomChatTheme,
  SHARED_CHAT_THEME_CHOICE,
  shareableChatTheme,
} from '@sampledge/contracts';
import { EMOJI_SETS } from '@sampledge/design-tokens';
import { Button, cn, useTheme, useToast } from '@sampledge/ui';
import { resolveLook, useChatTheme, type ChatLook } from '@/lib/chat-theme';
import { prepareChatBackground } from '@/lib/chat-background';
import { isNetworkSession, useAuth } from '@/lib/auth';
import { toApiUrl } from '@/lib/config';
import { ChatBackgroundEditor } from '../chat-background';
import { ShareThemeDialog, useApplyChatTheme } from './share-theme';
import { Block, ChatPreview, ColorField, SWATCHES, Segmented, ThemeTile } from './controls';

export type ChatTab = 'library' | 'solid' | 'gradient' | 'emoji' | 'import' | 'chats' | 'mine';

const OLDER_CATEGORIES = new Set(['classic', 'office', 'pattern', 'color']);
const libraryRank = (x: { id: string; category: string }) =>
  x.id === 'app' ? 0 : OLDER_CATEGORIES.has(x.category) ? 2 : 1;
const nameOf = (id: string) => CHAT_THEMES.find((t) => t.id === id)?.name ?? id;

/** A chat without other members: nobody to share its look with. */
export interface OwnChat {
  id: string;
  title: string;
}

/** A theme being previewed: a library/My theme choice, or an unsaved design. */
type Candidate = { choice: ChatThemeChoice } | { draft: CustomChatTheme };

function useLooks() {
  const t = useChatTheme();
  const { theme } = useTheme();
  const tenantId = useAuth().session?.tenant.tenantId;
  return React.useCallback(
    (c: Candidate): ChatLook =>
      'draft' in c
        ? resolveLook(`my:${c.draft.id}`, [c.draft, ...t.mine], t.policy, theme, tenantId)
        : resolveLook(c.choice, t.mine, t.policy, theme, tenantId),
    [t.mine, t.policy, theme, tenantId],
  );
}

const isPicture = (c: Candidate, mine: readonly CustomChatTheme[]) =>
  ('draft' in c ? c.draft : isMyChatTheme(c.choice) ? myChatTheme(mine, c.choice) : null)
    ?.background.kind === 'image';

const draftOf = (
  background: CustomChatTheme['background'],
  name: string,
  base?: CustomChatTheme | null,
): CustomChatTheme => ({
  id: base?.id ?? newMyChatThemeId(),
  name: base?.name ?? name,
  background,
  bubbles: base?.bubbles ?? {},
  createdAt: base?.createdAt ?? new Date().toISOString(),
  updatedAt: new Date().toISOString(),
});

export function ChatThemesSection({
  tab,
  setTab,
  conversationId,
  setConversationId,
  conversations,
  titleOf,
  ownChats = [],
}: {
  /** Chats whose theme is always just for you: the ones with a panel's Support Team. */
  ownChats?: OwnChat[];
  tab: ChatTab;
  setTab: (t: ChatTab) => void;
  /** The chat the theme is for; null for all chats. */
  conversationId: string | null;
  setConversationId: (id: string | null) => void;
  conversations: Conversation[];
  titleOf: (c: Conversation) => string;
}) {
  const t = useChatTheme();
  const look = useLooks();
  const { toast } = useToast();
  const conv = conversations.find((c) => c.conversationId === conversationId) ?? null;
  const scopeChoice = conversationId ? t.forChat(conversationId, conv?.sharedTheme) : t.effective;
  const [candidate, setCandidate] = React.useState<Candidate>({ choice: scopeChoice });
  React.useEffect(() => setCandidate({ choice: scopeChoice }), [scopeChoice]);
  const applyChatTheme = useApplyChatTheme();
  const [asking, setAsking] = React.useState<Candidate | null>(null);
  const own = ownChats.find((c) => c.id === conversationId) ?? null;
  const scopeName = conv ? titleOf(conv) : (own?.title ?? 'all chats');
  const connectSide = isNetworkSession(useAuth().session);

  const candidateChoice = 'choice' in candidate ? candidate.choice : null;
  const draft = 'draft' in candidate ? candidate.draft : null;
  const dirty = !!draft || candidateChoice !== scopeChoice;

  const apply = async (c: Candidate = candidate, to?: 'me' | 'both') => {
    const scope = to ?? (own ? 'me' : undefined);
    // One chat: ask first whether it is just for me or for everyone in it.
    if (conversationId && !scope) {
      setAsking(c);
      return;
    }
    let choice: ChatThemeChoice;
    if ('draft' in c) {
      await t.saveMine(c.draft);
      choice = `my:${c.draft.id}`;
    } else choice = c.choice;
    if (conversationId) {
      const mine = 'draft' in c ? [c.draft, ...t.mine] : t.mine;
      const ok = await applyChatTheme(
        conversationId,
        choice,
        scope!,
        scope === 'both' ? shareableChatTheme(choice, mine) : undefined,
      );
      if (!ok) return;
    } else await t.choose(choice === t.policy.defaultThemeId ? null : choice);
    setCandidate({ choice: scope === 'both' ? SHARED_CHAT_THEME_CHOICE : choice });
    toast({
      title:
        scope === 'both'
          ? conv?.kind === 'dm'
            ? `Theme shared with ${scopeName}`
            : `Theme set for everyone in ${scopeName}`
          : conversationId
            ? `Theme set for ${scopeName}`
            : 'Theme set for all chats',
      description:
        scope === 'both'
          ? 'They see it on all their devices and got a notice.'
          : conversationId
            ? own
              ? 'Only you see it.'
              : 'Only you see it. The other people in this chat keep their own look.'
            : 'Only you see it. Chats with their own theme keep it.',
      tone: 'success',
    });
  };
  const askingName =
    asking && 'draft' in asking
      ? asking.draft.name
      : asking
        ? (shareableChatTheme(asking.choice, t.mine)?.name ?? 'this theme')
        : '';
  const saveDraft = async () => {
    if (!draft) return;
    await t.saveMine(draft);
    setCandidate({ choice: `my:${draft.id}` });
    toast({ title: `Saved “${draft.name}” to My themes`, tone: 'success' });
  };
  const reset = async () => {
    if (conversationId) await t.chooseForChat(conversationId, null);
    else await t.choose(null);
    toast({
      title: conversationId
        ? `${scopeName} uses your theme for all chats again`
        : 'Back to the default theme',
    });
  };

  const editMine = (m: CustomChatTheme) => {
    setCandidate({ draft: { ...m } });
    setTab(
      m.background.kind === 'image'
        ? 'import'
        : m.background.kind === 'preset'
          ? 'library'
          : m.background.kind,
    );
  };

  const setDraft = (d: CustomChatTheme) => setCandidate({ draft: d });

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <ShareThemeDialog
        open={!!asking}
        onOpenChange={(o) => !o && setAsking(null)}
        conversation={conv}
        title={scopeName}
        themeName={askingName}
        ownPicture={connectSide && !!asking && isPicture(asking, t.mine)}
        onChoose={(scope) => {
          const c = asking;
          setAsking(null);
          if (c) void apply(c, scope);
        }}
      />
      <div className="min-w-0">
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface-sunken p-2">
          <span className="px-1 text-meta text-text-subtle">Apply to</span>
          <button
            type="button"
            onClick={() => setConversationId(null)}
            aria-pressed={!conversationId}
            data-testid="scope-all"
            className={cn(
              'rounded-lg px-3 py-1.5 text-meta font-medium',
              !conversationId ? 'bg-accent text-accent-fg' : 'text-text-muted hover:text-text',
            )}
          >
            All chats
          </button>
          <select
            aria-label="A single chat"
            data-testid="scope-chat"
            value={conversationId ?? ''}
            onChange={(e) => setConversationId(e.target.value || null)}
            className={cn(
              'h-8 max-w-[240px] rounded-lg border px-2 text-meta',
              conversationId
                ? 'border-accent bg-accent text-accent-fg'
                : 'border-border bg-surface text-text-muted',
            )}
          >
            <option value="">One chat…</option>
            {ownChats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
            {conversations.map((c) => (
              <option key={c.conversationId} value={c.conversationId}>
                {titleOf(c)}
              </option>
            ))}
          </select>
          <span className="ml-auto px-1 text-meta text-text-subtle">
            {conversationId && !own
              ? 'You choose: just for you, or for everyone in the chat'
              : 'Personal: only you see it'}
          </span>
        </div>

        {tab === 'library' ? (
          <Library
            look={look}
            selected={candidateChoice}
            inUse={scopeChoice}
            onPick={(choice) => setCandidate({ choice })}
            onCustomise={(id) =>
              setDraft(draftOf({ kind: 'preset', presetId: id }, `${nameOf(id)} (mine)`))
            }
            draft={draft?.background.kind === 'preset' ? draft : null}
            onDraft={setDraft}
          />
        ) : tab === 'solid' ? (
          <SolidTab
            look={look}
            selected={candidateChoice}
            inUse={scopeChoice}
            onPick={(choice) => setCandidate({ choice })}
            draft={draft?.background.kind === 'solid' ? draft : null}
            onDraft={setDraft}
          />
        ) : tab === 'gradient' ? (
          <GradientTab
            look={look}
            selected={candidateChoice}
            inUse={scopeChoice}
            onPick={(choice) => setCandidate({ choice })}
            draft={draft?.background.kind === 'gradient' ? draft : null}
            onDraft={setDraft}
          />
        ) : tab === 'emoji' ? (
          <EmojiTab
            look={look}
            selected={candidateChoice}
            inUse={scopeChoice}
            onPick={(choice) => setCandidate({ choice })}
            draft={draft?.background.kind === 'emoji' ? draft : null}
            onDraft={setDraft}
          />
        ) : tab === 'import' ? (
          <ImportTab
            draft={draft?.background.kind === 'image' ? draft : null}
            onSaved={(m) => void apply({ draft: m })}
          />
        ) : tab === 'chats' ? (
          <ChatsTab
            look={look}
            ownChats={ownChats}
            conversations={conversations}
            titleOf={titleOf}
            onChange={(id) => {
              setConversationId(id);
              setTab('library');
            }}
          />
        ) : (
          <MineTab
            look={look}
            onEdit={editMine}
            onPick={(choice) => setCandidate({ choice })}
            selected={candidateChoice}
            inUse={scopeChoice}
          />
        )}
      </div>

      <aside className="lg:sticky lg:top-0 lg:self-start" aria-label="Theme preview">
        <ChatPreview look={look(candidate)} title={dirty ? 'Preview' : 'In use'} />
        <div className="mt-3 space-y-2">
          {draft ? (
            <input
              aria-label="Theme name"
              value={draft.name}
              maxLength={40}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              className="h-9 w-full rounded-lg border border-border bg-surface-sunken px-3 text-label text-text"
            />
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              className="flex-1"
              onClick={() => void apply()}
              disabled={!dirty || (!!draft && !draft.name.trim())}
              data-testid="apply-theme"
            >
              {conversationId ? 'Apply to this chat' : 'Apply to all chats'}
            </Button>
            {draft ? (
              <Button
                variant="secondary"
                onClick={() => void saveDraft()}
                disabled={!draft.name.trim()}
                data-testid="save-theme"
              >
                <Save className="size-4" aria-hidden /> Save
              </Button>
            ) : candidateChoice ? (
              <Button
                variant="secondary"
                size="icon"
                aria-label={
                  t.favourites.includes(candidateChoice)
                    ? 'Remove from favourites'
                    : 'Add to favourites'
                }
                aria-pressed={t.favourites.includes(candidateChoice)}
                onClick={() => void t.toggleFavourite(candidateChoice)}
              >
                <Star
                  className={cn(
                    'size-4',
                    t.favourites.includes(candidateChoice) && 'fill-[#FBBF24] text-[#FBBF24]',
                  )}
                />
              </Button>
            ) : null}
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="w-full"
            onClick={() => void reset()}
            data-testid="reset-theme"
          >
            <RotateCcw className="size-4" aria-hidden />
            {conversationId ? 'Reset this chat' : 'Reset to default'}
          </Button>
          {!t.online ? (
            <p className="text-meta text-text-subtle">
              You’re offline. Changes show now and sync when you’re back online.
            </p>
          ) : null}
        </div>
      </aside>
    </div>
  );
}

type Looks = ReturnType<typeof useLooks>;

const CATS: (ChatThemeCategory | 'all' | 'favourites')[] = [
  'all',
  'favourites',
  'gradient',
  'nature',
  'minimal',
  'abstract',
  'emoji',
  'premium',
  'solid',
  'classic',
  'office',
  'pattern',
  'color',
];

function Grid({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4" data-testid="theme-grid">
      {children}
    </div>
  );
}

function LibraryTiles({
  look,
  ids,
  selected,
  inUse,
  onPick,
}: {
  look: Looks;
  ids: readonly ChatThemeChoice[];
  selected: ChatThemeChoice | null;
  inUse: ChatThemeChoice;
  onPick: (c: ChatThemeChoice) => void;
}) {
  const t = useChatTheme();
  return (
    <Grid>
      {ids.map((id) => {
        const mine = isMyChatTheme(id) ? myChatTheme(t.mine, id) : null;
        if (isMyChatTheme(id) && !mine) return null;
        return (
          <ThemeTile
            key={id}
            testId={`theme-${id}`}
            look={look({ choice: id })}
            name={mine?.name ?? nameOf(id)}
            selected={selected === id}
            inUse={inUse === id}
            favourite={t.favourites.includes(id)}
            locked={!isMyChatTheme(id) && !chatThemeAllowed(id as ChatThemeId, t.policy)}
            onSelect={() => onPick(id)}
            onFavourite={() => void t.toggleFavourite(id)}
          />
        );
      })}
    </Grid>
  );
}

function Library({
  look,
  selected,
  inUse,
  onPick,
  onCustomise,
  draft,
  onDraft,
}: {
  look: Looks;
  selected: ChatThemeChoice | null;
  inUse: ChatThemeChoice;
  onPick: (c: ChatThemeChoice) => void;
  onCustomise: (id: ChatThemeId) => void;
  draft: CustomChatTheme | null;
  onDraft: (d: CustomChatTheme) => void;
}) {
  const t = useChatTheme();
  const [q, setQ] = React.useState('');
  const [cat, setCat] = React.useState<(typeof CATS)[number]>('all');
  const query = q.trim().toLowerCase();
  const ids: ChatThemeChoice[] =
    cat === 'favourites'
      ? t.favourites
      : CHAT_THEMES.filter(
          (x) =>
            (cat === 'all' || x.category === cat) &&
            (!query ||
              x.name.toLowerCase().includes(query) ||
              x.description.toLowerCase().includes(query) ||
              CHAT_THEME_CATEGORY_LABELS[x.category].toLowerCase().includes(query)),
        )
          // New artwork first, then the original office, pattern and colour themes.
          .sort((a, b) => libraryRank(a) - libraryRank(b))
          .map((x) => x.id);
  const presetSelected = selected && !isMyChatTheme(selected) ? (selected as ChatThemeId) : null;
  return (
    <>
      <Block
        title="Theme library"
        hint={`${CHAT_THEMES.length} designs: tap one to preview it, then apply it.`}
      >
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <label className="relative min-w-[200px] flex-1">
            <Search className="absolute left-2.5 top-2.5 size-4 text-text-subtle" aria-hidden />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search themes: ocean, gold, hearts…"
              aria-label="Search themes"
              data-testid="theme-search"
              className="h-9 w-full rounded-lg border border-border bg-surface-sunken pl-8 pr-3 text-label text-text"
            />
          </label>
        </div>
        <div
          className="-mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1 scroll-fade-x"
          role="tablist"
          aria-label="Categories"
        >
          {CATS.map((c) => (
            <button
              key={c}
              type="button"
              role="tab"
              aria-selected={cat === c}
              onClick={() => setCat(c)}
              className={cn(
                'shrink-0 rounded-full border px-3 py-1 text-meta font-medium transition-colors',
                cat === c
                  ? 'border-accent bg-accent text-accent-fg'
                  : 'border-border text-text-muted hover:border-border-strong hover:text-text',
              )}
            >
              {c === 'all'
                ? 'All'
                : c === 'favourites'
                  ? `★ Favourites${t.favourites.length ? ` (${t.favourites.length})` : ''}`
                  : CHAT_THEME_CATEGORY_LABELS[c]}
            </button>
          ))}
        </div>
        {ids.length ? (
          <LibraryTiles look={look} ids={ids} selected={selected} inUse={inUse} onPick={onPick} />
        ) : (
          <p className="rounded-xl border border-dashed border-border p-6 text-center text-meta text-text-subtle">
            {cat === 'favourites'
              ? 'Tap the star on any theme to keep it here.'
              : 'No themes match. Try another word.'}
          </p>
        )}
      </Block>
      {presetSelected || draft ? (
        <Block
          title="Customise colours"
          hint="Keep this design and choose your own bubble and accent colours. Saved to My themes."
        >
          {draft ? (
            <BubbleColors draft={draft} onDraft={onDraft} />
          ) : (
            <Button
              variant="secondary"
              onClick={() => onCustomise(presetSelected!)}
              data-testid="customise-theme"
            >
              <Pencil className="size-4" aria-hidden /> Customise “{nameOf(presetSelected!)}”
            </Button>
          )}
        </Block>
      ) : null}
    </>
  );
}

function BubbleColors({
  draft,
  onDraft,
}: {
  draft: CustomChatTheme;
  onDraft: (d: CustomChatTheme) => void;
}) {
  const b = draft.bubbles ?? {};
  const set = (k: keyof typeof b, v: string | undefined) => {
    const next = { ...b, [k]: v };
    if (!v) delete next[k];
    onDraft({ ...draft, bubbles: next });
  };
  const fields: { k: keyof typeof b; label: string; fallback: string }[] = [
    { k: 'own', label: 'Your messages', fallback: '#2563EB' },
    { k: 'ownText', label: 'Your message text', fallback: '#FFFFFF' },
    { k: 'other', label: 'Their messages', fallback: '#FFFFFF' },
    { k: 'otherText', label: 'Their message text', fallback: '#0F172A' },
    { k: 'accent', label: 'Accent (links, highlights)', fallback: '#2563EB' },
  ];
  return (
    <div className="grid gap-2 md:grid-cols-2" data-testid="bubble-colors">
      {fields.map((f) => (
        <ColorField
          key={f.k}
          label={f.label}
          value={b[f.k] ?? f.fallback}
          onChange={(v) => set(f.k, v)}
          allowClear={!!b[f.k]}
          onClear={() => set(f.k, undefined)}
          swatches={
            f.k.endsWith('Text')
              ? ['#FFFFFF', '#0F172A', '#111827', '#F8FAFC']
              : SWATCHES.slice(0, 10)
          }
        />
      ))}
      <p className="text-meta text-text-subtle md:col-span-2">
        Text colours that would be hard to read are adjusted automatically.
      </p>
    </div>
  );
}

function SolidTab({
  look,
  selected,
  inUse,
  onPick,
  draft,
  onDraft,
}: {
  look: Looks;
  selected: ChatThemeChoice | null;
  inUse: ChatThemeChoice;
  onPick: (c: ChatThemeChoice) => void;
  draft: CustomChatTheme | null;
  onDraft: (d: CustomChatTheme) => void;
}) {
  const ids = CHAT_THEMES.filter((x) => x.category === 'solid').map((x) => x.id);
  const color = draft?.background.kind === 'solid' ? draft.background.color : '#DCF8C6';
  const start = () => onDraft(draftOf({ kind: 'solid', color: '#DCF8C6' }, 'My colour'));
  return (
    <>
      <Block title="Solid colours" hint="One calm colour behind your messages.">
        <LibraryTiles look={look} ids={ids} selected={selected} inUse={inUse} onPick={onPick} />
      </Block>
      <Block
        title="Custom colour"
        hint="Any colour by HEX or RGB, with your own bubble colours."
        action={
          !draft ? (
            <Button size="sm" onClick={start} data-testid="custom-solid">
              <Plus className="size-4" aria-hidden /> Make one
            </Button>
          ) : null
        }
      >
        {draft ? (
          <div className="space-y-3">
            <ColorField
              label="Background"
              value={color}
              testId="solid-color"
              onChange={(c) => onDraft({ ...draft, background: { kind: 'solid', color: c } })}
              swatches={SWATCHES}
            />
            <BubbleColors draft={draft} onDraft={onDraft} />
          </div>
        ) : null}
      </Block>
    </>
  );
}

const GRADIENT_STARTERS = [
  ['#4F7CFF', '#B06CFF'],
  ['#FF8FB1', '#FFC46B'],
  ['#34D399', '#22D3EE'],
  ['#0B0B0F', '#B8892D'],
  ['#FDBA74', '#FB7185', '#A855F7'],
  ['#E9D5FF', '#CFFAFE', '#FBCFE8'],
];

function GradientTab({
  look,
  selected,
  inUse,
  onPick,
  draft,
  onDraft,
}: {
  look: Looks;
  selected: ChatThemeChoice | null;
  inUse: ChatThemeChoice;
  onPick: (c: ChatThemeChoice) => void;
  draft: CustomChatTheme | null;
  onDraft: (d: CustomChatTheme) => void;
}) {
  const ids = CHAT_THEMES.filter((x) => x.category === 'gradient' || x.id === 'prem-dynamic').map(
    (x) => x.id,
  );
  const g = draft?.background.kind === 'gradient' ? draft.background : null;
  const set = (colors: string[], angle = g?.angle ?? 160) =>
    draft && onDraft({ ...draft, background: { kind: 'gradient', colors, angle } });
  return (
    <>
      <Block title="Gradient backgrounds" hint="Smooth blends of two or more colours.">
        <LibraryTiles look={look} ids={ids} selected={selected} inUse={inUse} onPick={onPick} />
      </Block>
      <Block
        title="Make your own gradient"
        hint="Pick 2 to 4 colours and the direction."
        action={
          !draft ? (
            <Button
              size="sm"
              data-testid="custom-gradient"
              onClick={() =>
                onDraft(
                  draftOf(
                    { kind: 'gradient', colors: ['#4F7CFF', '#B06CFF'], angle: 160 },
                    'My gradient',
                  ),
                )
              }
            >
              <Plus className="size-4" aria-hidden /> Make one
            </Button>
          ) : null
        }
      >
        {g && draft ? (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {GRADIENT_STARTERS.map((s) => (
                <button
                  key={s.join()}
                  type="button"
                  aria-label={`Start from ${s.join(', ')}`}
                  onClick={() => set(s)}
                  className="h-8 w-14 rounded-lg border border-border"
                  style={{ background: `linear-gradient(135deg, ${s.join(', ')})` }}
                />
              ))}
            </div>
            <div className="grid gap-2 md:grid-cols-2">
              {g.colors.map((c, i) => (
                <div key={i} className="relative">
                  <ColorField
                    label={`Colour ${i + 1}`}
                    value={c}
                    onChange={(v) => set(g.colors.map((x, k) => (k === i ? v : x)))}
                  />
                  {g.colors.length > 2 ? (
                    <button
                      type="button"
                      aria-label={`Remove colour ${i + 1}`}
                      onClick={() => set(g.colors.filter((_, k) => k !== i))}
                      className="absolute right-2 top-2 rounded p-1 text-text-subtle hover:text-danger"
                    >
                      <X className="size-4" />
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
            {g.colors.length < 4 ? (
              <Button size="sm" variant="secondary" onClick={() => set([...g.colors, '#FFFFFF'])}>
                <Plus className="size-4" aria-hidden /> Add a colour
              </Button>
            ) : null}
            <label className="flex items-center gap-3 text-label text-text">
              Direction
              <input
                type="range"
                min={0}
                max={360}
                step={5}
                value={g.angle}
                onChange={(e) => set(g.colors, Number(e.target.value))}
                className="flex-1 accent-[var(--sc-color-accent)]"
                aria-valuetext={`${g.angle} degrees`}
              />
              <span className="w-12 text-right text-meta text-text-subtle">{g.angle}°</span>
            </label>
            <BubbleColors draft={draft} onDraft={onDraft} />
          </div>
        ) : null}
      </Block>
    </>
  );
}

const EMOJI_PICKS = [...new Set(Object.values(EMOJI_SETS).flat())];

function EmojiTab({
  look,
  selected,
  inUse,
  onPick,
  draft,
  onDraft,
}: {
  look: Looks;
  selected: ChatThemeChoice | null;
  inUse: ChatThemeChoice;
  onPick: (c: ChatThemeChoice) => void;
  draft: CustomChatTheme | null;
  onDraft: (d: CustomChatTheme) => void;
}) {
  const ids = CHAT_THEMES.filter((x) => x.category === 'emoji').map((x) => x.id);
  const e = draft?.background.kind === 'emoji' ? draft.background : null;
  const [typed, setTyped] = React.useState('');
  const set = (patch: Partial<NonNullable<typeof e>>) =>
    draft && e && onDraft({ ...draft, background: { ...e, ...patch } });
  const toggle = (g: string) => {
    if (!e) return;
    const has = e.emojis.includes(g);
    const next = has ? e.emojis.filter((x) => x !== g) : [...e.emojis, g].slice(-12);
    if (next.length) set({ emojis: next });
  };
  return (
    <>
      <Block title="Emoji themes" hint="Playful patterns made of emoji.">
        <LibraryTiles look={look} ids={ids} selected={selected} inUse={inUse} onPick={onPick} />
      </Block>
      <Block
        title="Your own emoji pattern"
        hint="Pick up to 12 emoji, the background and how busy it looks."
        action={
          !draft ? (
            <Button
              size="sm"
              data-testid="custom-emoji"
              onClick={() =>
                onDraft(
                  draftOf(
                    {
                      kind: 'emoji',
                      emojis: ['😀', '🎉', '💙'],
                      color: '#EEF2FF',
                      color2: '#FCE7F3',
                      density: 'normal',
                    },
                    'My emoji',
                  ),
                )
              }
            >
              <Plus className="size-4" aria-hidden /> Make one
            </Button>
          ) : null
        }
      >
        {e && draft ? (
          <div className="space-y-3">
            <div
              className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border p-2"
              aria-label="Chosen emoji"
            >
              {e.emojis.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => toggle(g)}
                  aria-label={`Remove ${g}`}
                  className="rounded-lg bg-accent-soft px-2 py-1 text-xl"
                >
                  {g}
                </button>
              ))}
              <input
                value={typed}
                onChange={(ev) => setTyped(ev.target.value)}
                onKeyDown={(ev) => {
                  if (ev.key === 'Enter' && typed.trim()) {
                    ev.preventDefault();
                    for (const g of [...new Intl.Segmenter().segment(typed.trim())]
                      .map((s) => s.segment)
                      .filter((s) => s.trim()))
                      if (!e.emojis.includes(g)) toggle(g);
                    setTyped('');
                  }
                }}
                placeholder="Type or paste emoji, then Enter"
                aria-label="Add emoji"
                className="h-9 min-w-[200px] flex-1 rounded-lg border border-border bg-surface-sunken px-2 text-label text-text"
              />
            </div>
            <div
              className="flex max-h-32 flex-wrap gap-1 overflow-y-auto"
              aria-label="Emoji to add"
            >
              {EMOJI_PICKS.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => toggle(g)}
                  aria-pressed={e.emojis.includes(g)}
                  aria-label={g}
                  className={cn(
                    'size-9 rounded-lg text-xl hover:bg-surface-raised',
                    e.emojis.includes(g) && 'bg-accent-soft ring-1 ring-accent',
                  )}
                >
                  {g}
                </button>
              ))}
            </div>
            <div className="grid gap-2 md:grid-cols-2">
              <ColorField
                label="Background"
                value={e.color}
                onChange={(c) => set({ color: c })}
                swatches={SWATCHES}
              />
              <ColorField
                label="Blend into (optional)"
                value={e.color2 ?? e.color}
                onChange={(c) => set({ color2: c })}
                allowClear={!!e.color2}
                onClear={() => set({ color2: undefined })}
              />
            </div>
            <Segmented
              label="How busy"
              value={e.density ?? 'normal'}
              options={[
                { id: 'sparse', label: 'Airy' },
                { id: 'normal', label: 'Balanced' },
                { id: 'dense', label: 'Packed' },
              ]}
              onChange={(d) => set({ density: d })}
            />
            <BubbleColors draft={draft} onDraft={onDraft} />
          </div>
        ) : null}
      </Block>
    </>
  );
}

function ImportTab({
  draft,
  onSaved,
}: {
  draft: CustomChatTheme | null;
  onSaved: (m: CustomChatTheme) => void;
}) {
  const t = useChatTheme();
  const { toast } = useToast();
  const tenantId = useAuth().session?.tenant.tenantId;
  const input = React.useRef<HTMLInputElement>(null);
  const [over, setOver] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [editing, setEditing] = React.useState<{
    image: Blob;
    adjust: ChatBackgroundAdjust;
    base: CustomChatTheme | null;
    name: string;
  } | null>(null);

  // Editing an imported theme: load its picture.
  React.useEffect(() => {
    if (!draft || draft.background.kind !== 'image' || !tenantId) return;
    const bg = draft.background;
    let cancelled = false;
    void fetch(toApiUrl(chatThemeImagePath(tenantId, bg.imageId)))
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((image) => {
        if (!cancelled) setEditing({ image, adjust: bg.adjust, base: draft, name: draft.name });
      })
      .catch(() => toast({ title: 'Couldn’t load the picture', tone: 'danger' }));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft?.id]);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    const okType =
      /^image\/(jpeg|png|webp|heic|heif)$/.test(file.type) ||
      (file.type === '' && /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name));
    if (!okType) {
      toast({
        title: 'That file type isn’t supported',
        description: 'Choose a JPG, PNG, WEBP or HEIC picture.',
        tone: 'danger',
      });
      return;
    }
    if (file.size > CHAT_THEME_IMAGE_PICK_MAX_BYTES) {
      toast({
        title: 'That picture is too large',
        description: 'Choose one under 25 MB.',
        tone: 'danger',
      });
      return;
    }
    setBusy(true);
    try {
      const image = await prepareChatBackground(file);
      setEditing({
        image,
        adjust: DEFAULT_CHAT_BACKGROUND_ADJUST,
        base: null,
        name: file.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 40) || 'My picture',
      });
    } catch (e) {
      const heic = /\.(heic|heif)$/i.test(file.name) || /hei[cf]/.test(file.type);
      toast({
        title: 'Couldn’t open the picture',
        description: heic
          ? 'This browser can’t read HEIC pictures. Use Safari, or save the picture as JPG first.'
          : (e as Error).message,
        tone: 'danger',
      });
    } finally {
      setBusy(false);
    }
  };

  if (!customImagesAllowed(t.policy))
    return (
      <p
        className="rounded-xl border border-border p-4 text-meta text-text-subtle"
        data-testid="chat-bg-off"
      >
        Your organization has turned off personal background pictures.
      </p>
    );

  const save = async (image: Blob, adjust: ChatBackgroundAdjust) => {
    if (!editing) return;
    let imageId =
      editing.base?.background.kind === 'image' ? editing.base.background.imageId : null;
    if (!imageId || image !== editing.image) imageId = (await t.uploadImage(image)).imageId;
    const theme = draftOf({ kind: 'image', imageId, adjust }, editing.name, editing.base);
    setEditing(null);
    onSaved(theme);
  };

  return (
    <Block
      title="Import from your device"
      hint="Use your own photo as the chat background. It’s saved to your account, so it follows you to every device."
    >
      <div
        data-testid="import-drop"
        onDragOver={(e) => {
          if ([...e.dataTransfer.items].some((i) => i.kind === 'file')) {
            e.preventDefault();
            setOver(true);
          }
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void pick(e.dataTransfer.files[0]);
        }}
        className={cn(
          'flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-10 text-center transition-colors',
          over ? 'border-accent bg-accent-soft' : 'border-border',
        )}
      >
        <span className="flex size-14 items-center justify-center rounded-2xl bg-accent-soft text-accent">
          <ImagePlus className="size-7" aria-hidden />
        </span>
        <span className="text-h4 text-text">Drop a picture here</span>
        <span className="max-w-md text-meta text-text-subtle">
          JPG, PNG or WEBP (HEIC where your browser can open it), up to 25 MB. Next you can crop,
          zoom, reposition, rotate, adjust brightness, blur and a dark or light wash.
        </span>
        <Button onClick={() => input.current?.click()} loading={busy} data-testid="import-pick">
          Choose a picture
        </Button>
        <input
          ref={input}
          type="file"
          accept={CHAT_THEME_IMAGE_ACCEPT}
          className="hidden"
          tabIndex={-1}
          aria-hidden
          data-testid="import-input"
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
      <p className="mt-3 text-meta text-text-subtle">
        Pictures are shrunk to 2560 px and saved as JPEG on your device before upload (location and
        camera details are removed). Nothing is stretched: the picture always covers the chat and
        you choose which part shows.
      </p>
      {editing ? (
        <ChatBackgroundEditor
          open
          onOpenChange={(o) => !o && setEditing(null)}
          title={editing.base ? `Edit “${editing.name}”` : 'Your picture'}
          image={editing.image}
          adjust={editing.adjust}
          onSave={async (image, adjust) => {
            try {
              await save(image, adjust);
            } catch (e) {
              toast({
                title: 'Couldn’t save the picture',
                description: (e as Error).message,
                tone: 'danger',
              });
              throw e;
            }
          }}
        />
      ) : null}
    </Block>
  );
}

function ChatsTab({
  look,
  conversations,
  titleOf,
  ownChats,
  onChange,
}: {
  look: Looks;
  ownChats: OwnChat[];
  conversations: Conversation[];
  titleOf: (c: Conversation) => string;
  onChange: (conversationId: string) => void;
}) {
  const t = useChatTheme();
  const rows = Object.entries(t.perChat);
  const nameOfChoice = (c: ChatThemeChoice) => myChatTheme(t.mine, c)?.name ?? nameOf(c);
  return (
    <Block
      title="Individual chat themes"
      hint="Give a chat its own look: one for family, another for work, a picture for a friend. Only you see them."
      action={
        rows.length ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void t.resetChats()}
            data-testid="reset-all-chats"
          >
            <RotateCcw className="size-4" aria-hidden /> Reset all chats
          </Button>
        ) : null
      }
    >
      {rows.length ? (
        <ul
          className="divide-y divide-border rounded-xl border border-border"
          data-testid="per-chat-list"
        >
          {rows.map(([cid, choice]) => {
            const conv = conversations.find((c) => c.conversationId === cid);
            const name = conv ? titleOf(conv) : ownChats.find((c) => c.id === cid)?.title;
            const l = look({ choice });
            return (
              <li key={cid} className="flex items-center gap-3 p-3">
                <span
                  className="relative h-10 w-14 shrink-0 overflow-hidden rounded-lg border border-border"
                  style={l.css}
                  aria-hidden
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label text-text">
                    {name ?? 'A chat you’ve left'}
                  </span>
                  <span className="block truncate text-meta text-text-subtle">
                    {nameOfChoice(choice)}
                  </span>
                </span>
                {name ? (
                  <Button size="sm" variant="ghost" onClick={() => onChange(cid)}>
                    Change
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void t.chooseForChat(cid, null)}
                  aria-label={`Reset ${name ?? 'this chat'}`}
                >
                  <RotateCcw className="size-4" aria-hidden /> Reset
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="rounded-xl border border-dashed border-border p-6 text-center">
          <Heart className="mx-auto size-6 text-text-subtle" aria-hidden />
          <p className="mt-2 text-label text-text">No chat has its own theme yet</p>
          <p className="mt-1 text-meta text-text-subtle">
            Choose a chat under “Apply to” above, or open a chat’s menu → Chat theme.
          </p>
        </div>
      )}
    </Block>
  );
}

function MineTab({
  look,
  onEdit,
  onPick,
  selected,
  inUse,
}: {
  look: Looks;
  onEdit: (m: CustomChatTheme) => void;
  onPick: (c: ChatThemeChoice) => void;
  selected: ChatThemeChoice | null;
  inUse: ChatThemeChoice;
}) {
  const t = useChatTheme();
  const { toast } = useToast();
  return (
    <Block
      title="My themes"
      hint="Your imported pictures and the colours, gradients and emoji patterns you made. Synced to all your devices."
    >
      {t.mine.length ? (
        <Grid>
          {t.mine.map((m) => {
            const choice = `my:${m.id}` as ChatThemeChoice;
            return (
              <div key={m.id}>
                <ThemeTile
                  testId={`mine-${m.id}`}
                  look={look({ choice })}
                  name={m.name}
                  selected={selected === choice}
                  inUse={inUse === choice}
                  favourite={t.favourites.includes(choice)}
                  onSelect={() => onPick(choice)}
                  onFavourite={() => void t.toggleFavourite(choice)}
                />
                <div className="mt-1 flex gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 flex-1 px-2"
                    onClick={() => onEdit(m)}
                  >
                    <Pencil className="size-3.5" aria-hidden /> Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 hover:text-danger"
                    aria-label={`Delete ${m.name}`}
                    onClick={() => {
                      void t.deleteMine(m.id);
                      toast({
                        title: `Deleted “${m.name}”`,
                        description: 'Chats that used it went back to your theme for all chats.',
                      });
                    }}
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                  </Button>
                </div>
              </div>
            );
          })}
        </Grid>
      ) : (
        <p className="rounded-xl border border-dashed border-border p-6 text-center text-meta text-text-subtle">
          Nothing here yet. Import a picture or make a colour, gradient or emoji theme.
        </p>
      )}
    </Block>
  );
}
