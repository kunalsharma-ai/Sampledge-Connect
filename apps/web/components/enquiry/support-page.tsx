'use client';
import * as React from 'react';
import { ArrowLeft, ChevronRight, Megaphone, Search, ThumbsDown, ThumbsUp } from 'lucide-react';
import { SendTicketSchema, type PublicArticle, type PublicHelp } from '@sampledge/contracts';
import { Button, Field, Input, StateView, Textarea } from '@sampledge/ui';
import { selectClass } from '@/components/business/select-class';
import { ShopButton, ShopShell, pageError } from '@/components/shop/shop-parts';
import { usePersonRequest } from '@/components/webchat/chat-link-pages';
import { ApiFailure, apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { HelpText } from './help-text';

const card = 'rounded-2xl border border-border bg-surface';
const fits = (q: string, ...texts: string[]) => {
  const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 1); // prettier-ignore
  const all = texts.join(' ').toLowerCase();
  return words.length > 0 && words.every((w) => all.includes(w));
};
/** Something like the subject somebody is writing: one longer word is enough. */
const near = (subject: string, title: string) =>
  subject
    .toLowerCase()
    .split(/\W+/)
    .some((w) => w.length > 3 && title.toLowerCase().includes(w));

/** /support/<slug>: find an answer, or send a question (docs/support-tickets.md). */
export function SupportPage({ slug, start }: { slug: string; start: string | null }) {
  const path = `/v1/support-pages/${encodeURIComponent(slug)}`;
  const [p, setP] = React.useState<PublicHelp | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [q, setQ] = React.useState('');
  const [article, setArticle] = React.useState<string | null>(start);
  const [asking, setAsking] = React.useState(false);
  React.useEffect(() => {
    apiRequest<PublicHelp>('GET', path).then(
      (x) => {
        setP(x);
        document.title = `${x.business.name}: ${x.title}`;
      },
      (e) => setError(e instanceof ApiFailure && e.status === 404 ? 'gone' : pageError(e)),
    );
  }, [path]);
  // The way back in the browser leads from an article to the page.
  React.useEffect(() => {
    const back = () => setArticle(new URLSearchParams(location.search).get('article'));
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);
  const open = (id: string | null) => {
    history.pushState(null, '', id ? `?article=${encodeURIComponent(id)}` : location.pathname);
    setArticle(id);
    window.scrollTo(0, 0);
  };
  if (!p)
    return (
      <div className="grid min-h-dvh place-items-center bg-bg p-6">
        <StateView
          state={error ? 'error' : 'loading'}
          title={error === 'gone' ? 'This page is not open' : undefined}
          description={
            error === 'gone' ? 'Ask the business for another way.' : (error ?? undefined)
          }
        />
      </div>
    );
  const searching = q.trim().length > 1;
  const questions = searching ? p.questions.filter((x) => fits(q, x.title, x.body)) : p.questions;
  const articles = searching ? p.articles.filter((x) => fits(q, x.title, x.start, x.section)) : p.articles; // prettier-ignore
  const sections = [...new Set(articles.map((a) => a.section))].sort((a, b) => Number(!a) - Number(!b) || a.localeCompare(b)); // prettier-ignore
  return (
    <ShopShell kind="Help" name={p.business.name} logo={p.business.logo} color={p.color}>
      <div className="mx-auto max-w-3xl space-y-6" data-testid="support-page">
        {article ? (
          <Article path={path} id={article} onBack={() => open(null)} />
        ) : asking ? (
          <AskForm slug={slug} page={p} onBack={() => setAsking(false)} onArticle={open} />
        ) : (
          <>
            <div className="text-center">
              <h1 className="text-h1 text-text">{p.title}</h1>
              {p.intro ? (
                <p className="mt-1 whitespace-pre-wrap text-body text-text-muted">{p.intro}</p>
              ) : null}
            </div>
            {p.notices.map((n) => (
              <aside key={n.id} className={`${card} flex gap-3 border-warning/50 p-4`}>
                <Megaphone className="size-5 shrink-0 text-warning" />
                <div>
                  <h2 className="text-label font-semibold text-text">{n.title}</h2>
                  <HelpText body={n.body} />
                </div>
              </aside>
            ))}
            {p.articles.length + p.questions.length > 0 ? (
              <div className="relative">
                <Search className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-text-subtle" />
                <Input
                  aria-label="Search for an answer"
                  placeholder="Search for an answer"
                  className="h-12 rounded-2xl ps-12"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              </div>
            ) : null}
            {questions.length ? (
              <section className={`${card} divide-y divide-border`}>
                {questions.map((x) => (
                  <details key={x.id} className="group p-4">
                    <summary className="flex cursor-pointer list-none items-center gap-2 text-label font-semibold text-text">
                      <span className="flex-1">{x.title}</span>
                      <ChevronRight className="size-4 text-text-subtle transition-transform group-open:rotate-90" />
                    </summary>
                    <div className="mt-2">
                      <HelpText body={x.body} />
                    </div>
                  </details>
                ))}
              </section>
            ) : null}
            {sections.map((s) => (
              <section key={s}>
                {s ? <h2 className="mb-2 text-h3 text-text">{s}</h2> : null}
                <ul className="grid gap-3 sm:grid-cols-2">
                  {articles
                    .filter((a) => a.section === s)
                    .map((a) => (
                      <li key={a.id}>
                        <button
                          type="button"
                          onClick={() => open(a.id)}
                          className={`${card} h-full w-full p-4 text-start hover:border-[var(--shop)]`}
                        >
                          <span className="block text-label font-semibold text-text">
                            {a.title}
                          </span>
                          <span className="mt-1 line-clamp-2 block text-meta text-text-muted">
                            {a.start}
                          </span>
                        </button>
                      </li>
                    ))}
                </ul>
              </section>
            ))}
            {searching && !questions.length && !articles.length ? (
              <p className="text-center text-label text-text-muted">
                Nothing found. Try other words{p.tickets ? ', or ask us' : ''}.
              </p>
            ) : null}
            <Contact page={p} path={path} onAsk={() => setAsking(true)} />
          </>
        )}
      </div>
    </ShopShell>
  );
}

function Contact({ page: p, path, onAsk }: { page: PublicHelp; path: string; onAsk: () => void }) {
  const [finding, setFinding] = React.useState(false);
  const [email, setEmail] = React.useState('');
  const [said, setSaid] = React.useState<string | null>(null);
  if (!p.tickets && !p.business.chatUrl) return null;
  return (
    <section className={`${card} p-5 text-center`}>
      <h2 className="text-h3 text-text">Did you not find it?</h2>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {p.tickets ? (
          <ShopButton type="button" onClick={onAsk}>
            Send us a question
          </ShopButton>
        ) : null}
        {p.business.chatUrl ? (
          <Button asChild variant="secondary">
            <a href={p.business.chatUrl}>Chat with us</a>
          </Button>
        ) : null}
      </div>
      {!p.tickets ? null : said ? (
        <p role="status" className="mt-3 text-label text-text-muted">
          {said}
        </p>
      ) : finding ? (
        <form
          className="mx-auto mt-4 flex max-w-md gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            apiRequest('POST', `${path}/find`, { body: { email } }).then(
              () => setSaid('If there is a ticket with this address, its link is on the way.'),
              (err) => setSaid(pageError(err)),
            );
          }}
        >
          <Input
            type="email"
            required
            aria-label="Your email"
            placeholder="Your email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Button type="submit" variant="secondary">
            Send the link
          </Button>
        </form>
      ) : (
        <button
          type="button"
          className="mt-3 text-label text-text-muted underline"
          onClick={() => setFinding(true)}
        >
          I have a ticket and lost its link
        </button>
      )}
    </section>
  );
}

