import { createHash } from 'node:crypto';
import type { SafetySeverity } from '@sampledge/contracts';
import { SEED_RULES } from './rules.js';
import { SEED_TERMS } from './terms.js';

export interface SeedTerm {
  _id: string;
  term: string;
  language: string;
  category: (typeof SEED_TERMS)[number]['category'];
  severity: SafetySeverity;
  contextSensitive: boolean;
  targeted: boolean;
  exact: boolean;
  support: boolean;
  enabled: boolean;
}

/** Bumped whenever the shipped lists change, so upgrades add the new terms once. */
export const SEED_VERSION = 1;

export const seedTermId = (language: string, term: string) =>
  `seed_${createHash('sha256')
    .update(`${language}|${term.normalize('NFC').toLowerCase()}`)
    .digest('hex')
    .slice(0, 20)}`;

/** The shipped dictionaries as database rows (see terms.ts for the compact format). */
export function seedTerms(): SeedTerm[] {
  const out = new Map<string, SeedTerm>();
  for (const g of SEED_TERMS)
    for (let raw of g.terms.split('|')) {
      raw = raw.trim();
      if (!raw) continue;
      const flags = {
        contextSensitive: false,
        targeted: false,
        exact: false,
        support: false,
        enabled: true,
      };
      let severity = g.severity;
      for (;;) {
        const c = raw[0];
        if (c === '~') flags.contextSensitive = true;
        else if (c === '!') flags.targeted = true;
        else if (c === '=') flags.exact = true;
        else if (c === '?') flags.support = true;
        else if (c === '-') flags.enabled = false;
        else break;
        raw = raw.slice(1);
      }
      const at = raw.lastIndexOf('@');
      if (at > 0 && /^[1-5]$/.test(raw.slice(at + 1))) {
        severity = Number(raw.slice(at + 1)) as SafetySeverity;
        raw = raw.slice(0, at);
      }
      const term = raw.replace(/\\'/g, "'").trim();
      if (!term) continue;
      const _id = seedTermId(g.lang, term);
      out.set(_id, { _id, term, language: g.lang, category: g.category, severity, ...flags });
    }
  return [...out.values()];
}

export const seedRules = () =>
  SEED_RULES.map(({ key, ...r }) => ({ _id: `seed_rule_${key}`, ...r }));
