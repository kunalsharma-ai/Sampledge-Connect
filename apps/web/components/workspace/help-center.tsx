'use client';
import * as React from 'react';
import {
  ArrowRight,
  BookOpen,
  ChevronDown,
  CircleHelp,
  CloudOff,
  Headset,
  Inbox,
  LifeBuoy,
  Search,
  Sparkles,
} from 'lucide-react';
import {
  FEATURE_HELP,
  FEATURE_HELP_CATEGORIES,
  FEATURE_HELP_CATEGORY_LABELS,
  HELP_FAQS,
  featureHelp,
  searchFaqs,
  searchFeatureHelp,
  type FeatureHelpCategory,
  type FeatureHelpEntry,
  type HelpFaq,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { GuideBody, HelpBadge } from '../feature-help';

type Tab = 'home' | 'guides' | 'faqs';

/**
 * The Help center: every feature guide, answers to common questions, and a way to ask anything
 * else (to the organization's admins or SampConnect support), with replies in one place.
 */
export function HelpCenter({
  myName,
  isAdmin,
  online,
  onAsk,
  onMine,
}: {
  myName: string;
  isAdmin: boolean;
  online: boolean;
  /** Your Voice (docs/your-voice.md): questions are asked and answered there. */
  onAsk: (featureId: string | null) => void;
  onMine: () => void;
}) {
  const [tab, setTab] = React.useState<Tab>('home');
  const [q, setQ] = React.useState('');
  const [guide, setGuide] = React.useState<string | null>(null);
  const [openFaq, setOpenFaq] = React.useState<string | null>(null);

  const visibleGuide = (e: FeatureHelpEntry) =>
    e.audience === 'everyone' || (e.audience === 'admins' && isAdmin);
  const faqs = HELP_FAQS.filter((f) => !f.adminOnly || isAdmin);

  const openGuide = (id: string) => {
    setGuide(id);
    setTab('guides');
    setQ('');
  };
  const ask = (featureId: string | null = null) => onAsk(featureId);

  const tabs: { id: Tab; label: string; icon: typeof BookOpen }[] = [
    { id: 'home', label: 'Overview', icon: Sparkles },
    { id: 'guides', label: 'Feature guides', icon: BookOpen },
    { id: 'faqs', label: 'FAQs', icon: CircleHelp },
  ];

  const searching = q.trim().length > 0;
  const guideHits = searching ? searchFeatureHelp(q).filter(visibleGuide).slice(0, 6) : [];
  const faqHits = searching ? searchFaqs(q, faqs).slice(0, 8) : [];

  return (
    <main className="flex min-w-0 flex-1 flex-col overflow-y-auto pb-20 md:pb-0">
      {/* Hero */}
      <section className="relative shrink-0 overflow-hidden bg-[linear-gradient(135deg,#0B5A41,#0F6B4F_35%,#12825C_70%,#169A6C)] px-4 pb-8 pt-7 text-white sm:px-8">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full bg-[#F5B83D]/25 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-32 left-1/3 size-72 rounded-full bg-[#8FE0B6]/20 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:radial-gradient(#fff_1px,transparent_1px)] [background-size:18px_18px]"
        />
        <div className="relative mx-auto max-w-5xl">
          <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F8C95A]">
            <LifeBuoy className="size-3.5" /> Help center
          </p>
          <h1 className="mt-2 font-display text-[clamp(1.6rem,3vw,2.3rem)] font-extrabold leading-tight">
            How can we help, {myName.split(' ')[0]}?
          </h1>
          <p className="mt-1 max-w-2xl text-body text-white/85">
            Guides for every feature, quick answers, and a direct line to your admins or SampConnect
            support.
          </p>
          <label className="mt-5 flex max-w-2xl items-center gap-3 rounded-2xl bg-white/95 px-4 py-3 text-[#0B3B2B] shadow-[0_12px_40px_rgba(0,0,0,0.25),0_0_0_2px_rgba(245,184,61,0.6)] focus-within:shadow-[0_12px_40px_rgba(0,0,0,0.25),0_0_0_3px_#F5B83D]">
            <Search className="size-5 text-[#12825C]" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search guides and answers, e.g. “record a meeting”"
              aria-label="Search help"
              className="w-full bg-transparent text-body placeholder:text-[#4b6b5e] focus:outline-none"
            />
          </label>
          {!online ? (
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-black/25 px-3 py-1 text-meta">
              <CloudOff className="size-3.5" /> Offline: guides and answers still work, and
              questions send when you’re back online.
            </p>
          ) : null}
        </div>
      </section>

      {/* Tabs */}
      <nav
        aria-label="Help center sections"
        className="sticky top-0 z-10 shrink-0 border-b border-border bg-surface/85 px-4 backdrop-blur-xl sm:px-8"
      >
        <div className="mx-auto flex max-w-5xl gap-1 overflow-x-auto py-2 scroll-fade-x">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setQ('');
              }}
              aria-current={!searching && tab === t.id ? 'page' : undefined}
              className={cn(
                'flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-label transition-colors',
                !searching && tab === t.id
                  ? 'bg-[#12825C] text-white shadow-[0_0_0_1.5px_#F5B83D]'
                  : 'text-text-muted hover:bg-surface-raised hover:text-text',
              )}
            >
              <t.icon className="size-4" />
              {t.label}
            </button>
          ))}
        </div>
      </nav>

      <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-8">
        {searching ? (
          <SearchResults
            q={q}
            guides={guideHits}
            faqs={faqHits}
            onGuide={openGuide}
            onAsk={() => ask()}
          />
        ) : tab === 'home' ? (
          <Overview
            faqs={faqs}
            isAdmin={isAdmin}
            onAsk={() => ask()}
            onMine={onMine}
            onTab={setTab}
            onGuide={openGuide}
            onFaqs={(id) => {
              setOpenFaq(id);
              setTab('faqs');
            }}
            visibleGuide={visibleGuide}
          />
        ) : tab === 'guides' ? (
          <Guides
            selected={guide}
            onSelect={setGuide}
            visible={visibleGuide}
            onAsk={(id) => ask(id)}
          />
        ) : (
          <Faqs
            faqs={faqs}
            open={openFaq}
            onOpen={setOpenFaq}
            onGuide={openGuide}
            onAsk={() => ask()}
          />
        )}
      </div>
    </main>
  );
}

