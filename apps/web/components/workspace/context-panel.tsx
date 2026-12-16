'use client';
import type * as React from 'react';
import { motion } from 'motion/react';
import { ChevronDown, Forward, Images, Info, Megaphone, Paintbrush, Pencil, X } from 'lucide-react';
import * as ReactNs from 'react';
import type { Conversation } from '@sampledge/contracts';
import { Avatar, Badge, cn } from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
import { avatarOf, conversationTitle, nameOf } from './helpers';
import { WorkContextSection } from './work-context';
import { ChatBackgroundControl } from './chat-background';
import { openAppearanceStudio } from './appearance-studio';
import { MyChatThemeCard } from './appearance/my-chat-theme-card';
import { SharedThemeCard } from './appearance/share-theme';
import { PersonalSpaceIcon } from './chat-spaces';
import { ProfileButton } from '../profile/profile-viewer';
import { usePresence, usePresenceLine } from '@/lib/presence';
import { GroupIconView } from './groups/group-icon';
import { openGroupInfo } from './groups/group-info';

const KIND_LABEL: Record<Conversation['kind'], string> = {
  dm: 'Direct message',
  group: 'Group',
  channel_public: 'Public channel',
  channel_private: 'Private channel',
  personal: 'Personal Chat',
};

export function ContextPanel({
  conversation,
  me,
  directory,
  onClose,
  className,
  canManage = false,
  onSetPostingPolicy,
  onSetForwarding,
  aiCard,
  network = false,
  onEdit,
}: {
  /** Owners and moderators of a group or channel: rename it or change its description. */
  onEdit?: () => void;
  /** SampConnect Network conversation: no organization work (tasks, approvals, modules). */
  network?: boolean;
  /** The AI summary card (right-panel AI), rendered above members. */
  aiCard?: React.ReactNode;
  conversation: Conversation;
  me: string;
  directory: Map<string, DirectoryEntry>;
  onClose: () => void;
  className?: string;
  /** Channel owner/moderator or tenant admin, while online. */
  canManage?: boolean;
  onSetPostingPolicy?: (policy: 'everyone' | 'moderators') => void;
  onSetForwarding?: (allowed: boolean) => void;
}) {
  const isChannel =
    conversation.kind === 'channel_public' || conversation.kind === 'channel_private';
  const announcement = conversation.postingPolicy === 'moderators';
  const forwardable = conversation.kind === 'channel_private' || conversation.kind === 'group';
  const forwarding = conversation.allowForwarding !== false;
  const title = conversationTitle(conversation, me, directory);
  // You first, then people who are online, then the rest, each by name.
  const online = (id: string) => {
    const s = directory.get(id)?.presence?.status;
    return id === me ? 0 : s && s !== 'offline' ? 1 : 2;
  };
  const members = [...conversation.memberIds].sort(
    (a, b) => online(a) - online(b) || nameOf(a, directory).localeCompare(nameOf(b, directory)),
  );
  const grouped = conversation.kind !== 'dm' && conversation.kind !== 'personal';
  const admins = new Set(conversation.adminIds ?? []);
  // Rarely changed settings sit folded away so the panel stays short (Kunal, 16 Dec 2026).
  const [more, setMore] = ReactNs.useState(false);
  ReactNs.useEffect(() => {
    try {
      setMore(localStorage.getItem('sampledge.panel.more') === '1');
    } catch {
      /* storage unavailable */
    }
  }, []);
  const toggleMore = () => {
    setMore(!more);
    try {
      localStorage.setItem('sampledge.panel.more', more ? '0' : '1');
    } catch {
      /* ignore */
    }
  };

  return (
    <motion.aside
      aria-label="Conversation details"
      initial={{ opacity: 0, x: 16 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 16 }}
      transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
      className={cn(
        'flex h-full w-full flex-col border-l border-border bg-surface/60 backdrop-blur-xl ',
        className,
      )}
    >
      <div className="flex h-[60px] items-center justify-between px-5">
        <h2 className="text-label text-text">Details</h2>
        <button
          onClick={onClose}
          aria-label="Close details"
          title="Hide this panel (it stays hidden until you open it again)"
          data-testid="close-details"
          className="flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-meta text-text-muted hover:border-accent hover:text-text"
        >
          <X className="size-4" /> Hide
        </button>
      </div>
      <div className="flex-1 space-y-6 overflow-y-auto px-5 pb-6">
        <div className="rounded-xl border border-border bg-surface-raised p-4 shadow-sm">
          <div className="flex items-center gap-3">
            {conversation.kind === 'personal' ? (
              <PersonalSpaceIcon me={me} directory={directory} size="md" />
            ) : conversation.kind === 'dm' ? (
              <ProfileButton userId={conversation.memberIds.find((id) => id !== me)}>
                <Avatar
                  name={title}
                  src={avatarOf(
                    conversation.memberIds.find((id) => id !== me),
                    directory,
                  )}
                  size="lg"
                />
              </ProfileButton>
            ) : (
              <button
                type="button"
                onClick={() => openGroupInfo(conversation.conversationId)}
                aria-label="Group info"
                className="rounded-full transition hover:ring-2 hover:ring-accent/60"
              >
                <GroupIconView icon={conversation.icon} kind={conversation.kind} size={48} />
              </button>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-h3 text-text">{title}</p>
              <p className="text-meta text-text-subtle">{KIND_LABEL[conversation.kind]}</p>
            </div>
            {onEdit && !grouped ? (
              <button
                onClick={onEdit}
                aria-label={isChannel ? 'Edit channel details' : 'Rename group'}
                title={isChannel ? 'Edit name and description' : 'Rename group'}
                className="rounded-sm p-1.5 text-text-subtle hover:bg-surface hover:text-text"
              >
                <Pencil className="size-4" />
              </button>
            ) : null}
          </div>
          {conversation.topic ? (
            <p className="mt-3 text-label font-normal text-text-muted">{conversation.topic}</p>
          ) : null}
          <dl className="mt-4 grid grid-cols-2 gap-3 text-meta">
            <div>
              <dt className="text-text-subtle">Members</dt>
              <dd className="text-label text-text">{conversation.memberIds.length}</dd>
            </div>
            <div>
              <dt className="text-text-subtle">Created</dt>
              <dd className="text-label text-text">
                {new Date(conversation.createdAt).toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </dd>
            </div>
          </dl>
          {grouped ? (
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => openGroupInfo(conversation.conversationId)}
                data-testid="panel-group-info"
                className="flex items-center justify-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-label text-accent-fg hover:opacity-90"
              >
                <Info className="size-4" />{' '}
                {conversation.kind === 'group' ? 'Group info' : 'Channel info'}
              </button>
              <button
                type="button"
                onClick={() => openGroupInfo(conversation.conversationId, 'media')}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-border px-3 py-2 text-label text-text hover:bg-surface"
              >
                <Images className="size-4" /> Media & files
              </button>
            </div>
          ) : null}
        </div>

        {aiCard}

        <section>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-overline uppercase text-text-subtle">Members · {members.length}</p>
            {grouped ? (
              <button
                type="button"
                onClick={() => openGroupInfo(conversation.conversationId, 'members')}
                className="text-meta text-accent hover:underline"
              >
                Manage
              </button>
            ) : null}
          </div>
          <ul className="space-y-1">
            {members.slice(0, 8).map((id) => (
              <MemberRow key={id} id={id} me={me} directory={directory} admin={admins.has(id)} />
            ))}
            {members.length > 8 ? (
              <li>
                <button
                  type="button"
                  onClick={() => openGroupInfo(conversation.conversationId, 'members')}
                  className="px-2 text-meta text-accent hover:underline"
                >
                  See all {members.length}
                </button>
              </li>
            ) : null}
          </ul>
        </section>

        <section className="rounded-xl border border-border">
          <button
            type="button"
            onClick={toggleMore}
            aria-expanded={more}
            data-testid="panel-more"
            className="flex w-full items-center justify-between px-4 py-3 text-left"
          >
            <span>
              <span className="block text-label text-text">Chat look & settings</span>
              <span className="block text-meta text-text-subtle">
                Themes, picture for everyone{forwardable || isChannel ? ', forwarding' : ''}
              </span>
            </span>
            <ChevronDown
              className={cn('size-4 text-text-subtle transition-transform', more && 'rotate-180')}
            />
          </button>
          {more ? (
            <div className="space-y-4 border-t border-border p-3">
              {isChannel ? (
                <section className="rounded-xl border border-border p-4">
                  <div className="flex items-start gap-3">
                    <Megaphone className="mt-0.5 size-4 text-accent" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="text-label text-text">Announcement channel</p>
                      <p className="mt-0.5 text-meta text-text-subtle">
                        {announcement
                          ? 'Only channel moderators and admins can post. Everyone can read and react.'
                          : 'Everyone in the channel can post.'}
                      </p>
                    </div>
                    {canManage && onSetPostingPolicy ? (
                      <Switch
                        on={announcement}
                        label="Announcement channel"
                        onChange={(on) => onSetPostingPolicy(on ? 'moderators' : 'everyone')}
                      />
                    ) : announcement ? (
                      <Badge tone="accent">On</Badge>
                    ) : null}
                  </div>
                </section>
              ) : null}
              {forwardable ? (
                <section className="rounded-xl border border-border p-4">
                  <div className="flex items-start gap-3">
                    <Forward className="mt-0.5 size-4 text-accent" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="text-label text-text">Allow forwarding</p>
                      <p className="mt-0.5 text-meta text-text-subtle">
                        {forwarding
                          ? 'Members can forward messages and files from here to other conversations.'
                          : 'Messages from here can’t be forwarded anywhere else.'}
                      </p>
                    </div>
                    {canManage && onSetForwarding ? (
                      <Switch
                        on={forwarding}
                        label="Allow forwarding"
                        onChange={(on) => onSetForwarding(on)}
                      />
                    ) : !forwarding ? (
                      <Badge tone="neutral">Off</Badge>
                    ) : null}
                  </div>
                </section>
              ) : null}
              <MyChatThemeCard
                conversationId={conversation.conversationId}
                shared={conversation.sharedTheme}
                onOpen={() =>
                  openAppearanceStudio({
                    section: 'chat',
                    conversationId: conversation.conversationId,
                  })
                }
                Icon={Paintbrush}
              />
              {conversation.kind !== 'personal' ? (
                <SharedThemeCard
                  conversation={conversation}
                  onChange={() =>
                    openAppearanceStudio({
                      section: 'chat',
                      conversationId: conversation.conversationId,
                    })
                  }
                />
              ) : null}
              <ChatBackgroundControl
                slot={{ conversationId: conversation.conversationId }}
                conversation={conversation}
                canChange={conversation.kind === 'dm' || canManage}
                heading="Set a picture for everyone"
                hint={
                  conversation.kind === 'dm'
                    ? 'Optional: a shared picture you both see, unless one of you picks a personal theme.'
                    : 'Optional: a shared picture for everyone here, unless they pick a personal theme.'
                }
              />
            </div>
          ) : null}
        </section>

        {network ? null : (
          <WorkContextSection conversation={conversation} me={me} directory={directory} />
        )}
      </div>
    </motion.aside>
  );
}

function Switch({
  on,
  label,
  onChange,
}: {
  on: boolean;
  label: string;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors',
        on ? 'border-accent bg-accent' : 'border-border-strong bg-surface-raised',
      )}
    >
      <span
        className={cn(
          'inline-block size-4 rounded-full shadow transition-transform motion-reduce:transition-none',
          on ? 'translate-x-6 bg-accent-fg' : 'translate-x-1 bg-text',
        )}
      />
    </button>
  );
}

