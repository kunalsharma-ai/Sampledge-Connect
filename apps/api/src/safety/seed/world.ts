import type { SafetyCategory, SafetyLanguage, SafetySeverity } from '@sampledge/contracts';
import type { SeedGroup } from './terms.js';

/** Severity a category starts at in the second starter set; `@N` on a term overrides it. */
const SEVERITY: Partial<Record<SafetyCategory, SafetySeverity>> = {
  profanity: 2,
  harassment: 2,
  sexual_solicitation: 3,
  non_consensual_intimate: 4,
  violence_threats: 4,
  extremism: 4,
  hate: 3,
  fraud_scams: 3,
  privacy: 3,
  prohibited_goods: 3,
  trafficking: 4,
  spam: 1,
  child_safety: 5,
};

/**
 * One language of the second starter set (docs/safety.md → Dictionaries): whole sentences
 * people use to threaten, harass, proposition, blackmail and cheat. Same compact format as
 * terms.ts. `unsure` marks every term `%` (needs confirming): a match is held or sent back for
 * rewording, but never counts as a violation until a Console Admin confirms the term.
 */
export function world(
  lang: SafetyLanguage,
  lists: Partial<Record<SafetyCategory, string>>,
  unsure = false,
): SeedGroup[] {
  return Object.entries(lists).map(([category, terms]) => ({
    category: category as SafetyCategory,
    severity: SEVERITY[category as SafetyCategory] ?? 2,
    lang,
    terms: unsure
      ? terms
          .split('|')
          .map((t) => `%${t}`)
          .join('|')
      : terms,
  }));
}
