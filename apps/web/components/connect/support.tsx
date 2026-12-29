'use client';
import * as React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  CheckCheck,
  ChevronRight,
  Download,
  FileText,
  Headset,
  ImagePlus,
  Paperclip,
  SendHorizontal,
  X,
} from 'lucide-react';
import {
  PANEL_MAX_FILE_BYTES,
  PANEL_SUPPORT_TEXT_MAX,
  SUPPORT_FILE_TYPES,
  supportFileType,
  type SupportChat,
  type SupportFile,
  type SupportMessage,
  type SupportThread,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { apiUpload } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toApiUrl } from '@/lib/config';
import { useConnectApi } from '@/lib/connect';

/**
 * The chat with the panel's own team (docs/panel-network.md → Support chat). It is there for
 * everybody who can open SampConnect, also for teens and before joining; the team answers in MADP.
 */
const LIST_MS = 45_000;
const OPEN_MS = 8_000;
const visible = () => document.visibilityState === 'visible';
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

interface Sending extends SupportMessage {
  failed?: string;
  retry: { clientId: string; text: string; file: File | null; fileId: string | null };
}
const TOPICS = ['My points', 'A survey', 'My profile', 'Something does not work'];
const day = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

export function SupportChatView({
  chat,
  onBack,
  onChanged,
}: {
  chat: SupportChat;
  /** Always there on a phone; on a computer the list stays beside the chat. */
  onBack?: () => void;
  onChanged: () => void;
}) {
  const api = useConnectApi();
  const { getAccessToken } = useAuth();
  const reduce = useReducedMotion();
  const { panel } = chat;
  const [thread, setThread] = React.useState<SupportThread | null>(null);
  const [older, setOlder] = React.useState<SupportMessage[]>([]);
  const [before, setBefore] = React.useState<string | null | undefined>(undefined);
  const [sending, setSending] = React.useState<Sending[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [text, setText] = React.useState('');
  const [file, setFile] = React.useState<File | null>(null);
  const [note, setNote] = React.useState<string | null>(null);
  const [dragging, setDragging] = React.useState(false);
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
  const send = () => {
    const words = text.trim();
    if (!words && !file) return;
    const clientId = crypto.randomUUID();
    const s: Sending = {
      messageId: clientId,
      from: 'member',
      text: words,
      file: null,
      at: new Date().toISOString(),
      retry: { clientId, text: words, file, fileId: null },
    };
    setSending((all) => [...all, s]);
    setText('');
    setFile(null);
    setNote(null);
    void deliver(s);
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
    return (
      <React.Fragment key={s?.retry.clientId ?? m.messageId}>
        {divider(m.at)}
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 10, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          className={cn('flex w-full flex-col gap-1', mine ? 'items-end' : 'items-start')}
        >
          {mine ? null : (
            <span className="px-1 text-meta font-semibold text-text-muted">{chat.name}</span>
          )}
          <div
            className={cn(
              'max-w-[min(85%,34rem)] rounded-3xl px-4 py-2.5 text-body shadow-sm',
              mine
                ? 'rounded-ee-md bg-[linear-gradient(120deg,#0B5A43,#0B6B62)] text-white'
                : 'rounded-es-md border border-border bg-surface-raised text-text',
            )}
          >
            {m.file ? <FileInChat panel={panel} file={m.file} mine={mine} /> : null}
            {s?.retry.file && !m.file ? (
              <span className="flex items-center gap-2 text-meta">
                <Paperclip className="size-4" aria-hidden /> {s.retry.file.name}
              </span>
            ) : null}
            {m.text ? (
              <p dir="auto" className={cn('whitespace-pre-wrap break-words', m.file && 'mt-2')}>
                {m.text}
              </p>
            ) : null}
          </div>
          <span className="flex items-center gap-1 px-1 text-[11.5px] text-text-subtle">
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
        <div className="min-w-0">
          <h2 className="truncate font-display text-h3 text-text">{chat.name}</h2>
          <p className="truncate text-meta text-text-muted">
            Only you and the team can read this chat
          </p>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 py-4 sm:px-6">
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
          <div className="mx-auto flex min-h-full max-w-3xl flex-col justify-end gap-2" role="log">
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
                  Write your question and add a picture or file if it helps. The answer comes here,
                  and the bell of your dashboard tells you.
                </p>
                <ul className="flex flex-wrap justify-center gap-2">
                  {TOPICS.map((t) => (
                    <li key={t}>
                      <button
                        type="button"
                        onClick={() => {
                          setText(`${t}: `);
                          box.current?.focus();
                        }}
                        className="min-h-11 rounded-full border border-border bg-surface px-4 text-label text-text transition-transform hover:scale-105 hover:border-accent motion-reduce:hover:scale-100"
                      >
                        {t}
                      </button>
                    </li>
                  ))}
                </ul>
              </motion.div>
            ) : null}
            {messages.map((m) => bubble(m))}
            {waiting.map((s) => bubble(s, s))}
            {thread.state === 'closed' && !waiting.length ? (
              <p className="my-2 text-center text-meta text-text-muted">
                The team marked this as solved. Write again to open it.
              </p>
            ) : null}
            <div ref={end} />
          </div>
        )}
      </div>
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
            <button
              type="button"
              aria-label="Add a picture or file (up to 1 MB)"
              title="Add a picture or file (up to 1 MB)"
              onClick={() => pick.current?.click()}
              className="grid size-12 shrink-0 place-items-center rounded-full text-accent hover:bg-accent-soft"
            >
              <ImagePlus className="size-5" aria-hidden />
            </button>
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
          <p className="mt-1 text-center text-[11.5px] text-text-subtle">
            Files up to 1 MB. Never send passwords or card numbers.
          </p>
        </div>
      </form>
      {dragging ? (
        <div className="pointer-events-none absolute inset-3 z-10 grid place-items-center rounded-3xl border-2 border-dashed border-accent bg-surface/90 text-label text-text">
          Drop your picture or file here (up to 1 MB)
        </div>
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
