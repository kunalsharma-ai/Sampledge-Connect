import type { SafetyCategory, SafetyContext } from '@sampledge/contracts';
import { basic, stripMarks } from './normalize.js';

/**
 * How far a context excuses a match (docs/safety.md → Context).
 *
 * A single everyday word ("news", "course", "doctor") is a weak sign: it can excuse a word that
 * belongs to that subject, but never something said to the person reading it. A whole reporting
 * phrase ("police said", "he called me") is a strong sign and excuses quoted words too.
 */

/** One-word cues that are strong by themselves: nobody uses them by accident. */
const STRONG_WORDS = new Set(
  [
    'convicted',
    'arrested',
    'sentenced',
    'condemned',
    'condemns',
    'condemn',
    'etymology',
    'holocaust',
    'counterterrorism',
    'deradicalization',
    'mammogram',
    'गिरफ्तार',
    'शिकायत',
    'निंदा',
    'shikayat',
    'şikayet',
    'melaporkan',
    'denunciar',
    'segnalare',
    'signaler',
    'gemeldet',
    '据报道',
    '举报',
    '他骂我',
    '通報',
    '신고',
    '谴责',
    '非難',
    '규탄',
    'осуждаем',
    'kınıyoruz',
    'mengutuk',
    'veroordelen',
    'verurteilen',
  ].map((w) => stripMarks(basic(w))),
);

/** Several words, yet common in ordinary (or abusive) messages: weak. */
const WEAK_PHRASES = new Set(
  [
    'is wrong',
    'galat hai',
    'गलत है',
    'not okay',
    'help me',
    'i need help',
    'i feel',
    'i am feeling',
    'im feeling',
    'talk to someone',
    'world war',
    'case study',
    'training module',
    'this message',
    'rumah sakit',
    'bệnh viện',
    'bác sĩ',
    'tin tức',
    'lịch sử',
    'nghiên cứu',
    'aidez-moi',
    'me ajuda',
    'hilf mir',
    'help mij',
    'giúp tôi',
  ].map((w) => stripMarks(basic(w))),
);

export function strongCue(cue: string): boolean {
  const k = stripMarks(basic(cue));
  if (STRONG_WORDS.has(k)) return true;
  return /[\s-]/.test(k.trim()) && !WEAK_PHRASES.has(k);
}

/** Subjects a context is really about. A weak cue excuses only these. */
const ABOUT: Record<SafetyContext, SafetyCategory[]> = {
  news: [
    'violence_threats',
    'hate',
    'extremism',
    'trafficking',
    'prohibited_goods',
    'fraud_scams',
    'non_consensual_intimate',
    'self_harm',
    'privacy',
    'child_safety',
  ],
  medical: ['sexual_explicit', 'self_harm', 'prohibited_goods'],
  academic: [
    'violence_threats',
    'hate',
    'extremism',
    'trafficking',
    'prohibited_goods',
    'fraud_scams',
    'non_consensual_intimate',
    'sexual_explicit',
    'self_harm',
    'privacy',
    'child_safety',
  ],
  reporting: [
    'violence_threats',
    'hate',
    'extremism',
    'harassment',
    'profanity',
    'sexual_solicitation',
    'sexual_explicit',
    'non_consensual_intimate',
    'trafficking',
    'prohibited_goods',
    'fraud_scams',
    'privacy',
    'self_harm',
    'child_safety',
  ],
  help_seeking: [
    'violence_threats',
    'harassment',
    'sexual_solicitation',
    'non_consensual_intimate',
    'trafficking',
    'fraud_scams',
    'privacy',
    'self_harm',
    'child_safety',
  ],
  condemnation: ['violence_threats', 'hate', 'extremism', 'harassment', 'trafficking'],
};

/** Quoting, condemning or asking for help about any kind of abuse is legitimate. */
const QUOTING: SafetyContext[] = ['reporting', 'condemnation', 'help_seeking'];

export interface ContextHit {
  context: SafetyContext;
  strong: boolean;
}

/** The context that explains the words, or null. `aimed`: said to the person reading it. */
export function judge(
  hits: ContextHit[],
  category: SafetyCategory,
  aimed: boolean,
): { context: SafetyContext; strong: boolean } | null {
  const strong = hits.find(
    (h) => h.strong && (QUOTING.includes(h.context) || ABOUT[h.context].includes(category)),
  );
  if (strong) return { context: strong.context, strong: true };
  const weak = hits.find((h) => ABOUT[h.context].includes(category));
  if (weak && !aimed) return { context: weak.context, strong: false };
  return null;
}
