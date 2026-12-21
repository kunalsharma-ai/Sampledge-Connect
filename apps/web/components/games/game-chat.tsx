'use client';
import * as React from 'react';
import {
  CornerUpLeft,
  ExternalLink,
  Flag,
  SendHorizontal,
  Share2,
  SmilePlus,
  Trash2,
  VolumeX,
  Volume2,
  X,
} from 'lucide-react';
import type { GameChatInfo, HubGame } from '@sampledge/contracts';
import type { LocalMessage } from '@sampledge/offline';
import {
  Avatar,
  Dialog,
  DialogContent,
  StateView,
  TypingBubble,
  cn,
  useToast,
  PersonLink,
} from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useEngine, useEngineChange, useMessages } from '@/lib/engine';
import { useTypingPeople, useTypingSignal } from '@/lib/typing';
import { useGamesApi } from '@/lib/games-hub';
import { EmojiButton } from '../workspace/emoji-picker';
import { avatarOf, avatarUrl, formatTime, nameOf } from '../workspace/helpers';
import { EXTENSION_OPT_OUT } from '@/lib/extension-optout';

const QUICK = ['👍', '😂', '🔥', '🎉', '😮', '👏'];
const REASONS = [
  ['abuse', 'Abusive or unkind'],
  ['spam', 'Spam'],
  ['cheating', 'Cheating or score boasting with fake results'],
  ['other', 'Something else'],
] as const;

/**
 * A game's players' chat (docs/games-hub.md → Game chat). It is the game's own public channel,
 * read from this device's store and sent through the outbox like any chat, so it works offline,
 * stays live on every device and shares Messages' reactions, replies, mentions and unread counts.
 * Here: names with ranks, emoji, reactions, replies, @mentions, typing, mute and report.
 */
