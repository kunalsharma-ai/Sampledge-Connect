'use client';
import * as React from 'react';
import { Code2, Copy, ExternalLink, Globe, MessageCircle, Plus, Trash2, X } from 'lucide-react';
import {
  WEBCHAT_DETAILS,
  WebchatSettingsSchema,
  type WebchatDetails,
  type WebchatHome,
  type WebchatSettings,
  type WebchatWidget,
} from '@sampledge/contracts';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  StateView,
  Switch,
  Textarea,
  cn,
  useToast,
} from '@sampledge/ui';
import { useBusinessChange } from '@/lib/business';
import { supportError, useSupportApi } from '@/lib/support';
import { selectClass } from './chatbot-screen';

const COLORS = ['#0F6B4F', '#1D4ED8', '#7C3AED', '#BE123C', '#C2410C', '#0F172A'];
const DETAILS: Record<WebchatDetails, string> = {
  never: 'Never ask',
  optional: 'Ask, they may skip it',
  required: 'Ask before the team answers',
};
const settingsOf = (w: WebchatWidget): WebchatSettings => WebchatSettingsSchema.parse(w);
/** White or black words, whichever reads better on the colour. */
const wordsOn = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.36 ? '#111827' : '#ffffff';
};

/** Business → Website Chat (docs/website-chat.md): the chat button for the business's websites. */
export function WebchatScreen({ onOpenChatbots }: { onOpenChatbots?: () => void }) {
  const api = useSupportApi();
  const { toast } = useToast();
  const [home, setHome] = React.useState<WebchatHome | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const load = React.useCallback(() => {
    api.websites().then(
      (h) => (setHome(h), setError(null)),
      (e) => setError(supportError(e)),
    );
  }, [api]);
  React.useEffect(load, [load]);
  useBusinessChange(['webchat', 'chatbots', 'profile'], load);

  const full = !!home && home.max !== null && home.widgets.length >= home.max;
  const current = home?.widgets.find((w) => w.id === open) ?? home?.widgets[0] ?? null;
  return (
    <main
      className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0"
      aria-label="Website Chat"
      data-testid="webchat-screen"
    >
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 md:px-6">
        <span className="grid size-9 place-items-center rounded-lg bg-[linear-gradient(135deg,#1d4ed8,#7c3aed)] text-white shadow-sm">
          <Globe className="size-5" />
        </span>
        <div className="min-w-0">
          <h1 className="font-display text-h3 text-text">Website Chat</h1>
          <p className="text-meta text-text-subtle">
            A chat button for your own websites. Every message arrives in the Business Inbox.
          </p>
        </div>
        <div className="flex-1" />
        {home ? (
          <span className="text-meta text-text-muted">
            {home.chatsToday}
            {home.dailyChats !== null ? ` of ${home.dailyChats}` : ''} new chats today
          </span>
        ) : null}
        <Button size="sm" onClick={() => setAdding(true)} disabled={!home || full}>
          <Plus /> Add a website
        </Button>
      </header>
      {!home ? (
        error ? (
          <StateView state="error" description={error} />
        ) : (
          <StateView state="loading" />
        )
      ) : !current ? (
        <StateView
          state="empty"
          title="No website yet"
          description="Add your website, paste one line into it, and visitors can chat with you. They need no account."
          action={
            <Button size="sm" onClick={() => setAdding(true)}>
              <Plus /> Add a website
            </Button>
          }
        />
      ) : (
        <div className="min-h-0 flex-1 overflow-auto">
          <div className="mx-auto w-full max-w-6xl p-4 md:p-6">
            {home.widgets.length > 1 ? (
              <div className="mb-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Websites">
                {home.widgets.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    role="tab"
                    aria-selected={w.id === current.id}
                    onClick={() => setOpen(w.id)}
                    className={cn(
                      'h-8 rounded-full border px-3 text-label',
                      w.id === current.id
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-border text-text-muted',
                    )}
                  >
                    {w.name}
                    {w.enabled ? '' : ' (off)'}
                  </button>
                ))}
              </div>
            ) : null}
            {full ? (
              <p className="mb-3 text-meta text-text-muted">
                Your workspace can have {home.max} {home.max === 1 ? 'website' : 'websites'}. Ask
                SampConnect for more.
              </p>
            ) : null}
            <Editor
              key={current.id}
              widget={current}
              home={home}
              onOpenChatbots={onOpenChatbots}
              onSave={async (s) => {
                const h = await api.updateWebsite(current.id, s);
                setHome(h);
                toast({ title: 'Saved', tone: 'success' });
              }}
              onDelete={async () => {
                try {
                  setHome(await api.deleteWebsite(current.id));
                  setOpen(null);
                } catch (e) {
                  toast({ title: 'Not deleted', description: supportError(e), tone: 'danger' });
                }
              }}
            />
          </div>
        </div>
      )}
      {adding ? (
        <AddWebsite
          onClose={() => setAdding(false)}
          onAdd={async (b) => {
            const before = new Set(home?.widgets.map((w) => w.id));
            const h = await api.createWebsite({
              ...b,
              botId: home?.bots.find((x) => x.live)?.id ?? null,
            });
            setHome(h);
            setOpen(h.widgets.find((w) => !before.has(w.id))?.id ?? null);
            setAdding(false);
          }}
        />
      ) : null}
    </main>
  );
}

