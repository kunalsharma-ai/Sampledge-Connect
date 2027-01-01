'use client';
import * as React from 'react';
import { CheckCircle2, CircleAlert, ExternalLink, Plus, Save, Trash2 } from 'lucide-react';
import {
  EMPTY_PAGE_SEO,
  SITE_PRODUCTS,
  SiteSettingsSchema,
  type SiteAdmin,
  type SitePageSeo,
  type SiteSettings,
} from '@sampledge/contracts';
import { Button, Field, Input, StateView, Switch, Textarea, cn, useToast } from '@sampledge/ui';
import { ECOSYSTEM } from '@/components/site/ecosystem';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { SEO_PAGES } from '@/lib/site/seo-pages';
import { selectClass } from '../workspace/work-ui';
import { errorText } from './api';

const PARTS = [
  { id: 'support', label: 'Support' },
  { id: 'contact', label: 'Contact details' },
  { id: 'products', label: 'Product links' },
  { id: 'pages', label: 'Search engines: pages' },
  { id: 'search', label: 'Search engines: website' },
  { id: 'redirects', label: 'Redirects' },
] as const;
type Part = (typeof PARTS)[number]['id'];
const KNOWN = new Map(ECOSYSTEM.flatMap((g) => g.items.map((i) => [i.name, i.url] as const)));

