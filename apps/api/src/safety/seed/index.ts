import { createHash } from 'node:crypto';
import type { SafetySeverity } from '@sampledge/contracts';
import { SEED_RULES } from './rules.js';
import { SEED_TERMS, type SeedGroup } from './terms.js';
import { WORLD_ASIA_AFRICA } from './world-asia-africa.js';
import { WORLD_ENGLISH } from './world-english.js';
import { WORLD_EUROPE } from './world-europe.js';
import { WORLD_SOUTH_ASIA } from './world-south-asia.js';

const ALL_TERMS: SeedGroup[] = [
  ...SEED_TERMS,
  ...WORLD_ENGLISH,
  ...WORLD_SOUTH_ASIA,
  ...WORLD_EUROPE,
  ...WORLD_ASIA_AFRICA,
];

export interface SeedTerm {
  _id: string;
  term: string;
  language: string;
  category: SeedGroup['category'];
  severity: SafetySeverity;
  contextSensitive: boolean;
  targeted: boolean;
  exact: boolean;
  support: boolean;
  ambiguous: boolean;
  enabled: boolean;
}

/** Bumped whenever the shipped lists change, so upgrades add the new terms once. */
export const SEED_VERSION = 2;

export const seedTermId = (language: string, term: string) =>
  `seed_${createHash('sha256')
    .update(`${language}|${term.normalize('NFC').toLowerCase()}`)
    .digest('hex')
    .slice(0, 20)}`;

/** The shipped dictionaries as database rows (see terms.ts for the compact format). */
export function seedTerms(): SeedTerm[] {
  const out = new Map<string, SeedTerm>();
  for (const g of ALL_TERMS)
    for (let raw of g.terms.split('|')) {
      raw = raw.trim();
      if (!raw) continue;
      const flags = {
        contextSensitive: false,
        targeted: false,
        exact: false,
        support: false,
        ambiguous: false,
        enabled: true,
      };
      let severity = g.severity;
      for (;;) {
        const c = raw[0];
        if (c === '~') flags.contextSensitive = true;
        else if (c === '!') flags.targeted = true;
        else if (c === '=') flags.exact = true;
        else if (c === '?') flags.support = true;
        else if (c === '%') flags.ambiguous = true;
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
      // The first list wins, so the second set never changes a term's meaning.
      if (out.has(_id) && !SEED_TERMS.includes(g)) continue;
      out.set(_id, { _id, term, language: g.lang, category: g.category, severity, ...flags });
    }
  return [...out.values()];
}

/** Innocent phrases that contain a listed word. */
export const SEED_ALLOW = [
  'cum laude',
  'magna cum laude',
  'summa cum laude',
  'niki lauda',
  'james randi',
  'kill the process',
  'kill the server',
  'kill the task',
  'kill the job',
  'kill the pod',
  'kill the container',
  'kill the session',
  'kill the app',
  'kill the script',
  'kill the deal',
  'kill the idea',
  'kill time',
  'kill bill',
  'kill two birds',
  'kill switch',
  'shoot you an email',
  'shoot you a mail',
  'shoot you a message',
  'shoot me an email',
  'shoot me a message',
  'photo shoot',
];

export const seedRules = () =>
  SEED_RULES.map(({ key, ...r }) => ({ _id: `seed_rule_${key}`, ...r }));