// ─── overview ───────────────────────────────────────────────────────────────

const CATEGORY_STYLE: Record<FeatureHelpCategory, string> = {
  basics: 'from-[#12825C]/20 to-[#12825C]/5',
  messaging: 'from-[#2563EB]/18 to-[#2563EB]/4',
  meetings: 'from-[#8B5CF6]/18 to-[#8B5CF6]/4',
  work: 'from-[#F5B83D]/22 to-[#F5B83D]/5',
  clients: 'from-[#0D9488]/18 to-[#0D9488]/4',
  discover: 'from-[#EC4899]/16 to-[#EC4899]/4',
  network: 'from-[#0EA5E9]/18 to-[#0EA5E9]/4',
  personal: 'from-[#F97316]/16 to-[#F97316]/4',
  admin: 'from-[#64748B]/20 to-[#64748B]/5',
};

function Overview({
  faqs,
  isAdmin,
  onAsk,
  onMine,
  onTab,
  onGuide,
  onFaqs,
  visibleGuide,
}: {
  faqs: HelpFaq[];
  isAdmin: boolean;
  onAsk: () => void;
  onMine: () => void;
  onTab: (t: Tab) => void;
  onGuide: (id: string) => void;
  onFaqs: (id: string) => void;
  visibleGuide: (e: FeatureHelpEntry) => boolean;
}) {
  const popular = [
    'not-answered',
    'offline',
    'edit-delete',
    'record',
    'invite-external',
    'ai-private',
  ]
    .map((id) => faqs.find((f) => f.id === id))
    .filter((f): f is HelpFaq => !!f);
  const guides = (FEATURE_HELP as readonly FeatureHelpEntry[]).filter(visibleGuide);
  return (
    <div className="space-y-8">
      <div className="grid gap-4 sm:grid-cols-3">
        <ActionCard
          icon={BookOpen}
          title="Feature guides"
          text={`${guides.length} short guides: what each feature does and how to use it.`}
          onClick={() => onTab('guides')}
        />
        <ActionCard
          icon={CircleHelp}
          title="Frequently asked"
          text={`${faqs.length} quick answers to the questions people ask most.`}
          onClick={() => onTab('faqs')}
        />
        <ActionCard
          icon={Headset}
          title="Ask a question"
          text="Can’t find it? Ask your admins or SampConnect support."
          onClick={onAsk}
          accent
        />
      </div>

      <button
        type="button"
        onClick={onMine}
        className="flex w-full items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-left transition-colors hover:border-[#F5B83D]/60"
      >
        <Inbox className="size-4 text-[#C98A0B]" aria-hidden />
        <span className="min-w-0 flex-1 text-label text-text">
          Your questions and their answers are in Your Voice
        </span>
        <ArrowRight className="size-4 text-text-subtle" aria-hidden />
      </button>

      <section>
        <SectionTitle icon={Sparkles}>Popular questions</SectionTitle>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {popular.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => onFaqs(f.id)}
              className="group flex items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-left transition-all hover:-translate-y-px hover:border-[#F5B83D]/60 hover:shadow-md"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#12825C]/12 text-[#12825C] dark:text-[#4FD1A1]">
                <CircleHelp className="size-4" />
              </span>
              <span className="min-w-0 flex-1 text-label text-text">{f.question}</span>
              <ArrowRight className="size-4 text-text-subtle transition-transform group-hover:translate-x-0.5" />
            </button>
          ))}
        </div>
      </section>

      <section>
        <SectionTitle icon={BookOpen}>Browse by topic</SectionTitle>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURE_HELP_CATEGORIES.filter((c) => c !== 'admin' || isAdmin).map((c) => {
            const items = guides.filter((g) => g.category === c);
            if (!items.length) return null;
            return (
              <div
                key={c}
                className={cn(
                  'rounded-2xl border border-border bg-gradient-to-br p-4',
                  CATEGORY_STYLE[c],
                )}
              >
                <p className="font-display text-h3 text-text">{FEATURE_HELP_CATEGORY_LABELS[c]}</p>
                <ul className="mt-2 space-y-1">
                  {items.map((g) => (
                    <li key={g.id}>
                      <button
                        type="button"
                        onClick={() => onGuide(g.id)}
                        className="flex w-full items-center gap-1.5 rounded-md px-1 py-0.5 text-left text-meta text-text-muted hover:text-text"
                      >
                        <ArrowRight className="size-3 text-[#C98A0B]" />
                        {g.title}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function ActionCard({
  icon: Icon,
  title,
  text,
  onClick,
  accent,
}: {
  icon: typeof BookOpen;
  title: string;
  text: string;
  onClick: () => void;
  accent?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'group relative overflow-hidden rounded-2xl border p-5 text-left transition-all hover:-translate-y-0.5 hover:shadow-lg',
        accent
          ? 'border-[#F5B83D]/70 bg-[linear-gradient(135deg,#12825C,#0F6B4F)] text-white'
          : 'border-border bg-surface hover:border-[#F5B83D]/60',
      )}
    >
      <span
        className={cn(
          'flex size-10 items-center justify-center rounded-xl shadow-[0_0_0_1.5px_#F5B83D]',
          accent ? 'bg-white/15 text-[#F8C95A]' : 'bg-[#12825C] text-[#F8C95A]',
        )}
      >
        <Icon className="size-5" />
      </span>
      <p className={cn('mt-3 font-display text-h3', accent ? 'text-white' : 'text-text')}>
        {title}
      </p>
      <p className={cn('mt-1 text-meta', accent ? 'text-white/85' : 'text-text-muted')}>{text}</p>
      <ArrowRight
        className={cn(
          'absolute right-4 top-5 size-4 transition-transform group-hover:translate-x-1',
          accent ? 'text-[#F8C95A]' : 'text-text-subtle',
        )}
      />
    </button>
  );
}

function SectionTitle({ icon: Icon, children }: { icon: typeof BookOpen; children: string }) {
  return (
    <h2 className="flex items-center gap-2 font-display text-h3 text-text">
      <Icon className="size-4 text-[#C98A0B]" /> {children}
    </h2>
  );
}

// ─── search ─────────────────────────────────────────────────────────────────

function SearchResults({
  q,
  guides,
  faqs,
  onGuide,
  onAsk,
}: {
  q: string;
  guides: FeatureHelpEntry[];
  faqs: HelpFaq[];
  onGuide: (id: string) => void;
  onAsk: () => void;
}) {
  const [open, setOpen] = React.useState<string | null>(faqs[0]?.id ?? null);
  return (
    <div className="space-y-6" data-testid="help-search">
      {guides.length ? (
        <section>
          <SectionTitle icon={BookOpen}>Guides</SectionTitle>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {guides.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => onGuide(g.id)}
                className="flex items-start gap-3 rounded-xl border border-border bg-surface p-3 text-left hover:border-[#F5B83D]/60"
              >
                <HelpBadge size="sm" className="mt-0.5" />
                <span className="min-w-0">
                  <span className="block text-label text-text">{g.title}</span>
                  <span className="block text-meta text-text-subtle">{g.summary}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : null}
      {faqs.length ? (
        <section>
          <SectionTitle icon={CircleHelp}>Answers</SectionTitle>
          <div className="mt-3 space-y-2">
            {faqs.map((f) => (
              <FaqItem
                key={f.id}
                f={f}
                open={open === f.id}
                onToggle={() => setOpen(open === f.id ? null : f.id)}
                onGuide={onGuide}
              />
            ))}
          </div>
        </section>
      ) : null}
      <StillNeedHelp
        text={
          guides.length || faqs.length
            ? 'Not what you were looking for?'
            : `Nothing matches “${q.trim()}”.`
        }
        onAsk={onAsk}
      />
    </div>
  );
}

function StillNeedHelp({ text, onAsk }: { text: string; onAsk: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-[#F5B83D]/50 bg-[linear-gradient(135deg,rgba(18,130,92,0.10),rgba(245,184,61,0.10))] p-5">
      <span className="flex size-11 items-center justify-center rounded-full bg-[#12825C] text-[#F8C95A] shadow-[0_0_0_2px_#F5B83D]">
        <Headset className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-label text-text">{text}</p>
        <p className="text-meta text-text-muted">
          Ask your admins or SampConnect support. You’ll see the answer here and get notified.
        </p>
      </div>
      <button
        type="button"
        onClick={onAsk}
        className="rounded-full bg-[#12825C] px-4 py-2 text-label text-white shadow-[0_0_0_1.5px_#F5B83D] hover:bg-[#0F6B4F]"
      >
        Ask a question
      </button>
    </div>
  );
}

// ─── guides ─────────────────────────────────────────────────────────────────

function Guides({
  selected,
  onSelect,
  visible,
  onAsk,
}: {
  selected: string | null;
  onSelect: (id: string | null) => void;
  visible: (e: FeatureHelpEntry) => boolean;
  onAsk: (featureId: string) => void;
}) {
  const all = (FEATURE_HELP as readonly FeatureHelpEntry[]).filter(visible);
  const entry = selected ? featureHelp(selected) : all[0];
  return (
    <div className="grid gap-4 md:grid-cols-[260px_1fr]">
      <nav
        aria-label="Feature guides"
        className={cn('space-y-3', selected ? 'hidden md:block' : 'block')}
      >
        {FEATURE_HELP_CATEGORIES.map((c) => {
          const items = all.filter((e) => e.category === c);
          return items.length ? (
            <div key={c}>
              <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-[#C98A0B]">
                {FEATURE_HELP_CATEGORY_LABELS[c]}
              </p>
              {items.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => onSelect(e.id)}
                  aria-current={entry?.id === e.id || undefined}
                  className={cn(
                    'block w-full rounded-lg px-2 py-1.5 text-left text-label transition-colors',
                    entry?.id === e.id
                      ? 'bg-[#12825C]/12 text-text ring-1 ring-[#F5B83D]/60'
                      : 'text-text-muted hover:bg-surface-raised hover:text-text',
                  )}
                >
                  {e.title}
                </button>
              ))}
            </div>
          ) : null;
        })}
      </nav>
      {entry ? (
        <article
          className={cn(
            'flex flex-col overflow-hidden rounded-2xl border border-[#F5B83D]/40 bg-surface shadow-lg md:sticky md:top-16 md:max-h-[calc(100dvh-6rem)]',
            selected ? 'flex' : 'hidden md:flex',
          )}
        >
          <GuideBody
            key={entry.id}
            entry={entry}
            primary={false}
            closable={false}
            onBack={selected ? () => onSelect(null) : undefined}
            onRelated={onSelect}
          />
          <div className="flex items-center gap-2 border-t border-border px-5 py-3 text-meta text-text-muted">
            Still unsure?
            <button
              type="button"
              onClick={() => onAsk(entry.id)}
              className="font-medium text-[#12825C] hover:underline dark:text-[#4FD1A1]"
            >
              Ask about {entry.title}
            </button>
          </div>
        </article>
      ) : null}
    </div>
  );
}

// ─── FAQs ───────────────────────────────────────────────────────────────────

function Faqs({
  faqs,
  open,
  onOpen,
  onGuide,
  onAsk,
}: {
  faqs: HelpFaq[];
  open: string | null;
  onOpen: (id: string | null) => void;
  onGuide: (id: string) => void;
  onAsk: () => void;
}) {
  const [cat, setCat] = React.useState<FeatureHelpCategory | 'all'>('all');
  const cats = FEATURE_HELP_CATEGORIES.filter((c) => faqs.some((f) => f.category === c));
  const shown = cats.filter((c) => cat === 'all' || c === cat);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter questions">
        {(['all', ...cats] as const).map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCat(c)}
            aria-pressed={cat === c}
            className={cn(
              'rounded-full border px-3 py-1 text-meta transition-colors',
              cat === c
                ? 'border-[#F5B83D] bg-[#12825C] text-white'
                : 'border-border text-text-muted hover:border-[#12825C]/50 hover:text-text',
            )}
          >
            {c === 'all' ? `All (${faqs.length})` : FEATURE_HELP_CATEGORY_LABELS[c]}
          </button>
        ))}
      </div>
      {shown.map((c) => (
        <section key={c}>
          <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#C98A0B]">
            {FEATURE_HELP_CATEGORY_LABELS[c]}
          </h2>
          <div className="space-y-2">
            {faqs
              .filter((f) => f.category === c)
              .map((f) => (
                <FaqItem
                  key={f.id}
                  f={f}
                  open={open === f.id}
                  onToggle={() => onOpen(open === f.id ? null : f.id)}
                  onGuide={onGuide}
                />
              ))}
          </div>
        </section>
      ))}
      <StillNeedHelp text="Didn’t find your answer?" onAsk={onAsk} />
    </div>
  );
}

