'use client';
import * as React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  BarChart3,
  Check,
  CheckCheck,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Gift,
  Headset,
  Paintbrush,
  Paperclip,
  Plus,
  Reply,
  SendHorizontal,
  SmilePlus,
  Sticker,
  X,
} from 'lucide-react';
import {
  PANEL_MAX_FILE_BYTES,
  PANEL_SUPPORT_TEXT_MAX,
  SUPPORT_FILE_TYPES,
  greetingOf,
  stickerById,
  supportFileType,
  supportLine,
  type SendSupportPoll,
  type SupportChat,
  type SupportExtra,
  type SupportFile,
  type SupportMessage,
  type SupportPoll,
  type SupportThread,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Input, StateView, Switch, cn } from '@sampledge/ui';
import { apiUpload } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toApiUrl } from '@/lib/config';
import { useChatLook } from '@/lib/chat-theme';
import { useConnectApi } from '@/lib/connect';
import { AvatarStickerView, StickerDialog, StickerView } from '../avatar/stickers';
import { TextWithSigns } from '../security/link-safety';
import { openAppearanceStudio } from '../workspace/appearance-studio';
import { ChatBackdrop } from '../workspace/chat-background';
import { withReadyLine } from '@sampledge/contracts';
import { ReadyButton, ReadyStrip } from '../ready-lines/ready-lines';
import { EmojiButton } from '../workspace/emoji-picker';
import { GreetingCardView, GreetingComposerDialog } from '../workspace/greetings';
import { QUICK_REACTIONS } from '../workspace/message-parts';

/**
 * The chat with the panel's own team (docs/panel-network.md → Support chat). It is there for
 * everybody who can open SampConnect, also for teens and before joining; the team answers in MADP.
 */
const LIST_MS = 45_000;
const OPEN_MS = 8_000;
const visible = () => document.visibilityState === 'visible';
/** What the look of this chat is kept under, beside the looks of the member's other chats. */
export const supportLookId = (panel: string) => `support-${panel}`;
const sizeText = (n: number) =>
  n < 1024 * 1024
    ? `${Math.max(1, Math.round(n / 1024))} KB`
    : `${(n / 1024 / 1024).toFixed(1)} MB`;

/** The member's support chats, one for each of their panels, and what is new in them. */
export function useSupportChats(on: boolean) {
  const api = useConnectApi();
  const [chats, setChats] = React.useState<SupportChat[]>([]);
  const reload = React.useCallback(() => {
    if (!on) return;
    // Without an answer the last one stays; the chat itself says when something is wrong.
    void api<SupportChat[]>('GET', 'support').then(setChats, () => undefined);
  }, [api, on]);
  React.useEffect(() => {
    reload();
    const id = setInterval(() => visible() && reload(), LIST_MS);
    window.addEventListener('focus', reload);
    return () => {
      clearInterval(id);
      window.removeEventListener('focus', reload);
    };
  }, [reload]);
  return { chats, reload, unread: chats.reduce((n, c) => n + c.unread, 0) };
}

function TeamBadge({ size = 'md' }: { size?: 'md' | 'lg' }) {
  return (
    <span
      aria-hidden
      className={cn(
        'relative grid shrink-0 place-items-center rounded-full bg-[linear-gradient(135deg,#0F6B4F,#0EA5A0)] text-white ring-2 ring-[#F5B83D] ring-offset-2 ring-offset-surface',
        size === 'lg' ? 'size-16' : 'size-10',
      )}
    >
      <Headset className={size === 'lg' ? 'size-8' : 'size-5'} />
    </span>
  );
}

const lastLine = (c: SupportChat) =>
  c.last
    ? `${c.last.from === 'member' ? 'You: ' : ''}${c.last.text}`
    : 'Ask a question. We are here for you.';

