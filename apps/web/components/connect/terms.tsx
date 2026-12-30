'use client';
import * as React from 'react';
import { ChevronDown, Headset, ScrollText, Search, ShieldCheck } from 'lucide-react';
import { SAM_CONSENT_LABEL, SAM_FAQ, SAM_TERMS, SAM_TERMS_TITLE } from '@sampledge/contracts';
import { Button, cn, useToast } from '@sampledge/ui';
import { LogoMark } from '@/components/brand';
import { useConnect } from '@/lib/connect';

/** The whole text of the SampConnect Terms, one part under the other. */
export function TermsText({ className }: { className?: string }) {
  return (
    <div className={cn('flex flex-col gap-5', className)}>
      {SAM_TERMS.map((s, i) => (
        <section key={s.id} aria-labelledby={`terms-${s.id}`}>
          <h3 id={`terms-${s.id}`} className="text-label font-semibold text-text">
            {i + 1}. {s.title}
          </h3>
          <ul className="mt-1.5 list-disc space-y-1.5 ps-5 text-label font-normal text-text-muted marker:text-accent">
            {s.points.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/**
 * Before anything else opens: the terms, and a box the person ticks. The server refuses every
 * section until then, so closing this page changes nothing. The support team stays in reach.
 */
export function TermsGate({ onSupport, support }: { onSupport: () => void; support: number }) {
  const connect = useConnect()!;
  const { toast } = useToast();
  // Not in the Network yet: agreeing is joining, in one step. Who left is asked on its own page.
  // Somebody with an account of their own shows with a code that it is theirs first (same-person.tsx).
  const joins = connect.state === 'waiting' && !connect.samePerson;
  const [ticked, setTicked] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const agree = async () => {
    setBusy(true);
    try {
      await connect.acceptTerms(joins);
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
      setBusy(false);
    }
  };
  return (
    <main className="flex h-dvh items-center justify-center bg-surface-sunken/50 sm:p-6">
      <section
        data-testid="connect-terms"
        className="flex h-full w-full max-w-2xl flex-col overflow-hidden border-border bg-surface sm:h-auto sm:max-h-[min(860px,100%)] sm:rounded-3xl sm:border sm:shadow-lg"
      >
        <header className="flex items-center gap-3 border-b border-border px-5 py-4 sm:px-7">
          <LogoMark className="size-11 shrink-0 drop-shadow-md" />
          <div className="min-w-0">
            <h1 className="font-display text-h3 leading-tight text-text">{SAM_TERMS_TITLE}</h1>
            <p className="text-meta text-text-muted">
              Please read this once. It takes about two minutes.
            </p>
          </div>
        </header>
        <div
          tabIndex={0}
          role="region"
          aria-label={SAM_TERMS_TITLE}
          className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-7"
        >
          <TermsText />
        </div>
        <footer className="border-t border-border bg-surface px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-7">
          <label className="flex cursor-pointer items-start gap-3 text-label font-normal text-text">
            <input
              type="checkbox"
              checked={ticked}
              onChange={(e) => setTicked(e.target.checked)}
              data-testid="terms-box"
              className="mt-0.5 size-5 shrink-0 accent-[var(--accent,#0F6B4F)]"
            />
            {SAM_CONSENT_LABEL}
          </label>
          {joins ? (
            <p data-testid="terms-joins" className="mt-3 text-meta text-text-muted">
              When you join, everyone on SampConnect can find you by your name, photo and city.
              Nobody sees which site you use, your surveys or your health details. You can
              deactivate your account at any time in Settings.
            </p>
          ) : null}
          <Button
            className="mt-4 h-12 w-full"
            disabled={!ticked || busy}
            onClick={() => void agree()}
            data-testid="terms-agree"
          >
            <ShieldCheck /> {busy ? 'One moment…' : joins ? 'Agree and join' : 'Agree and continue'}
          </Button>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-meta text-text-muted">
            <span>Not now? Your dashboard works as always.</span>
            <Button size="sm" variant="ghost" onClick={onSupport}>
              <Headset /> Ask the Support Team{support ? ` (${support} new)` : ''}
            </Button>
          </div>
        </footer>
      </section>
    </main>
  );
}

/** Questions and answers, with a search over both. */
export function Questions() {
  const [q, setQ] = React.useState('');
  const [open, setOpen] = React.useState<string | null>(null);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const found = SAM_FAQ.filter((f) => {
    const text = `${f.question} ${f.answer}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
  return (
    <div className="flex flex-col gap-3" data-testid="connect-faq">
      <div className="relative">
        <Search
          className="pointer-events-none absolute start-3.5 top-1/2 size-[18px] -translate-y-1/2 text-text-subtle"
          aria-hidden
        />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          maxLength={80}
          placeholder="Search the questions"
          aria-label="Search the questions"
          className="h-11 w-full rounded-full border border-border bg-surface pe-3 ps-11 text-body text-text placeholder:text-text-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        />
      </div>
      <p className="sr-only" role="status">
        {found.length} {found.length === 1 ? 'question' : 'questions'}
      </p>
      {found.length ? (
        <ul className="divide-y divide-border rounded-2xl border border-border bg-surface">
          {found.map((f) => {
            const on = open === f.id || (found.length === 1 && !!words.length);
            return (
              <li key={f.id}>
                <h3>
                  <button
                    type="button"
                    aria-expanded={on}
                    aria-controls={`faq-${f.id}`}
                    onClick={() => setOpen(on ? null : f.id)}
                    className="flex min-h-12 w-full items-center gap-3 px-4 py-3 text-start text-label font-medium text-text"
                  >
                    <span className="min-w-0 flex-1">{f.question}</span>
                    <ChevronDown
                      aria-hidden
                      className={cn(
                        'size-4 shrink-0 text-text-subtle transition-transform',
                        on && 'rotate-180',
                      )}
                    />
                  </button>
                </h3>
                <p
                  id={`faq-${f.id}`}
                  hidden={!on}
                  className="px-4 pb-4 text-label font-normal text-text-muted"
                >
                  {f.answer}
                </p>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-label font-normal text-text-muted">
          Nothing found. Try another word, or ask your Support Team in Messages.
        </p>
      )}
    </div>
  );
}

/** What was agreed to, when, and the text to read again. */
export function TermsSection() {
  const { terms } = useConnect()!;
  return (
    <div className="flex flex-col gap-4">
      <p className="flex items-center gap-3 rounded-2xl bg-accent-soft p-4 text-label font-normal text-text">
        <ScrollText className="size-5 shrink-0 text-accent" aria-hidden />
        <span>
          {terms.at
            ? `You agreed to these terms on ${new Date(terms.at).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}.`
            : 'You have not agreed to these terms yet.'}{' '}
          <span className="text-text-muted">Version {terms.version}</span>
        </span>
      </p>
      <TermsText />
    </div>
  );
}
