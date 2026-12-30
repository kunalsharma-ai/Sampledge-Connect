'use client';
import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import {
  Accessibility,
  Brush,
  Columns3,
  Droplet,
  GalleryVerticalEnd,
  Gauge,
  Heart,
  Image as ImageIcon,
  LayoutGrid,
  MapPin,
  MessagesSquare,
  Monitor,
  Palette,
  PartyPopper,
  Shapes,
  ShieldCheck,
  Smile,
  Sparkles,
  SunMoon,
  Type,
  X,
} from 'lucide-react';
import type { Conversation } from '@sampledge/contracts';
import {
  TrinityStudio,
  type Draft,
  type StudioPlaces,
  type TrinityTab,
} from './appearance/trinity/studio';
import { useZoneThemes } from '@/lib/zone-themes';
import { cn } from '@sampledge/ui';
import { ChatThemesSection, type ChatTab, type OwnChat } from './appearance/chat-section';
import { AppAppearanceSection, type AppTab } from './appearance/app-section';
import { AppIcon, AppIconSection } from './appearance/icon-section';
import { useAppearance } from '@/lib/appearance';
import { isConnect } from '@/lib/connect-mode';
import { useOnScreenEvent } from '@/lib/account-events';

/**
 * Settings → Appearance & Personalisation: the Trinity Theme Studio (a look for each panel,
 * docs/trinity-themes.md), chat themes (library, solid colours, gradients,
 * emoji, imported pictures, single chats, My themes), app appearance (mode and schedule, theme
 * gallery, colour schemes, your own colours, interface, motion) and the app icon.
 *
 * Open it from anywhere with `openAppearanceStudio()`.
 */
export type StudioSection = 'zones' | 'chat' | 'app' | 'icon';
export interface OpenStudio {
  section?: StudioSection;
  tab?: TrinityTab | ChatTab | AppTab;
  /** Open the chat themes for this conversation. */
  conversationId?: string | null;
}
const OPEN = 'sampconnect:open-appearance';
export function openAppearanceStudio(o: OpenStudio = {}) {
  window.dispatchEvent(new CustomEvent<OpenStudio>(OPEN, { detail: o }));
}

type NavItem =
  | {
      section: 'zones';
      tab: TrinityTab;
      label: string;
      Icon: React.ComponentType<{ className?: string }>;
    }
  | {
      section: 'chat';
      tab: ChatTab;
      label: string;
      Icon: React.ComponentType<{ className?: string }>;
    }
  | {
      section: 'app';
      tab: AppTab;
      label: string;
      Icon: React.ComponentType<{ className?: string }>;
    }
  | {
      section: 'icon';
      tab: 'gallery';
      label: string;
      Icon: React.ComponentType<{ className?: string }>;
    };

const NAV: { title: string; items: NavItem[] }[] = [
  {
    title: 'Trinity Theme Studio',
    items: [
      {
        section: 'zones',
        tab: 'gallery',
        label: 'Themes & combinations',
        Icon: GalleryVerticalEnd,
      },
      { section: 'zones', tab: 'design', label: 'Design each panel', Icon: Columns3 },
      { section: 'zones', tab: 'places', label: 'Where they are used', Icon: MapPin },
      { section: 'zones', tab: 'org', label: 'Organization rules', Icon: ShieldCheck },
    ],
  },
  {
    title: 'Chat themes',
    items: [
      { section: 'chat', tab: 'library', label: 'Theme library', Icon: LayoutGrid },
      { section: 'chat', tab: 'solid', label: 'Solid colours', Icon: Droplet },
      { section: 'chat', tab: 'gradient', label: 'Gradients', Icon: Sparkles },
      { section: 'chat', tab: 'emoji', label: 'Emoji themes', Icon: Smile },
      { section: 'chat', tab: 'import', label: 'Import picture', Icon: ImageIcon },
      { section: 'chat', tab: 'chats', label: 'Individual chats', Icon: MessagesSquare },
      { section: 'chat', tab: 'mine', label: 'My themes', Icon: Heart },
    ],
  },
  {
    title: 'App appearance',
    items: [
      { section: 'app', tab: 'mode', label: 'Light, dark & auto', Icon: SunMoon },
      { section: 'app', tab: 'presets', label: 'Theme gallery', Icon: Shapes },
      { section: 'app', tab: 'schemes', label: 'Colour schemes', Icon: Palette },
      { section: 'app', tab: 'custom', label: 'Your own colours', Icon: Brush },
      { section: 'app', tab: 'interface', label: 'Text, density & bubbles', Icon: Type },
      { section: 'app', tab: 'motion', label: 'Animations & effects', Icon: Gauge },
      { section: 'app', tab: 'access', label: 'Contrast, dates & numbers', Icon: Accessibility },
      { section: 'app', tab: 'seasons', label: 'Occasion themes & greeting', Icon: PartyPopper },
    ],
  },
  {
    title: 'App icon',
    items: [{ section: 'icon', tab: 'gallery', label: 'Icon gallery', Icon: Monitor }],
  },
];