function FaqItem({
  f,
  open,
  onToggle,
  onGuide,
}: {
  f: HelpFaq;
  open: boolean;
  onToggle: () => void;
  onGuide: (id: string) => void;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (open) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [open]);
  const guide = f.featureId ? featureHelp(f.featureId) : undefined;
  const panel = `faq-${f.id}`;
  return (
    <div
      ref={ref}
      className={cn(
        'overflow-hidden rounded-xl border bg-surface transition-colors',
        open ? 'border-[#F5B83D]/70 shadow-md' : 'border-border',
      )}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={panel}
        className="flex w-full items-center gap-3 px-4 py-3 text-left"
      >
        <span
          className={cn(
            'flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold',
            open ? 'bg-[#12825C] text-[#F8C95A]' : 'bg-surface-raised text-text-subtle',
          )}
        >
          Q
        </span>
        <span className="min-w-0 flex-1 text-label text-text">{f.question}</span>
        <ChevronDown
          className={cn('size-4 text-text-subtle transition-transform', open && 'rotate-180')}
        />
      </button>
      {open ? (
        <div id={panel} className="border-t border-border/60 px-4 pb-4 pl-[52px] pt-3">
          <p className="text-body text-text">{f.answer}</p>
          {guide ? (
            <button
              type="button"
              onClick={() => onGuide(guide.id)}
              className="mt-2 inline-flex items-center gap-1.5 text-meta font-medium text-[#12825C] hover:underline dark:text-[#4FD1A1]"
            >
              <BookOpen className="size-3.5" /> Read the {guide.title} guide
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
