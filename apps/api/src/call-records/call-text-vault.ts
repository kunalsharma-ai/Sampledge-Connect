import { createHmac } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { KeyVault } from '../compliance/key-vault.service.js';
import type { CallTranscriptSegmentDoc } from '../database/documents.js';

/** Encrypted text as stored in MongoDB (AES-256-GCM under the workspace's data key). */
export interface SealedTextDoc {
  v: number;
  iv: string;
  tag: string;
  ct: string;
}

/** Longest word prefix kept as a search token (longer query words are checked after opening). */
const PREFIX_MAX = 10;
const PREFIX_MIN = 2;

/** Lower-case words of letters/numbers in any script. */
export function wordsOf(text: string): string[] {
  return (
    text
      .normalize('NFKC')
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  ).filter(Boolean);
}

/**
 * Encryption at rest for call notes, transcripts and live transcript lines
 * (docs/call-records.md → Privacy and security). Text is sealed with the workspace's own data key
 * from the compliance key vault (separate key database, master key in env) and bound to the
 * document it belongs to, so a sealed value copied elsewhere does not open. Keyword search uses
 * a blind index: keyed hashes of word prefixes, never the words.
 */
@Injectable()
export class CallTextVault {
  constructor(private readonly vault: KeyVault) {}

  async seal(tenantId: string, text: string, context: string): Promise<SealedTextDoc> {
    const s = await this.vault.seal(tenantId, Buffer.from(text, 'utf8'), `call-text|${context}`);
    return {
      v: s.keyVersion,
      iv: s.iv.toString('base64'),
      tag: s.tag.toString('base64'),
      ct: s.ct.toString('base64'),
    };
  }

  async open(tenantId: string, s: SealedTextDoc, context: string): Promise<string> {
    const buf = await this.vault.open(
      tenantId,
      {
        keyVersion: s.v,
        iv: Buffer.from(s.iv, 'base64'),
        tag: Buffer.from(s.tag, 'base64'),
        ct: Buffer.from(s.ct, 'base64'),
      },
      `call-text|${context}`,
    );
    return buf.toString('utf8');
  }

  /** Plain text of a field that may be sealed (older documents are plain until resealed). */
  async read(
    tenantId: string,
    d: { sealed?: SealedTextDoc | null; text?: string },
    context: string,
  ): Promise<string> {
    if (d.sealed) {
      try {
        return await this.open(tenantId, d.sealed, context);
      } catch {
        return '';
      }
    }
    return d.text ?? '';
  }

  async sealJson(tenantId: string, value: unknown, context: string) {
    return this.seal(tenantId, JSON.stringify(value), context);
  }

  async openJson<T>(tenantId: string, s: SealedTextDoc, context: string): Promise<T> {
    return JSON.parse(await this.open(tenantId, s, context)) as T;
  }

  /** A transcript's segments, opened (or plain, for transcripts made before encryption). */
  async segments(
    tenantId: string,
    d: { recordId: string; sealed?: SealedTextDoc | null; segments?: CallTranscriptSegmentDoc[] },
  ): Promise<CallTranscriptSegmentDoc[]> {
    if (d.sealed) {
      try {
        return await this.openJson<CallTranscriptSegmentDoc[]>(
          tenantId,
          d.sealed,
          `transcript|${d.recordId}`,
        );
      } catch {
        return [];
      }
    }
    return d.segments ?? [];
  }

  /** The stored form of a transcript's segments: sealed, with its search index and preview. */
  async segmentFields(tenantId: string, recordId: string, segments: CallTranscriptSegmentDoc[]) {
    const text = segments.map((s) => s.text).join(' ');
    return {
      segments: [] as CallTranscriptSegmentDoc[],
      segmentCount: segments.length,
      text: '',
      sealed: await this.sealJson(tenantId, segments, `transcript|${recordId}`),
      sealedPreview: text
        ? await this.seal(tenantId, text.slice(0, 180), `transcript-preview|${recordId}`)
        : null,
      words: await this.tokens(tenantId, text),
    };
  }

  /** The first words of a transcript, for lists. */
  async preview(
    tenantId: string,
    d: { recordId: string; sealedPreview?: SealedTextDoc | null; text?: string },
  ): Promise<string | null> {
    if (d.sealedPreview)
      return (
        (await this.read(
          tenantId,
          { sealed: d.sealedPreview },
          `transcript-preview|${d.recordId}`,
        )) || null
      );
    return d.text ? d.text.slice(0, 180) : null;
  }

  /** Blind-index tokens of a text: every word's prefixes of 2..10 letters. */
  async tokens(tenantId: string, text: string): Promise<string[]> {
    const key = await this.vault.indexKey(tenantId);
    const out = new Set<string>();
    for (const w of new Set(wordsOf(text)))
      for (let n = PREFIX_MIN; n <= Math.min(PREFIX_MAX, w.length); n++)
        out.add(hash(key, w.slice(0, n)));
    return [...out];
  }

  /** Tokens to look up for a search: one per query word (its first 10 letters). */
  async queryTokens(tenantId: string, q: string): Promise<string[]> {
    const key = await this.vault.indexKey(tenantId);
    return [
      ...new Set(
        wordsOf(q)
          .filter((w) => w.length >= PREFIX_MIN)
          .map((w) => hash(key, w.slice(0, PREFIX_MAX))),
      ),
    ];
  }
}

function hash(key: Buffer, word: string) {
  return createHmac('sha256', key).update(word).digest('base64url').slice(0, 16);
}

/** Does the opened text really contain every query word as a word start? (after token lookup) */
export function textMatches(text: string, q: string): boolean {
  const words = wordsOf(text);
  return wordsOf(q).every((qw) => words.some((w) => w.startsWith(qw)));
}
