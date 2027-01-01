import { useEffect, useState } from 'react';
import {
  DEFAULT_LEGAL_TEXTS,
  LEGAL_BUILT_IN_VERSION,
  apiBaseFor,
  apiUrl,
  type LegalLang,
  type LegalLive,
} from '@sampledge/contracts';
import { useI18n } from '@sampledge/i18n/react';

/** The text that came with this build, for when the server can't be asked. */
const BUILT_IN: LegalLive = {
  version: LEGAL_BUILT_IN_VERSION,
  publishedAt: null,
  texts: DEFAULT_LEGAL_TEXTS,
};

const asked = new Map<string, Promise<LegalLive>>();
function ask(serverUrl: string): Promise<LegalLive> {
  const had = asked.get(serverUrl);
  if (had) return had;
  const url = apiUrl(apiBaseFor(serverUrl), '/v1/legal');
  const p = Promise.race([
    fetch(url).then((r) => (r.ok ? (r.json() as Promise<LegalLive>) : Promise.reject(r.status))),
    new Promise<never>((_, no) => setTimeout(() => no(new Error('slow')), 6000)),
  ]).catch(() => {
    asked.delete(serverUrl);
    return BUILT_IN;
  });
  asked.set(serverUrl, p);
  return p;
}

/** The live terms, offers, privacy and consent words (docs/legal-texts.md). `null` while loading. */
export function useLegal(serverUrl: string): LegalLive | null {
  const [legal, setLegal] = useState<LegalLive | null>(null);
  useEffect(() => {
    let on = true;
    // The address can still be being typed.
    const t = setTimeout(() => void ask(serverUrl.trim()).then((l) => on && setLegal(l)), 300);
    return () => {
      on = false;
      clearTimeout(t);
    };
  }, [serverUrl]);
  return legal;
}

/** Hinglish for people who use the app in Hindi, English for everybody else. */
export function useLegalLang(): LegalLang {
  return useI18n().language === 'hi' ? 'hinglish' : 'en';
}
