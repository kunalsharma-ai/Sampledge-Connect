'use client';
import * as React from 'react';
import {
  ArrowLeft,
  Bot,
  Copy,
  FlaskConical,
  History,
  LayoutList,
  Link2,
  Workflow,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Settings2,
  Trash2,
  TriangleAlert,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import {
  BOT_CHECKS,
  BOT_CHECK_LABELS,
  BOT_END,
  BOT_FIELDS,
  BOT_FIELD_LABELS,
  BOT_HOME,
  BOT_HUMAN,
  BOT_STEP_KINDS,
  BOT_STEP_LABELS,
  BOT_TEMPLATES,
  BotFlowSchema,
  MAX_BOT_OPTIONS,
  NEW_BOT_STATE,
  botExits,
  botProblems,
  runBot,
  type BotCheck,
  type BotField,
  type BotFlow,
  type BotInput,
  type BotReply,
  type BotState,
  type BotStep,
  type BotStepKind,
  type ChatbotDetail,
  type ChatbotHome,
  type ChatbotSummary,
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
import { ApiFailure } from '@/lib/api';
import { useBusinessChange } from '@/lib/business';
import { supportError, useSupportApi, type SupportApi } from '@/lib/support';
import { ChatbotCanvas, PLACE_LABEL, STEP_META, stepText, tidy } from './chatbot-canvas';

export const selectClass =
  'h-9 w-full rounded-md border border-border bg-surface px-2.5 text-label text-text disabled:opacity-60';
const newId = (prefix: string) => `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
const STATUS: Record<string, { label: string; tone: 'neutral' | 'success' | 'warning' }> = {
  draft: { label: 'Draft', tone: 'neutral' },
  live: { label: 'On', tone: 'success' },
  paused: { label: 'Paused', tone: 'warning' },
};

/** Business → Chatbot (docs/chatbot.md). */
export function ChatbotScreen({ onOpenWebsites }: { onOpenWebsites?: () => void }) {
  const api = useSupportApi();
  const [open, setOpen] = React.useState<string | null>(null);
  return (
    <main
      className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0"
      aria-label="Chatbot"
      data-testid="chatbot-screen"
    >
      {open ? (
        <Builder key={open} api={api} id={open} onBack={() => setOpen(null)} onOpen={setOpen} />
      ) : (
        <Home api={api} onOpen={setOpen} onOpenWebsites={onOpenWebsites} />
      )}
    </main>
  );
}

// ─── the list ───────────────────────────────────────────────────────────────

function Home({
  api,
  onOpen,
  onOpenWebsites,
}: {
  api: SupportApi;
  onOpen: (id: string) => void;
  onOpenWebsites?: () => void;
}) {
  const { toast } = useToast();
  const [home, setHome] = React.useState<ChatbotHome | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const load = React.useCallback(() => {
    api.bots().then(
      (h) => (setHome(h), setError(null)),
      (e) => setError(supportError(e)),
    );
  }, [api]);
  React.useEffect(load, [load]);
  useBusinessChange(['chatbots', 'webchat', 'profile'], load);
  const full = !!home && home.max !== null && home.bots.length >= home.max;
  const act = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      load();
    } catch (e) {
      toast({ title: 'That did not work', description: supportError(e), tone: 'danger' });
    }
  };

  return (
    <>
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 md:px-6">
        <span className="grid size-9 place-items-center rounded-lg bg-[linear-gradient(135deg,#0f766e,#1d4ed8)] text-white shadow-sm">
          <Bot className="size-5" />
        </span>
        <div className="min-w-0">
          <h1 className="font-display text-h3 text-text">Chatbot</h1>
          <p className="text-meta text-text-subtle">
            Questions people click, your answers, and an executive when they need one
          </p>
        </div>
        <div className="flex-1" />
        <Button size="sm" onClick={() => setAdding(true)} disabled={!home || full}>
          <Plus /> New chatbot
        </Button>
      </header>
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto grid w-full max-w-5xl gap-4 p-4 md:p-6">
          {!home ? (
            error ? (
              <StateView state="error" description={error} />
            ) : (
              <StateView state="loading" />
            )
          ) : (
            <>
              <ChatLink home={home} />
              {full ? (
                <p className="text-meta text-text-muted">
                  Your workspace can have {home.max} chatbots, and has them all. Ask SampConnect for
                  more.
                </p>
              ) : null}
              {!home.bots.length ? (
                <StateView
                  state="empty"
                  title="No chatbot yet"
                  description="Start from a ready-made one: welcome questions, common questions or an enquiry form. You change every word."
                  action={
                    <Button size="sm" onClick={() => setAdding(true)}>
                      <Plus /> New chatbot
                    </Button>
                  }
                />
              ) : (
                <ul className="grid gap-3">
                  {home.bots.map((b) => (
                    <BotCard
                      key={b.id}
                      bot={b}
                      full={full}
                      onOpen={() => onOpen(b.id)}
                      onOpenWebsites={onOpenWebsites}
                      onSampConnect={(on) => act(() => api.setBotOnSampConnect(b.id, on))}
                      onLive={(on) => act(() => api.setBotLive(b.id, on))}
                      onCopy={() => act(() => api.copyBot(b.id))}
                      onDelete={() => act(() => api.deleteBot(b.id))}
                    />
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </div>
      {adding ? (
        <NewBot
          onClose={() => setAdding(false)}
          onCreate={async (b) => {
            const d = await api.createBot(b);
            setAdding(false);
            onOpen(d.bot.id);
          }}
        />
      ) : null}
    </>
  );
}

function ChatLink({ home }: { home: ChatbotHome }) {
  const { toast } = useToast();
  const here = home.openNow !== false && home.agentFree;
  return (
    <section className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface p-4">
      <Link2 className="size-5 shrink-0 text-accent" />
      <div className="min-w-0 flex-1 basis-60">
        <h2 className="text-label text-text">Your chat link</h2>
        <p className="break-all text-meta text-text-muted">{home.chatLink}</p>
        <p className="text-meta text-text-subtle">
          Opens the chat with your business in SampConnect. Put it in emails, posts and QR codes.
        </p>
      </div>
      <Badge tone={here ? 'success' : 'warning'}>
        {here
          ? 'Your team is taking chats'
          : home.openNow === false
            ? 'Closed by your business hours'
            : 'Nobody is taking chats'}
      </Badge>
      <Button
        size="sm"
        variant="secondary"
        onClick={() =>
          void navigator.clipboard
            .writeText(home.chatLink)
            .then(() => toast({ title: 'Link copied', tone: 'success' }))
        }
      >
        <Copy /> Copy
      </Button>
    </section>
  );
}

function BotCard({
  bot: b,
  full,
  onOpen,
  onOpenWebsites,
  onSampConnect,
  onLive,
  onCopy,
  onDelete,
}: {
  bot: ChatbotSummary;
  full: boolean;
  onOpen: () => void;
  onOpenWebsites?: () => void;
  onSampConnect: (on: boolean) => void;
  onLive: (on: boolean) => void;
  onCopy: () => void;
  onDelete: () => void;
}) {
  const [sure, setSure] = React.useState(false);
  const n = b.numbers;
  return (
    <li className="rounded-xl border border-border bg-surface p-4" data-testid="chatbot-card">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onOpen}
          className="min-w-0 truncate text-left text-h3 text-text hover:underline"
        >
          {b.name}
        </button>
        <Badge tone={STATUS[b.status]!.tone}>{STATUS[b.status]!.label}</Badge>
        {b.version && b.changed ? <Badge tone="neutral">Changes not published</Badge> : null}
        {b.problems ? (
          <Badge tone="warning">
            {b.problems} thing{b.problems === 1 ? '' : 's'} to fix
          </Badge>
        ) : null}
        <div className="flex-1" />
        <Button size="sm" variant="secondary" onClick={onOpen}>
          Open
        </Button>
        {b.version ? (
          <Button size="sm" variant="ghost" onClick={() => onLive(b.status !== 'live')}>
            {b.status === 'live' ? <Pause /> : <Play />}
            {b.status === 'live' ? 'Pause' : 'Turn on'}
          </Button>
        ) : null}
        <Button size="icon-sm" variant="ghost" aria-label="Copy" disabled={full} onClick={onCopy}>
          <Copy />
        </Button>
        <Button size="icon-sm" variant="ghost" aria-label="Delete" onClick={() => setSure(true)}>
          <Trash2 />
        </Button>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ['Chats in 30 days', n.chats],
          ['Solved by the chatbot', n.solved],
          ['Handed to the team', n.human],
          ['Stopped answering', n.left],
        ].map(([k, v]) => (
          <div key={k as string} className="rounded-lg bg-surface-raised px-3 py-2">
            <dt className="text-meta text-text-subtle">{k}</dt>
            <dd className="font-display text-h3 tabular-nums text-text">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-label text-text-muted">
        <label className="flex items-center gap-2">
          <Switch
            checked={b.onSampConnect}
            onChange={onSampConnect}
            label="Answers on SampConnect"
          />
          Answers on SampConnect
        </label>
        <span>
          {b.websites.length ? `Websites: ${b.websites.join(', ')}` : 'On no website yet'}
          {onOpenWebsites ? (
            <button type="button" className="ml-2 text-accent underline" onClick={onOpenWebsites}>
              Website Chat
            </button>
          ) : null}
        </span>
      </div>
      {b.status !== 'live' && (b.onSampConnect || b.websites.length) ? (
        <p className="mt-2 flex items-center gap-1.5 text-meta text-warning">
          <TriangleAlert className="size-3.5" /> It is chosen but not on, so messages go straight to
          your team.
        </p>
      ) : null}
      {sure ? (
        <Dialog open onOpenChange={(o) => !o && setSure(false)}>
          <DialogContent
            title={`Delete “${b.name}”?`}
            description="Its steps, versions and numbers are gone for good. Conversations stay in the Business Inbox."
          >
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setSure(false)}>
                Keep it
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  setSure(false);
                  onDelete();
                }}
              >
                Delete
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </li>
  );
}

function NewBot({
  onClose,
  onCreate,
}: {
  onClose: () => void;
  onCreate: (b: { name: string; template: string }) => Promise<void>;
}) {
  const [name, setName] = React.useState('Welcome chatbot');
  const [template, setTemplate] = React.useState('welcome');
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="New chatbot" description="It stays a draft until you publish it.">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await onCreate({ name, template });
            } catch (err) {
              setError(supportError(err));
              setBusy(false);
            }
          }}
        >
          <Field label="Name" htmlFor="bot-name">
            <Input
              id="bot-name"
              value={name}
              maxLength={80}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <div role="radiogroup" aria-label="Start from" className="grid gap-2 sm:grid-cols-2">
            {BOT_TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={template === t.id}
                onClick={() => setTemplate(t.id)}
                className={cn(
                  'rounded-xl border p-3 text-left',
                  template === t.id
                    ? 'border-accent bg-accent-soft'
                    : 'border-border hover:border-border-strong',
                )}
              >
                <span className="block text-label text-text">{t.name}</span>
                <span className="block text-meta text-text-muted">{t.description}</span>
              </button>
            ))}
          </div>
          {error ? (
            <p role="alert" className="text-label text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" type="button" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim() || busy}>
              Create
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── the builder ────────────────────────────────────────────────────────────

const blankStep = (kind: BotStepKind, at: { x: number; y: number }): BotStep => {
  const base = { id: newId(kind), title: '', at };
  switch (kind) {
    case 'say':
      return {
        ...base,
        kind,
        text: 'New message',
        links: [],
        options: [],
        next: null,
        keywords: [],
      };
    case 'ask':
      return {
        ...base,
        kind,
        text: 'What would you like to know?',
        field: 'text',
        saveAs: 'answer',
        optional: false,
        next: null,
      };
    case 'check':
      return { ...base, kind, check: 'open_now', saveAs: 'answer', value: '', yes: null, no: null };
    case 'human':
      return { ...base, kind, text: '', teamId: null, priority: 'normal' };
    case 'end':
      return { ...base, kind, text: 'Thank you for writing to us.' };
  }
};
/** The step with one way out leading somewhere else. */
const connect = (s: BotStep, port: string, to: string | null): BotStep => {
  if (s.kind === 'say')
    return s.options.length
      ? { ...s, options: s.options.map((o) => (o.id === port ? { ...o, next: to } : o)) }
      : { ...s, next: to };
  if (s.kind === 'ask') return { ...s, next: to };
  if (s.kind === 'check') return { ...s, [port === 'yes' ? 'yes' : 'no']: to };
  return s;
};
const unlink = (s: BotStep, gone: string): BotStep =>
  botExits(s).reduce((x, e) => (e.to === gone ? connect(x, e.port, null) : x), s);

type Panel = 'step' | 'settings' | 'try' | 'versions';

function Builder({
  api,
  id,
  onBack,
  onOpen,
}: {
  api: SupportApi;
  id: string;
  onBack: () => void;
  onOpen: (id: string) => void;
}) {
  const { toast } = useToast();
  const [detail, setDetail] = React.useState<ChatbotDetail | null>(null);
  const [teams, setTeams] = React.useState<ChatbotHome['teams']>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [name, setName] = React.useState('');
  const [flow, setFlow] = React.useState<BotFlow | null>(null);
  const [past, setPast] = React.useState<BotFlow[]>([]);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [panel, setPanel] = React.useState<Panel | null>(null);
  const [view, setView] = React.useState<'canvas' | 'list'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 900 ? 'list' : 'canvas',
  );
  const [state, setState] = React.useState<'saved' | 'saving' | 'invalid' | 'failed' | 'conflict'>(
    'saved',
  );
  const [why, setWhy] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  /** What the server has; anything else is a change still to be saved. */
  const saved = React.useRef({ flow: '', name: '', at: '' });
  const latest = React.useRef({ flow, name });
  latest.current = { flow, name };

  const take = React.useCallback((d: ChatbotDetail, reset: boolean) => {
    setDetail(d);
    saved.current = { flow: JSON.stringify(d.bot.flow), name: d.bot.name, at: d.bot.updatedAt };
    if (!reset) return;
    setFlow(d.bot.flow);
    setName(d.bot.name);
    setPast([]);
    setState('saved');
  }, []);
  const load = React.useCallback(
    () =>
      api.bot(id).then(
        (d) => take(d, true),
        (e) => setError(supportError(e)),
      ),
    [api, id, take],
  );
  React.useEffect(() => {
    void load();
    api.bots().then(
      (h) => setTeams(h.teams),
      () => undefined,
    );
  }, [api, load]);
  const dirty = () =>
    !!latest.current.flow &&
    (JSON.stringify(latest.current.flow) !== saved.current.flow ||
      latest.current.name !== saved.current.name);
  // Changed on another device: follow it, unless something here is not saved yet.
  useBusinessChange(['chatbots'], () => {
    if (!dirty())
      void api.bot(id).then(
        (d) => d.bot.updatedAt !== saved.current.at && take(d, true),
        () => undefined,
      );
  });

  const saving = React.useRef<Promise<boolean> | null>(null);
  const save = React.useCallback(async (): Promise<boolean> => {
    if (saving.current) await saving.current;
    const now = latest.current;
    if (!now.flow || !dirty()) return true;
    const ok = BotFlowSchema.safeParse(now.flow);
    if (!ok.success || !now.name.trim()) {
      setWhy(ok.success ? 'Name the chatbot' : (ok.error.issues[0]?.message ?? 'Check the steps'));
      setState('invalid');
      return false;
    }
    setState('saving');
    const run = (async () => {
      try {
        const d = await api.saveBot(id, {
          name: now.name,
          flow: ok.data,
          basedOn: saved.current.at,
        });
        take(d, false);
        // The server trims texts; what is on screen counts as saved.
        saved.current = { flow: JSON.stringify(now.flow), name: now.name, at: d.bot.updatedAt };
        setState('saved');
        return true;
      } catch (e) {
        setWhy(supportError(e));
        setState(e instanceof ApiFailure && e.status === 409 ? 'conflict' : 'failed');
        return false;
      }
    })();
    saving.current = run;
    const done = await run;
    saving.current = null;
    return done;
  }, [api, id, take]);
  // Saved by itself a moment after the last change, and when leaving.
  React.useEffect(() => {
    if (!flow || !dirty() || state === 'conflict') return;
    const t = setTimeout(() => void save(), 1000);
    return () => clearTimeout(t);
  }, [flow, name, save, state]);

  const touched = React.useRef(0);
  const change = (next: BotFlow) => {
    // Typing a sentence is one step back, not one for every letter.
    const now = Date.now();
    if (now - touched.current > 800) setPast((p) => [...p.slice(-60), flow!]);
    touched.current = now;
    setFlow(next);
  };
  const setStep = (s: BotStep) =>
    change({ ...flow!, steps: flow!.steps.map((x) => (x.id === s.id ? s : x)) });
  const add = (kind: BotStepKind, at?: { x: number; y: number }, from?: [string, string]) => {
    const near = flow!.steps.find((s) => s.id === selected) ?? flow!.steps.at(-1)!;
    const s = blankStep(kind, at ?? { x: near.at.x + 320, y: near.at.y + 40 });
    change({
      ...flow!,
      steps: [
        ...flow!.steps.map((x) => (from && x.id === from[0] ? connect(x, from[1], s.id) : x)),
        s,
      ],
    });
    setSelected(s.id);
    setPanel('step');
  };
  const remove = (sid: string) => {
    change({ ...flow!, steps: flow!.steps.filter((s) => s.id !== sid).map((s) => unlink(s, sid)) });
    setSelected(null);
    setPanel(null);
  };

  if (!flow || !detail)
    return error ? (
      <StateView
        state="error"
        description={error}
        action={
          <Button size="sm" onClick={onBack}>
            Back
          </Button>
        }
      />
    ) : (
      <StateView state="loading" />
    );

  const { bot, numbers, versions } = detail;
  const problems = botProblems(flow);
  const broken = new Set(problems.flatMap((p) => (p.stepId ? [p.stepId] : [])));
  const step = flow.steps.find((s) => s.id === selected) ?? null;
  const changed = bot.changed || state !== 'saved';
  const act = async (fn: () => Promise<ChatbotDetail>, done: string) => {
    setBusy(true);
    try {
      if (!(await save())) return;
      take(await fn(), false);
      toast({ title: done, tone: 'success' });
    } catch (e) {
      toast({ title: 'That did not work', description: supportError(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const select = (sid: string | null) => {
    setSelected(sid);
    setPanel(sid ? 'step' : null);
  };

  return (
    <>
      <header className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2.5 md:px-4">
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Back to chatbots"
          onClick={() => void save().then(onBack)}
        >
          <ArrowLeft />
        </Button>
        <Input
          value={name}
          maxLength={80}
          aria-label="Chatbot name"
          onChange={(e) => setName(e.target.value)}
          className="h-8 w-44 min-w-0 md:w-56"
        />
        <Badge tone={STATUS[bot.status]!.tone}>{STATUS[bot.status]!.label}</Badge>
        <span
          className={cn(
            'text-meta',
            state === 'saved' || state === 'saving' ? 'text-text-subtle' : 'text-danger',
          )}
          role="status"
        >
          {state === 'saved' ? 'Draft saved' : state === 'saving' ? 'Saving…' : `Not saved: ${why}`}
        </span>
        {state === 'conflict' ? (
          <Button size="sm" variant="secondary" onClick={() => void load()}>
            Reload
          </Button>
        ) : state === 'failed' ? (
          <Button size="sm" variant="secondary" onClick={() => void save()}>
            Try again
          </Button>
        ) : null}
        <div className="flex-1" />
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Undo"
          disabled={!past.length}
          onClick={() => {
            setFlow(past.at(-1)!);
            setPast(past.slice(0, -1));
          }}
        >
          <Undo2 />
        </Button>
        <div className="flex rounded-lg border border-border p-0.5" role="group" aria-label="View">
          {(
            [
              ['canvas', Workflow, 'Canvas'],
              ['list', LayoutList, 'List'],
            ] as const
          ).map(([k, Icon, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={view === k}
              title={label}
              aria-label={label}
              onClick={() => setView(k)}
              className={cn(
                'grid h-7 w-8 place-items-center rounded-md',
                view === k ? 'bg-accent-soft text-accent' : 'text-text-muted',
              )}
            >
              <Icon className="size-4" />
            </button>
          ))}
        </div>
        <Button
          size="sm"
          variant={panel === 'settings' ? 'secondary' : 'ghost'}
          onClick={() => setPanel(panel === 'settings' ? null : 'settings')}
        >
          <Settings2 /> <span className="hidden md:inline">Settings</span>
        </Button>
        <Button
          size="sm"
          variant={panel === 'versions' ? 'secondary' : 'ghost'}
          onClick={() => setPanel(panel === 'versions' ? null : 'versions')}
        >
          <History /> <span className="hidden md:inline">Versions</span>
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setPanel(panel === 'try' ? null : 'try')}
          data-testid="chatbot-try"
        >
          <FlaskConical /> Try it
        </Button>
        {bot.version ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() =>
              void act(
                () => api.setBotLive(id, bot.status !== 'live'),
                bot.status === 'live' ? 'Chatbot paused' : 'Chatbot is on',
              )
            }
          >
            {bot.status === 'live' ? <Pause /> : <Play />}
            {bot.status === 'live' ? 'Pause' : 'Turn on'}
          </Button>
        ) : null}
        <Button
          size="sm"
          disabled={busy || !!problems.length || (!changed && !!bot.version)}
          onClick={() => void act(() => api.publishBot(id), 'Published')}
          data-testid="chatbot-publish"
        >
          <Upload /> {bot.version ? 'Publish changes' : 'Publish'}
        </Button>
      </header>
      {problems.length ? (
        <div className="flex items-center gap-2 border-b border-border bg-warning/10 px-4 py-1.5 text-meta text-text">
          <TriangleAlert className="size-3.5 shrink-0 text-warning" />
          <span className="min-w-0 truncate">{problems[0]!.text}</span>
          {problems.length > 1 ? (
            <span className="shrink-0 text-text-muted">and {problems.length - 1} more</span>
          ) : null}
          {problems[0]!.stepId ? (
            <button
              type="button"
              className="shrink-0 text-accent underline"
              onClick={() => select(problems[0]!.stepId)}
            >
              Show
            </button>
          ) : null}
        </div>
      ) : null}
      <div className="relative flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex gap-1.5 overflow-x-auto border-b border-border px-3 py-2 scrollbar-none">
            {BOT_STEP_KINDS.map((k) => {
              const Icon = STEP_META[k].icon;
              return (
                <button
                  key={k}
                  type="button"
                  title={BOT_STEP_LABELS[k].hint}
                  onClick={() => add(k)}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-label text-text hover:border-accent"
                >
                  <Icon className="size-3.5 text-accent" /> {BOT_STEP_LABELS[k].label}
                </button>
              );
            })}
          </div>
          {view === 'canvas' ? (
            <ChatbotCanvas
              flow={flow}
              selected={selected}
              problems={broken}
              numbers={numbers.steps}
              editable
              onSelect={select}
              onMove={(sid, at) =>
                change({ ...flow, steps: flow.steps.map((s) => (s.id === sid ? { ...s, at } : s)) })
              }
              onConnect={(sid, port, to) =>
                setStep(
                  connect(
                    flow.steps.find((s) => s.id === sid)!,
                    port,
                    to,
                  ),
                )
              }
              onAdd={(sid, port, at) => add('say', at, [sid, port])}
              onTidy={() => change(tidy(flow))}
            />
          ) : (
            <StepList
              flow={flow}
              selected={selected}
              broken={broken}
              numbers={numbers.steps}
              onSelect={select}
            />
          )}
        </div>
        {panel ? (
          <aside
            className="absolute inset-0 z-20 flex w-full flex-col border-l border-border bg-surface md:static md:w-[360px] md:shrink-0"
            aria-label={panel === 'try' ? 'Try it' : 'Details'}
          >
            <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
              <h2 className="flex-1 text-label text-text">
                {panel === 'step'
                  ? step
                    ? BOT_STEP_LABELS[step.kind].label
                    : 'Step'
                  : panel === 'settings'
                    ? 'Words used everywhere'
                    : panel === 'try'
                      ? 'Try it'
                      : 'Published versions'}
              </h2>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Close"
                onClick={() => setPanel(null)}
              >
                <X />
              </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {panel === 'step' && step ? (
                <StepForm
                  key={step.id}
                  step={step}
                  flow={flow}
                  teams={teams}
                  onChange={setStep}
                  onStart={() => change({ ...flow, start: step.id })}
                  onDelete={() => remove(step.id)}
                />
              ) : panel === 'settings' ? (
                <FlowForm flow={flow} onChange={change} />
              ) : panel === 'try' ? (
                <TryIt flow={flow} />
              ) : panel === 'versions' ? (
                <div className="space-y-2 p-4">
                  <p className="text-meta text-text-muted">
                    Chats that are going on finish with the version they started with.
                  </p>
                  {versions.length ? (
                    versions.map((v) => (
                      <div
                        key={v.version}
                        className="flex items-center gap-2 rounded-lg border border-border p-3"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-label text-text">
                            Version {v.version}
                            {v.version === bot.version ? ' (people get this one)' : ''}
                          </p>
                          <p className="truncate text-meta text-text-subtle">
                            {new Date(v.at).toLocaleString()}
                            {v.byName ? ` · ${v.byName}` : ''}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await save();
                              take(await api.restoreBot(id, v.version), true);
                              toast({
                                title: `Version ${v.version} is your draft now`,
                                description: 'Publish it to give it to people.',
                                tone: 'success',
                              });
                            } catch (e) {
                              toast({
                                title: 'That did not work',
                                description: supportError(e),
                                tone: 'danger',
                              });
                            } finally {
                              setBusy(false);
                            }
                          }}
                        >
                          <RotateCcw /> Use again
                        </Button>
                      </div>
                    ))
                  ) : (
                    <p className="text-label text-text-muted">Not published yet.</p>
                  )}
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      void api.copyBot(id).then(
                        (d) => onOpen(d.bot.id),
                        (e) =>
                          toast({
                            title: 'Not copied',
                            description: supportError(e),
                            tone: 'danger',
                          }),
                      )
                    }
                  >
                    <Copy /> Make a copy of this chatbot
                  </Button>
                </div>
              ) : null}
            </div>
          </aside>
        ) : null}
      </div>
    </>
  );
}

function StepList({
  flow,
  selected,
  broken,
  numbers,
  onSelect,
}: {
  flow: BotFlow;
  selected: string | null;
  broken: Set<string>;
  numbers: Record<string, number>;
  onSelect: (id: string) => void;
}) {
  const name = new Map(flow.steps.map((s) => [s.id, s.title || BOT_STEP_LABELS[s.kind].label]));
  const ordered = [...flow.steps].sort(
    (a, b) => Number(b.id === flow.start) - Number(a.id === flow.start),
  );
  return (
    <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3 md:p-4">
      {ordered.map((s) => {
        const Icon = STEP_META[s.kind].icon;
        return (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => onSelect(s.id)}
              aria-current={selected === s.id ? 'true' : undefined}
              className={cn(
                'flex w-full gap-3 rounded-xl border bg-surface p-3 text-left',
                selected === s.id
                  ? 'border-accent'
                  : broken.has(s.id)
                    ? 'border-warning'
                    : 'border-border',
              )}
            >
              <span
                className="grid size-8 shrink-0 place-items-center rounded-lg text-white"
                style={{ background: STEP_META[s.kind].color }}
              >
                <Icon className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-label text-text">
                  <span className="truncate">{name.get(s.id)}</span>
                  {s.id === flow.start ? <Badge tone="accent">First</Badge> : null}
                  {numbers[s.id] ? (
                    <span className="text-meta text-text-subtle">{numbers[s.id]} chats</span>
                  ) : null}
                </span>
                <span className="line-clamp-2 text-meta text-text-muted">{stepText(s)}</span>
                {botExits(s).map((e) => (
                  <span key={e.port} className="block truncate text-meta text-text-subtle">
                    {e.label} →{' '}
                    {e.to ? (PLACE_LABEL[e.to] ?? name.get(e.to) ?? 'deleted step') : 'not set'}
                  </span>
                ))}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Goto({
  id,
  label,
  value,
  flow,
  self,
  onChange,
}: {
  id: string;
  label: string;
  value: string | null;
  flow: BotFlow;
  self: string;
  onChange: (v: string | null) => void;
}) {
  return (
    <select
      id={id}
      aria-label={label}
      className={cn(selectClass, !value && 'border-warning')}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value || null)}
    >
      <option value="">Choose what comes next…</option>
      <option value={BOT_HUMAN}>Connect with an executive</option>
      <option value={BOT_END}>Finish with the closing message</option>
      <option value={BOT_HOME}>Back to the first message</option>
      <optgroup label="Steps">
        {flow.steps
          .filter((s) => s.id !== self)
          .map((s) => (
            <option key={s.id} value={s.id}>
              {s.title || `${BOT_STEP_LABELS[s.kind].label}: ${stepText(s).slice(0, 40)}`}
            </option>
          ))}
      </optgroup>
    </select>
  );
}

function StepForm({
  step: s,
  flow,
  teams,
  onChange,
  onStart,
  onDelete,
}: {
  step: BotStep;
  flow: BotFlow;
  teams: ChatbotHome['teams'];
  onChange: (s: BotStep) => void;
  onStart: () => void;
  onDelete: () => void;
}) {
  const [words, setWords] = React.useState(s.kind === 'say' ? s.keywords.join(', ') : '');
  const saved = [
    ...new Set(
      flow.steps.flatMap((x) =>
        x.kind === 'ask' ? [x.field === 'text' ? x.saveAs : x.field] : [],
      ),
    ),
  ];
  const go = (label: string, value: string | null, set: (v: string | null) => void) => (
    <Field label={label} htmlFor={`go-${label}`}>
      <Goto id={`go-${label}`} label={label} value={value} flow={flow} self={s.id} onChange={set} />
    </Field>
  );
  return (
    <div className="space-y-4 p-4" data-testid="step-form">
      <Field label="Name for your team" htmlFor="step-title" hint="People never see it.">
        <Input
          id="step-title"
          value={s.title}
          maxLength={80}
          placeholder={BOT_STEP_LABELS[s.kind].label}
          onChange={(e) => onChange({ ...s, title: e.target.value })}
        />
      </Field>
      {s.kind !== 'check' ? (
        <Field
          label={s.kind === 'ask' ? 'Question' : 'Message'}
          htmlFor="step-text"
          hint={
            s.kind === 'human'
              ? 'Empty: your usual words from Settings.'
              : 'You can use {{first_name}}, {{name}}, {{business_name}} and {{answer.…}}.'
          }
        >
          <Textarea
            id="step-text"
            rows={5}
            maxLength={s.kind === 'say' ? 2000 : 1000}
            value={s.text}
            placeholder={s.kind === 'human' ? flow.humanText : undefined}
            onChange={(e) => onChange({ ...s, text: e.target.value })}
          />
        </Field>
      ) : null}

      {s.kind === 'say' ? (
        <>
          <section className="space-y-2">
            <h3 className="text-label text-text">Choices people click</h3>
            {s.options.map((o, i) => (
              <div key={o.id} className="space-y-1.5 rounded-lg border border-border p-2">
                <div className="flex gap-1.5">
                  <Input
                    value={o.label}
                    maxLength={60}
                    aria-label={`Choice ${i + 1}`}
                    onChange={(e) =>
                      onChange({
                        ...s,
                        options: s.options.map((x) =>
                          x.id === o.id ? { ...x, label: e.target.value } : x,
                        ),
                      })
                    }
                  />
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Move “${o.label}” up`}
                    disabled={i === 0}
                    onClick={() => {
                      const options = [...s.options];
                      options.splice(i - 1, 0, options.splice(i, 1)[0]!);
                      onChange({ ...s, options });
                    }}
                  >
                    ↑
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Remove “${o.label}”`}
                    onClick={() =>
                      onChange({ ...s, options: s.options.filter((x) => x.id !== o.id) })
                    }
                  >
                    <X />
                  </Button>
                </div>
                <Goto
                  id={`opt-${o.id}`}
                  label={`After “${o.label}”`}
                  value={o.next}
                  flow={flow}
                  self={s.id}
                  onChange={(to) => onChange(connect(s, o.id, to))}
                />
              </div>
            ))}
            <Button
              size="sm"
              variant="secondary"
              disabled={s.options.length >= MAX_BOT_OPTIONS}
              onClick={() =>
                onChange({
                  ...s,
                  options: [
                    ...s.options,
                    {
                      id: newId('o'),
                      label: `Choice ${s.options.length + 1}`,
                      next: s.options.length ? null : s.next,
                    },
                  ],
                })
              }
            >
              <Plus /> Add a choice
            </Button>
            <p className="text-meta text-text-subtle">
              “Main menu”{flow.offerHuman ? ` and “${flow.humanLabel}”` : ''} are added by
              themselves.
            </p>
          </section>
          {!s.options.length ? go('Then', s.next, (next) => onChange({ ...s, next })) : null}
          <section className="space-y-2">
            <h3 className="text-label text-text">Links</h3>
            {s.links.map((l, i) => (
              <div key={i} className="flex gap-1.5">
                <Input
                  value={l.label}
                  maxLength={60}
                  placeholder="Name"
                  aria-label={`Link ${i + 1} name`}
                  onChange={(e) =>
                    onChange({
                      ...s,
                      links: s.links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)),
                    })
                  }
                />
                <Input
                  value={l.url}
                  placeholder="https://"
                  aria-label={`Link ${i + 1} address`}
                  onChange={(e) =>
                    onChange({
                      ...s,
                      links: s.links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)),
                    })
                  }
                />
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Remove link"
                  onClick={() => onChange({ ...s, links: s.links.filter((_, j) => j !== i) })}
                >
                  <X />
                </Button>
              </div>
            ))}
            <Button
              size="sm"
              variant="secondary"
              disabled={s.links.length >= 3}
              onClick={() =>
                onChange({ ...s, links: [...s.links, { label: 'Read more', url: 'https://' }] })
              }
            >
              <Link2 /> Add a link
            </Button>
          </section>
          <Field
            label="Words that lead here"
            htmlFor="step-words"
            hint="When somebody types one of them. Separate with commas."
          >
            <Input
              id="step-words"
              value={words}
              placeholder="price, cost, fees"
              onChange={(e) => {
                setWords(e.target.value);
                onChange({
                  ...s,
                  keywords: e.target.value
                    .split(',')
                    .map((w) => w.trim().toLowerCase())
                    .filter((w) => w.length >= 2)
                    .slice(0, 20),
                });
              }}
            />
          </Field>
        </>
      ) : null}

      {s.kind === 'ask' ? (
        <>
          <Field label="What they answer" htmlFor="step-field">
            <select
              id="step-field"
              className={selectClass}
              value={s.field}
              onChange={(e) => onChange({ ...s, field: e.target.value as BotField })}
            >
              {BOT_FIELDS.map((f) => (
                <option key={f} value={f}>
                  {BOT_FIELD_LABELS[f]}
                </option>
              ))}
            </select>
          </Field>
          {s.field === 'text' ? (
            <Field
              label="Keep it as"
              htmlFor="step-save"
              hint={`Use it later: {{answer.${s.saveAs}}}`}
            >
              <Input
                id="step-save"
                value={s.saveAs}
                maxLength={30}
                onChange={(e) =>
                  onChange({
                    ...s,
                    saveAs: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'),
                  })
                }
              />
            </Field>
          ) : (
            <p className="text-meta text-text-muted">
              Saved with the client in your Business Inbox.
            </p>
          )}
          <label className="flex items-center gap-2 text-label text-text">
            <Switch
              checked={s.optional}
              onChange={(optional) => onChange({ ...s, optional })}
              label="They may skip it"
            />
            They may skip it
          </label>
          {go('Then', s.next, (next) => onChange({ ...s, next }))}
        </>
      ) : null}

      {s.kind === 'check' ? (
        <>
          <Field label="If" htmlFor="step-check">
            <select
              id="step-check"
              className={selectClass}
              value={s.check}
              onChange={(e) => onChange({ ...s, check: e.target.value as BotCheck })}
            >
              {BOT_CHECKS.map((c) => (
                <option key={c} value={c}>
                  {BOT_CHECK_LABELS[c]}
                </option>
              ))}
            </select>
          </Field>
          {s.check === 'answer' ? (
            <div className="grid grid-cols-2 gap-2">
              <Field label="Answer" htmlFor="check-answer">
                <select
                  id="check-answer"
                  className={selectClass}
                  value={s.saveAs}
                  onChange={(e) => onChange({ ...s, saveAs: e.target.value })}
                >
                  {[...new Set([s.saveAs, ...saved])].map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </select>
              </Field>
              <Field label="Contains" htmlFor="check-value">
                <Input
                  id="check-value"
                  value={s.value}
                  maxLength={120}
                  onChange={(e) => onChange({ ...s, value: e.target.value })}
                />
              </Field>
            </div>
          ) : null}
          {go('Yes', s.yes, (yes) => onChange({ ...s, yes }))}
          {go('No', s.no, (no) => onChange({ ...s, no }))}
        </>
      ) : null}

      {s.kind === 'human' ? (
        <>
          <Field
            label="Team"
            htmlFor="step-team"
            hint={teams.length ? undefined : 'Teams are made in Business Inbox → Settings.'}
          >
            <select
              id="step-team"
              className={selectClass}
              value={s.teamId ?? ''}
              onChange={(e) => onChange({ ...s, teamId: e.target.value || null })}
            >
              <option value="">Everyone with the Business Inbox</option>
              {teams.map((t) => (
                <option key={t.teamId} value={t.teamId}>
                  {t.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Priority" htmlFor="step-priority">
            <select
              id="step-priority"
              className={selectClass}
              value={s.priority}
              onChange={(e) => onChange({ ...s, priority: e.target.value as typeof s.priority })}
            >
              {(['low', 'normal', 'high', 'urgent'] as const).map((p) => (
                <option key={p} value={p}>
                  {p[0]!.toUpperCase() + p.slice(1)}
                </option>
              ))}
            </select>
          </Field>
        </>
      ) : null}

      <div className="flex flex-wrap gap-2 border-t border-border pt-3">
        {s.id !== flow.start ? (
          <>
            {s.kind === 'say' || s.kind === 'ask' ? (
              <Button size="sm" variant="ghost" onClick={onStart}>
                <Play /> Start with this
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" className="text-danger" onClick={onDelete}>
              <Trash2 /> Delete step
            </Button>
          </>
        ) : (
          <p className="text-meta text-text-subtle">This is the first message people see.</p>
        )}
      </div>
    </div>
  );
}

function FlowForm({ flow, onChange }: { flow: BotFlow; onChange: (f: BotFlow) => void }) {
  const text = (
    key: 'humanLabel' | 'humanText' | 'awayText' | 'fallbackText' | 'closingText',
    label: string,
    hint?: string,
  ) => (
    <Field label={label} htmlFor={`flow-${key}`} hint={hint}>
      <Textarea
        id={`flow-${key}`}
        rows={key === 'humanLabel' ? 2 : 3}
        maxLength={key === 'humanLabel' ? 60 : 1000}
        value={flow[key]}
        onChange={(e) => onChange({ ...flow, [key]: e.target.value })}
      />
    </Field>
  );
  return (
    <div className="space-y-4 p-4">
      <label className="flex items-center gap-2 text-label text-text">
        <Switch
          checked={flow.offerHuman}
          onChange={(offerHuman) => onChange({ ...flow, offerHuman })}
          label="Offer an executive under every question"
        />
        Offer an executive under every question
      </label>
      {flow.offerHuman ? text('humanLabel', 'Words on that choice') : null}
      {text('humanText', 'When the team takes over')}
      {text(
        'awayText',
        'When nobody is there',
        'Outside your business hours, or when nobody is taking chats.',
      )}
      {text('fallbackText', 'When it did not understand')}
      <Field
        label="Hand over after"
        htmlFor="flow-misses"
        hint="Answers in a row the chatbot could not use."
      >
        <select
          id="flow-misses"
          className={selectClass}
          value={flow.missesToHuman}
          onChange={(e) => onChange({ ...flow, missesToHuman: Number(e.target.value) })}
        >
          {[1, 2, 3, 4, 5].map((n) => (
            <option key={n} value={n}>
              {n} {n === 1 ? 'answer' : 'answers'}
            </option>
          ))}
        </select>
      </Field>
      {text('closingText', 'Closing message')}
      <label className="flex items-center gap-2 text-label text-text">
        <Switch
          checked={!!flow.followUp}
          onChange={(on) =>
            onChange({
              ...flow,
              followUp: on ? { afterMinutes: 30, text: 'Can we still help you?' } : null,
            })
          }
          label="Remind people who stop answering"
        />
        Remind people who stop answering, once
      </label>
      {flow.followUp ? (
        <>
          <Field label="After (minutes)" htmlFor="flow-after">
            <Input
              id="flow-after"
              type="number"
              min={5}
              max={1440}
              value={flow.followUp.afterMinutes}
              onChange={(e) =>
                onChange({
                  ...flow,
                  followUp: { ...flow.followUp!, afterMinutes: Math.round(Number(e.target.value)) },
                })
              }
            />
          </Field>
          <Field label="Reminder" htmlFor="flow-reminder">
            <Textarea
              id="flow-reminder"
              rows={2}
              maxLength={500}
              value={flow.followUp.text}
              onChange={(e) =>
                onChange({ ...flow, followUp: { ...flow.followUp!, text: e.target.value } })
              }
            />
          </Field>
        </>
      ) : null}
      <p className="text-meta text-text-subtle">
        A chat nobody answers for a day is closed by itself.
      </p>
    </div>
  );
}

/** Exactly what people get, run on this device: nothing is sent or saved. */
function TryIt({ flow }: { flow: BotFlow }) {
  const [facts, setFacts] = React.useState({ signedIn: false, openNow: true, agentFree: true });
  const [talk, setTalk] = React.useState<{
    state: BotState;
    lines: ({ me: string } | BotReply)[];
    over: 'human' | 'done' | null;
  }>({ state: NEW_BOT_STATE, lines: [], over: null });
  const [text, setText] = React.useState('');
  const end = React.useRef<HTMLDivElement>(null);
  const say = (input: BotInput, me: string | null, fresh = false) =>
    setTalk((t) => {
      const base = fresh ? { state: NEW_BOT_STATE, lines: [] } : t;
      const r = runBot(flow, base.state, input, {
        ...facts,
        personName: null,
        businessName: 'Your business',
      });
      return {
        state: r.state,
        lines: [...base.lines, ...(me ? [{ me }] : []), ...r.replies],
        over: r.outcome === 'waiting' ? null : r.outcome,
      };
    });
  const restart = () => say({ type: 'start' }, null, true);
  React.useEffect(restart, []); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    // In braces: newer browsers return a promise, which React would take for a cleanup.
    void end.current?.scrollIntoView({ block: 'nearest' });
  }, [talk]);
  const last = talk.lines.at(-1);
  const options = last && 'options' in last && talk.over !== 'human' ? last.options : [];
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap gap-x-4 gap-y-1 border-b border-border px-4 py-2 text-meta text-text-muted">
        {(
          [
            ['signedIn', 'Has an account'],
            ['openNow', 'Open now'],
            ['agentFree', 'Somebody is there'],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className="flex items-center gap-1.5">
            <input
              type="checkbox"
              className="accent-[var(--sc-color-accent)]"
              checked={facts[k]}
              onChange={(e) => setFacts({ ...facts, [k]: e.target.checked })}
            />
            {label}
          </label>
        ))}
        <button type="button" className="text-accent underline" onClick={restart}>
          Start again
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4" aria-live="polite">
        {talk.lines.map((l, i) =>
          'me' in l ? (
            <p
              key={i}
              className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-accent px-3 py-2 text-label font-normal text-accent-fg"
            >
              {l.me}
            </p>
          ) : (
            <div key={i} className="max-w-[90%]">
              <p className="w-fit whitespace-pre-wrap rounded-2xl rounded-bl-md bg-surface-raised px-3 py-2 text-label font-normal text-text">
                {l.text}
              </p>
              {l.links.map((k) => (
                <span
                  key={k.url}
                  className="mr-1.5 mt-1 inline-block rounded-lg border border-border px-2 py-1 text-meta text-text"
                >
                  {k.label}
                </span>
              ))}
            </div>
          ),
        )}
        {talk.over ? (
          <p className="text-center text-meta text-text-subtle">
            {talk.over === 'human'
              ? 'From here your team has the chat.'
              : 'The chat is marked as resolved.'}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-1.5">
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => say({ type: 'option', optionId: o.id }, o.label)}
              className="rounded-full border border-accent px-3 py-1.5 text-left text-label text-text hover:bg-accent-soft"
            >
              {o.label}
            </button>
          ))}
        </div>
        <div ref={end} />
      </div>
      <form
        className="flex gap-2 border-t border-border p-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim() || talk.over === 'human') return;
          say({ type: 'text', text }, text);
          setText('');
        }}
      >
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Write like a customer…"
          aria-label="Message"
          disabled={talk.over === 'human'}
        />
        <Button type="submit" size="sm" disabled={!text.trim() || talk.over === 'human'}>
          Send
        </Button>
      </form>
    </div>
  );
}
