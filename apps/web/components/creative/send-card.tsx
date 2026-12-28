'use client';
import * as React from 'react';
import { Check, Copy, Download, Link2, Mail, MessageCircle, Send, Share2, X } from 'lucide-react';
import {
  CARD_NOTE_MAX,
  CARD_PEOPLE_MAX,
  cardFor,
  cardLinkPath,
  creativeText,
  readEmailList,
  type CardEmails,
  type CardLink,
  type Conversation,
  type CreateCardLink,
  type CreativeMessage,
} from '@sampledge/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  Input,
  Switch,
  Textarea,
  cn,
  useToast,
} from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { useBusinessApi } from '@/lib/business';
import { cardFile, cardImage, type CardFormat } from '@/lib/card-export';
import { useCreativeCall, useCreativeUpload } from '@/lib/creative';
import { useEngine, type DirectoryEntry } from '@/lib/engine';
import { saveBlob } from '@/lib/knowledge-export';
import { scheduledApi } from '@/lib/polls';
import { uploadFile } from '@/lib/uploads';
import { ConversationPicker, NEW_CHAT } from '../workspace/forward';
import { chatLabel, conversationTitle, nameOf } from '../workspace/helpers';
import { PlayableCard } from './card';
import { CardActionsContext, type CardActions, type SendableCard } from './card-actions';
import { HtmlFrame } from './html-card';

type Way = 'chats' | 'email' | 'link' | 'save';
const WAYS: { id: Way; name: string; icon: typeof Mail }[] = [
  { id: 'chats', name: 'Chats', icon: MessageCircle },
  { id: 'email', name: 'Email', icon: Mail },
  { id: 'link', name: 'Link', icon: Link2 },
  { id: 'save', name: 'Save a copy', icon: Download },
];
const FORMATS: { id: 'card' | CardFormat; name: string }[] = [
  { id: 'card', name: 'Card that opens' },
  { id: 'png', name: 'Picture' },
  { id: 'gif', name: 'GIF' },
  { id: 'video', name: 'Video' },
];
const label = 'flex flex-col gap-1.5 text-meta font-semibold text-text-muted';
const box =
  'h-10 min-w-0 rounded-lg border border-border bg-surface px-2.5 text-label text-text outline-none focus:border-accent';

