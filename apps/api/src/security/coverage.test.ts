import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));
const source = readdirSync(root, { recursive: true, encoding: 'utf8' })
  .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
  .map((f) => ({ file: f.replaceAll('\\', '/'), text: readFileSync(join(root, f), 'utf8') }));
const filesWith = (what: RegExp) =>
  source
    .filter((s) => what.test(s.text))
    .map((s) => s.file)
    .sort();

/**
 * Who stores bytes, and why nothing dangerous gets in there (docs/security.md). A new line here
 * needs an answer: through the gate (which path?), or made by the server itself.
 */
const STORES: Record<string, string> = {
  'attachments/attachments.service.ts': 'complete() asks the gate before the file is ready',
  'attachments/disk-storage.ts': 'the store itself',
  'community-posts/community-posts.service.ts':
    'finishMedia() asks the gate about the whole file; until then nothing can open it',
  'calendy/calendar-files.service.ts': 'raw body',
  'meetings/booking.service.ts': 'raw body',
  'journey/journey-files.service.ts': 'raw body',
  'safety/safety-appeals.service.ts': 'raw body',
  'live/live.service.ts': 'raw body',
  'call-records/call-records.service.ts': 'made by the server',
  'call-records/webm-duration.ts': 'made by the server',
  'live/live-recordings.service.ts': 'made by the server',
  'compliance/backups.service.ts': 'made by the server',
  'safety/media/media-screener.service.ts': 'working copy of a checked file',
  'security/incidents.service.ts': 'the quarantine',
  'security/qr.ts': 'working copy for the check',
};

describe('nothing is stored behind the security gate’s back', () => {
  it('knows every place that stores bytes', () => {
    const found = filesWith(/storage\.(put|write|save)\(|writeFile\(|createWriteStream\(/);
    expect(found.filter((f) => !STORES[f])).toEqual([]);
  });

  it('reads raw request bodies only through the checked reader', () => {
    expect(filesWith(/for await \([^\n]* of req( as [^)]*)?\)/)).toContain('common/raw-body.ts');
    // Speech to turn into captions or a person's own voice note: it goes to the organization's
    // speech server and is dropped, so nobody else ever gets the sound. The gate's quarantine
    // would keep a copy.
    // Community Posts: one part of a file from MADP. A part alone says nothing; the gate checks the
    // whole file in finishMedia(), and parts are never sent to anybody.
    // Pieces of a book's file: never served, and the file is checked when it is put together
    // (digital-library.test.ts sends a harmful one in two halves).
    expect(filesWith(/\bscan: false \}/)).toEqual([
      'calls/calls.controller.ts',
      'community-posts/community-posts.controller.ts',
      'knowledge/knowledge.controller.ts',
      'learning/digital-library.controller.ts',
      'meetings/guests.controller.ts',
    ]);
  });

  it('asks before a file becomes ready, is shared, or travels in a message', () => {
    const of = (f: string) => source.find((s) => s.file === f)!.text;
    expect(
      of('attachments/attachments.service.ts').match(/security\.stored\(/g)?.length,
    ).toBeGreaterThan(1);
    expect(of('messages/messages.service.ts')).toMatch(/security\.stored\(/);
    expect(of('safety/safety.service.ts')).toMatch(/security\.links\(/);
  });
});