function AddWebsite({
  onClose,
  onAdd,
}: {
  onClose: () => void;
  onAdd: (b: { name: string; domains: string[] }) => Promise<void>;
}) {
  const [name, setName] = React.useState('');
  const [domain, setDomain] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Add a website"
        description="The chat only opens on the addresses you allow."
      >
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = WebchatSettingsSchema.safeParse({ name, domains: [domain] });
            if (!ok.success) return setError(ok.error.issues[0]!.message);
            setBusy(true);
            try {
              await onAdd({ name: ok.data.name, domains: ok.data.domains });
            } catch (err) {
              setError(supportError(err));
              setBusy(false);
            }
          }}
        >
          <Field label="Name" htmlFor="web-name">
            <Input
              id="web-name"
              value={name}
              maxLength={80}
              placeholder="Main website"
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label="Website address" htmlFor="web-domain" hint="With and without www.">
            <Input
              id="web-domain"
              value={domain}
              placeholder="example.com"
              onChange={(e) => setDomain(e.target.value)}
            />
          </Field>
          {error ? (
            <p role="alert" className="text-label text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" type="button" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim() || !domain.trim() || busy}>
              Add
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
      <h2 className="text-label font-semibold text-text">{title}</h2>
      {children}
    </section>
  );
}

function Chips({
  id,
  label,
  hint,
  values,
  placeholder,
  max,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  values: string[];
  placeholder: string;
  max: number;
  onChange: (v: string[]) => void;
}) {
  const [text, setText] = React.useState('');
  const add = () => {
    const v = text.trim();
    if (v && !values.includes(v) && values.length < max) onChange([...values, v]);
    setText('');
  };
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <div className="space-y-2">
        {values.length ? (
          <ul className="flex flex-wrap gap-1.5">
            {values.map((v) => (
              <li
                key={v}
                className="inline-flex items-center gap-1 rounded-full bg-surface-raised py-1 pl-3 pr-1 text-label text-text"
              >
                {v}
                <button
                  type="button"
                  aria-label={`Remove ${v}`}
                  className="grid size-5 place-items-center rounded-full hover:bg-surface"
                  onClick={() => onChange(values.filter((x) => x !== v))}
                >
                  <X className="size-3" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex gap-2">
          <Input
            id={id}
            value={text}
            placeholder={placeholder}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              add();
            }}
          />
          <Button size="sm" variant="secondary" type="button" disabled={!text.trim()} onClick={add}>
            Add
          </Button>
        </div>
      </div>
    </Field>
  );
}

function Editor({
  widget,
  home,
  onOpenChatbots,
  onSave,
  onDelete,
}: {
  widget: WebchatWidget;
  home: WebchatHome;
  onOpenChatbots?: () => void;
  onSave: (s: WebchatSettings) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const { toast } = useToast();
  const [d, setD] = React.useState(() => settingsOf(widget));
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [sure, setSure] = React.useState(false);
  const base = React.useRef(JSON.stringify(d));
  // Changed on another device: follow it, unless this form has changes of its own.
  React.useEffect(() => {
    const next = settingsOf(widget);
    setD((mine) => (JSON.stringify(mine) === base.current ? next : mine));
    base.current = JSON.stringify(next);
  }, [widget]);
  const dirty = JSON.stringify(d) !== JSON.stringify(settingsOf(widget));
  const set = <K extends keyof WebchatSettings>(k: K, v: WebchatSettings[K]) =>
    setD({ ...d, [k]: v });
  const copy = (text: string, what: string) =>
    void navigator.clipboard
      .writeText(text)
      .then(() => toast({ title: `${what} copied`, tone: 'success' }));
  const bot = home.bots.find((b) => b.id === d.botId);
  const save = async () => {
    const ok = WebchatSettingsSchema.safeParse(d);
    if (!ok.success) return setError(ok.error.issues[0]!.message);
    setBusy(true);
    setError(null);
    try {
      setD(ok.data);
      await onSave(ok.data);
    } catch (e) {
      setError(supportError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-4">
        <Card title="Put it on your website">
          <p className="text-meta text-text-muted">
            Paste this line before <code>&lt;/body&gt;</code> on every page.
          </p>
          <div className="flex items-start gap-2 rounded-lg bg-surface-sunken p-3">
            <Code2 className="mt-0.5 size-4 shrink-0 text-text-subtle" />
            <code className="min-w-0 flex-1 break-all font-mono text-meta text-text">
              {widget.snippet}
            </code>
            <Button size="sm" onClick={() => copy(widget.snippet, 'Line')}>
              <Copy /> Copy
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-meta text-text-muted">
            <span>No website? Share the chat as a page:</span>
            <a
              href={widget.pageUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-accent underline"
            >
              Open the page <ExternalLink className="size-3" />
            </a>
            <button
              type="button"
              className="text-accent underline"
              onClick={() => copy(widget.pageUrl, 'Page link')}
            >
              Copy its link
            </button>
          </div>
          <p className="text-meta text-text-subtle">
            {widget.chats30} chats in the last 30 days
            {widget.lastChatAt
              ? `, the last one on ${new Date(widget.lastChatAt).toLocaleString()}`
              : ''}
          </p>
        </Card>

        <Card title="Where and when">
          <label className="flex items-center gap-2 text-label text-text">
            <Switch checked={d.enabled} onChange={(v) => set('enabled', v)} label="Chat is on" />
            {d.enabled ? 'The chat is on' : 'The chat is off: visitors do not see it'}
          </label>
          <Field label="Name" htmlFor="w-name" hint="Only your team sees it.">
            <Input
              id="w-name"
              value={d.name}
              maxLength={80}
              onChange={(e) => set('name', e.target.value)}
            />
          </Field>
          <Chips
            id="w-domains"
            label="Allowed websites"
            hint="Other websites cannot open your chat. Use *.example.com for every part of a site."
            values={d.domains}
            placeholder="example.com"
            max={20}
            onChange={(v) => set('domains', v)}
          />
          <p className="text-meta text-text-muted">
            Open hours come from your Business profile. Outside them, or when nobody is taking
            chats, visitors read your away message.
          </p>
        </Card>

        <Card title="Who answers first">
          <Field label="Chatbot" htmlFor="w-bot">
            <select
              id="w-bot"
              className={selectClass}
              value={d.botId ?? ''}
              onChange={(e) => set('botId', e.target.value || null)}
            >
              <option value="">No chatbot, straight to the team</option>
              {home.bots.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                  {b.live ? '' : ' (not on)'}
                </option>
              ))}
            </select>
          </Field>
          {bot && !bot.live ? (
            <p className="text-meta text-warning">
              This chatbot is not on yet, so visitors reach your team directly.
            </p>
          ) : null}
          {onOpenChatbots ? (
            <button
              type="button"
              className="text-meta text-accent underline"
              onClick={onOpenChatbots}
            >
              Open Chatbot
            </button>
          ) : null}
          <Field label="Greeting" htmlFor="w-greeting" hint="Shown when no chatbot answers.">
            <Textarea
              id="w-greeting"
              rows={2}
              maxLength={500}
              value={d.greeting}
              onChange={(e) => set('greeting', e.target.value)}
            />
          </Field>
          <Field label="Away message" htmlFor="w-offline">
            <Textarea
              id="w-offline"
              rows={2}
              maxLength={500}
              value={d.offlineText}
              onChange={(e) => set('offlineText', e.target.value)}
            />
          </Field>
          <Field label="Name and email" htmlFor="w-details">
            <select
              id="w-details"
              className={selectClass}
              value={d.details}
              onChange={(e) => set('details', e.target.value as WebchatDetails)}
            >
              {WEBCHAT_DETAILS.map((x) => (
                <option key={x} value={x}>
                  {DETAILS[x]}
                </option>
              ))}
            </select>
          </Field>
          <Chips
            id="w-categories"
            label="Enquiry categories"
            hint="Optional. Visitors choose one with their name."
            values={d.categories}
            placeholder="Sales"
            max={12}
            onChange={(v) => set('categories', v)}
          />
        </Card>

        <Card title="How it looks">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Title" htmlFor="w-title" hint="Empty: your business name.">
              <Input
                id="w-title"
                value={d.title}
                maxLength={60}
                onChange={(e) => set('title', e.target.value)}
              />
            </Field>
            <Field label="Under the title" htmlFor="w-subtitle">
              <Input
                id="w-subtitle"
                value={d.subtitle}
                maxLength={120}
                onChange={(e) => set('subtitle', e.target.value)}
              />
            </Field>
            <Field label="Words on the button" htmlFor="w-launcher" hint="Empty: only the icon.">
              <Input
                id="w-launcher"
                value={d.launcher}
                maxLength={40}
                placeholder="Chat with us"
                onChange={(e) => set('launcher', e.target.value)}
              />
            </Field>
            <Field label="Position" htmlFor="w-position">
              <select
                id="w-position"
                className={selectClass}
                value={d.position}
                onChange={(e) => set('position', e.target.value as 'left' | 'right')}
              >
                <option value="right">Bottom right</option>
                <option value="left">Bottom left</option>
              </select>
            </Field>
            <Field label="Light or dark" htmlFor="w-theme">
              <select
                id="w-theme"
                className={selectClass}
                value={d.theme}
                onChange={(e) => set('theme', e.target.value as WebchatSettings['theme'])}
              >
                <option value="auto">Like the visitor’s device</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </Field>
            <Field label="Colour" htmlFor="w-color">
              <div className="flex items-center gap-1.5">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Colour ${c}`}
                    aria-pressed={d.color.toUpperCase() === c}
                    onClick={() => set('color', c)}
                    className={cn(
                      'size-7 rounded-full ring-offset-2 ring-offset-surface',
                      d.color.toUpperCase() === c && 'ring-2 ring-accent',
                    )}
                    style={{ background: c }}
                  />
                ))}
                <input
                  id="w-color"
                  type="color"
                  aria-label="Your own colour"
                  value={d.color}
                  onChange={(e) => set('color', e.target.value)}
                  className="h-8 w-10 cursor-pointer rounded border border-border bg-transparent"
                />
              </div>
            </Field>
          </div>
          <label className="flex items-center gap-2 text-label text-text">
            <Switch
              checked={d.showLogo}
              onChange={(v) => set('showLogo', v)}
              label="Show your logo"
            />
            Show the logo from your Business profile
          </label>
        </Card>
        <Button size="sm" variant="ghost" className="text-danger" onClick={() => setSure(true)}>
          <Trash2 /> Delete this website
        </Button>
      </div>

      <div className="space-y-3 lg:sticky lg:top-0">
        <Preview d={d} />
        {error ? (
          <p role="alert" className="text-label text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex items-center gap-2">
          <Button disabled={!dirty || busy} onClick={() => void save()} data-testid="webchat-save">
            {busy ? 'Saving…' : 'Save'}
          </Button>
          {dirty ? (
            <Button variant="ghost" onClick={() => setD(settingsOf(widget))}>
              Undo changes
            </Button>
          ) : (
            <Badge tone="success">Saved</Badge>
          )}
        </div>
      </div>
      {sure ? (
        <Dialog open onOpenChange={(o) => !o && setSure(false)}>
          <DialogContent
            title={`Delete “${widget.name}”?`}
            description="The chat button stops working on that website at once. Conversations stay in the Business Inbox."
          >
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setSure(false)}>
                Keep it
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  setSure(false);
                  void onDelete();
                }}
              >
                Delete
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

/** What visitors see, as it is being changed. */
function Preview({ d }: { d: WebchatSettings }) {
  const dark = d.theme === 'dark';
  const ink = wordsOn(d.color);
  return (
    <div
      className="flex flex-col gap-3 rounded-xl border border-border bg-surface-sunken p-4"
      aria-label="Preview"
      role="img"
    >
      <div
        className="overflow-hidden rounded-2xl shadow-lg"
        style={{ background: dark ? '#111827' : '#fff', color: dark ? '#f3f4f6' : '#111827' }}
      >
        <div className="px-4 py-3" style={{ background: d.color, color: ink }}>
          <p className="truncate text-label font-semibold">{d.title || 'Your business name'}</p>
          <p className="truncate text-meta opacity-90">{d.subtitle}</p>
        </div>
        <div className="space-y-2 p-4">
          <p
            className="w-fit max-w-[90%] rounded-2xl rounded-bl-md px-3 py-2 text-label font-normal"
            style={{ background: dark ? '#1f2937' : '#f3f4f6' }}
          >
            {d.botId ? 'Your chatbot’s first message and its choices' : d.greeting}
          </p>
          <p
            className="ml-auto w-fit rounded-2xl rounded-br-md px-3 py-2 text-label font-normal"
            style={{ background: d.color, color: ink }}
          >
            Hello!
          </p>
        </div>
      </div>
      <span
        className={cn(
          'inline-flex h-12 w-fit items-center gap-2 rounded-full px-3.5 text-label shadow-lg',
          d.position === 'left' ? 'self-start' : 'self-end',
        )}
        style={{ background: d.color, color: ink }}
      >
        <MessageCircle className="size-5" />
        {d.launcher || null}
      </span>
    </div>
  );
}