/** Console → Platform configuration → Website (docs/public-site.md → Settings). */
export function WebsiteTab({ online }: { online: boolean }) {
  const { getAccessToken } = useAuth();
  const { toast } = useToast();
  const [view, setView] = React.useState<SiteAdmin | null>(null);
  const [s, setS] = React.useState<SiteSettings | null>(null);
  const [part, setPart] = React.useState<Part>('support');
  const [error, setError] = React.useState<string | null>(null);
  const [bad, setBad] = React.useState<{ at: string; message: string } | null>(null);
  const [busy, setBusy] = React.useState(false);
  const req = React.useCallback(
    async (method: 'GET' | 'PUT', body?: unknown) =>
      apiRequest<SiteAdmin>(method, '/v1/platform/site', { token: await getAccessToken(), body }),
    [getAccessToken],
  );
  const load = React.useCallback(async () => {
    try {
      const v = await req('GET');
      setView(v);
      setS(v.settings);
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  }, [req]);
  React.useEffect(() => void load(), [load]);

  if (error)
    return (
      <StateView
        state="error"
        title="Couldn’t load the website settings"
        description={error}
        action={
          <Button size="sm" variant="secondary" onClick={() => void load()}>
            Try again
          </Button>
        }
      />
    );
  if (!view || !s) return <StateView state="loading" />;
  const dirty = JSON.stringify(s) !== JSON.stringify(view.settings);
  const set = <K extends keyof SiteSettings>(k: K, patch: Partial<SiteSettings[K]>) =>
    setS({ ...s, [k]: { ...s[k], ...patch } });
  const save = async () => {
    const ok = SiteSettingsSchema.safeParse(s);
    if (!ok.success) {
      const i = ok.error.issues[0]!;
      const [a, b] = i.path.map(String);
      setPart(a === 'seo' ? (b === 'pages' ? 'pages' : b === 'redirects' ? 'redirects' : 'search') : (a as Part)); // prettier-ignore
      return setBad({ at: i.path.join('.'), message: i.message });
    }
    setBad(null);
    setBusy(true);
    try {
      const v = await req('PUT', { rev: view.rev, settings: ok.data });
      setView(v);
      setS(v.settings);
      toast({ title: 'Saved. The website shows it within about two minutes', tone: 'success' });
    } catch (e) {
      toast({ title: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  /** Shown under the field it belongs to. */
  const err = (at: string) => (bad?.at === at ? bad.message : undefined);

  return (
    <div className="flex flex-col gap-5" data-testid="website-console">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-surface p-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-title font-semibold text-text">Website</h2>
          <p className="text-meta text-text-muted">
            {view.savedAt
              ? `Last saved ${new Date(view.savedAt).toLocaleString()}${view.savedBy ? ` by ${view.savedBy}` : ''}`
              : 'Nothing set yet. What is empty is not shown on the website.'}
          </p>
        </div>
        <Button asChild variant="secondary" size="sm">
          <a href="/" target="_blank" rel="noopener">
            <ExternalLink /> Open the website
          </a>
        </Button>
        <Button size="sm" disabled={!dirty || busy || !online} onClick={() => void save()}>
          <Save /> Save
        </Button>
        {bad ? (
          <p role="alert" className="w-full text-label text-danger">
            {bad.message}
          </p>
        ) : null}
      </div>
      <div role="tablist" aria-label="Website settings" className="flex flex-wrap gap-2">
        {PARTS.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={part === p.id}
            onClick={() => setPart(p.id)}
            className={cn(
              'rounded-full border px-4 py-2 text-label focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              part === p.id
                ? 'border-accent bg-accent-soft text-text'
                : 'border-border bg-surface text-text-muted hover:text-text',
            )}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="rounded-2xl border border-border bg-surface p-5">
        {part === 'support' ? (
          <div className="grid max-w-2xl gap-5">
            <p className="text-body text-text-muted">
              Visitors chat with your own people. The chat and the requests belong to one
              SampConnect workspace, the one of your support team, and are answered in its Business
              Inbox: assign, add notes for the team, hand on and close.
            </p>
            <ol className="list-decimal space-y-1 ps-5 text-body text-text-muted">
              <li>
                In the support team’s workspace open Business → Website Chat and add this website.
              </li>
              <li>
                Leave the chatbot empty, so that people answer. Write a subtitle you can keep: the
                first one promises an answer within minutes. Set your opening hours in the Business
                profile.
              </li>
              <li>
                Copy the key (the part after data-chat) and the address of your support page here.
              </li>
            </ol>
            <Field
              label="Key of the website chat"
              htmlFor="site-chat"
              error={err('support.chatKey')}
            >
              <Input
                id="site-chat"
                value={s.support.chatKey}
                onChange={(e) => set('support', { chatKey: keyOf(e.target.value) })}
              />
            </Field>
            <Answering state={view.chat} what="chat" />
            <Field
              label="Support page for requests"
              htmlFor="site-desk"
              hint="Business → Tickets & Help → the last part of its address, after /support/"
              error={err('support.desk')}
            >
              <Input
                id="site-desk"
                value={s.support.desk}
                onChange={
                  (e) =>
                  set('support', { desk: e.target.value.trim().replace(/^.*\/support\//, '').replace(/[/?#].*$/, '') }) // prettier-ignore
                }
              />
            </Field>
            <Answering state={view.desk} what="support page" />
            <Field
              label="When you answer"
              htmlFor="site-time"
              hint="Only what you can keep, like “We answer on working days, usually the same day”. Empty = the website promises nothing."
            >
              <Input
                id="site-time"
                maxLength={120}
                value={s.support.answerTime}
                onChange={(e) => set('support', { answerTime: e.target.value })}
              />
            </Field>
          </div>
        ) : part === 'contact' ? (
          <div className="grid max-w-2xl gap-5">
            {(
              [
                ['company', 'Legal name of the company', ''],
                ['email', 'Email address for visitors', ''],
                ['phone', 'Phone number', 'With + and the country code'],
                ['hours', 'Opening hours', ''],
              ] as const
            ).map(([k, label, hint]) => (
              <Field
                key={k}
                label={label}
                htmlFor={`site-${k}`}
                hint={hint}
                error={err(`contact.${k}`)}
              >
                <Input
                  id={`site-${k}`}
                  value={s.contact[k]}
                  onChange={(e) => set('contact', { [k]: e.target.value })}
                />
              </Field>
            ))}
            <Field label="Address" htmlFor="site-address" hint="One line each">
              <Textarea
                id="site-address"
                rows={3}
                value={s.contact.address}
                onChange={(e) => set('contact', { address: e.target.value })}
              />
            </Field>
            <Field
              label="Official profiles"
              htmlFor="site-profiles"
              hint="One address in each line. Search engines use them to know which profiles are yours."
              error={bad?.at.startsWith('contact.profiles') ? bad.message : undefined}
            >
              <Textarea
                id="site-profiles"
                rows={4}
                value={s.contact.profiles.join('\n')}
                onChange={(e) =>
                  set('contact', { profiles: e.target.value ? e.target.value.split('\n') : [] })
                }
              />
            </Field>
          </div>
        ) : part === 'products' ? (
          <div className="grid max-w-2xl gap-4">
            <p className="text-body text-text-muted">
              On the page “Our ecosystem”. A product without an address is shown without a link.
            </p>
            {SITE_PRODUCTS.map((name) => (
              <Field
                key={name}
                label={name}
                htmlFor={`site-p-${name}`}
                error={err(`products.${name}`)}
              >
                <Input
                  id={`site-p-${name}`}
                  inputMode="url"
                  placeholder={KNOWN.get(name) ?? 'https://'}
                  value={s.products[name] ?? ''}
                  onChange={(e) =>
                    setS({ ...s, products: { ...s.products, [name]: e.target.value } })
                  }
                />
              </Field>
            ))}
          </div>
        ) : part === 'pages' ? (
          <Pages pages={s.seo.pages} bad={bad} onChange={(pages) => set('seo', { pages })} />
        ) : part === 'search' ? (
          <div className="grid max-w-2xl gap-5">
            <Field
              label="Address of the website"
              htmlFor="site-origin"
              hint={`The one search engines should show. Empty = ${view.origin || 'the address of this installation'}`}
              error={err('seo.origin')}
            >
              <Input
                id="site-origin"
                placeholder="https://"
                value={s.seo.origin}
                onChange={(e) => set('seo', { origin: e.target.value })}
              />
            </Field>
            {(
              [
                ['google', 'Google Search Console', 'The code inside content="…" of the HTML tag'],
                ['bing', 'Bing Webmaster Tools', 'The code inside content="…" of the meta tag'],
                ['ga4', 'Google Analytics 4', 'Measurement id, like G-XXXXXXXXXX'],
                [
                  'gtm',
                  'Google Tag Manager',
                  'Container id, like GTM-XXXXXXX. When set, it loads instead of Analytics',
                ],
              ] as const
            ).map(([k, label, hint]) => (
              <Field
                key={k}
                label={label}
                htmlFor={`site-${k}`}
                hint={hint}
                error={err(`seo.${k}`)}
              >
                <Input
                  id={`site-${k}`}
                  value={s.seo[k]}
                  onChange={(e) => set('seo', { [k]: e.target.value })}
                />
              </Field>
            ))}
            <p className="text-label font-normal text-text-muted">
              Visitors are asked first. Nothing from Google loads before they say yes. Sitemap:{' '}
              <a className="underline" href="/sitemap.xml" target="_blank" rel="noopener">
                /sitemap.xml
              </a>
              . Rules for crawlers:{' '}
              <a className="underline" href="/robots.txt" target="_blank" rel="noopener">
                /robots.txt
              </a>
              .
            </p>
          </div>
        ) : (
          <div className="grid gap-4">
            <p className="text-body text-text-muted">
              An old address leads to a new one for good (301). Use it when a page moved.
            </p>
            {s.seo.redirects.map((r, i) => {
              const edit = (patch: Partial<typeof r>) =>
                set('seo', {
                  redirects: s.seo.redirects.map((x, j) => (j === i ? { ...x, ...patch } : x)),
                });
              return (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <Input
                    aria-label={`Old address ${i + 1}`}
                    placeholder="/old-page"
                    className="max-w-xs"
                    value={r.from}
                    onChange={(e) => edit({ from: e.target.value })}
                  />
                  <span aria-hidden>→</span>
                  <Input
                    aria-label={`New address ${i + 1}`}
                    placeholder="/features"
                    className="max-w-xs"
                    value={r.to}
                    onChange={(e) => edit({ to: e.target.value })}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Remove redirect ${i + 1}`}
                    onClick={() =>
                      set('seo', { redirects: s.seo.redirects.filter((_, j) => j !== i) })
                    }
                  >
                    <Trash2 />
                  </Button>
                </div>
              );
            })}
            <Button
              className="justify-self-start"
              size="sm"
              variant="secondary"
              onClick={() => set('seo', { redirects: [...s.seo.redirects, { from: '', to: '' }] })}
            >
              <Plus /> Add a redirect
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

/** The whole line from Website Chat may be pasted. */
const keyOf = (v: string) => /data-chat="([^"]+)"/.exec(v)?.[1] ?? v.trim();

function Answering({ state, what }: { state: SiteAdmin['chat']; what: string }) {
  if (!state) return null;
  return (
    <p
      className={cn(
        '-mt-3 flex items-center gap-2 text-label',
        state.ok ? 'text-success' : 'text-danger',
      )}
      role="status"
    >
      {state.ok ? <CheckCircle2 className="size-4" /> : <CircleAlert className="size-4" />}
      {state.ok
        ? `The saved ${what} answers: ${state.name}`
        : `The saved ${what} does not answer. Check that it is switched on.`}
    </p>
  );
}

function Pages({
  pages,
  bad,
  onChange,
}: {
  pages: SiteSettings['seo']['pages'];
  bad: { at: string; message: string } | null;
  onChange: (p: SiteSettings['seo']['pages']) => void;
}) {
  const [path, setPath] = React.useState('/');
  const p = SEO_PAGES.find((x) => x.path === path)!;
  const own = pages[path] ?? EMPTY_PAGE_SEO;
  const put = (patch: Partial<SitePageSeo>) => {
    const next = { ...own, ...patch };
    const rest = { ...pages };
    delete rest[path];
    onChange(JSON.stringify(next) === JSON.stringify(EMPTY_PAGE_SEO) ? rest : { ...rest, [path]: next }); // prettier-ignore
  };
  const title = own.title || (p.kind === 'home' ? p.title : `${p.title} · SampConnect`);
  const text = own.description || p.description;
  const err = (k: string) => (bad?.at === `seo.pages.${path}.${k}` ? bad.message : undefined);
  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)]">
      <div className="grid gap-5">
        <Field label="Page" htmlFor="seo-page">
          <select
            id="seo-page"
            className={selectClass}
            value={path}
            onChange={(e) => setPath(e.target.value)}
          >
            {SEO_PAGES.map((x) => (
              <option key={x.path} value={x.path}>
                {x.name} ({x.path}){pages[x.path] ? ' · changed' : ''}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Title"
          htmlFor="seo-title"
          hint={`${title.length} letters. Up to about 60 are shown.`}
          error={err('title')}
        >
          <Input
            id="seo-title"
            maxLength={70}
            placeholder={p.title}
            value={own.title}
            onChange={(e) => put({ title: e.target.value })}
          />
        </Field>
        <Field
          label="Description"
          htmlFor="seo-text"
          hint={`${text.length} letters. Up to about 155 are shown.`}
          error={err('description')}
        >
          <Textarea
            id="seo-text"
            rows={3}
            maxLength={180}
            placeholder={p.description}
            value={own.description}
            onChange={(e) => put({ description: e.target.value })}
          />
        </Field>
        <Field
          label="Keywords"
          htmlFor="seo-words"
          hint="With commas. Google does not use them; some other engines do."
        >
          <Input
            id="seo-words"
            value={own.keywords}
            onChange={(e) => put({ keywords: e.target.value })}
          />
        </Field>
        <Field label="Title when shared" htmlFor="seo-share">
          <Input
            id="seo-share"
            placeholder="Like the title"
            value={own.shareTitle}
            onChange={(e) => put({ shareTitle: e.target.value })}
          />
        </Field>
        <Field label="Text when shared" htmlFor="seo-sharetext">
          <Input
            id="seo-sharetext"
            placeholder="Like the description"
            value={own.shareText}
            onChange={(e) => put({ shareText: e.target.value })}
          />
        </Field>
        <Field
          label="What the shared picture shows"
          htmlFor="seo-alt"
          hint="For people who can’t see it"
        >
          <Input
            id="seo-alt"
            placeholder={p.shareAlt}
            value={own.imageAlt}
            onChange={(e) => put({ imageAlt: e.target.value })}
          />
        </Field>
        <Field
          label="Original address"
          htmlFor="seo-canonical"
          hint="Only when this page is a copy of another one (canonical)"
          error={err('canonical')}
        >
          <Input
            id="seo-canonical"
            placeholder="This page"
            value={own.canonical}
            onChange={(e) => put({ canonical: e.target.value })}
          />
        </Field>
        <Field
          label="More structured data"
          htmlFor="seo-json"
          hint="JSON-LD with a @type. The page already describes itself; ratings are refused."
          error={err('jsonLd')}
        >
          <Textarea
            id="seo-json"
            rows={5}
            className="font-mono"
            value={own.jsonLd}
            onChange={(e) => put({ jsonLd: e.target.value })}
          />
        </Field>
        <Switch
          label="Keep this page out of search results and the sitemap"
          checked={own.hidden || !!p.hidden}
          disabled={!!p.hidden}
          onChange={(hidden) => put({ hidden })}
        />
      </div>
      <div>
        <p className="mb-3 text-label text-text-muted">About how a search result looks</p>
        <div className="rounded-2xl border border-border bg-white p-5 text-left text-[#202124]">
          <p className="truncate text-[14px] text-[#4d5156]">
            SampConnect › {path.slice(1) || 'home'}
          </p>
          <p className="mt-1 line-clamp-1 text-[20px] leading-snug text-[#1a0dab]">{title}</p>
          <p className="mt-1 line-clamp-2 text-[14px] leading-normal text-[#4d5156]">{text}</p>
        </div>
        <p className="mb-3 mt-6 text-label text-text-muted">About how a shared link looks</p>
        <div className="overflow-hidden rounded-2xl border border-border bg-surface-raised">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/site/share/${p.share}.jpg`}
            alt={own.imageAlt || p.shareAlt}
            width={1200}
            height={630}
            className="w-full"
          />
          <div className="p-4">
            <p className="text-label text-text">{own.shareTitle || title}</p>
            <p className="mt-1 line-clamp-2 text-meta text-text-muted">{own.shareText || text}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