function Back({ onBack }: { onBack: () => void }) {
  return (
    <button
      type="button"
      onClick={onBack}
      className="flex items-center gap-1.5 text-label text-text-muted hover:text-text"
    >
      <ArrowLeft className="size-4 rtl:rotate-180" /> Back
    </button>
  );
}

function Article({ path, id, onBack }: { path: string; id: string; onBack: () => void }) {
  const [a, setA] = React.useState<PublicArticle | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [voted, setVoted] = React.useState(false);
  const at = `${path}/articles/${encodeURIComponent(id)}`;
  React.useEffect(() => {
    setA(null);
    setVoted(false);
    apiRequest<PublicArticle>('GET', at).then(
      setA,
      (e) =>
      setError(e instanceof ApiFailure && e.status === 404 ? 'This article is not here any more.' : pageError(e)), // prettier-ignore
    );
  }, [at]);
  const vote = (yes: boolean) => {
    setVoted(true);
    // Once a day; a second try is no news for the reader.
    void apiRequest('POST', `${at}/helped`, { body: { yes } }).catch(() => undefined);
  };
  return (
    <div className="space-y-4">
      <Back onBack={onBack} />
      {!a ? (
        <StateView state={error ? 'error' : 'loading'} description={error ?? undefined} />
      ) : (
        <article className={`${card} p-6`} data-testid="help-article">
          {a.section ? <p className="text-meta text-text-subtle">{a.section}</p> : null}
          <h1 className="text-h2 text-text">{a.title}</h1>
          <div className="mt-4">
            <HelpText body={a.body} />
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-border pt-4">
            {voted ? (
              <p role="status" className="text-label text-text-muted">
                Thank you.
              </p>
            ) : (
              <>
                <span className="text-label text-text-muted">Did this help?</span>
                <Button size="sm" variant="secondary" onClick={() => vote(true)}>
                  <ThumbsUp /> Yes
                </Button>
                <Button size="sm" variant="secondary" onClick={() => vote(false)}>
                  <ThumbsDown /> No
                </Button>
              </>
            )}
          </div>
        </article>
      )}
    </div>
  );
}