/** The team at the top of Messages. */
export function SupportRows({
  chats,
  active,
  onOpen,
}: {
  chats: SupportChat[];
  active: string | null;
  onOpen: (panel: string) => void;
}) {
  if (!chats.length) return null;
  return (
    <ul aria-label="Support" className="mb-2 flex flex-col gap-1.5 px-1 pt-1">
      {chats.map((c) => (
        <li key={c.panel}>
          <button
            type="button"
            data-testid="support-row"
            aria-current={active === c.panel ? 'true' : undefined}
            onClick={() => onOpen(c.panel)}
            className={cn(
              'flex w-full items-center gap-3 rounded-2xl border bg-[linear-gradient(110deg,color-mix(in_srgb,#0EA5A0_14%,transparent),color-mix(in_srgb,#F5B83D_14%,transparent))] p-3 text-start transition-shadow hover:shadow-md',
              active === c.panel ? 'border-accent' : 'border-border',
            )}
          >
            <TeamBadge />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-label font-semibold text-text">{c.name}</span>
              <span
                className={cn(
                  'block truncate text-meta',
                  c.unread ? 'font-semibold text-text' : 'text-text-muted',
                )}
              >
                {lastLine(c)}
              </span>
            </span>
            {c.unread ? (
              <span className="grid h-5 min-w-5 place-items-center rounded-full bg-badge px-1.5 text-[11px] font-semibold text-badge-fg">
                {c.unread}
                <span className="sr-only"> new</span>
              </span>
            ) : (
              <ChevronRight
                className="size-4 shrink-0 text-text-subtle rtl:-scale-x-100"
                aria-hidden
              />
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

function useFileUrl(panel: string, file: SupportFile, on: boolean) {
  const { getAccessToken } = useAuth();
  const [url, setUrl] = React.useState<string | null>(null);
  const get = React.useCallback(async () => {
    const token = await getAccessToken();
    const r = await fetch(toApiUrl(`/v1/connect/support/${panel}/files/${file.fileId}`), {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
    if (!r.ok) throw new Error('This file could not load');
    return URL.createObjectURL(await r.blob());
  }, [getAccessToken, panel, file.fileId]);
  React.useEffect(() => {
    if (!on) return;
    let made: string | null = null;
    let gone = false;
    void get().then(
      (u) => {
        made = u;
        if (gone) URL.revokeObjectURL(u);
        else setUrl(u);
      },
      () => undefined,
    );
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [get, on]);
  return { url, get };
}

function FileInChat({ panel, file, mine }: { panel: string; file: SupportFile; mine: boolean }) {
  const picture = file.mimeType.startsWith('image/');
  const { url, get } = useFileUrl(panel, file, picture);
  const [failed, setFailed] = React.useState(false);
  const save = async () => {
    try {
      const u = await get();
      const a = document.createElement('a');
      a.href = u;
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(u), 10_000);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };
  return (
    <div className="flex flex-col gap-1.5">
      {picture ? (
        url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={url}
            alt={file.name}
            className="max-h-64 w-auto max-w-full rounded-xl object-contain"
          />
        ) : (
          <span className="block h-32 w-48 max-w-full animate-pulse rounded-xl bg-black/10" />
        )
      ) : null}
      <button
        type="button"
        onClick={() => void save()}
        aria-label={`Save ${file.name}`}
        className={cn(
          'flex min-h-11 min-w-0 items-center gap-2 rounded-xl px-3 text-start text-meta',
          mine ? 'bg-white/15 hover:bg-white/25' : 'bg-surface hover:bg-surface-sunken',
        )}
      >
        <FileText className="size-4 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 truncate">{file.name}</span>
        <span className="shrink-0">{sizeText(file.size)}</span>
        <Download className="size-4 shrink-0" aria-hidden />
      </button>
      {failed ? <span className="text-meta">This file could not load. Try again.</span> : null}
    </div>
  );
}

interface Draft {
  text: string;
  file?: File | null;
  extra?: SupportExtra;
  poll?: SendSupportPoll;
}
interface Sending extends SupportMessage {
  failed?: string;
  retry: Draft & { clientId: string; fileId: string | null; replyTo: string | null };
}
const day = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

/** Words with their web addresses as links. */
function Words({ text }: { text: string }) {
  return text.split(/(https:\/\/[^\s<>"]+[^\s<>".,;:!?)])/).map((part, i) =>
    i % 2 ? (
      <a
        key={i}
        href={part}
        target="_blank"
        rel="noopener noreferrer nofollow"
        className="break-all underline underline-offset-2"
      >
        {part}
      </a>
    ) : (
      <TextWithSigns key={i} text={part} />
    ),
  );
}

/** The chat in the look the member chose for it: a theme, colours or their own photo. */
function OwnLook({ panel, children }: { panel: string; children: React.ReactNode }) {
  const look = useChatLook(supportLookId(panel));
  return (
    <div
      data-testid="support-look"
      data-chat-theme={look.choice}
      data-chat-picture={look.picture || look.style.rich ? 'on' : undefined}
      data-chat-animated={look.style.animated}
      className={cn(
        'relative flex min-h-0 flex-1 flex-col overflow-hidden',
        // Their own colours for the messages too, once they chose a theme.
        look.choice !== 'app' &&
          '[&_[data-mine]]:bg-bubble-own [&_[data-mine]]:bg-none [&_[data-mine]]:text-bubble-own-fg [&_[data-theirs]]:bg-bubble-other [&_[data-theirs]]:text-bubble-other-fg [&_[data-note]]:rounded-full [&_[data-note]]:bg-surface/85 [&_[data-note]]:px-2',
      )}
      style={look.css}
    >
      {look.picture ? <ChatBackdrop url={look.picture.url} adjust={look.picture.adjust} /> : null}
      {children}
    </div>
  );
}
const PlainLook = ({ children }: { panel: string; children: React.ReactNode }) => children;

function PollInChat({
  poll,
  asked,
  mine,
  onVote,
}: {
  poll: SupportPoll;
  /** The member is the one to answer. */
  asked: boolean;
  mine: boolean;
  onVote: (options: number[]) => void;
}) {
  const pick = (n: number) => {
    const on = poll.chosen.includes(n);
    onVote(
      poll.multiple
        ? on
          ? poll.chosen.filter((x) => x !== n)
          : [...poll.chosen, n]
        : on
          ? []
          : [n],
    );
  };
  return (
    <div className="min-w-56" data-testid="support-poll">
      <p className="flex items-start gap-2 font-semibold">
        <BarChart3 className="mt-1 size-4 shrink-0" aria-hidden />
        <span className="min-w-0 break-words">{poll.question}</span>
      </p>
      <ul
        role={poll.multiple ? 'group' : 'radiogroup'}
        aria-label={poll.question}
        className="mt-2 flex flex-col gap-1.5"
      >
        {poll.options.map((o, n) => {
          const on = poll.chosen.includes(n);
          return (
            <li key={o}>
              <button
                type="button"
                role={poll.multiple ? 'checkbox' : 'radio'}
                aria-checked={on}
                disabled={!asked}
                onClick={() => pick(n)}
                className={cn(
                  'flex min-h-11 w-full items-center gap-2 rounded-xl border px-3 text-start text-label font-normal',
                  mine ? 'border-white/40' : 'border-border bg-surface',
                  on && (mine ? 'bg-white/25' : 'border-accent bg-accent-soft'),
                  asked && 'hover:border-accent',
                )}
              >
                <span
                  className={cn(
                    'grid size-4 shrink-0 place-items-center border border-current',
                    poll.multiple ? 'rounded-sm' : 'rounded-full',
                  )}
                >
                  {on ? <Check className="size-3" aria-hidden /> : null}
                </span>
                <span className="min-w-0 break-words">{o}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {asked || poll.chosen.length ? null : (
        <p className="mt-1.5 text-meta opacity-80">The team has not answered yet.</p>
      )}
    </div>
  );
}

function PollDialog({
  open,
  onOpenChange,
  onSend,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSend: (p: SendSupportPoll) => void;
}) {
  const [question, setQuestion] = React.useState('');
  const [options, setOptions] = React.useState(['', '']);
  const [multiple, setMultiple] = React.useState(false);
  const filled = options.map((o) => o.trim()).filter(Boolean);
  const twice = new Set(filled.map((o) => o.toLowerCase())).size !== filled.length;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Ask with answers to choose" description="The team picks one of them.">
        <form
          className="mt-4 flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            onSend({ question: question.trim(), options: filled, multiple });
            setQuestion('');
            setOptions(['', '']);
            onOpenChange(false);
          }}
        >
          <Input
            aria-label="Question"
            placeholder="Your question"
            value={question}
            maxLength={300}
            onChange={(e) => setQuestion(e.target.value)}
          />
          {options.map((o, i) => (
            <Input
              key={i}
              aria-label={`Answer ${i + 1}`}
              placeholder={`Answer ${i + 1}`}
              value={o}
              maxLength={200}
              onChange={(e) => setOptions(options.map((x, k) => (k === i ? e.target.value : x)))}
            />
          ))}
          {options.length < 6 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="self-start"
              onClick={() => setOptions([...options, ''])}
            >
              <Plus /> Another answer
            </Button>
          ) : null}
          <span className="flex items-center gap-3 text-label font-normal text-text">
            <Switch label="More than one answer" checked={multiple} onChange={setMultiple} />
            More than one answer
          </span>
          {twice ? <p className="text-meta text-danger">Each answer can be there once.</p> : null}
          <Button type="submit" disabled={!question.trim() || filled.length < 2 || twice}>
            Send
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const TOOL =
  'grid size-10 shrink-0 place-items-center rounded-full text-text-muted hover:bg-accent-soft hover:text-accent';

export function SupportChatView({
  chat,
  onBack,
  onChanged,
  member,
}: {
  /**
   * Inside the whole app, for somebody who joined: also stickers, greeting cards and a look of the
   * chat's own. Their name signs the cards.
   */
  member?: { name: string; onCreateAvatar?: () => void };
  chat: SupportChat;
  /** Always there on a phone; on a computer the list stays beside the chat. */
  onBack?: () => void;
  onChanged: () => void;
}) {
  const api = useConnectApi();
  const { getAccessToken } = useAuth();
  const reduce = useReducedMotion();
  const { panel } = chat;
  const Look = member ? OwnLook : PlainLook;
  const [thread, setThread] = React.useState<SupportThread | null>(null);
  const [older, setOlder] = React.useState<SupportMessage[]>([]);
  const [before, setBefore] = React.useState<string | null | undefined>(undefined);
  const [sending, setSending] = React.useState<Sending[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [text, setText] = React.useState('');
  const [file, setFile] = React.useState<File | null>(null);
  const [note, setNote] = React.useState<string | null>(null);
  const [dragging, setDragging] = React.useState(false);
  const [dialog, setDialog] = React.useState<'sticker' | 'greeting' | 'poll' | null>(null);
  const [reacting, setReacting] = React.useState<string | null>(null);
  const [answering, setAnswering] = React.useState<SupportMessage | null>(null);
  const end = React.useRef<HTMLDivElement>(null);
  const box = React.useRef<HTMLTextAreaElement>(null);
  const pick = React.useRef<HTMLInputElement>(null);
  const changed = React.useRef(onChanged);
  changed.current = onChanged;

  const load = React.useCallback(async () => {
    try {
      const t = await api<SupportThread>('GET', `support/${panel}`);
      setThread(t);
      setBefore((b) => (b === undefined ? t.before : b));
      setError(null);
      if (t.unread) changed.current();
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api, panel]);
  React.useEffect(() => {
    void load();
    const id = setInterval(() => visible() && void load(), OPEN_MS);
    return () => clearInterval(id);
  }, [load]);

  const known = new Set((thread?.messages ?? []).map((m) => m.messageId));
  const messages = [...older.filter((m) => !known.has(m.messageId)), ...(thread?.messages ?? [])];
  // Ready-made messages (docs/ready-messages.md): open by themselves until the first question.
  const [ideas, setIdeas] = React.useState<boolean | null>(null);
  const firstTime = !!thread && !sending.length && !messages.some((m) => m.from === 'member');
  const showIdeas = ideas ?? firstTime;
  const waiting = sending.filter((s) => !known.has(s.messageId));
  const newest = (waiting.at(-1) ?? messages.at(-1))?.messageId;
  React.useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [newest]);

  const choose = (f: File | null | undefined) => {
    if (!f) return;
    if (f.size > PANEL_MAX_FILE_BYTES)
      return setNote(`“${f.name}” is ${sizeText(f.size)}. Files can be up to 1 MB.`);
    if (!f.size) return setNote('This file is empty.');
    if (!supportFileType(f.name))
      return setNote('You can add a picture, PDF, Word, Excel or text file.');
    setNote(null);
    setFile(f);
    box.current?.focus();
  };

  const deliver = async (s: Sending) => {
    const { retry } = s;
    try {
      if (retry.file && !retry.fileId)
        retry.fileId = (
          await apiUpload<SupportFile>(
            'POST',
            `/v1/connect/support/${panel}/files?name=${encodeURIComponent(retry.file.name)}`,
            new Blob([retry.file], { type: 'application/octet-stream' }),
            await getAccessToken(),
          )
        ).fileId;
      const m = await api<SupportMessage>('POST', `support/${panel}`, {
        clientId: retry.clientId,
        text: retry.text,
        fileId: retry.fileId,
        extra: retry.extra,
        poll: retry.poll,
        replyTo: retry.replyTo,
      });
      setSending((all) =>
        all.map((x) => (x.retry === retry ? { ...x, ...m, failed: undefined } : x)),
      );
      await load();
      changed.current();
    } catch (e) {
      setSending((all) =>
        all.map((x) => (x.retry === retry ? { ...x, failed: (e as Error).message } : x)),
      );
    }
  };
  const put = (d: Draft) => {
    const clientId = crypto.randomUUID();
    const s: Sending = {
      messageId: clientId,
      from: 'member',
      text: d.text,
      file: null,
      at: new Date().toISOString(),
      extra: d.extra,
      poll: d.poll ? { multiple: false, ...d.poll, chosen: [] } : undefined,
      retry: { ...d, clientId, fileId: null, replyTo: answering?.messageId ?? null },
    };
    setSending((all) => [...all, s]);
    setAnswering(null);
    setNote(null);
    void deliver(s);
  };
  const send = () => {
    const words = text.trim();
    if (!words && !file) return;
    put({ text: words, file });
    setText('');
    setFile(null);
  };
  /** A reaction or an answer to a poll: shown at once, and as the server has it a moment later. */
  const mark = async (
    m: SupportMessage,
    what: 'reaction' | 'vote',
    body: object,
    now: Partial<SupportMessage>,
  ) => {
    const show = (list: SupportMessage[]) =>
      list.map((x) => (x.messageId === m.messageId ? { ...x, ...now } : x));
    setThread((t) => t && { ...t, messages: show(t.messages) });
    setOlder(show);
    try {
      await api('PUT', `support/${panel}/messages/${m.messageId}/${what}`, body);
    } catch (e) {
      setNote((e as Error).message);
      void load();
    }
  };
  const react = (m: SupportMessage, emoji: string) => {
    setReacting(null);
    const next = m.reactions?.member === emoji ? null : emoji;
    void mark(
      m,
      'reaction',
      { emoji: next },
      { reactions: { ...m.reactions, member: next ?? undefined } },
    );
  };
  const again = (s: Sending) => {
    setSending((all) => all.map((x) => (x.retry === s.retry ? { ...x, failed: undefined } : x)));
    void deliver(s);
  };

  let shown = '';
  const divider = (iso: string) => {
    const d = day(iso);
    if (d === shown) return null;
    shown = d;
    return (
      <p className="my-2 text-center text-meta text-text-subtle">
        <span className="rounded-full bg-surface-raised px-3 py-1">{d}</span>
      </p>
    );
  };
  const lastMine = messages.filter((m) => m.from === 'member').at(-1);
  const bubble = (m: SupportMessage, s?: Sending) => {
    const mine = m.from === 'member';
    const pending = s && s.messageId === s.retry.clientId;
    // A sticker or a card is drawn on its own, without a bubble.
    const art =
      m.extra?.kind === 'sticker' ? (
        <StickerView sticker={stickerById(m.extra.sticker.id)!} pending={pending} />
      ) : m.extra?.kind === 'avatar' ? (
        <AvatarStickerView sticker={m.extra.avatarSticker} pending={pending} />
      ) : m.extra?.kind === 'greeting' ? (
        <GreetingCardView
          card={greetingOf({ metadata: { greeting: m.extra.card } }) ?? m.extra.card}
          text={m.text}
          from={member?.name}
          pending={pending}
        />
      ) : null;
    const marks = [m.reactions?.team, m.reactions?.member].filter((x) => !!x);
    return (
      <React.Fragment key={s?.retry.clientId ?? m.messageId}>
        {divider(m.at)}
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 10, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          className={cn('flex w-full flex-col gap-1', mine ? 'items-end' : 'items-start')}
        >
          {mine ? null : (
            <span data-note className="px-1 text-meta font-semibold text-text-muted">
              {chat.name}
            </span>
          )}
          <div
            className={cn('group/msg flex w-full items-center gap-1', mine && 'flex-row-reverse')}
          >
            {art ?? (
              <div
                {...(mine ? { 'data-mine': '' } : { 'data-theirs': '' })}
                className={cn(
                  'max-w-[min(85%,34rem)] rounded-3xl px-4 py-2.5 text-body shadow-sm',
                  mine
                    ? 'rounded-ee-md bg-[linear-gradient(120deg,#0B5A43,#0B6B62)] text-white'
                    : 'rounded-es-md border border-border bg-surface-raised text-text',
                )}
              >
                {m.replyTo ? (
                  <span className="mb-1.5 block border-s-2 border-current ps-2 text-meta opacity-80">
                    <span className="block font-semibold">
                      {m.replyTo.from === 'member' ? 'You' : chat.name}
                    </span>
                    <span className="line-clamp-2 break-words">{m.replyTo.text}</span>
                  </span>
                ) : null}
                {m.poll ? (
                  <PollInChat
                    poll={m.poll}
                    asked={!mine}
                    mine={mine}
                    onVote={(options) =>
                      void mark(m, 'vote', { options }, { poll: { ...m.poll!, chosen: options } })
                    }
                  />
                ) : null}
                {m.file ? <FileInChat panel={panel} file={m.file} mine={mine} /> : null}
                {s?.retry.file && !m.file ? (
                  <span className="flex items-center gap-2 text-meta">
                    <Paperclip className="size-4" aria-hidden /> {s.retry.file.name}
                  </span>
                ) : null}
                {m.text ? (
                  <p dir="auto" className={cn('whitespace-pre-wrap break-words', m.file && 'mt-2')}>
                    <Words text={m.text} />
                  </p>
                ) : null}
                {m.link ? (
                  <a
                    href={m.link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-label font-semibold text-accent-fg"
                  >
                    {m.link.label} <ExternalLink className="size-4" aria-hidden />
                  </a>
                ) : null}
              </div>
            )}
            {pending || s?.failed ? null : (
              <span className="relative flex shrink-0 opacity-60 transition-opacity focus-within:opacity-100 group-hover/msg:opacity-100">
                <button
                  type="button"
                  aria-label="React"
                  aria-expanded={reacting === m.messageId}
                  onClick={() => setReacting((r) => (r === m.messageId ? null : m.messageId))}
                  className="grid size-8 place-items-center rounded-full bg-surface/70 text-text-muted hover:text-text"
                >
                  <SmilePlus className="size-4" aria-hidden />
                </button>
                <button
                  type="button"
                  aria-label="Reply to this message"
                  onClick={() => {
                    setAnswering(m);
                    box.current?.focus();
                  }}
                  className="ms-0.5 grid size-8 place-items-center rounded-full bg-surface/70 text-text-muted hover:text-text"
                >
                  <Reply className="size-4 rtl:-scale-x-100" aria-hidden />
                </button>
              </span>
            )}
          </div>
          {reacting === m.messageId ? (
            <span
              role="group"
              aria-label="Choose a reaction"
              className="flex gap-0.5 rounded-full border border-border bg-surface p-1 shadow-md"
            >
              {QUICK_REACTIONS.map((e) => (
                <button
                  key={e}
                  type="button"
                  aria-label={`React with ${e}`}
                  aria-pressed={m.reactions?.member === e}
                  onClick={() => react(m, e)}
                  className="grid size-10 place-items-center rounded-full text-[20px] hover:bg-accent-soft aria-pressed:bg-accent-soft"
                >
                  {e}
                </button>
              ))}
            </span>
          ) : null}
          {marks.length ? (
            <span
              data-testid="support-reactions"
              className="-mt-1.5 rounded-full border border-border bg-surface px-2 py-0.5 text-label shadow-sm"
            >
              {marks.join(' ')}
            </span>
          ) : null}
          <span data-note className="flex items-center gap-1 px-1 text-[11.5px] text-text-subtle">
            {s?.failed ? (
              <button
                type="button"
                onClick={() => again(s)}
                className="min-h-9 text-start font-semibold text-danger underline"
              >
                Not sent: {s.failed} Try again
              </button>
            ) : pending ? (
              'Sending…'
            ) : (
              <>
                {new Date(m.at).toLocaleTimeString(undefined, {
                  hour: 'numeric',
                  minute: '2-digit',
                })}
                {m === lastMine && thread?.seenAt && thread.seenAt >= m.at ? (
                  <>
                    <CheckCheck className="size-3.5 text-accent" aria-hidden /> Seen
                  </>
                ) : null}
              </>
            )}
          </span>
        </motion.div>
      </React.Fragment>
    );
  };

  return (
    <section
      aria-label={chat.name}
      data-testid="support-chat"
      className="relative flex h-full min-h-0 w-full min-w-0 flex-1 flex-col bg-bg"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        choose(e.dataTransfer.files[0]);
      }}
    >
      <header className="flex shrink-0 items-center gap-3 border-b border-border bg-surface px-3 py-2.5 sm:px-5">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="grid size-10 shrink-0 place-items-center rounded-full text-text-muted hover:bg-surface-raised"
          >
            <ArrowLeft className="size-5 rtl:-scale-x-100" aria-hidden />
          </button>
        ) : null}
        <TeamBadge />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-h3 text-text">{chat.name}</h2>
          <p className="truncate text-meta text-text-muted">
            Only you and the team can read this chat
          </p>
        </div>
        {member ? (
          <button
            type="button"
            data-testid="support-theme"
            aria-label="Background and theme of this chat"
            title="Background and theme of this chat"
            onClick={() =>
              openAppearanceStudio({ section: 'chat', conversationId: supportLookId(panel) })
            }
            className={TOOL}
          >
            <Paintbrush className="size-5" aria-hidden />
          </button>
        ) : null}
      </header>
      <Look panel={panel}>
        <div className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 py-4 sm:px-6">
          {error && !thread ? (
            <StateView
              state="error"
              title="This chat could not load"
              description={error}
              action={<Button onClick={() => void load()}>Try again</Button>}
            />
          ) : !thread ? (
            <StateView state="loading" title="Opening the chat" />
          ) : (
            <div
              className="mx-auto flex min-h-full max-w-3xl flex-col justify-end gap-2"
              role="log"
            >
              {before ? (
                <Button
                  size="sm"
                  variant="secondary"
                  className="mx-auto"
                  onClick={() =>
                    void api<SupportThread>(
                      'GET',
                      `support/${panel}?before=${encodeURIComponent(before)}`,
                    ).then(
                      (t) => {
                        setOlder((o) => [...t.messages, ...o]);
                        setBefore(t.before);
                      },
                      (e: Error) => setNote(e.message),
                    )
                  }
                >
                  Show earlier messages
                </Button>
              ) : null}
              {!messages.length && !waiting.length ? (
                <motion.div
                  initial={reduce ? false : { opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="my-auto flex flex-col items-center gap-3 py-6 text-center"
                >
                  <TeamBadge size="lg" />
                  <p className="font-display text-h2 text-text">Hello! How can we help?</p>
                  <p className="max-w-md text-body text-text-muted">
                    Write your question and add a picture or file if it helps. The answer comes
                    here, and the bell of your dashboard tells you.
                  </p>
                </motion.div>
              ) : null}
              {messages.map((m) => bubble(m))}
              {waiting.map((s) => bubble(s, s))}
              {thread.state === 'closed' && !waiting.length ? (
                <p
                  className="my-2 text-center text-meta text-text-muted"
                  data-testid="support-solved"
                >
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-raised px-3 py-1">
                    <CheckCheck className="size-4 text-success" aria-hidden /> Resolved. Write again
                    to open it.
                  </span>
                </p>
              ) : null}
              <div ref={end} />
            </div>
          )}
        </div>
      </Look>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
        className="shrink-0 border-t border-border bg-surface px-3 pb-[calc(0.6rem+env(safe-area-inset-bottom))] pt-2.5 sm:px-6"
      >
        <div className="mx-auto max-w-3xl">
          <div role="status">
            {note ? (
              <p className="mb-2 rounded-xl bg-danger/10 px-3 py-2 text-label font-normal text-text">
                {note}
              </p>
            ) : null}
          </div>
          <AnimatePresence initial={false}>
            {file ? (
              <motion.p
                key="file"
                initial={reduce ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="mb-2 flex items-center gap-2 rounded-xl border border-border bg-surface-raised ps-3 text-label font-normal text-text"
              >
                <Paperclip className="size-4 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{file.name}</span>
                <span className="shrink-0 text-meta text-text-muted">{sizeText(file.size)}</span>
                <button
                  type="button"
                  aria-label={`Remove ${file.name}`}
                  onClick={() => setFile(null)}
                  className="grid size-10 place-items-center rounded-xl hover:bg-surface-sunken"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </motion.p>
            ) : null}
          </AnimatePresence>
          {answering ? (
            <p className="mb-2 flex items-center gap-2 rounded-xl border-s-4 border-accent bg-surface-raised ps-3 text-meta text-text">
              <Reply className="size-4 shrink-0 text-accent rtl:-scale-x-100" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{supportLine(answering)}</span>
              <button
                type="button"
                aria-label="Don’t reply to this message"
                onClick={() => setAnswering(null)}
                className="grid size-10 place-items-center rounded-xl hover:bg-surface-sunken"
              >
                <X className="size-4" aria-hidden />
              </button>
            </p>
          ) : null}
          {showIdeas ? (
            <ReadyStrip
              place="support"
              className="mb-2"
              onPick={(line, lines) => {
                setText((now) => withReadyLine(now, line, lines).slice(0, PANEL_SUPPORT_TEXT_MAX));
                box.current?.focus();
              }}
              onSend={(line) => {
                setIdeas(false);
                if (text.trim() === line) setText('');
                put({ text: line });
              }}
              onClose={() => setIdeas(false)}
            />
          ) : null}
          <div className="flex items-end gap-2">
            <input
              ref={pick}
              type="file"
              hidden
              data-testid="support-file"
              accept={Object.keys(SUPPORT_FILE_TYPES)
                .map((x) => `.${x}`)
                .join(',')}
              onChange={(e) => {
                choose(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <textarea
              ref={box}
              dir="auto"
              rows={1}
              value={text}
              maxLength={PANEL_SUPPORT_TEXT_MAX}
              aria-label={`Message to ${chat.name}`}
              placeholder="Write your question…"
              onChange={(e) => setText(e.target.value)}
              onPaste={(e) => {
                const f = [...e.clipboardData.files][0];
                if (f) {
                  e.preventDefault();
                  choose(f);
                }
              }}
              onKeyDown={(e) => {
                const touch = window.matchMedia('(pointer: coarse)').matches;
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !touch) {
                  e.preventDefault();
                  send();
                }
              }}
              className="max-h-40 min-h-12 min-w-0 flex-1 resize-none rounded-3xl border border-border bg-surface-raised px-4 py-3 text-body text-text [field-sizing:content] placeholder:text-text-subtle focus-visible:outline-2 focus-visible:outline-accent"
            />
            <button
              type="submit"
              aria-label="Send"
              disabled={!text.trim() && !file}
              className="grid size-12 shrink-0 place-items-center rounded-full bg-accent text-accent-fg transition-transform hover:scale-105 disabled:opacity-40 motion-reduce:hover:scale-100"
            >
              <SendHorizontal className="size-5 rtl:-scale-x-100" aria-hidden />
            </button>
          </div>
          <div className="mt-1 flex items-center gap-0.5">
            <EmojiButton
              inputRef={box}
              value={text}
              onChange={setText}
              maxLength={PANEL_SUPPORT_TEXT_MAX}
              className={TOOL}
            />
            <ReadyButton open={showIdeas} onToggle={() => setIdeas(!showIdeas)} className={TOOL} />
            {(
              [
                ...(member
                  ? [
                      ['Stickers', Sticker, () => setDialog('sticker')],
                      ['Greeting card', Gift, () => setDialog('greeting')],
                    ]
                  : []),
                ['Poll', BarChart3, () => setDialog('poll')],
                ['Add a picture or file (up to 1 MB)', Paperclip, () => pick.current?.click()],
              ] as [string, typeof Gift, () => void][]
            ).map(([label, Icon, run]) => (
              <button
                key={label}
                type="button"
                aria-label={label}
                title={label}
                onClick={run}
                className={TOOL}
              >
                <Icon className="size-5" aria-hidden />
              </button>
            ))}
            <p className="ms-auto min-w-0 ps-2 text-end text-[11.5px] leading-tight text-text-subtle">
              Files up to 1 MB. No passwords or card numbers.
            </p>
          </div>
        </div>
      </form>
      {dragging ? (
        <div className="pointer-events-none absolute inset-3 z-10 grid place-items-center rounded-3xl border-2 border-dashed border-accent bg-surface/90 text-label text-text">
          Drop your picture or file here (up to 1 MB)
        </div>
      ) : null}
      <PollDialog
        open={dialog === 'poll'}
        onOpenChange={(o) => setDialog(o ? 'poll' : null)}
        onSend={(poll) => put({ text: '', poll })}
      />
      {member ? (
        <>
          <StickerDialog
            open={dialog === 'sticker'}
            onOpenChange={(o) => setDialog(o ? 'sticker' : null)}
            onCreateAvatar={member.onCreateAvatar}
            onSend={(_words, x) =>
              put({
                text: '',
                extra:
                  'sticker' in x
                    ? { kind: 'sticker', sticker: x.sticker }
                    : { kind: 'avatar', avatarSticker: x.avatarSticker },
              })
            }
          />
          <GreetingComposerDialog
            open={dialog === 'greeting'}
            onOpenChange={(o) => setDialog(o ? 'greeting' : null)}
            recipientName={chat.name}
            senderName={member.name}
            offline={false}
            onSend={(card, words) =>
              put({
                text: words.slice(0, PANEL_SUPPORT_TEXT_MAX),
                extra: { kind: 'greeting', card },
              })
            }
          />
        </>
      ) : null}
    </section>
  );
}

/** For a screen of its own: the chat, or first the choice of the team for somebody on two panels. */
export function SupportScreen({
  chats,
  reload,
  onBack,
}: {
  chats: SupportChat[];
  reload: () => void;
  onBack?: () => void;
}) {
  const [panel, setPanel] = React.useState<string | null>(null);
  const chat = chats.length === 1 ? chats[0] : chats.find((c) => c.panel === panel);
  const leave = panel && chats.length > 1 ? () => setPanel(null) : onBack;
  if (chat)
    return <SupportChatView key={chat.panel} chat={chat} onBack={leave} onChanged={reload} />;
  return (
    <main className="min-w-0 flex-1 overflow-y-auto p-3 sm:p-6">
      <div className="mx-auto max-w-xl">
        {onBack ? (
          <Button variant="ghost" size="sm" onClick={onBack}>
            <ArrowLeft className="rtl:-scale-x-100" /> Back
          </Button>
        ) : null}
        <h1 className="my-3 px-1 font-display text-h2 text-text">Support</h1>
        {chats.length ? (
          <SupportRows chats={chats} active={null} onOpen={setPanel} />
        ) : (
          <StateView state="loading" title="One moment" />
        )}
      </div>
    </main>
  );
}
