'use client';
import * as React from 'react';
import { File, Image as ImageIcon, Link2, MessageSquare } from 'lucide-react';
import { cn } from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
import { SharedFilesPanel } from './shared-files';
import { SharedTab } from './groups/group-info';

export type ChatTab = 'chat' | 'files' | 'media' | 'links';

const TABS: { id: ChatTab; label: string; icon: typeof File }[] = [
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'files', label: 'Files', icon: File },
  { id: 'media', label: 'Media', icon: ImageIcon },
  { id: 'links', label: 'Links', icon: Link2 },
];

/**
 * Teams-style tabs under the chat header (docs/messaging.md → Chat tabs): the conversation,
 * then everything shared in it. Pinned messages stay on the header's pin button.
 */
export function ChatTabsBar({ tab, onTab }: { tab: ChatTab; onTab: (t: ChatTab) => void }) {
  return (
    <div
      role="tablist"
      aria-label="Chat tabs"
      className="scroll-fade-x flex shrink-0 gap-1 overflow-x-auto border-b border-border px-4"
    >
      {TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={tab === t.id}
          data-chat-tab={t.id}
          onClick={() => onTab(t.id)}
          className={cn(
            '-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-2.5 py-2 text-label transition-colors',
            tab === t.id
              ? 'border-accent font-semibold text-text'
              : 'border-transparent text-text-muted hover:text-text',
          )}
        >
          <t.icon className="size-4" aria-hidden />
          {t.label}
        </button>
      ))}
    </div>
  );
}

/** The Files, Media or Links tab of one chat. */
export function ChatTabPanel({
  tab,
  conversationId,
  title,
  directory,
}: {
  tab: Exclude<ChatTab, 'chat'>;
  conversationId: string;
  title: string;
  directory: Map<string, DirectoryEntry>;
}) {
  return (
    <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto px-4 py-3 md:px-6">
      {tab === 'files' ? (
        <SharedFilesPanel conversationId={conversationId} title={title} directory={directory} />
      ) : (
        <SharedTab conversationId={conversationId} kind={tab} directory={directory} />
      )}
    </div>
  );
}