function AskForm({
  slug,
  page: p,
  onBack,
  onArticle,
}: {
  slug: string;
  page: PublicHelp;
  onBack: () => void;
  onArticle: (id: string) => void;
}) {
  const auth = useAuth();
  const asPerson = usePersonRequest();
  const signedIn = auth.status === 'signed-in';
  const [v, setV] = React.useState({ name: '', email: '', phone: '', subject: '', text: '', categoryId: '', website: '' }); // prettier-ignore
  const [bad, setBad] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const key = React.useRef('');
  const set = (x: Partial<typeof v>) => setV((y) => ({ ...y, ...x }));
  const mine = auth.session?.user.displayName ?? '';
  React.useEffect(() => {
    if (signedIn && mine) setV((x) => (x.name ? x : { ...x, name: mine }));
  }, [signedIn, mine]);
  const hints = [
    ...p.articles.filter((a) => near(v.subject, a.title)),
  ].slice(0, 3); // prettier-ignore
  const send = async () => {
    key.current ||= crypto.randomUUID();
    const ok = SendTicketSchema.safeParse({
      ...v,
      key: key.current,
      categoryId: v.categoryId || null,
    });
    if (!ok.success) return setBad(ok.error.issues[0]!.message);
    if (!signedIn && !ok.data.email) return setBad('Enter your email');
    setBusy(true);
    setBad(null);
    try {
      const at = encodeURIComponent(slug);
      const r = signedIn
        ? await asPerson<{ link: string | null }>(`/v1/network/support-tickets/${at}`, ok.data)
        : await apiRequest<{ link: string | null }>('POST', `/v1/support-pages/${at}/tickets`, { body: ok.data }); // prettier-ignore
      if (r.link) return location.assign(new URL(r.link).pathname);
    } catch (e) {
      setBad(pageError(e));
    }
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      <Back onBack={onBack} />
      <form
        noValidate
        className={`${card} space-y-4 p-6`}
        data-testid="ask-form"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <h1 className="text-h2 text-text">Send us a question</h1>
        <Field label="What is it about?" htmlFor="s-subject">
          <Input
            id="s-subject"
            maxLength={160}
            value={v.subject}
            onChange={(e) => set({ subject: e.target.value })}
          />
        </Field>
        {hints.length ? (
          <div className="rounded-xl bg-surface-sunken p-3">
            <p className="text-meta text-text-muted">Maybe this helps already:</p>
            <ul>
              {hints.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    className="text-start text-label text-accent hover:underline"
                    onClick={() => onArticle(a.id)}
                  >
                    {a.title}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {p.categories.length ? (
          <Field label="Category" htmlFor="s-cat" hint="Optional">
            <select
              id="s-cat"
              className={selectClass}
              value={v.categoryId}
              onChange={(e) => set({ categoryId: e.target.value })}
            >
              <option value="">I am not sure</option>
              {p.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        <Field label="Tell us more" htmlFor="s-text" hint="You can add pictures on the next page.">
          <Textarea
            id="s-text"
            rows={6}
            maxLength={5000}
            value={v.text}
            onChange={(e) => set({ text: e.target.value })}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" htmlFor="s-name">
            <Input
              id="s-name"
              autoComplete="name"
              maxLength={120}
              value={v.name}
              onChange={(e) => set({ name: e.target.value })}
            />
          </Field>
          {signedIn ? null : (
            <Field label="Email" htmlFor="s-email" hint="Our answer goes there.">
              <Input
                id="s-email"
                type="email"
                autoComplete="email"
                value={v.email}
                onChange={(e) => set({ email: e.target.value })}
              />
            </Field>
          )}
        </div>
        {/* Only programs fill this in: people never see it. */}
        <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden">
          <label>
            Website
            <input
              tabIndex={-1}
              autoComplete="off"
              value={v.website}
              onChange={(e) => set({ website: e.target.value })}
            />
          </label>
        </div>
        {bad ? (
          <p role="alert" className="text-label text-danger">
            {bad}
          </p>
        ) : null}
        <ShopButton type="submit" disabled={busy} className="w-full">
          Send
        </ShopButton>
        {signedIn ? (
          <p className="text-meta text-text-subtle">
            Our answer comes into your chat with {p.business.name} on SampConnect.
          </p>
        ) : null}
      </form>
    </div>
  );
}
