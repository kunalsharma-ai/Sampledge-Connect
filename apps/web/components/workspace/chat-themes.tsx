'use client';
import * as React from 'react';
import { Check, MessageSquareText } from 'lucide-react';
import {
  CHAT_THEMES,
  CHAT_THEME_CATEGORIES,
  CHAT_THEME_CATEGORY_LABELS,
  customImagesAllowed,
  type ChatThemeCategory,
  type ChatThemeId,
  type ChatThemePolicy,
} from '@sampledge/contracts';
import { Badge, Button, Card, cn, useTheme, useToast } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { chatThemeCss, useChatTheme } from '@/lib/chat-theme';
import { openAppearanceStudio } from '@/lib/appearance-studio';
import { zoneSetAt, type FullZoneSet } from '@sampledge/contracts';
import { ZONE_LIBRARY, zonesOfTheme } from '@sampledge/design-tokens';
import { useEffectiveTrinity, useZoneLooks } from '@/lib/zone-themes';
import { ZoneThumb } from './appearance/trinity/preview';
import { ChatSurface } from './appearance/controls';
import { AppIcon } from './appearance/icon-section';
import { useChatLook } from '@/lib/chat-theme';
import { useAppearance } from '@/lib/appearance';
import { FeatureHelp } from '../feature-help';

const CATEGORY_LABEL = CHAT_THEME_CATEGORY_LABELS;

/**
 * Settings card: the way into Appearance & Personalisation (chat themes, app appearance, app
 * icon), with a preview of your current look. Owners and admins also set the organization
 * default and can limit which themes people may pick.
 */
