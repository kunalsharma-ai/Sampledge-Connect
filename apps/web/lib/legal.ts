'use client';
import * as React from 'react';
import {
  DEFAULT_LEGAL_TEXTS,
  LEGAL_BUILT_IN_VERSION,
  type LegalLang,
  type LegalLive,
} from '@sampledge/contracts';
import { useI18n } from '@sampledge/i18n/react';
import { apiRequest } from './api';

/** The text that came with this build, for when the server can't be asked. */
const BUILT_IN: LegalLive = {
  version: LEGAL_BUILT_IN_VERSION,
  publishedAt: null,
  texts: DEFAULT_LEGAL_TEXTS,
};

let asked: Promise<LegalLive> | null = null;
function ask(): Promise<LegalLive> {
  asked ??= apiRequest<LegalLive>('GET', '/v1/legal').catch(() => {
    asked = null;
    return BUILT_IN;
  });
  return asked;
}

/**
 * The live terms, offers, privacy and consent words (docs/legal-texts.md). `null` while loading, so
 * nobody ticks a box beside words that change a moment later.
 */
export function useLegal(): LegalLive | null {
  const [legal, setLegal] = React.useState<LegalLive | null>(null);
  React.useEffect(() => {
    let on = true;
    void ask().then((l) => on && setLegal(l));
    return () => {
      on = false;
    };
  }, []);
  return legal;
}

/** Hinglish for people who use the app in Hindi, English for everybody else. */
export function useLegalLang(): LegalLang {
  return useI18n().language === 'hi' ? 'hinglish' : 'en';
}
