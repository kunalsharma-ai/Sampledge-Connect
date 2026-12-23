'use client';
import * as React from 'react';
import {
  AtSign,
  Crown,
  Flag,
  MessageCircle,
  Minus,
  SendHorizontal,
  SmilePlus,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  anyGameById,
  GAME_QUICK_MESSAGES,
  HUB_GAME_BY_ID,
  type RoomChatInfo,
  type RoomView,
} from '@sampledge/contracts';
import type { LocalMessage } from '@sampledge/offline';
import { Avatar, cn, useToast, PersonLink } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { useEngine, useMessages, useUnreadCounts } from '@/lib/engine';
import { useGamesApi } from '@/lib/games-hub';
import { EmojiButton } from '../workspace/emoji-picker';
import { avatarOf, formatTime, nameOf } from '../workspace/helpers';
import { useProfileViewer } from '../profile/profile-viewer';
import { MentionText, ReportDialog } from './game-chat';
import { EXTENSION_OPT_OUT } from '@/lib/extension-optout';

const REACTIONS = ['👍', '😂', '🔥', '🎉', '😮', '👏', '😢', '❤️'];
const EMOJI_ONLY = /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|\uFE0F|\u200D|\s){1,12}$/u;
type Tab = 'all' | 'team';
type Fly = { id: number; emoji: string; left: number };

/**
 * Chat inside a multiplayer game (docs/games-hub.md → Chat inside a game). A floating button
 * with an unread count opens a panel docked to the side (bottom sheet on narrow screens), so the
 * board stays playable. It is the room's own private chat (and your team's in team games), sent
 * through the same offline outbox as Messages: live on every device, emoji, reactions,
 * @mentions, quick messages, typing, mute and report. Closing it never touches the game.
 */
export function RoomChatDock({
  room,
  onOpenChange,
}: {
  room: RoomView;
  /** The panel opened or closed (the room makes space for it on wide screens). */
  onOpenChange?: (open: boolean) => void;
}) {
  const api = useGamesApi();
  const { session } = useAuth();
  const me = session!.user.userId;
  const { engine } = useEngine();
  const unread = useUnreadCounts(me);
  const key = `sc.gchat.${room.roomId}`;
  const [open, setOpenState] = React.useState(() => {
    try {
      return sessionStorage.getItem(key) === 'open';
    } catch {
      return false;
    }
  });
  const [info, setInfo] = React.useState<RoomChatInfo | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<Tab>('all');
  const [, tick] = React.useReducer((x: number) => x + 1, 0);

  const joined = room.members.some((m) => m.userId === me && m.status === 'joined');
  // Who is in the room: when it changes, the server brings the chat's members in line.
  const roster = room.members
    .filter((m) => m.status === 'joined')
    .map((m) => `${m.userId}:${m.team ?? ''}:${m.away ? 1 : 0}`)
    .join(',');
  React.useEffect(() => {
    if (!joined) return;
    let live = true;
    api
      .openRoomChat(room.roomId)
      .then((x) => {
        if (!live) return;
        setInfo(x);
        setError(null);
      })
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [api, room.roomId, roster, joined]);

  const setOpen = (o: boolean) => {
    setOpenState(o);
    try {
      sessionStorage.setItem(key, o ? 'open' : 'closed');
    } catch {
      /* private mode */
    }
  };
  React.useEffect(() => onOpenChange?.(open && joined), [open, joined, onOpenChange]);
  // Typing names expire on their own: redraw every 1.5 s (cheap, local only).
  React.useEffect(() => {
    const t = setInterval(tick, 1500);
    return () => clearInterval(t);
  }, []);

  if (!joined) return null;
  const allId = info?.conversationId ?? null;
  const teamId = info?.teamConversationId ?? null;
  const count = (id: string | null) => (id ? (unread.get(id) ?? 0) : 0);
  const total = count(allId) + count(teamId);
  const typingAny = [allId, teamId].some((id) => id && engine.typingIn(id).some((u) => u !== me));

  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-testid="room-chat-button"
        aria-label={total ? `Open game chat, ${total} unread` : 'Open game chat'}
        className="sc-gchat-fab fixed right-4 bottom-20 z-40 flex size-14 items-center justify-center rounded-full text-white shadow-xl md:bottom-6"
      >
        <MessageCircle className="size-6" />
        {typingAny ? (
          <span className="absolute -bottom-1 left-1/2 flex -translate-x-1/2 gap-0.5 rounded-full bg-surface px-1.5 py-1 shadow">
            <TypingDots small />
          </span>
        ) : null}
        {total ? (
          <span
            className="sc-gchat-badge absolute -top-1 -right-1 min-w-5 rounded-full bg-danger px-1.5 text-center text-meta font-bold leading-5 text-white"
            data-testid="room-chat-unread"
          >
            {total > 99 ? '99+' : total}
          </span>
        ) : null}
      </button>
    );

  return (
    <aside
      data-testid="room-chat"
      aria-label="Game chat"
      className={cn(
        'sc-gchat-panel fixed z-40 flex flex-col overflow-hidden border border-border bg-surface shadow-2xl',
        // Phone-width: a bottom sheet over the lower part; wide: docked to the right edge.
        // Above the phone tab bar (bottom-16) so the composer is never hidden behind it.
        'inset-x-2 bottom-[4.5rem] h-[min(58dvh,540px)] rounded-2xl md:bottom-2',
        'lg:inset-x-auto lg:top-20 lg:right-4 lg:bottom-4 lg:h-auto lg:w-[360px]',
      )}
    >
      <PanelHeader
        room={room}
        info={info}
        me={me}
        tab={tab}
        setTab={setTab}
        unread={{ all: count(allId), team: count(teamId) }}
        onMinimize={() => setOpen(false)}
      />
      {error ? <div className="p-4 text-body text-danger">{error}</div> : null}
      {info ? (
        <ChatBody
          key={tab}
          room={room}
          info={info}
          conversationId={tab === 'team' && teamId ? teamId : info.conversationId}
          teamOnly={tab === 'team' && !!teamId}
          onInfo={setInfo}
        />
      ) : !error ? (
        <div className="m-auto text-body text-text-muted">Opening the chat…</div>
      ) : null}
    </aside>
  );
}