/** A member with their live badge and one line: custom status, else presence, else title. */
function MemberRow({
  id,
  me,
  directory,
  admin = false,
}: {
  id: string;
  me: string;
  directory: Map<string, DirectoryEntry>;
  admin?: boolean;
}) {
  const u = directory.get(id);
  const view = usePresence(id);
  const line = usePresenceLine(id);
  const custom = u?.userStatus?.text
    ? `${u.userStatus.emoji ?? ''} ${u.userStatus.text}`.trim()
    : null;
  return (
    <li className="flex items-center gap-3 rounded-md px-2 py-1.5">
      <ProfileButton userId={id}>
        <Avatar name={nameOf(id, directory)} src={avatarOf(id, directory)} size="sm" userId={id} />
      </ProfileButton>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-label text-text">
          {nameOf(id, directory)}
          {id === me ? <span className="text-text-subtle"> (you)</span> : null}
          {admin ? (
            <Badge tone="accent" className="ml-1.5 px-1.5 py-0 text-[10px]">
              Admin
            </Badge>
          ) : null}
        </span>
        <span className="block truncate text-meta text-text-subtle">
          {custom ??
            (view?.status && view.status !== 'available' ? line : null) ??
            u?.title ??
            u?.role ??
            ''}
        </span>
      </span>
    </li>
  );
}
