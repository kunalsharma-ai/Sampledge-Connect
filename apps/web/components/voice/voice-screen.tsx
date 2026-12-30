'use client';
import * as React from 'react';
import {
  BookOpen,
  ChevronDown,
  Headset,
  House,
  Inbox,
  Lightbulb,
  Mail,
  MessagesSquare,
  Search,
  Sparkles,
  Users,
  type LucideIcon,
} from 'lucide-react';
import {
  HELP_FAQS,
  VOICE_KINDS,
  VOICE_KIND_INFO,
  searchFaqs,
  type VoiceHome,
  type VoiceKind,
  type VoiceSummary,
} from '@sampledge/contracts';
import { Button, Input, StateView, Switch, cn } from '@sampledge/ui';
import { usePendingVoice, useVoice, useVoiceActions, useVoiceList } from '@/lib/voice';
import { SubmissionRow, VoiceDesk } from './voice-desk';
import { VoiceForm } from './voice-form';
import { IdeaSphere } from './voice-ideas';
import { VoiceThread } from './voice-thread';
import { CARD, KIND_LOOK, KindTile, VoiceEmpty, WaitingToSend, chip } from './voice-ui';

export type VoiceView = 'home' | 'write' | 'ideas' | 'kudos' | 'mine' | 'answers' | 'team';
/** Where to open: from a notification, the header's shortcut, Help or a card on Home. */
export interface VoiceFocus {
  view: VoiceView;
  id?: string | null;
  kind?: VoiceKind;
  featureId?: string | null;
}

/** People, a bulb and a heart around a big speech bubble whose bars move like a voice. */
function HeroArt() {
  return (
    <svg viewBox="0 0 320 200" className="h-auto w-full max-w-[320px]" aria-hidden>
      <ellipse cx="160" cy="186" rx="118" ry="9" fill="#000" opacity="0.16" />
      <g className="sc-voice-bob">
        <path
          d="M84 34h132a22 22 0 0 1 22 22v62a22 22 0 0 1-22 22h-70l-34 30 6-30H84a22 22 0 0 1-22-22V56a22 22 0 0 1 22-22z"
          fill="#fff"
        />
        {[92, 112, 132, 152, 172, 192, 208].map((x, i) => (
          <rect
            key={x}
            className="sc-voice-wave"
            style={{ animationDelay: `${i * 0.13}s` }}
            x={x - 5}
            y={87 - [14, 26, 38, 30, 40, 24, 12][i]!}
            width="10"
            height={[28, 52, 76, 60, 80, 48, 24][i]}
            rx="5"
            fill={['#BE3455', '#D2474F', '#E8604C', '#EE7C4E', '#F39B53', '#FDBA5B', '#FDBA5B'][i]}
          />
        ))}
      </g>
      <g className="sc-voice-bob" style={{ animationDelay: '-1.6s' }}>
        <circle cx="268" cy="58" r="27" fill="#FFE8B8" />
        <path
          d="M268 42a14 14 0 0 0-8 25c2 2 3 3 3 6h10c0-3 1-4 3-6a14 14 0 0 0-8-25zM263 76h10M265 80h6"
          fill="#F6B73C"
          stroke="#8A4B08"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
      <g className="sc-voice-bob" style={{ animationDelay: '-3s' }}>
        <circle cx="42" cy="124" r="24" fill="#FFD5DC" />
        <path
          d="M42 136c-8-6-13-10-13-16a7 7 0 0 1 13-4 7 7 0 0 1 13 4c0 6-5 10-13 16z"
          fill="#D6294F"
        />
      </g>
      {[
        [30, 60, 6],
        [246, 20, 5],
        [292, 118, 7],
        [70, 16, 4],
      ].map(([x, y, r], i) => (
        <path
          key={i}
          className="sc-voice-spark"
          style={{ animationDelay: `${i * 0.6}s` }}
          d={`M${x} ${y! - r! * 1.6}l${r! * 0.45} ${r! * 1.15} ${r! * 1.15} ${r! * 0.45}-${r! * 1.15} ${r! * 0.45}-${r! * 0.45} ${r! * 1.15}-${r! * 0.45}-${r! * 1.15}-${r! * 1.15}-${r! * 0.45} ${r! * 1.15}-${r! * 0.45}z`}
          fill="#FFF3D6"
        />
      ))}
    </svg>
  );
}