function PanelHeader({
  room,
  info,
  me,
  tab,
  setTab,
  unread,
  onMinimize,
}: {
  room: RoomView;
  info: RoomChatInfo | null;
  me: string;
  tab: Tab;
  setTab: (t: Tab) => void;
  unread: { all: number; team: number };
  onMinimize: () => void;
}) {
  const { directory } = useEngine();
  const { openProfile } = useProfileViewer();
  const game = anyGameById(room.game);
  const players = info?.players ?? [];
  const online = players.filter((p) => !p.away).length;
  return (
    <header className="shrink-0 border-b border-border">
      <div
        className="flex items-center gap-2 px-3 py-2 text-white"
        style={{
          background: `linear-gradient(135deg, ${game?.colors[0] ?? '#4f46e5'}, ${game?.colors[1] ?? '#9333ea'})`,
        }}
      >
        <span className="text-xl" aria-hidden>
          {game?.emoji ?? '🎮'}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-label font-semibold">Game chat</div>
          <div className="text-meta opacity-90">
            {players.length} {players.length === 1 ? 'player' : 'players'} · {online} online
          </div>
        </div>
        <button
          type="button"
          onClick={onMinimize}
          aria-label="Minimise chat"
          title="Minimise (the game keeps going)"
          className="rounded-full p-1.5 hover:bg-white/20"
        >
          <Minus className="size-4" />
        </button>
      </div>
      {/* Who is in the room: tap for their profile (message privately, block, report). */}
      <div
        className="flex gap-2 scroll-fade-x overflow-x-auto px-3 py-2"
        data-testid="room-chat-players"
      >
        {players.map((p) => (
          <button
            key={p.userId}
            type="button"
            onClick={() => p.userId !== me && openProfile(p.userId)}
            title={`${p.userId === me ? 'You' : <PersonLink userId={p.userId} name={nameOf(p.userId, directory)} />}${p.away ? ' · away' : ' · online'}${p.team !== null && info?.teamNames[p.team] ? ` · ${info.teamNames[p.team]}` : ''}`}
            className="relative flex shrink-0 flex-col items-center gap-0.5"
          >
            <span className="relative">
              <Avatar
                size="sm"
                name={nameOf(p.userId, directory)}
                src={avatarOf(p.userId, directory)}
                userId={p.userId}
              />
              <span
                className={cn(
                  'absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-surface transition-colors duration-500',
                  p.away ? 'bg-text-subtle' : 'bg-success',
                )}
              />
              {p.host ? (
                <Crown className="absolute -top-2 left-1/2 size-3.5 -translate-x-1/2 fill-amber-400 text-amber-500" />
              ) : null}
            </span>
            <span className="max-w-12 truncate text-[10px] text-text-muted">
              {p.userId === me ? 'You' : nameOf(p.userId, directory).split(' ')[0]}
            </span>
          </button>
        ))}
      </div>
      {info?.teamConversationId ? (
        <div className="flex gap-1 px-3 pb-2" role="tablist">
          {(
            [
              ['all', 'Everyone', unread.all],
              [
                'team',
                info.team !== null ? (info.teamNames[info.team] ?? 'My team') : 'My team',
                unread.team,
              ],
            ] as const
          ).map(([id, label, n]) => (
            <button
              key={id}
              role="tab"
              type="button"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cn(
                'flex flex-1 items-center justify-center gap-1 rounded-full px-3 py-1 text-meta font-semibold transition',
                tab === id ? 'bg-accent text-accent-fg' : 'bg-surface-raised text-text-muted',
              )}
            >
              {id === 'team' ? <Users className="size-3.5" /> : null}
              {label}
              {n && tab !== id ? (
                <span className="rounded-full bg-danger px-1.5 text-[10px] text-white">{n}</span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
    </header>
  );
}

function ChatBody({
  room,
  info,
  conversationId: cid,
  teamOnly,
  onInfo,
}: {
  room: RoomView;
  info: RoomChatInfo;
  conversationId: string;
  teamOnly: boolean;
  onInfo: (i: RoomChatInfo) => void;
}) {
  const api = useGamesApi();
  const { session } = useAuth();
  const me = session!.user.userId;
  const { engine, directory } = useEngine();
  const { toast } = useToast();
  const all = useMessages(cid);
  const [text, setText] = React.useState('');
  const [mentions, setMentions] = React.useState<string[]>([]);
  const [picker, setPicker] = React.useState<string | null>(null);
  const [reporting, setReporting] = React.useState<LocalMessage | null>(null);
  const [flies, setFlies] = React.useState<Fly[]>([]);
  const box = React.useRef<HTMLTextAreaElement>(null);
  const list = React.useRef<HTMLDivElement>(null);
  const atBottom = React.useRef(true);
  const typingSent = React.useRef(0);
  const seen = React.useRef<Set<string> | null>(null);
  const reactSeen = React.useRef<Map<string, number> | null>(null);

  const muted = new Set(info.muted);
  const players = new Set(info.players.map((p) => p.userId));
  const messages = (all ?? []).filter(
    (m) => (m.messageType === 'text' || m.messageType === 'system') && !muted.has(m.senderId),
  );
  const typing = engine
    .typingIn(cid)
    .filter((id) => id !== me && !muted.has(id))
    .map((id) => nameOf(id, directory).split(' ')[0]!);

  // Floating emoji: new emoji-only messages and new reactions from others rise over the panel.
  const fly = React.useCallback((emoji: string) => {
    const id = Math.random();
    setFlies((f) => [...f.slice(-8), { id, emoji, left: 15 + Math.random() * 70 }]);
    setTimeout(() => setFlies((f) => f.filter((x) => x.id !== id)), 1800);
  }, []);
  React.useEffect(() => {
    if (!all) return;
    const firstRun = seen.current === null;
    const s = (seen.current ??= new Set());
    const r = (reactSeen.current ??= new Map());
    for (const m of all) {
      if (!s.has(m.clientMessageId)) {
        s.add(m.clientMessageId);
        const t = m.content.text?.trim() ?? '';
        if (!firstRun && m.senderId !== me && t && EMOJI_ONLY.test(t)) fly(t.slice(0, 8));
      }
      for (const x of m.reactions ?? []) {
        const k = `${m.clientMessageId}:${x.emoji}`;
        const before = r.get(k) ?? 0;
        r.set(k, x.count);
        if (!firstRun && x.count > before && !x.userIds.includes(me)) fly(x.emoji);
      }
    }
  }, [all, me, fly]);

  // Stick to the newest message unless the reader scrolled up; mark read while it's on screen.
  const last = messages[messages.length - 1];
  React.useEffect(() => {
    const el = list.current;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
    const seq = Math.max(0, ...(all ?? []).map((m) => m.serverSequence ?? 0));
    if (seq && document.visibilityState === 'visible') void engine.markRead(cid, seq);
  }, [last?.clientMessageId, all, cid, engine]);

  // @mention suggestions: only the players in this chat.
  const at = /(?:^|\s)@([\p{L}\p{N}._-]{0,30})$/u.exec(text);
  const suggestions = at
    ? info.players
        .filter((p) => !teamOnly || p.team === info.team)
        .map((p) => ({ userId: p.userId, name: nameOf(p.userId, directory) }))
        .filter(
          (d) =>
            d.userId !== me &&
            d.name.toLowerCase().includes(at[1]!.toLowerCase()) &&
            !mentions.includes(d.userId),
        )
        .slice(0, 5)
    : [];
  const mention = (userId: string, name: string, replace = true) => {
    setText((t) =>
      replace
        ? t.replace(/@([\p{L}\p{N}._-]{0,30})$/u, `@${name} `)
        : `${t}${t && !t.endsWith(' ') ? ' ' : ''}@${name} `,
    );
    setMentions((m) => [...m, userId]);
    box.current?.focus();
  };

  const send = async (body = text) => {
    const t = body.trim();
    if (!t) return;
    const ids = mentions.filter((id) => t.includes(`@${nameOf(id, directory)}`));
    await engine.compose(cid, t, { mentions: ids });
    engine.setTyping(cid, false);
    if (body === text) {
      setText('');
      setMentions([]);
    }
    atBottom.current = true;
    if (EMOJI_ONLY.test(t)) fly(t.slice(0, 8));
  };

  const react = (m: LocalMessage, emoji: string) => {
    if (!m.messageId) return;
    const mine = m.reactions?.find((r) => r.emoji === emoji)?.userIds.includes(me);
    void engine.react(
      { messageId: m.messageId, conversationId: m.conversationId },
      emoji,
      mine ? 'remove' : 'add',
    );
    if (!mine) fly(emoji);
    setPicker(null);
  };

  const setMute = async (userId: string, on: boolean) => {
    try {
      onInfo(await api.muteInRoomChat(room.roomId, userId, on));
      toast({
        title: on
          ? `${nameOf(userId, directory)}’s messages are hidden in game chats`
          : `${nameOf(userId, directory)} is unmuted`,
      });
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    }
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div aria-hidden className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
        {flies.map((f) => (
          <span
            key={f.id}
            className="sc-gchat-fly absolute bottom-24 text-3xl"
            style={{ left: `${f.left}%` }}
          >
            {f.emoji}
          </span>
        ))}
      </div>
      <div
        ref={list}
        onScroll={(e) => {
          const el = e.currentTarget;
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
        className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto px-3 py-2"
        data-testid="room-chat-messages"
      >
        {!messages.length ? (
          <div className="m-auto max-w-[240px] text-center text-body text-text-muted">
            {teamOnly
              ? 'Only your team sees this. Plan your next move here.'
              : 'Say hi! Everyone in this game sees messages here.'}
          </div>
        ) : null}
        {messages.map((m) => {
          if (m.messageType === 'system')
            return (
              <div key={m.clientMessageId} className="text-center text-meta text-text-subtle">
                {m.content.text}
              </div>
            );
          const mine = m.senderId === me;
          const t = m.content.text ?? '';
          const big = !m.deletedAt && EMOJI_ONLY.test(t.trim());
          const gone = !players.has(m.senderId) && !mine;
          return (
            <div
              key={m.clientMessageId}
              className={cn('sc-gchat-msg group flex gap-1.5', mine && 'flex-row-reverse')}
              data-testid="room-chat-message"
            >
              <span className="relative size-6 shrink-0 self-start">
                <Avatar
                  size="xs"
                  name={nameOf(m.senderId, directory)}
                  src={avatarOf(m.senderId, directory)}
                  userId={m.senderId}
                />
              </span>
              <div className={cn('flex max-w-[80%] flex-col', mine && 'items-end')}>
                <div className="flex items-center gap-1 text-[11px] text-text-muted">
                  <span className="font-semibold text-text">
                    {mine ? (
                      'You'
                    ) : (
                      <PersonLink userId={m.senderId} name={nameOf(m.senderId, directory)}>
                        {nameOf(m.senderId, directory).split(' ')[0]}
                      </PersonLink>
                    )}
                  </span>
                  {gone ? <span>· left</span> : null}
                  <span>{formatTime(m.createdAt ?? new Date(m.localCreatedAt).toISOString())}</span>
                  {!m.serverSequence && mine ? <span>· sending</span> : null}
                </div>
                {big ? (
                  <div className="sc-gchat-big text-4xl leading-tight">{t}</div>
                ) : (
                  <div
                    className={cn(
                      'rounded-2xl px-3 py-1.5 text-body',
                      mine
                        ? 'rounded-tr-sm bg-accent text-accent-fg'
                        : 'rounded-tl-sm bg-surface-raised',
                      m.deletedAt && 'italic opacity-60',
                      m.content.mentions?.includes(me) && !mine && 'ring-2 ring-amber-400',
                    )}
                  >
                    {m.deletedAt ? 'This message was deleted' : <MentionText text={t} />}
                  </div>
                )}
                {m.reactions?.length ? (
                  <div className="mt-0.5 flex flex-wrap gap-1">
                    {m.reactions.map((r) => (
                      <button
                        key={r.emoji}
                        type="button"
                        onClick={() => react(m, r.emoji)}
                        className={cn(
                          'sc-gchat-react rounded-full border px-1.5 text-meta',
                          r.userIds.includes(me) ? 'border-accent bg-accent-soft' : 'border-border',
                        )}
                      >
                        {r.emoji} {r.count}
                      </button>
                    ))}
                  </div>
                ) : null}
                {!m.deletedAt && m.messageId ? (
                  <div className="relative mt-0.5 flex gap-0.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                    <Icon
                      label="React"
                      onClick={() =>
                        setPicker(picker === m.clientMessageId ? null : m.clientMessageId)
                      }
                    >
                      <SmilePlus />
                    </Icon>
                    {!mine ? (
                      <>
                        <Icon
                          label={`Mention ${nameOf(m.senderId, directory)}`}
                          onClick={() => mention(m.senderId, nameOf(m.senderId, directory), false)}
                        >
                          <AtSign />
                        </Icon>
                        <Icon label="Report" onClick={() => setReporting(m)}>
                          <Flag />
                        </Icon>
                        <Icon
                          label="Mute this player"
                          onClick={() => void setMute(m.senderId, true)}
                        >
                          <VolumeX />
                        </Icon>
                      </>
                    ) : null}
                    {picker === m.clientMessageId ? (
                      <div
                        className={cn(
                          'sc-gchat-pop absolute bottom-7 z-20 flex gap-1 rounded-full border border-border bg-surface px-2 py-1 shadow-md',
                          mine ? 'right-0' : 'left-0',
                        )}
                      >
                        {REACTIONS.map((e) => (
                          <button
                            key={e}
                            type="button"
                            aria-label={`React ${e}`}
                            onClick={() => react(m, e)}
                            className="text-lg transition hover:scale-125"
                          >
                            {e}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
      {info.muted.length ? (
        <div className="flex flex-wrap items-center gap-1 border-t border-border px-3 py-1 text-meta text-text-muted">
          Muted:
          {info.muted
            .filter((u) => players.has(u))
            .map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => void setMute(u, false)}
                className="inline-flex items-center gap-1 rounded-full bg-surface-raised px-2 py-0.5 hover:text-text"
              >
                <Volume2 className="size-3" /> {nameOf(u, directory).split(' ')[0]}
              </button>
            ))}
        </div>
      ) : null}
      <div
        className="flex h-6 items-center gap-1.5 px-3 text-meta text-text-muted"
        aria-live="polite"
      >
        {typing.length ? (
          <>
            <TypingDots />
            <span>
              {typing.length === 1
                ? `${typing[0]} is typing…`
                : typing.length === 2
                  ? `${typing[0]} and ${typing[1]} are typing…`
                  : 'Several people are typing…'}
            </span>
          </>
        ) : null}
      </div>
      {/* Quick messages: one tap, no typing mid-move. */}
      <div
        className="flex gap-1.5 scroll-fade-x overflow-x-auto px-3 pb-1.5"
        data-testid="room-chat-quick"
      >
        {GAME_QUICK_MESSAGES.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => void send(q)}
            className="shrink-0 rounded-full border border-border bg-surface-raised px-2.5 py-1 text-meta font-medium transition hover:border-accent hover:bg-accent-soft active:scale-95"
          >
            {q}
          </button>
        ))}
      </div>
      <form
        className="relative flex items-end gap-1.5 border-t border-border p-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        {suggestions.length ? (
          <div className="absolute bottom-full left-2 z-20 mb-1 w-56 overflow-hidden rounded-xl border border-border bg-surface shadow-lg">
            {suggestions.map((d) => (
              <button
                key={d.userId}
                type="button"
                onClick={() => mention(d.userId, d.name)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-body hover:bg-surface-raised"
              >
                <Avatar
                  size="xs"
                  name={d.name}
                  src={avatarOf(d.userId, directory)}
                  userId={d.userId}
                />
                {d.name}
              </button>
            ))}
          </div>
        ) : null}
        <EmojiButton inputRef={box} value={text} onChange={setText} maxLength={1000} />
        <textarea
          {...EXTENSION_OPT_OUT}
          ref={box}
          value={text}
          rows={1}
          maxLength={1000}
          placeholder={teamOnly ? 'Message your team…' : 'Message players… (@ to mention)'}
          onChange={(e) => {
            setText(e.target.value);
            if (Date.now() - typingSent.current > 3000) {
              typingSent.current = Date.now();
              engine.setTyping(cid, true);
            }
          }}
          onKeyDown={(e) => {
            // Keys typed here never reach the game (no accidental moves while chatting). Stopped
            // here, not in onKeyDownCapture: stopping in the capture phase also skipped this
            // handler, so Enter never sent.
            e.stopPropagation();
            if (e.key === 'Enter' && !e.shiftKey && !suggestions.length) {
              e.preventDefault();
              void send();
            }
            if (e.key === 'Escape') box.current?.blur();
          }}
          aria-label={teamOnly ? 'Message your team' : 'Message players'}
          data-testid="room-chat-input"
          className="max-h-24 min-h-9 flex-1 resize-none rounded-xl border border-border bg-surface px-3 py-1.5 text-body focus:border-accent focus:outline-none"
        />
        <button
          type="submit"
          disabled={!text.trim()}
          aria-label="Send"
          className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-fg transition active:scale-90 disabled:opacity-40"
        >
          <SendHorizontal className="size-4" />
        </button>
      </form>
      {reporting ? (
        <ReportDialog
          message={reporting}
          onClose={() => setReporting(null)}
          onSend={async (reason, note) => {
            await api.reportRoomChat(room.roomId, {
              messageId: reporting.messageId!,
              reason,
              note,
            });
            toast({ title: 'Thanks. Your workspace admins will review it.' });
            setReporting(null);
          }}
        />
      ) : null}
    </div>
  );
}

/** Three bouncing dots (Snapchat/Instagram style), light on the CPU: CSS transforms only. */
export function TypingDots({ small = false }: { small?: boolean }) {
  return (
    <span className="inline-flex items-end gap-[3px]" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className={cn('sc-typing-dot rounded-full bg-current', small ? 'size-1' : 'size-1.5')}
          style={{ animationDelay: `${i * 160}ms` }}
        />
      ))}
    </span>
  );
}

function Icon({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="rounded-md p-1 text-text-muted hover:bg-surface-raised hover:text-text [&_svg]:size-3.5"
    >
      {children}
    </button>
  );
}