export function ChatThemesCard() {
  const { themeId, policy, effective, choose, savePolicy, online } = useChatTheme();
  const { session } = useAuth();
  const { toast } = useToast();
  const isAdmin = session?.user.role === 'owner'; // organization rules: owner only
  const [tab, setTab] = React.useState<ChatThemeCategory | 'all'>('all');
  const [managing, setManaging] = React.useState(false);
  const [draft, setDraft] = React.useState<ChatThemePolicy>(policy);
  React.useEffect(() => setDraft(policy), [policy]);

  const offered = CHAT_THEMES.filter((t) => !policy.allowed || policy.allowed.includes(t.id));
  const shown = (managing ? CHAT_THEMES : offered).filter(
    (t) => tab === 'all' || t.category === tab,
  );
  const pick = (id: ChatThemeId) => {
    if (managing) {
      const all = draft.allowed ?? CHAT_THEMES.map((t) => t.id);
      const next = all.includes(id) ? all.filter((x) => x !== id) : [...all, id];
      setDraft({ ...draft, allowed: next.length ? next : [draft.defaultThemeId] });
      return;
    }
    choose(id === policy.defaultThemeId && themeId === null ? null : id);
  };

  return (
    <Card className="mt-6 p-5" data-testid="chat-themes">
      <div className="flex flex-wrap items-start gap-3">
        <MessageSquareText className="mt-0.5 size-5 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <h3 className="text-label text-text">Appearance &amp; Personalisation</h3>
            <FeatureHelp id="chat-themes" size="sm" inDialog />
          </div>
          <p className="mt-0.5 text-meta text-text-subtle">
            Chat themes and wallpapers, light and dark mode, colour schemes, text size, bubbles and
            your app icon. Personal and synced to all your devices.
          </p>
        </div>
        {isAdmin ? (
          <Button
            size="sm"
            variant={managing ? 'secondary' : 'ghost'}
            onClick={() => setManaging((m) => !m)}
            aria-pressed={managing}
          >
            {managing ? 'Back to my theme' : 'Organization rules'}
          </Button>
        ) : null}
      </div>

      {managing ? (
        <div className="mt-4 grid gap-3 rounded-lg border border-border bg-surface-sunken p-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-meta text-text-muted">
              Default for everyone
              <select
                value={draft.defaultThemeId}
                onChange={(e) =>
                  setDraft({ ...draft, defaultThemeId: e.target.value as ChatThemeId })
                }
                className="mt-1 h-9 w-full rounded-md border border-border bg-surface px-2 text-body text-text"
              >
                {CHAT_THEMES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-meta text-text-muted">
              People can choose
              <select
                value={draft.allowed ? 'some' : 'all'}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    allowed:
                      e.target.value === 'all' ? null : (policy.allowed ?? [draft.defaultThemeId]),
                  })
                }
                className="mt-1 h-9 w-full rounded-md border border-border bg-surface px-2 text-body text-text"
              >
                <option value="all">Any theme</option>
                <option value="some">Only the themes ticked below</option>
              </select>
            </label>
          </div>
          <label className="flex items-center gap-2 text-meta text-text-muted sm:col-span-2 sm:row-start-2">
            <input
              type="checkbox"
              checked={customImagesAllowed(draft)}
              onChange={(e) => setDraft({ ...draft, allowCustomImages: e.target.checked })}
              className="size-4 accent-[var(--sc-color-accent)]"
            />
            People can use their own pictures as chat backgrounds (kept on their devices)
          </label>
          <Button
            size="sm"
            disabled={!online || JSON.stringify(draft) === JSON.stringify(policy)}
            onClick={() =>
              void savePolicy(draft).then(
                () => toast({ title: 'Chat theme rules saved', tone: 'success' }),
                (e: Error) =>
                  toast({
                    title: 'Couldn’t save the rules',
                    description: e.message,
                    tone: 'danger',
                  }),
              )
            }
          >
            {online ? 'Save rules' : 'Needs a connection'}
          </Button>
        </div>
      ) : policy.allowed ? (
        <p className="mt-3 text-meta text-text-muted">
          Your organization offers {policy.allowed.length} of {CHAT_THEMES.length} themes.
        </p>
      ) : null}

      {managing ? null : <AppearanceEntry />}

      {managing ? (
        <>
          <div role="tablist" aria-label="Theme categories" className="mt-4 flex flex-wrap gap-1.5">
            {(['all', ...CHAT_THEME_CATEGORIES] as const).map((c) => (
              <button
                key={c}
                role="tab"
                aria-selected={tab === c}
                onClick={() => setTab(c)}
                className={cn(
                  'rounded-full border px-3 py-1 text-meta font-medium',
                  tab === c
                    ? 'border-accent bg-accent-soft text-text'
                    : 'border-border text-text-muted hover:bg-surface-raised hover:text-text',
                )}
              >
                {c === 'all' ? 'All' : CATEGORY_LABEL[c]}
              </button>
            ))}
          </div>

          <div
            role={managing ? 'group' : 'radiogroup'}
            aria-label={managing ? 'Themes people can choose' : 'Chat themes'}
            className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"
          >
            {shown.map((t) => {
              const on = managing
                ? !draft.allowed || draft.allowed.includes(t.id)
                : effective === t.id;
              return (
                <ThemeTile
                  key={t.id}
                  id={t.id}
                  name={t.name}
                  description={t.description}
                  selected={on}
                  checkbox={managing}
                  isDefault={t.id === (managing ? draft.defaultThemeId : policy.defaultThemeId)}
                  onPick={() => pick(t.id)}
                />
              );
            })}
          </div>
        </>
      ) : null}
    </Card>
  );
}

function ThemeTile({
  id,
  name,
  description,
  selected,
  checkbox,
  isDefault,
  onPick,
}: {
  id: ChatThemeId;
  name: string;
  description: string;
  selected: boolean;
  checkbox: boolean;
  isDefault: boolean;
  onPick: () => void;
}) {
  const { theme } = useTheme();
  const style = React.useMemo(() => chatThemeCss(id, theme), [id, theme]);
  return (
    <button
      type="button"
      role={checkbox ? 'checkbox' : 'radio'}
      aria-checked={selected}
      onClick={onPick}
      data-chat-theme-option={id}
      className={cn(
        'group overflow-hidden rounded-xl border text-left transition-shadow',
        selected
          ? 'border-accent ring-2 ring-accent'
          : 'border-border hover:border-border-strong hover:shadow-md',
      )}
    >
      <div
        className="relative flex h-28 flex-col justify-end gap-1.5 p-2.5"
        style={style}
        aria-hidden
      >
        <span className="w-[70%] rounded-lg rounded-tl-sm border border-border bg-bubble-other px-2 py-1 text-[11px] leading-tight text-text">
          Draft is ready
        </span>
        <span className="ml-auto w-[62%] rounded-lg rounded-tr-sm bg-bubble-own px-2 py-1 text-[11px] leading-tight text-bubble-own-fg">
          Looks great, thanks
        </span>
        {selected ? (
          <span className="absolute right-2 top-2 flex size-5 items-center justify-center rounded-full bg-accent text-accent-fg">
            <Check className="size-3.5" />
          </span>
        ) : null}
      </div>
      <div className="border-t border-border bg-surface px-3 py-2">
        <span className="flex items-center gap-1.5 text-label text-text">
          <span className="truncate">{name}</span>
          {isDefault ? (
            <Badge tone="neutral" className="shrink-0">
              Default
            </Badge>
          ) : null}
        </span>
        <span className="block truncate text-meta text-text-subtle">{description}</span>
      </div>
    </button>
  );
}

