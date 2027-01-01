'use client';
import * as React from 'react';
import type { LegalDocId, LegalLive } from '@sampledge/contracts';
import { rich } from '@sampledge/i18n/react';
import { useLegal, useLegalLang } from '@/lib/legal';
import { CheckRow } from './fields';

const DOCS: LegalDocId[] = ['terms', 'offers', 'privacy'];

function links(
  texts: LegalLive['texts']['en'],
  lang: string,
  urls: Partial<Record<string, string>>,
  className = '',
) {
  return Object.fromEntries(
    DOCS.map((d) => [
      d,
      <a
        key={d}
        href={urls[d] ?? `/terms?lang=${lang}#${d}`}
        target="_blank"
        rel="noreferrer"
        className={`font-semibold text-accent hover:underline ${className}`}
      >
        {texts[d].title}
      </a>,
    ]),
  );
}

/** The box at sign-up, in the words MADP published. Never ticked for the person. */
export function LegalConsent({
  id,
  checked,
  onChange,
  invalid,
  termsUrl,
  privacyUrl,
  children,
}: {
  id: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  invalid?: boolean;
  /** The pages of another site, when the Console set them for social sign-in. */
  termsUrl?: string;
  privacyUrl?: string;
  children?: React.ReactNode;
}) {
  const legal = useLegal();
  const lang = useLegalLang();
  if (!legal) return <div className="h-16 animate-pulse rounded-xl bg-surface-sunken" aria-busy />;
  const texts = legal.texts[lang];
  // The server answers with this site's own /terms when the Console set no other page.
  const own = (u?: string) =>
    u && !u.startsWith(`${window.location.origin}/terms`) ? u : undefined;
  return (
    <div data-testid="legal-consent">
      <CheckRow id={id} checked={checked} onChange={onChange} invalid={invalid}>
        {rich(
          texts.consent.signup,
          links(texts, lang, { terms: own(termsUrl), privacy: own(privacyUrl) }),
        )}
      </CheckRow>
      <p className="ms-7 mt-1.5 text-meta text-text-muted">
        {texts.consent.note} {children}
      </p>
    </div>
  );
}

/** Under the sign-in form: what applies, and where to read it. */
export function LegalLoginNote() {
  const legal = useLegal();
  const lang = useLegalLang();
  if (!legal) return <div className="mt-4 h-10" aria-hidden />;
  const texts = legal.texts[lang];
  // On their own line, not inside a sentence: each needs a full-size touch target (24px).
  const to = links(texts, lang, {}, 'inline-flex min-h-6 items-center');
  return (
    <div data-testid="legal-login" className="mt-4 text-center text-meta text-text-muted">
      <p>{texts.consent.login}</p>
      <p className="mt-1 flex flex-wrap justify-center gap-x-3 gap-y-1">{DOCS.map((d) => to[d])}</p>
    </div>
  );
}
