import type { TrinityTab } from '@/components/workspace/appearance/trinity/studio';
import type { ChatTab } from '@/components/workspace/appearance/chat-section';
import type { AppTab } from '@/components/workspace/appearance/app-section';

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
export const OPEN_APPEARANCE = 'sampconnect:open-appearance';
export function openAppearanceStudio(o: OpenStudio = {}) {
  window.dispatchEvent(new CustomEvent<OpenStudio>(OPEN_APPEARANCE, { detail: o }));
}