/** Previews of your chat theme, app look and icon, each opening its part of the studio. */
function AppearanceEntry() {
  const look = useChatLook(null);
  const zones = zoneSetAt(useEffectiveTrinity(), { module: 'messages', side: 'work' });
  // Without panel looks of your own yet, show what one can be.
  const trinity = useZoneLooks(
    zones.nav || zones.list || zones.main ? zones : (zonesOfTheme(ZONE_LIBRARY[0]!) as FullZoneSet),
  );
  const { appearance } = useAppearance();
  const { theme } = useTheme();
  const c = theme.colors;
  const card =
    'group flex flex-col gap-2 rounded-xl border border-border p-2 text-left transition-[transform,border-color] hover:-translate-y-0.5 hover:border-accent';
  return (
    <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="appearance-entry">
      <button
        type="button"
        className={card}
        onClick={() => openAppearanceStudio({ section: 'zones' })}
        data-testid="open-trinity-studio"
      >
        <ZoneThumb looks={trinity} className="h-24 border border-border" />
        <span className="px-1 text-label text-text">Trinity Theme Studio</span>
        <span className="px-1 text-meta text-text-subtle">
          A look of its own for each panel: {ZONE_LIBRARY.length} themes, or design yours
        </span>
      </button>
      <button
        type="button"
        className={card}
        onClick={() => openAppearanceStudio({ section: 'chat' })}
        data-testid="open-chat-themes"
      >
        <ChatSurface look={look} className="h-24 rounded-lg" scale={0.1}>
          <div className="flex flex-col gap-1 p-2">
            <span className="w-3/4 rounded-md bg-bubble-other px-1.5 py-0.5 text-[10px] text-bubble-other-fg">
              Hi! 👋
            </span>
            <span className="ml-auto w-1/2 rounded-md bg-bubble-own px-1.5 py-0.5 text-right text-[10px] text-bubble-own-fg">
              Hello
            </span>
          </div>
        </ChatSurface>
        <span className="px-1 text-label text-text">Chat themes</span>
        <span className="px-1 text-meta text-text-subtle">
          {CHAT_THEMES.length}+ designs, colours, emoji, your photos
        </span>
      </button>
      <button
        type="button"
        className={card}
        onClick={() => openAppearanceStudio({ section: 'app' })}
        data-testid="open-app-appearance"
      >
        <span
          className="flex h-24 overflow-hidden rounded-lg border border-black/10"
          style={{ background: c.bg }}
          aria-hidden
        >
          <span className="w-1/4" style={{ background: c.surface }} />
          <span className="flex flex-1 flex-col justify-end gap-1 p-2">
            <span className="h-2 w-3/5 rounded" style={{ background: c.bubbleOther }} />
            <span className="ml-auto h-2 w-1/2 rounded" style={{ background: c.accent }} />
          </span>
        </span>
        <span className="px-1 text-label text-text">App appearance</span>
        <span className="px-1 text-meta text-text-subtle">
          {theme.name} ·{' '}
          {appearance.schedule
            ? 'Automatic'
            : appearance.mode === 'system'
              ? 'System'
              : theme.mode === 'dark'
                ? 'Dark'
                : 'Light'}
        </span>
      </button>
      <button
        type="button"
        className={card}
        onClick={() => openAppearanceStudio({ section: 'icon' })}
        data-testid="open-app-icon"
      >
        <span className="flex h-24 items-center justify-center rounded-lg bg-surface-sunken">
          <AppIcon id={appearance.appIcon ?? 'original'} size={56} />
        </span>
        <span className="px-1 text-label text-text">App icon</span>
        <span className="px-1 text-meta text-text-subtle">24 SampConnect icon styles</span>
      </button>
    </div>
  );
}