/** Your Voice (docs/your-voice.md): one place for feedback, questions, ideas and answers. */
export function VoiceScreen({
  focus,
  onFocus,
  onHelp,
}: {
  focus: VoiceFocus;
  onFocus: (f: VoiceFocus) => void;
  onHelp: () => void;
}) {
  const homeQ = useVoice<VoiceHome>('/v1/voice/me', ['support', 'voice']);
  const home = homeQ.data;
  const { view } = focus;
  const go = (v: VoiceView, extra: Partial<VoiceFocus> = {}) => onFocus({ view: v, ...extra });
  const write = (kind: VoiceKind) => go('write', { kind });
  const top = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    top.current?.scrollTo({ top: 0 });
  }, [view, focus.id]);

  const tabs: { id: VoiceView; label: string; icon: LucideIcon; count?: number }[] = [
    { id: 'home', label: 'Start', icon: House },
    { id: 'mine', label: 'My Voice', icon: Inbox, count: home?.counts.unread },
    ...(home?.ideas !== false
      ? ([
          { id: 'ideas', label: 'IdeaSphere', icon: Lightbulb },
          { id: 'kudos', label: 'Kudos Corner', icon: KIND_LOOK.kudos.icon },
        ] as const)
      : []),
    { id: 'answers', label: 'Quick Answers', icon: BookOpen },
    ...(home?.desk
      ? [{ id: 'team' as const, label: 'Team desk', icon: Users, count: home.deskOpen }]
      : []),
  ];

  return (
    <main
      ref={top}
      data-testid="voice-screen"
      className="flex min-w-0 flex-1 flex-col overflow-y-auto pb-20 md:pb-0"
    >
      <nav
        aria-label="Your Voice"
        className="sc-voice-glass sticky top-0 z-20 shrink-0 border-b border-border px-4 sm:px-8"
      >
        <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto py-2 scroll-fade-x">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-current={view === t.id ? 'page' : undefined}
              onClick={() => go(t.id)}
              className={cn(
                'flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-label transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                view === t.id
                  ? 'bg-accent text-accent-fg shadow-sm'
                  : 'text-text-muted hover:bg-surface-raised hover:text-text',
              )}
            >
              <t.icon className="size-4" aria-hidden />
              {t.label}
              {t.count ? (
                <span className="rounded-full bg-danger px-1.5 text-[11px] font-bold text-bg">
                  {t.count}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </nav>
      {view === 'home' ? (
        <Hero onWrite={() => write('feedback')} onMine={() => go('mine')} />
      ) : null}
      <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-8">
        {!home && homeQ.error ? (
          <StateView
            state="error"
            title="Couldn’t open Your Voice"
            description={homeQ.error.message}
            action={<Button onClick={() => void homeQ.refresh()}>Try again</Button>}
          />
        ) : !home ? (
          <StateView state="loading" />
        ) : view === 'home' ? (
          <Landing home={home} onWrite={write} onGo={go} onHelp={onHelp} />
        ) : view === 'write' ? (
          <div className={cn(CARD, 'mx-auto max-w-3xl p-4 sm:p-6')}>
            <VoiceForm
              key={`${focus.kind}|${focus.featureId ?? ''}`}
              home={home}
              kind={focus.kind ?? 'feedback'}
              featureId={focus.featureId ?? null}
              onBack={() => go('home')}
              onOpen={(id) => go('mine', { id })}
              onDone={() => go('home')}
            />
          </div>
        ) : view === 'mine' ? (
          focus.id ? (
            <VoiceThread
              key={focus.id}
              id={focus.id}
              home={home}
              onBack={() => go('mine')}
              onIdea={(id) => go('ideas', { id })}
            />
          ) : (
            <MyVoice home={home} onOpen={(id) => go('mine', { id })} onWrite={write} />
          )
        ) : view === 'ideas' || view === 'kudos' ? (
          home.ideas ? (
            <>
              {!focus.id ? (
                <Heading
                  kind={view === 'ideas' ? 'idea' : 'kudos'}
                  title={view === 'ideas' ? 'IdeaSphere' : 'Kudos Corner'}
                  text={
                    view === 'ideas'
                      ? 'The Community Voice: support ideas, discuss them and see what is on its way.'
                      : 'Thank-yous people chose to share.'
                  }
                />
              ) : null}
              <IdeaSphere
                key={view}
                type={view === 'ideas' ? 'idea' : 'kudos'}
                openId={focus.id ?? null}
                onOpen={(id) => go(view, { id })}
                onNew={() => write(view === 'ideas' ? 'idea' : 'kudos')}
              />
            </>
          ) : (
            <VoiceEmpty
              kind="idea"
              title="IdeaSphere is switched off"
              text="You can still send ideas privately to the team."
              action={<Button onClick={() => write('idea')}>Share an idea</Button>}
            />
          )
        ) : view === 'answers' ? (
          <QuickAnswers admin={home.manage} onAsk={() => write('question')} onHelp={onHelp} />
        ) : home.desk ? (
          <VoiceDesk
            scope="org"
            manage={home.manage}
            openId={focus.id ?? null}
            onOpen={(id) => go('team', { id })}
          />
        ) : (
          <StateView state="permission-denied" />
        )}
      </div>
    </main>
  );
}

function Heading({ kind, title, text }: { kind: VoiceKind; title: string; text: string }) {
  return (
    <header className="mb-5 flex items-center gap-3">
      <KindTile kind={kind} />
      <div>
        <h1 className="text-h1 text-text">{title}</h1>
        <p className="text-label font-normal text-text-muted">{text}</p>
      </div>
    </header>
  );
}

function Hero({ onWrite, onMine }: { onWrite: () => void; onMine: () => void }) {
  return (
    <section className="relative shrink-0 overflow-hidden bg-[linear-gradient(120deg,#7A1F3D,#A52C4C_45%,#B4442F)] px-4 py-7 text-white sm:px-8">
      <div
        aria-hidden
        className="pointer-events-none absolute -end-20 -top-28 size-80 rounded-full bg-[#FDBA5B]/30 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.08] [background-image:radial-gradient(#fff_1px,transparent_1px)] [background-size:18px_18px]"
      />
      <div className="relative mx-auto flex max-w-6xl flex-wrap items-center gap-6">
        <div className="min-w-0 flex-1 basis-80">
          <p className="flex items-center gap-2 text-label text-[#FFD9A0]">
            <Sparkles className="size-4" aria-hidden /> Your Voice
          </p>
          <h1 className="mt-2 font-display text-[clamp(1.6rem,3.2vw,2.5rem)] font-extrabold leading-tight">
            Your Ideas Matter. Your Feedback Shapes SampConnect.
          </h1>
          <p className="mt-2 max-w-xl text-body text-white/90">
            Tell us what works, ask anything, report a problem or suggest something new. You get a
            reference and can follow every step.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onWrite}
              className="rounded-full bg-white px-5 py-2.5 text-label font-semibold text-[#8C2343] shadow-lg transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              Share your feedback
            </button>
            <button
              type="button"
              onClick={onMine}
              className="rounded-full border border-white/60 bg-white/10 px-5 py-2.5 text-label font-semibold text-white backdrop-blur transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              My submissions
            </button>
          </div>
        </div>
        <div className="mx-auto hidden w-[300px] sm:block">
          <HeroArt />
        </div>
      </div>
    </section>
  );
}