export function AppearanceStudioHost({
  conversations,
  titleOf,
  ownChats,
  places,
}: {
  ownChats?: OwnChat[];
  conversations: Conversation[];
  titleOf: (c: Conversation) => string;
  /** The open section and the ones a panel look can be limited to. */
  places: StudioPlaces;
}) {
  const [open, setOpen] = React.useState(false);
  const [section, setSection] = React.useState<StudioSection>('zones');
  const [zoneTab, setZoneTab] = React.useState<TrinityTab>('gallery');
  // A panel design in progress, kept while you look at another part of the studio.
  const design = React.useRef<Draft | null>(null);
  const { canManage } = useZoneThemes();
  const [chatTab, setChatTab] = React.useState<ChatTab>('library');
  const [appTab, setAppTab] = React.useState<AppTab>('mode');
  const [conversationId, setConversationId] = React.useState<string | null>(null);
  const { appearance } = useAppearance();

  useOnScreenEvent<OpenStudio | undefined>(OPEN, (detail) => {
    const o = detail ?? {};
    const s = o.section ?? 'chat';
    setSection(s);
    if (s === 'zones') setZoneTab((o.tab as TrinityTab) ?? 'gallery');
    design.current = null;
    if (s === 'chat') setChatTab((o.tab as ChatTab) ?? 'library');
    if (s === 'app') setAppTab((o.tab as AppTab) ?? 'mode');
    setConversationId(o.conversationId ?? null);
    setOpen(true);
  });

  const isOn = (i: NavItem) =>
    i.section === section &&
    (i.section === 'zones'
      ? i.tab === zoneTab
      : i.section === 'chat'
        ? i.tab === chatTab
        : i.section === 'app'
          ? i.tab === appTab
          : true);
  const go = (i: NavItem) => {
    setSection(i.section);
    if (i.section === 'zones') setZoneTab(i.tab);
    if (i.section === 'chat') setChatTab(i.tab);
    if (i.section === 'app') setAppTab(i.tab);
  };
  const current = NAV.flatMap((g) => g.items).find(isOn);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[50] bg-black/50 backdrop-blur-sm" />
        <DialogPrimitive.Content
          data-testid="appearance-studio"
          className="fixed inset-0 z-[60] flex flex-col overflow-hidden bg-surface shadow-lg md:inset-[3vh_3vw] md:rounded-2xl md:border md:border-border"
        >
          <header className="relative flex items-center gap-3 overflow-hidden border-b border-border px-5 py-4">
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 opacity-60"
              style={{
                background:
                  'radial-gradient(600px 120px at 0% 0%, var(--sc-color-accent-soft), transparent), radial-gradient(500px 120px at 100% 0%, var(--sc-color-accent-2-soft), transparent)',
              }}
            />
            <span className="relative flex size-10 items-center justify-center rounded-xl bg-accent text-accent-fg shadow-md">
              <Palette className="size-5" aria-hidden />
            </span>
            <div className="relative min-w-0">
              <DialogPrimitive.Title className="text-h3 text-text">
                Appearance &amp; Personalisation
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="text-meta text-text-muted">
                Your look, saved to your account and synced to all your devices. Only you see it.
              </DialogPrimitive.Description>
            </div>
            <DialogPrimitive.Close
              className="relative ml-auto rounded-lg p-2 text-text-subtle hover:bg-surface-raised hover:text-text"
              aria-label="Close"
            >
              <X className="size-5" />
            </DialogPrimitive.Close>
          </header>
          <div className="flex min-h-0 flex-1 flex-col md:flex-row">
            <nav
              aria-label="Appearance sections"
              className="flex shrink-0 gap-1 overflow-x-auto border-b border-border p-2 md:w-60 md:flex-col md:overflow-y-auto md:border-b-0 md:border-r md:p-3 scroll-fade-x"
            >
              {(isConnect() ? NAV.filter((g) => g.items[0]!.section !== 'icon') : NAV).map((g) => (
                <div key={g.title} className="flex shrink-0 gap-1 md:mb-3 md:flex-col">
                  <span className="hidden px-2 pb-1 pt-1 text-overline uppercase text-text-subtle md:block">
                    {g.title}
                  </span>
                  {g.items
                    .filter((i) => i.tab !== 'org' || canManage)
                    .map((i) => (
                      <button
                        key={`${i.section}-${i.tab}`}
                        type="button"
                        onClick={() => go(i)}
                        aria-current={isOn(i) ? 'page' : undefined}
                        data-testid={`nav-${i.section}-${i.tab}`}
                        className={cn(
                          'flex shrink-0 items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-label transition-colors',
                          isOn(i)
                            ? 'bg-accent-soft font-semibold text-text ring-1 ring-accent/40'
                            : 'text-text-muted hover:bg-surface-raised hover:text-text',
                        )}
                      >
                        {i.section === 'icon' ? (
                          <AppIcon
                            id={appearance.appIcon ?? 'original'}
                            size={18}
                            className="drop-shadow-none"
                          />
                        ) : (
                          <i.Icon className="size-4 shrink-0" />
                        )}
                        {i.label}
                      </button>
                    ))}
                </div>
              ))}
            </nav>
            <main
              className={cn(
                'min-h-0 min-w-0 flex-1 overflow-y-auto',
                section !== 'zones' && 'p-5 md:p-6',
              )}
              aria-label={current?.label}
            >
              {section === 'zones' ? (
                <TrinityStudio tab={zoneTab} setTab={setZoneTab} places={places} kept={design} />
              ) : section === 'chat' ? (
                <ChatThemesSection
                  tab={chatTab}
                  setTab={setChatTab}
                  conversationId={conversationId}
                  setConversationId={setConversationId}
                  conversations={conversations}
                  titleOf={titleOf}
                  ownChats={ownChats}
                />
              ) : section === 'app' ? (
                <AppAppearanceSection tab={appTab} />
              ) : (
                <AppIconSection />
              )}
            </main>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