function localTime(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
/** "Now" or a day and time; null while the time is in the past. */
function When({
  value,
  onChange,
  off,
}: {
  value: string | null;
  onChange: (v: string | null) => void;
  off?: string | null;
}) {
  return (
    <fieldset className="flex flex-wrap items-center gap-2" title={off ?? undefined}>
      <legend className="mb-1.5 text-meta font-semibold text-text-muted">When</legend>
      <Pill on={value === null} onClick={() => onChange(null)}>
        Now
      </Pill>
      <Pill
        on={value !== null}
        disabled={!!off}
        onClick={() => {
          const d = new Date(Date.now() + 24 * 3600_000);
          d.setHours(9, 0, 0, 0);
          onChange(localTime(d));
        }}
      >
        Later
      </Pill>
      {value !== null ? (
        <input
          type="datetime-local"
          aria-label="Send on"
          data-testid="card-send-at"
          value={value}
          min={localTime(new Date())}
          onChange={(e) => onChange(e.target.value)}
          className={box}
        />
      ) : null}
    </fieldset>
  );
}
function Pill({
  on,
  children,
  ...rest
}: { on: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-pressed={on}
      {...rest}
      className={cn(
        'h-9 rounded-full border px-3.5 text-label font-semibold transition-colors disabled:opacity-50',
        on
          ? 'border-accent bg-accent text-accent-fg'
          : 'border-border bg-surface-raised text-text-muted hover:text-text',
      )}
    >
      {children}
    </button>
  );
}

/**
 * Every way to send a studio card (docs/creative-studio.md → Sending): chats and people, email,
 * a link, or a picture, GIF or video. Cards sent now go through the usual outbox, so they wait
 * offline and show on all your devices; the rest needs a connection.
 */
export function CardActionsProvider({
  conversations,
  me,
  directory,
  directChat,
  onStudio,
  children,
}: {
  conversations: Conversation[];
  me: string;
  directory: Map<string, DirectoryEntry>;
  /** Your chat with somebody, made if needed; null when that didn't work. */
  directChat: (userId: string) => Promise<string | null>;
  /** Makes sure a chat is open for the studio; false when there is none. */
  onStudio: () => boolean;
  children: React.ReactNode;
}) {
  const [card, setCard] = React.useState<SendableCard | null>(null);
  const [editing, setEditing] = React.useState<SendableCard | null>(null);
  const studio = React.useRef(onStudio);
  studio.current = onStudio;
  const actions = React.useMemo<CardActions>(
    () => ({
      share: setCard,
      editing,
      edit: (c) => {
        if (studio.current()) setEditing(c);
      },
      edited: () => setEditing(null),
    }),
    [editing],
  );
  return (
    <CardActionsContext.Provider value={actions}>
      {children}
      <Dialog open={!!card} onOpenChange={(o) => !o && setCard(null)}>
        <DialogContent
          title="Send this card"
          data-send-card
          className="flex max-h-[calc(100dvh-1.5rem)] w-[min(880px,calc(100vw-1.5rem))] flex-col overflow-hidden p-0"
          titleClassName="px-4 pt-4 sm:px-6 sm:pt-5"
          bodyClassName="mt-3 flex min-h-0 flex-1 flex-col"
        >
          {card ? (
            <SendCard
              card={card}
              onDone={() => setCard(null)}
              {...{ conversations, me, directory, directChat }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </CardActionsContext.Provider>
  );
}

function SendCard({
  card,
  conversations,
  me,
  directory,
  directChat,
  onDone,
}: {
  card: SendableCard;
  conversations: Conversation[];
  me: string;
  directory: Map<string, DirectoryEntry>;
  directChat: (userId: string) => Promise<string | null>;
  onDone: () => void;
}) {
  const { engine, state } = useEngine();
  const { getAccessToken } = useAuth();
  const { toast } = useToast();
  const call = useCreativeCall();
  const upload = useCreativeUpload();
  const offline = !state.online;
  const [way, setWay] = React.useState<Way>('chats');
  const [busy, setBusy] = React.useState<string | null>(null);
  const [progress, setProgress] = React.useState(0);
  const stop = React.useRef<AbortController | null>(null);
  React.useEffect(() => () => stop.current?.abort(), []);

  const run = async (what: string, fn: (signal: AbortSignal) => Promise<void>) => {
    setBusy(what);
    setProgress(0);
    stop.current = new AbortController();
    try {
      await fn(stop.current.signal);
    } catch (e) {
      if ((e as Error).name !== 'AbortError')
        toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
    }
    setBusy(null);
  };
  /** A picture without anybody's name, for link previews and the top of an email. */
  const picture = async (): Promise<string | undefined> => {
    try {
      const shot = await cardImage(cardFor(card, ''), {
        cover: true,
        scale: 2,
        type: 'image/jpeg',
      });
      return await upload(shot.blob, 'card.jpg');
    } catch {
      return undefined; // The card itself still goes.
    }
  };

  // ─── chats ───────────────────────────────────────────────────────────────────────────────
  const [picked, setPicked] = React.useState<string[]>([]);
  const [format, setFormat] = React.useState<'card' | CardFormat>('card');
  const [personal, setPersonal] = React.useState(true);
  const [at, setAt] = React.useState<string | null>(null);
  const strangers = React.useMemo(() => {
    const known = new Set(conversations.filter((c) => c.kind === 'dm').flatMap((c) => c.memberIds));
    return [...directory.values()]
      .filter((p) => p.userId !== me && p.status === 'active' && !known.has(p.userId))
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [conversations, directory, me]);
  const nameFor = (id: string): string => {
    if (id.startsWith(NEW_CHAT)) return nameOf(id.slice(2), directory).split(' ')[0]!;
    const c = conversations.find((x) => x.conversationId === id);
    if (!c || c.kind === 'personal') return card.card.to;
    return c.kind === 'dm'
      ? conversationTitle(c, me, directory).split(' ')[0]!
      : chatLabel(c, me, directory).replace(/^#/, '');
  };
  const late = (v: string | null) => v !== null && !(new Date(v).getTime() > Date.now() + 60_000);

  const toChats = () =>
    run('chats', async (signal) => {
      const missed: string[] = [];
      let sent = 0;
      const made = new Map<string, File>();
      for (const [i, id] of picked.entries()) {
        const name = personal ? nameFor(id) : card.card.to;
        const mine = cardFor(card, name);
        try {
          const chat = id.startsWith(NEW_CHAT) ? await directChat(id.slice(2)) : id;
          if (!chat) throw new Error('no chat');
          const text = creativeText(mine, '');
          if (format !== 'card') {
            // The same words make the same file.
            let file = made.get(name);
            if (!file) {
              const f = await cardFile(mine, format, {
                signal,
                onProgress: (p) => setProgress((i + p) / picked.length),
              });
              file = new File([f.blob], f.name, { type: f.blob.type });
              made.set(name, file);
            }
            const a = await uploadFile(file, chat, getAccessToken, () => undefined, signal);
            await engine.compose(chat, '', { attachments: [a] });
          } else if (at)
            await scheduledApi.create(getAccessToken, chat, text, [], new Date(at), null, mine);
          else await engine.compose(chat, text, { creative: mine });
          sent++;
        } catch (e) {
          if ((e as Error).name === 'AbortError') throw e;
          missed.push(nameFor(id));
        }
        setProgress((i + 1) / picked.length);
      }
      const people = `${sent} chat${sent === 1 ? '' : 's'}`;
      if (sent)
        toast({
          title: at
            ? `Scheduled for ${people}`
            : offline
              ? `Goes to ${people} when you’re back online`
              : `Sent to ${people}`,
          tone: 'success',
        });
      if (missed.length) {
        toast({ title: `Not sent to ${missed.join(', ')}`, tone: 'danger' });
        // Only those stay picked, so trying again sends nothing twice.
        setPicked((all) => all.filter((id) => missed.includes(nameFor(id))));
      } else onDone();
    });

  // ─── email ───────────────────────────────────────────────────────────────────────────────
  const [emails, setEmails] = React.useState('');
  const [subject, setSubject] = React.useState('');
  const [note, setNote] = React.useState('');
  const [mailAt, setMailAt] = React.useState<string | null>(null);
  const [mailed, setMailed] = React.useState<CardLink[] | null>(null);
  const batch = React.useRef(crypto.randomUUID());
  const list = React.useMemo(() => readEmailList(emails), [emails]);
  const toEmail = () =>
    run('email', async () => {
      const body: CardEmails = {
        creative: card,
        picture: await picture(),
        batchId: batch.current,
        people: list.people,
        personal,
        subject,
        note,
        sendAt: mailAt ? new Date(mailAt).toISOString() : null,
      };
      const r = await call<{ sent: CardLink[] }>('POST', 'emails', body);
      batch.current = crypto.randomUUID();
      setMailed(r.sent);
    });

  // ─── link ────────────────────────────────────────────────────────────────────────────────
  const [days, setDays] = React.useState('');
  const [link, setLink] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  const makeLink = () =>
    run('link', async () => {
      const body: CreateCardLink = {
        creative: card,
        picture: await picture(),
        days: (days ? Number(days) : null) as CreateCardLink['days'],
      };
      const r = await call<CardLink>('POST', 'links', body);
      setLink(new URL(cardLinkPath(r.code), window.location.origin).href);
    });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link!);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ title: 'Couldn’t copy. Select the link and copy it.', tone: 'danger' });
    }
  };

  const save = (f: CardFormat) =>
    run(f, async (signal) => {
      const file = await cardFile(card, f, { signal, onProgress: setProgress });
      saveBlob(file.blob, file.name);
    });

  const personalRow = (
    <label className="flex items-center justify-between gap-3 text-label text-text">
      <span>
        Put each person’s own name on it
        <span className="block text-meta text-text-muted">
          {personal
            ? 'Everyone gets a card made out to them.'
            : card.card.to
              ? `Every card says “${card.card.to}”.`
              : 'The cards name nobody.'}
        </span>
      </span>
      <Switch checked={personal} onChange={setPersonal} label="Put each person’s own name on it" />
    </label>
  );
  const bar =
    busy && progress > 0 ? (
      <div className="flex items-center gap-3">
        <div
          role="progressbar"
          aria-label="Making the file"
          aria-valuenow={Math.round(progress * 100)}
          className="h-2 min-w-24 flex-1 overflow-hidden rounded-full bg-surface-raised"
        >
          <div className="h-full bg-accent" style={{ width: `${progress * 100}%` }} />
        </div>
        <Button size="sm" variant="ghost" onClick={() => stop.current?.abort()}>
          <X /> Stop
        </Button>
      </div>
    ) : null;
  const foot =
    'sticky bottom-0 -mx-4 mt-auto flex flex-col gap-3 border-t border-border bg-surface px-4 py-3 sm:-mx-5 sm:px-5';

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto border-t border-border md:flex-row md:overflow-hidden">
      <div className="hidden shrink-0 border-r border-border bg-surface-raised p-5 md:block md:w-72 md:overflow-y-auto">
        {card.kind === 'card' ? (
          <PlayableCard card={card.card} />
        ) : (
          <HtmlFrame card={card.card} className="shadow-md" />
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col md:min-h-0">
        <div role="tablist" aria-label="Ways to send" className="flex gap-1 px-4 pt-3 sm:px-5">
          {WAYS.map((w) => (
            <button
              key={w.id}
              type="button"
              role="tab"
              aria-selected={way === w.id}
              data-way={w.id}
              disabled={!!busy}
              onClick={() => setWay(w.id)}
              className={cn(
                'flex h-10 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-label font-semibold',
                way === w.id
                  ? 'bg-accent-soft text-text ring-1 ring-accent'
                  : 'text-text-muted hover:bg-surface-raised hover:text-text',
              )}
            >
              <w.icon className="size-4 shrink-0 max-sm:hidden" aria-hidden />
              <span className="truncate">{w.name}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-1 flex-col gap-4 px-4 pt-4 sm:px-5 md:min-h-0 md:overflow-y-auto">
          {way === 'chats' ? (
            <>
              <ConversationPicker
                {...{ conversations, me, directory, picked }}
                onChange={setPicked}
                max={CARD_PEOPLE_MAX}
                people={offline ? [] : strangers}
                className="max-h-52 shrink-0"
              />
              <fieldset className="flex flex-wrap gap-2">
                <legend className="mb-1.5 text-meta font-semibold text-text-muted">Send as</legend>
                {FORMATS.map((f) => (
                  <Pill
                    key={f.id}
                    on={format === f.id}
                    disabled={offline && f.id !== 'card'}
                    onClick={() => {
                      setFormat(f.id);
                      if (f.id !== 'card') setAt(null);
                    }}
                  >
                    {f.name}
                  </Pill>
                ))}
              </fieldset>
              {personalRow}
              <When
                value={at}
                onChange={setAt}
                off={
                  offline
                    ? 'Scheduling needs a connection'
                    : format !== 'card'
                      ? 'Only cards that open can be scheduled'
                      : null
                }
              />
              <div className={foot}>
                {bar}
                <div className="flex items-center justify-between gap-3">
                  <span className="text-meta text-text-muted" aria-live="polite">
                    {late(at)
                      ? 'Pick a time at least a minute from now'
                      : `${picked.length} of up to ${CARD_PEOPLE_MAX} picked`}
                  </span>
                  <Button
                    data-testid="send-to-chats"
                    loading={busy === 'chats'}
                    disabled={!picked.length || !!busy || late(at)}
                    onClick={() => void toChats()}
                  >
                    <Send /> {at ? 'Schedule' : 'Send'}
                  </Button>
                </div>
              </div>
            </>
          ) : way === 'email' ? (
            mailed ? (
              <Mailed
                rows={mailed}
                onMore={() => {
                  setMailed(null);
                  setEmails('');
                }}
                onDone={onDone}
              />
            ) : (
              <>
                <label className={label}>
                  To
                  <Textarea
                    rows={3}
                    data-testid="card-emails"
                    value={emails}
                    placeholder="Asha Rao <asha@example.com>, ravi@example.com"
                    onChange={(e) => setEmails(e.target.value)}
                  />
                  {list.wrong.length ? (
                    <span className="font-normal text-danger">
                      Check: {list.wrong.slice(0, 3).join(', ')}
                    </span>
                  ) : null}
                </label>
                <BusinessPeople
                  onAdd={(p) =>
                    setEmails((t) => `${t.trim().replace(/,$/, '')}${t.trim() ? ', ' : ''}${p}`)
                  }
                />
                <label className={label}>
                  Subject
                  <Input
                    value={subject}
                    maxLength={120}
                    placeholder={card.card.title}
                    onChange={(e) => setSubject(e.target.value)}
                  />
                </label>
                <label className={label}>
                  A few words above the button (optional)
                  <Textarea
                    rows={2}
                    maxLength={CARD_NOTE_MAX}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </label>
                {personalRow}
                <When value={mailAt} onChange={setMailAt} />
                <div className={foot}>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-meta text-text-muted" aria-live="polite">
                      {offline
                        ? 'Email needs a connection'
                        : late(mailAt)
                          ? 'Pick a time at least a minute from now'
                          : list.people.length > CARD_PEOPLE_MAX
                            ? `Up to ${CARD_PEOPLE_MAX} people at once`
                            : `${list.people.length} ${list.people.length === 1 ? 'person' : 'people'}`}
                    </span>
                    <Button
                      data-testid="send-emails"
                      loading={busy === 'email'}
                      disabled={
                        offline ||
                        !!busy ||
                        late(mailAt) ||
                        !list.people.length ||
                        list.people.length > CARD_PEOPLE_MAX ||
                        !!list.wrong.length
                      }
                      onClick={() => void toEmail()}
                    >
                      <Mail /> {mailAt ? 'Schedule' : 'Send email'}
                    </Button>
                  </div>
                </div>
              </>
            )
          ) : way === 'link' ? (
            <div className="flex flex-col gap-4 pb-5">
              <p className="text-label text-text-muted">
                Anyone with the link can open the card on a phone or computer, without an account.
                Turn it off any time under My templates › Shared.
              </p>
              {link ? (
                <>
                  <input
                    readOnly
                    aria-label="Link to the card"
                    data-testid="card-link"
                    value={link}
                    onFocus={(e) => e.target.select()}
                    className={cn(box, 'w-full')}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button onClick={() => void copy()}>
                      {copied ? <Check /> : <Copy />} {copied ? 'Copied' : 'Copy link'}
                    </Button>
                    {'share' in navigator ? (
                      <Button
                        variant="secondary"
                        onClick={() =>
                          void navigator
                            .share({ title: card.card.title, url: link })
                            .catch(() => undefined)
                        }
                      >
                        <Share2 /> Share
                      </Button>
                    ) : null}
                    <Button variant="ghost" onClick={() => window.open(link, '_blank', 'noopener')}>
                      Open it
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <label className={cn(label, 'max-w-60')}>
                    The link works
                    <select className={box} value={days} onChange={(e) => setDays(e.target.value)}>
                      <option value="">Until I turn it off</option>
                      <option value="7">For a week</option>
                      <option value="30">For a month</option>
                      <option value="365">For a year</option>
                    </select>
                  </label>
                  <Button
                    className="self-start"
                    data-testid="make-link"
                    loading={busy === 'link'}
                    disabled={offline || !!busy}
                    onClick={() => void makeLink()}
                  >
                    <Link2 /> {offline ? 'Needs a connection' : 'Create link'}
                  </Button>
                </>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-3 pb-5">
              {(
                [
                  ['png', 'Picture', 'A sharp PNG of the open card.'],
                  ['gif', 'GIF', 'Moves by itself in almost any app. Takes a few seconds.'],
                  [
                    'video',
                    'Video',
                    'The card opening, with its music. Takes about 20 seconds; keep this open.',
                  ],
                ] as const
              ).map(([f, name, what]) => (
                <div
                  key={f}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border p-3"
                >
                  <div className="min-w-0">
                    <p className="text-label font-semibold text-text">{name}</p>
                    <p className="text-meta text-text-muted">{what}</p>
                  </div>
                  <Button
                    variant="secondary"
                    data-testid={`save-${f}`}
                    aria-label={`Save as ${name}`}
                    loading={busy === f}
                    disabled={!!busy}
                    onClick={() => void save(f)}
                  >
                    <Download /> Save
                  </Button>
                </div>
              ))}
              {bar}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** How each email went; the same list lives on under My templates › Shared. */
function Mailed({
  rows,
  onMore,
  onDone,
}: {
  rows: CardLink[];
  onMore: () => void;
  onDone: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 pb-5" data-testid="emails-done">
      <ul className="divide-y divide-border rounded-xl border border-border">
        {rows.map((r) => (
          <li key={r.code} className="flex items-center gap-3 px-3 py-2 text-label">
            <span className="min-w-0 flex-1 truncate text-text">
              {r.email!.name || r.email!.to}
            </span>
            <EmailState link={r} />
          </li>
        ))}
      </ul>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onMore}>
          Send to more people
        </Button>
        <Button onClick={onDone}>Done</Button>
      </div>
    </div>
  );
}

export function EmailState({ link }: { link: CardLink }) {
  const e = link.email!;
  const when = new Date(e.sendAt).toLocaleString([], {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
  return (
    <span
      title={e.error ?? undefined}
      className={cn(
        'shrink-0 text-meta font-semibold',
        e.status === 'sent'
          ? 'text-success'
          : e.status === 'failed'
            ? 'text-danger'
            : 'text-text-muted',
      )}
    >
      {e.status === 'sent'
        ? 'Email sent'
        : e.status === 'failed'
          ? `Not sent: ${e.error ?? 'try again'}`
          : e.status === 'cancelled'
            ? 'Cancelled'
            : e.error
              ? `Trying again ${when}`
              : `Goes ${when}`}
    </span>
  );
}

/** Contacts from Business CRM, for people who have it; nothing shows for everyone else. */
function BusinessPeople({ onAdd }: { onAdd: (entry: string) => void }) {
  const api = useBusinessApi();
  const [q, setQ] = React.useState('');
  const [has, setHas] = React.useState(false);
  const [found, setFound] = React.useState<{ id: string; name: string; email: string }[]>([]);
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    api.me().then(
      (m) => setOpen(m.enabled && m.seat && m.modules.includes('crm')),
      () => undefined,
    );
  }, [api]);
  React.useEffect(() => {
    if (!open) return;
    let here = true;
    const t = setTimeout(
      () =>
        api.contacts({ q: q.trim() }).then(
          (r) => {
            if (!here) return;
            const rows = r.items.flatMap((c) =>
              c.emails[0] ? [{ id: c.id, name: c.name, email: c.emails[0] }] : [],
            );
            setFound(rows.slice(0, 8));
            setHas((x) => x || rows.length > 0);
          },
          () => undefined,
        ),
      q ? 250 : 0,
    );
    return () => {
      here = false;
      clearTimeout(t);
    };
  }, [api, q, open]);
  if (!has) return null;
  return (
    <div className="flex flex-col gap-2">
      <label className={label}>
        Business contacts
        <Input
          value={q}
          placeholder="Find a client"
          onChange={(e) => setQ(e.target.value)}
          data-testid="card-clients"
        />
      </label>
      <div className="flex flex-wrap gap-1.5">
        {found.map((c) => (
          <button
            key={c.id}
            type="button"
            title={c.email}
            onClick={() => onAdd(`${c.name.replace(/[<>",;]/g, ' ')} <${c.email}>`)}
            className="h-8 max-w-48 truncate rounded-full border border-border bg-surface-raised px-3 text-meta font-semibold text-text-muted hover:text-text"
          >
            + {c.name}
          </button>
        ))}
      </div>
    </div>
  );
}