function Landing({
  home,
  onWrite,
  onGo,
  onHelp,
}: {
  home: VoiceHome;
  onWrite: (k: VoiceKind) => void;
  onGo: (v: VoiceView) => void;
  onHelp: () => void;
}) {
  const cards: {
    kind: VoiceKind;
    icon?: LucideIcon;
    title: string;
    name: string;
    text: string;
    cta: string;
    run: () => void;
  }[] = [
    {
      kind: 'feedback',
      title: 'Share Your Feedback',
      name: 'Your Voice',
      text: VOICE_KIND_INFO.feedback.hint,
      cta: 'Write feedback',
      run: () => onWrite('feedback'),
    },
    {
      kind: 'question',
      title: 'Ask Us Anything',
      name: 'Ask Samp',
      text: VOICE_KIND_INFO.question.hint,
      cta: 'Ask a question',
      run: () => onWrite('question'),
    },
    {
      kind: 'idea',
      title: 'Suggest a Feature',
      name: 'Innovation Corner',
      text: VOICE_KIND_INFO.idea.hint,
      cta: 'Suggest it',
      run: () => onWrite('idea'),
    },
    {
      kind: 'issue',
      title: 'Report a Problem',
      name: 'Report an Issue',
      text: VOICE_KIND_INFO.issue.hint,
      cta: 'Report it',
      run: () => onWrite('issue'),
    },
    {
      kind: 'idea',
      icon: Sparkles,
      title: 'Share an Idea',
      name: 'Innovation Corner',
      text: 'Big or small, for the app or for how your workspace uses it.',
      cta: 'Share it',
      run: () => onWrite('idea'),
    },
    {
      kind: 'kudos',
      title: 'Compliments & Appreciation',
      name: 'Kudos Corner',
      text: VOICE_KIND_INFO.kudos.hint,
      cta: 'Say thank you',
      run: () => onWrite('kudos'),
    },
    {
      kind: 'feedback',
      icon: Inbox,
      title: 'My Submissions',
      name: 'My Voice Dashboard',
      text: home.counts.total
        ? `${home.counts.open} open, ${home.counts.resolved} resolved.`
        : 'Everything you send, with its answers and history.',
      cta: 'Open',
      run: () => onGo('mine'),
    },
    ...(home.ideas
      ? [
          {
            kind: 'idea' as const,
            icon: MessagesSquare,
            title: 'Community Ideas & Suggestions',
            name: 'IdeaSphere',
            text: 'Support and discuss ideas others chose to share.',
            cta: 'Explore',
            run: () => onGo('ideas'),
          },
        ]
      : []),
    {
      kind: 'question',
      icon: BookOpen,
      title: 'FAQs',
      name: 'Quick Answers',
      text: 'The questions people ask most, answered.',
      cta: 'Find an answer',
      run: () => onGo('answers'),
    },
    {
      kind: 'issue',
      icon: Headset,
      title: 'Help & Support',
      name: 'Help center',
      text: 'A short guide for every feature.',
      cta: 'Open guides',
      run: onHelp,
    },
  ];
  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5" data-testid="voice-cards">
      {cards.map((c, i) => (
        <li key={c.title} className="sc-voice-in" style={{ animationDelay: `${i * 35}ms` }}>
          <button
            type="button"
            onClick={c.run}
            className={cn(
              CARD,
              'group flex h-full w-full flex-col items-start gap-3 p-4 text-start transition-all hover:-translate-y-1 hover:border-accent hover:shadow-lg focus-visible:outline-2 focus-visible:outline-accent',
            )}
          >
            <KindTile kind={c.kind} icon={c.icon} size={48} />
            <span className="flex-1">
              <span className="block text-body font-semibold text-text">{c.title}</span>
              <span className="block text-meta font-semibold text-accent">{c.name}</span>
              <span className="mt-1 block text-label font-normal text-text-muted">{c.text}</span>
            </span>
            <span className="text-label font-semibold text-accent group-hover:underline">
              {c.cta}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function MyVoice({
  home,
  onOpen,
  onWrite,
}: {
  home: VoiceHome;
  onOpen: (id: string) => void;
  onWrite: (k: VoiceKind) => void;
}) {
  const [kind, setKind] = React.useState<VoiceKind | ''>('');
  const [status, setStatus] = React.useState<'all' | 'active' | 'done'>('all');
  const [text, setText] = React.useState('');
  const [q, setQ] = React.useState('');
  React.useEffect(() => {
    const id = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(id);
  }, [text]);
  const params = new URLSearchParams({ status });
  if (kind) params.set('kind', kind);
  if (q) params.set('q', q);
  const list = useVoiceList<VoiceSummary>(`/v1/voice/submissions?${params}`, (s) => s.id);
  const actions = useVoiceActions();
  const queue = usePendingVoice();
  const waiting = queue.filter((a) => a.key.startsWith('voice|new|'));
  const email =
    (queue.find((a) => a.key === 'voice|prefs')?.body as { email: boolean } | undefined)?.email ??
    home.prefs.email;
  const c = home.counts;
  const stats: [string, number, () => void, boolean][] = [
    ['All', c.total, () => (setKind(''), setStatus('all')), !kind && status === 'all'],
    ['Feedback', c.byKind.feedback, () => setKind('feedback'), kind === 'feedback'],
    ['Questions', c.byKind.question, () => setKind('question'), kind === 'question'],
    ['Feature requests', c.byKind.idea, () => setKind('idea'), kind === 'idea'],
    ['Open', c.open, () => setStatus('active'), status === 'active'],
    ['Resolved', c.resolved, () => setStatus('done'), status === 'done'],
  ];
  return (
    <div className="space-y-5" data-testid="my-voice">
      <Heading
        kind="feedback"
        title="My Voice Dashboard"
        text={
          c.responses
            ? `Everything you sent. The team has answered ${c.responses} ${c.responses === 1 ? 'time' : 'times'}.`
            : 'Everything you sent.'
        }
      />
      <div className="grid grid-cols-3 gap-2 lg:grid-cols-6">
        {stats.map(([label, n, run, on]) => (
          <button
            key={label}
            type="button"
            aria-pressed={on}
            onClick={run}
            className={cn(
              CARD,
              'p-3 text-start transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-accent',
              on && 'border-accent bg-accent-soft',
            )}
          >
            <span className="block text-h2 tabular-nums text-text">{n}</span>
            <span className="block text-meta text-text-muted">{label}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-52 flex-1">
          <Search
            className="pointer-events-none absolute start-3 top-3 size-4 text-text-subtle"
            aria-hidden
          />
          <Input
            type="search"
            className="ps-9"
            aria-label="Search my submissions"
            placeholder="Search by reference or title"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        {VOICE_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => setKind(kind === k ? '' : k)}
            className={chip(kind === k)}
          >
            {VOICE_KIND_INFO[k].label}
          </button>
        ))}
      </div>
      {waiting.length ? (
        <ul className="space-y-2">
          {waiting.map((a) => (
            <li key={a.key} className={cn(CARD, 'flex items-center gap-3 border-dashed p-3.5')}>
              <span className="min-w-0 flex-1 truncate text-body text-text">
                {(a.body as { title: string }).title}
              </span>
              {a.state === 'failed' ? (
                <span role="alert" className="text-meta text-danger">
                  Not sent: {a.lastError?.message}
                </span>
              ) : (
                <WaitingToSend />
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {!list.items ? (
        list.error ? (
          <StateView state="error" description={list.error.message} />
        ) : (
          <StateView state="loading" />
        )
      ) : !list.items.length && !waiting.length ? (
        <VoiceEmpty
          kind={kind || 'feedback'}
          title={c.total ? 'Nothing matches' : 'You haven’t sent anything yet'}
          text={
            c.total
              ? 'Try other words or filters.'
              : 'Your feedback, questions and ideas show up here with every answer.'
          }
          action={
            <Button onClick={() => onWrite(kind || 'feedback')}>
              {VOICE_KIND_INFO[kind || 'feedback'].action}
            </Button>
          }
        />
      ) : (
        <ul className="space-y-2">
          {list.items.map((s) => (
            <SubmissionRow key={s.id} s={s} onOpen={() => onOpen(s.id)} />
          ))}
        </ul>
      )}
      {list.next ? (
        <Button
          variant="secondary"
          className="mx-auto flex"
          loading={list.loadingMore}
          onClick={() => void list.loadMore()}
        >
          Show more
        </Button>
      ) : null}
      <div className={cn(CARD, 'flex items-center gap-3 p-4')}>
        <Mail className="size-5 shrink-0 text-accent" aria-hidden />
        <span className="flex-1 text-label font-normal text-text">
          Email me about my submissions
          <span className="block text-meta text-text-muted">
            The bell always shows news. Emails never contain the answer itself.
          </span>
        </span>
        <Switch
          label="Email me about my submissions"
          checked={email}
          onChange={(v) => void actions.prefs({ email: v })}
        />
      </div>
    </div>
  );
}

function QuickAnswers({
  admin,
  onAsk,
  onHelp,
}: {
  admin: boolean;
  onAsk: () => void;
  onHelp: () => void;
}) {
  const [q, setQ] = React.useState('');
  const [open, setOpen] = React.useState<string | null>(null);
  const all = HELP_FAQS.filter((f) => !f.adminOnly || admin);
  const items = q.trim() ? searchFaqs(q, all) : all;
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Heading
        kind="question"
        title="Quick Answers"
        text={`${all.length} short answers. Not there? Ask Samp.`}
      />
      <label className="relative block">
        <Search
          className="pointer-events-none absolute start-3 top-3 size-4 text-text-subtle"
          aria-hidden
        />
        <Input
          type="search"
          className="ps-9"
          aria-label="Search answers"
          placeholder="What would you like to know?"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </label>
      {items.length ? (
        <ul className={cn(CARD, 'divide-y divide-border')}>
          {items.map((f) => (
            <li key={f.id}>
              <button
                type="button"
                aria-expanded={open === f.id}
                onClick={() => setOpen(open === f.id ? null : f.id)}
                className="flex w-full items-center gap-3 px-4 py-3 text-start text-body text-text hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
              >
                <span className="flex-1">{f.question}</span>
                <ChevronDown
                  className={cn('size-4 transition-transform', open === f.id && 'rotate-180')}
                  aria-hidden
                />
              </button>
              {open === f.id ? (
                <p className="sc-voice-in px-4 pb-4 text-label font-normal text-text-muted">
                  {f.answer}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <VoiceEmpty
          kind="question"
          title="No answer for that yet"
          text="Ask the team. You are notified when they answer."
          action={<Button onClick={onAsk}>Ask a question</Button>}
        />
      )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={onAsk}>Ask a question</Button>
        <Button variant="secondary" onClick={onHelp}>
          Open feature guides
        </Button>
      </div>
    </div>
  );
}