export function GameChatPanel({ game, onClose }: { game: HubGame; onClose: () => void }) {
  const api = useGamesApi();
  const { session, getAccessToken } = useAuth();
  const me = session!.user.userId;
  const { engine, directory } = useEngine();
  const { toast } = useToast();
  const [info, setInfo] = React.useState<GameChatInfo | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [text, setText] = React.useState('');
  const [mentions, setMentions] = React.useState<string[]>([]);
  const [replyTo, setReplyTo] = React.useState<LocalMessage | null>(null);
  const [picker, setPicker] = React.useState<string | null>(null);
  const [reporting, setReporting] = React.useState<LocalMessage | null>(null);
  const box = React.useRef<HTMLTextAreaElement>(null);
  const list = React.useRef<HTMLDivElement>(null);
  const atBottom = React.useRef(true);

  const open = React.useCallback(
    () =>
      void api
        .openChat(game.id)
        .then((x) => {
          setInfo(x);
          setError(null);
        })
        .catch((e: Error) => setError(e.message)),
    [api, game.id],
  );
  React.useEffect(open, [open]);
  useEngineChange(['gameRanks'], open);

  const cid = info?.conversationId ?? null;
  const all = useMessages(cid);
  const muted = new Set(info?.muted ?? []);
  const messages = (all ?? []).filter(
    (m) => (m.messageType === 'text' || m.messageType === 'system') && !muted.has(m.senderId),
  );
  const byId = new Map((all ?? []).map((m) => [m.messageId, m]));
  const rankOf = new Map(info?.leaders.map((l) => [l.userId, l.rank]) ?? []);
  const typingPeople = useTypingPeople(engine, cid, me, directory, (id) => muted.has(id));
  const typing = useTypingSignal((t) => cid && engine.setTyping(cid, t), cid);

  // Stick to the newest message unless the reader scrolled up; mark read as they come in.
  const last = messages[messages.length - 1];
  React.useEffect(() => {
    const el = list.current;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
    const seq = Math.max(0, ...(all ?? []).map((m) => m.serverSequence ?? 0));
    if (cid && seq) void engine.markRead(cid, seq);
  }, [last?.clientMessageId, all, cid, engine]);

  // @mention suggestions: the word being typed after "@".
  const at = /(?:^|\s)@([\p{L}\p{N}._-]{0,30})$/u.exec(text);
  const suggestions = at
    ? [...directory.values()]
        .filter(
          (d) =>
            d.userId !== me &&
            d.displayName.toLowerCase().includes(at[1]!.toLowerCase()) &&
            !mentions.includes(d.userId),
        )
        .slice(0, 5)
    : [];
  const mention = (userId: string, name: string) => {
    setText((t) => t.replace(/@([\p{L}\p{N}._-]{0,30})$/u, `@${name} `));
    setMentions((m) => [...m, userId]);
    box.current?.focus();
  };

  const send = async (body = text) => {
    const t = body.trim();
    if (!t || !cid) return;
    const ids = mentions.filter((id) => t.includes(`@${nameOf(id, directory)}`));
    await engine.compose(cid, t, {
      mentions: ids,
      replyToMessageId: replyTo?.messageId ?? null,
    });
    typing.stop();
    setText('');
    setMentions([]);
    setReplyTo(null);
    atBottom.current = true;
  };

  const react = (m: LocalMessage, emoji: string) => {
    if (!m.messageId) return;
    const mine = m.reactions?.find((r) => r.emoji === emoji)?.userIds.includes(me);
    void engine.react(
      { messageId: m.messageId, conversationId: m.conversationId },
      emoji,
      mine ? 'remove' : 'add',
    );
    setPicker(null);
  };

  const remove = async (m: LocalMessage) => {
    if (!m.messageId) return;
    try {
      await apiRequest('DELETE', `/v1/messages/${m.messageId}?scope=everyone`, {
        token: await getAccessToken(),
      });
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    }
  };

  const setMute = async (userId: string, on: boolean) => {
    try {
      setInfo(await api.muteInChat(game.id, userId, on));
      toast({
        title: on
          ? `${nameOf(userId, directory)}’s messages are hidden in game chats`
          : `${nameOf(userId, directory)} is unmuted`,
      });
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    }
  };

  const shareScore = async () => {
    try {
      const b = await api.ranks({ period: 'month', game: game.id });
      const mine = b.rows.find((r) => r.me) ?? b.mine;
      if (!mine) {
        toast({ title: 'Finish a game of this one first to share your score' });
        return;
      }
      await send(
        `🏆 I’m #${mine.rank} in ${game.emoji} ${game.title} this month: ${mine.points} points, ${mine.wins} wins, best score ${mine.bestScore}. Who can beat me?`,
      );
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={`${game.title} players’ chat`}
        className="flex h-[min(720px,calc(100dvh-2rem))] max-w-xl flex-col p-0"
        titleClassName="px-4 pt-4"
        bodyClassName="flex min-h-0 flex-1 flex-col"
      >
        <div data-testid="game-chat" className="flex min-h-0 flex-1 flex-col">
          <header className="flex flex-wrap items-center gap-2 border-b border-border px-4 pb-3">
            <span
              className="flex size-9 items-center justify-center rounded-xl text-xl"
              style={{
                background: `linear-gradient(135deg, ${game.colors[0]}, ${game.colors[1]})`,
              }}
            >
              {game.emoji}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-meta text-text-muted">
                {info
                  ? `${info.members} ${info.members === 1 ? 'player' : 'players'} in this room`
                  : '…'}
              </div>
              {info?.leaders.length ? (
                <div className="flex flex-wrap gap-1 text-meta">
                  {info.leaders.slice(0, 3).map((l) => (
                    <span key={l.userId} className="rounded-full bg-surface-raised px-2 py-0.5">
                      {['🥇', '🥈', '🥉'][l.rank - 1] ?? `#${l.rank}`} {l.name.split(' ')[0]} ·{' '}
                      {l.points}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => void shareScore()}
              className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1 text-meta font-medium hover:bg-surface-raised"
            >
              <Share2 className="size-3.5" /> Share my score
            </button>
            {cid ? (
              <button
                type="button"
                onClick={() => {
                  window.dispatchEvent(
                    new CustomEvent('sampconnect:open-conversation', { detail: cid }),
                  );
                  onClose();
                }}
                className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1 text-meta font-medium hover:bg-surface-raised"
                title="Edit, pin, search and share files in Messages"
              >
                <ExternalLink className="size-3.5" /> Open in Messages
              </button>
            ) : null}
          </header>
          {error ? (
            <StateView state="error" title="Couldn’t open this chat" description={error} />
          ) : null}
          <div
            ref={list}
            onScroll={(e) => {
              const el = e.currentTarget;
              atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
            }}
            className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-4 py-3"
          >
            {info && !messages.length ? (
              <div className="m-auto max-w-xs text-center text-body text-text-muted">
                Say hi to the other {game.title} players: tips, scores and rematches go here.
              </div>
            ) : null}
            {messages.map((m) => {
              const mine = m.senderId === me;
              if (m.messageType === 'system')
                return (
                  <div key={m.clientMessageId} className="text-center text-meta text-text-subtle">
                    {m.content.text}
                  </div>
                );
              const reply = m.replyToMessageId ? byId.get(m.replyToMessageId) : null;
              const rank = rankOf.get(m.senderId);
              return (
                <div
                  key={m.clientMessageId}
                  className={cn('group flex gap-2', mine && 'flex-row-reverse')}
                  data-testid="game-chat-message"
                >
                  <div className="relative size-8 shrink-0 self-start">
                    <Avatar
                      size="sm"
                      name={nameOf(m.senderId, directory)}
                      src={avatarOf(m.senderId, directory)}
                      userId={m.senderId}
                    />
                  </div>
                  <div className={cn('flex max-w-[78%] flex-col', mine && 'items-end')}>
                    <div className="flex items-center gap-1.5 text-meta text-text-muted">
                      <span className="font-semibold text-text">
                        {mine ? (
                          'You'
                        ) : (
                          <PersonLink userId={m.senderId} name={nameOf(m.senderId, directory)} />
                        )}
                      </span>
                      {rank ? (
                        <span className="rounded-full bg-amber-500/15 px-1.5 font-semibold text-amber-600">
                          #{rank}
                        </span>
                      ) : null}
                      <span>
                        {formatTime(m.createdAt ?? new Date(m.localCreatedAt).toISOString())}
                      </span>
                      {m.editedAt ? <span>· edited</span> : null}
                    </div>
                    <div
                      className={cn(
                        'rounded-2xl px-3 py-2 text-body',
                        mine ? 'bg-accent text-accent-fg' : 'bg-surface-raised',
                        m.deletedAt && 'italic opacity-60',
                      )}
                    >
                      {reply ? (
                        <div className="mb-1 border-l-2 border-current/40 pl-2 text-meta opacity-80">
                          <PersonLink
                            userId={reply.senderId}
                            name={nameOf(reply.senderId, directory)}
                          />
                          : {reply.deletedAt ? 'deleted message' : reply.content.text.slice(0, 80)}
                        </div>
                      ) : null}
                      {m.deletedAt ? (
                        'This message was deleted'
                      ) : (
                        <MentionText text={m.content.text} />
                      )}
                    </div>
                    {m.reactions?.length ? (
                      <div className="mt-0.5 flex flex-wrap gap-1">
                        {m.reactions.map((r) => (
                          <button
                            key={r.emoji}
                            type="button"
                            onClick={() => react(m, r.emoji)}
                            className={cn(
                              'rounded-full border px-1.5 text-meta',
                              r.userIds.includes(me)
                                ? 'border-accent bg-accent-soft'
                                : 'border-border',
                            )}
                          >
                            {r.emoji} {r.count}
                          </button>
                        ))}
                      </div>
                    ) : null}
                    {!m.deletedAt && m.messageId ? (
                      <div className="relative mt-0.5 flex gap-0.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                        <IconBtn
                          label="React"
                          onClick={() =>
                            setPicker(picker === m.clientMessageId ? null : m.clientMessageId)
                          }
                        >
                          <SmilePlus />
                        </IconBtn>
                        <IconBtn
                          label="Reply"
                          onClick={() => {
                            setReplyTo(m);
                            box.current?.focus();
                          }}
                        >
                          <CornerUpLeft />
                        </IconBtn>
                        {mine ? (
                          <IconBtn label="Delete for everyone" onClick={() => void remove(m)}>
                            <Trash2 />
                          </IconBtn>
                        ) : (
                          <>
                            <IconBtn label="Report" onClick={() => setReporting(m)}>
                              <Flag />
                            </IconBtn>
                            <IconBtn
                              label="Mute this player"
                              onClick={() => void setMute(m.senderId, true)}
                            >
                              <VolumeX />
                            </IconBtn>
                          </>
                        )}
                        {picker === m.clientMessageId ? (
                          <div className="absolute bottom-7 z-10 flex gap-1 rounded-full border border-border bg-surface px-2 py-1 shadow-md">
                            {QUICK.map((e) => (
                              <button
                                key={e}
                                type="button"
                                onClick={() => react(m, e)}
                                className="text-lg hover:scale-125"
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
          {info?.muted.length ? (
            <div className="flex flex-wrap items-center gap-1 border-t border-border px-4 py-1.5 text-meta text-text-muted">
              Muted:
              {info.muted.map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => void setMute(u, false)}
                  className="inline-flex items-center gap-1 rounded-full bg-surface-raised px-2 py-0.5 hover:text-text"
                >
                  <Volume2 className="size-3" />{' '}
                  <PersonLink userId={u} name={nameOf(u, directory)} />
                </button>
              ))}
            </div>
          ) : null}
          <div className="flex h-7 items-end px-4">
            <TypingBubble people={typingPeople} />
          </div>
          {replyTo ? (
            <div className="mx-4 flex items-center gap-2 rounded-lg bg-surface-raised px-3 py-1.5 text-meta">
              <CornerUpLeft className="size-3.5" />
              <span className="flex-1 truncate">
                Replying to{' '}
                <PersonLink userId={replyTo.senderId} name={nameOf(replyTo.senderId, directory)} />:{' '}
                {replyTo.content.text}
              </span>
              <button type="button" aria-label="Cancel reply" onClick={() => setReplyTo(null)}>
                <X className="size-3.5" />
              </button>
            </div>
          ) : null}
          <form
            className="relative flex items-end gap-2 border-t border-border p-3"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            {suggestions.length ? (
              <div className="absolute bottom-full left-3 z-10 mb-1 w-64 overflow-hidden rounded-xl border border-border bg-surface shadow-lg">
                {suggestions.map((d) => (
                  <button
                    key={d.userId}
                    type="button"
                    onClick={() => mention(d.userId, d.displayName)}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-body hover:bg-surface-raised"
                  >
                    <Avatar
                      size="xs"
                      name={d.displayName}
                      src={avatarUrl(d.avatarUrl)}
                      userId={d.userId}
                    />
                    <PersonLink userId={d.userId} name={d.displayName} />
                  </button>
                ))}
              </div>
            ) : null}
            <EmojiButton inputRef={box} value={text} onChange={setText} maxLength={4000} />
            <textarea
              {...EXTENSION_OPT_OUT}
              ref={box}
              value={text}
              rows={1}
              maxLength={4000}
              disabled={!cid}
              placeholder={cid ? `Message ${game.title} players… (@ to mention)` : 'Opening…'}
              onChange={(e) => {
                setText(e.target.value);
                if (e.target.value.trim()) typing.ping();
                else typing.stop();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !suggestions.length) {
                  e.preventDefault();
                  void send();
                }
              }}
              aria-label={`Message ${game.title} players`}
              className="max-h-28 min-h-10 flex-1 resize-none rounded-xl border border-border bg-surface px-3 py-2 text-body focus:border-accent focus:outline-none"
            />
            <button
              type="submit"
              disabled={!text.trim() || !cid}
              aria-label="Send"
              className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-fg disabled:opacity-40"
            >
              <SendHorizontal className="size-4" />
            </button>
          </form>
        </div>
        {reporting ? (
          <ReportDialog
            message={reporting}
            onClose={() => setReporting(null)}
            onSend={async (reason, note) => {
              await api.reportChat(game.id, { messageId: reporting.messageId!, reason, note });
              toast({ title: 'Thanks. Your workspace admins will review it.' });
              setReporting(null);
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function IconBtn({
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

export function MentionText({ text }: { text: string }) {
  const parts = text.split(/(@[\p{L}\p{N}._-]+(?: [\p{Lu}][\p{L}]+)?)/u);
  return (
    <span className="whitespace-pre-wrap break-words">
      {parts.map((p, i) =>
        p.startsWith('@') ? (
          <span key={i} className="font-semibold underline decoration-dotted">
            {p}
          </span>
        ) : (
          <React.Fragment key={i}>{p}</React.Fragment>
        ),
      )}
    </span>
  );
}

export function ReportDialog({
  message,
  onClose,
  onSend,
}: {
  message: LocalMessage;
  onClose: () => void;
  onSend: (reason: (typeof REASONS)[number][0], note?: string) => Promise<void>;
}) {
  const [reason, setReason] = React.useState<(typeof REASONS)[number][0]>('abuse');
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Report this message">
        <div className="flex flex-col gap-3">
          <blockquote className="rounded-lg bg-surface-raised p-2 text-body">
            {message.content.text}
          </blockquote>
          {REASONS.map(([id, label]) => (
            <label key={id} className="flex items-center gap-2 text-body">
              <input type="radio" checked={reason === id} onChange={() => setReason(id)} /> {label}
            </label>
          ))}
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            placeholder="Anything admins should know (optional)"
            className="min-h-16 rounded-lg border border-border bg-surface p-2 text-body"
          />
          {error ? <div className="text-meta text-danger">{error}</div> : null}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="rounded-lg px-3 py-2 text-label">
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                onSend(reason, note.trim() || undefined)
                  .catch((e: Error) => setError(e.message))
                  .finally(() => setBusy(false));
              }}
              className="rounded-lg bg-danger px-3 py-2 text-label font-semibold text-white disabled:opacity-50"
            >
              Report
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
