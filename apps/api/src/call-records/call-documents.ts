import {
  CALL_NOTE_KIND_LABEL,
  buildCallSummary,
  formatTimestamp,
  type CallNote,
  type CallTranscriptSegment,
} from '@sampledge/contracts';
import { fmt, fmtDate, fmtStamp, fmtTime, type Brand } from '../documents/build.js';
import type { Block, DocModel } from '../documents/model.js';

/**
 * Call documentation as documents (docs/call-records.md → Downloads): the call summary, the
 * notes and the transcript, as PDF and Word through the same renderers as minutes, and as plain
 * text. Private notes appear only in the copy of the person who wrote them (the caller passes
 * only the notes that person may see).
 */
export interface CallDocInput {
  brand: Brand;
  tz: string;
  title: string;
  media: 'audio' | 'video';
  startedAt: Date;
  endedAt: Date | null;
  durationMs: number;
  participants: { name: string; guest: boolean }[];
  notes: CallNote[];
  segments: CallTranscriptSegment[];
  /** The transcript came from live transcription (no recording was transcribed). */
  fromLive: boolean;
  me: string;
  exportedBy: string;
  files: { kind: 'audio' | 'video'; part: number; durationMs: number | null; partial: boolean }[];
}

const tzLabel = (tz: string) => (tz === 'UTC' ? 'UTC' : tz.replace(/_/g, ' '));
const mins = (ms: number) => {
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h} h ${m} min` : m ? `${m} min ${s % 60} s` : `${s} s`;
};

function facts(c: CallDocInput): [string, string][] {
  return [
    ['Date', fmt(c.startedAt, c.tz, { day: 'numeric', month: 'long', year: 'numeric' })],
    [
      'Time',
      `${fmtTime(c.startedAt, c.tz)}${c.endedAt ? `–${fmtTime(c.endedAt, c.tz)}` : ''} ${tzLabel(c.tz)}`,
    ],
    ['Duration', mins(c.durationMs)],
    ['Call', c.media === 'video' ? 'Video call' : 'Voice call'],
    ['Participants', c.participants.map((p) => p.name).join(', ') || '—'],
    [
      'Recording',
      c.files.length
        ? c.files
            .map(
              (f) =>
                `${f.kind === 'video' ? 'Video' : 'Audio'}${c.files.length > 1 ? ` part ${f.part}` : ''}${f.durationMs ? ` (${mins(f.durationMs)})` : ''}${f.partial ? ', partly saved' : ''}`,
            )
            .join('; ')
        : 'Not recorded',
    ],
  ];
}

function base(c: CallDocInput, eyebrow: string, blocks: Block[]): DocModel {
  return {
    title: c.title,
    subtitle: `${fmtDate(c.startedAt, c.tz)} · ${fmtTime(c.startedAt, c.tz)} ${tzLabel(c.tz)}`,
    eyebrow,
    orgName: c.brand.orgName,
    appName: c.brand.appName,
    logo: c.brand.logo,
    brand: c.brand.brand,
    language: 'en',
    facts: facts(c),
    blocks,
    footer: `${c.brand.orgName} · ${c.title} · Exported by ${c.exportedBy}, ${fmtStamp(new Date(), c.tz)}`,
    watermark: null,
    author: c.exportedBy,
    subject: `${eyebrow}, ${fmtDate(c.startedAt, c.tz)}`,
  };
}

const noteLine = (n: CallNote) =>
  `${n.callAtMs != null ? `[${formatTimestamp(n.callAtMs)}] ` : ''}${n.text}  (${n.authorName}${n.editedByName && n.editedBy !== n.authorId ? `, edited by ${n.editedByName}` : ''})`;

function noteBlocks(c: CallDocInput): Block[] {
  const shared = c.notes.filter((n) => n.shared);
  const mine = c.notes.filter((n) => !n.shared && n.authorId === c.me);
  const table = (list: CallNote[]): Block => ({
    kind: 'table',
    columns: ['Time', 'Type', 'Note', 'By'],
    widths: [1.2, 1.8, 6, 2],
    rows: list.map((n) => [
      n.callAtMs != null ? formatTimestamp(n.callAtMs) : '—',
      CALL_NOTE_KIND_LABEL[n.kind],
      n.text +
        (n.followUpAt
          ? `\nFollow up by ${n.followUpAt.slice(0, 10)}${n.done ? ' (done)' : ''}`
          : ''),
      n.authorName +
        (n.editedByName && n.editedBy !== n.authorId ? ` (edited by ${n.editedByName})` : ''),
    ]),
  });
  const out: Block[] = [{ kind: 'heading', text: 'Shared notes' }];
  out.push(
    shared.length
      ? table(shared)
      : { kind: 'paragraph', text: 'No shared notes were written.', muted: true },
  );
  out.push({ kind: 'heading', text: 'My private notes' });
  out.push(
    mine.length
      ? table(mine)
      : { kind: 'paragraph', text: 'You wrote no private notes.', muted: true },
  );
  if (mine.length)
    out.push({
      kind: 'paragraph',
      text: 'Private notes are only in your copy of this document. Nobody else sees them.',
      muted: true,
    });
  return out;
}

function transcriptBlock(c: CallDocInput): Block {
  return {
    kind: 'transcript',
    title: 'Transcript',
    note: c.fromLive
      ? 'Live transcript made during the call (each person’s own microphone). Speech-to-text is never 100% accurate.'
      : 'Made from the call recording by your organization’s speech-to-text server, with speaker names. Speech-to-text is never 100% accurate.',
    lines: c.segments.map((s) => ({
      at: formatTimestamp(s.startMs),
      speaker: s.speakerName,
      text: s.text,
    })),
  };
}

export function callSummaryModel(c: CallDocInput): DocModel {
  const sum = buildCallSummary(c.notes, c.segments, c.me);
  const blocks: Block[] = [];
  blocks.push({ kind: 'heading', text: 'Decisions' });
  blocks.push(
    sum.decisions.length
      ? { kind: 'list', style: 'number', items: sum.decisions.map(noteLine) }
      : { kind: 'paragraph', text: 'No decisions were noted.', muted: true },
  );
  blocks.push({ kind: 'heading', text: 'Action items and follow-ups' });
  blocks.push(
    sum.actions.length
      ? {
          kind: 'list',
          style: 'check',
          items: sum.actions.map(
            (n) => `${noteLine(n)}${n.followUpAt ? ` · by ${n.followUpAt.slice(0, 10)}` : ''}`,
          ),
          checked: sum.actions.map((n) => n.done),
        }
      : { kind: 'paragraph', text: 'No action items were noted.', muted: true },
  );
  if (sum.moments.length) {
    blocks.push({ kind: 'heading', text: 'Important moments' });
    blocks.push({
      kind: 'table',
      columns: ['Time', 'What'],
      widths: [1.2, 9],
      rows: sum.moments.map((m) => [formatTimestamp(m.atMs), m.label]),
    });
  }
  if (sum.speakers.length) {
    blocks.push({ kind: 'heading', text: 'Who spoke' });
    blocks.push({
      kind: 'table',
      columns: ['Speaker', 'Lines', 'Share of words'],
      widths: [5, 2, 2],
      rows: sum.speakers.map((s) => [s.name, String(s.segments), `${s.share}%`]),
    });
  }
  blocks.push(...noteBlocks(c));
  if (c.segments.length) {
    blocks.push({ kind: 'pageBreak' });
    blocks.push(transcriptBlock(c));
  }
  return base(c, 'Call summary', blocks);
}

export function callNotesModel(c: CallDocInput): DocModel {
  return base(c, 'Call notes', noteBlocks(c));
}

export function callTranscriptModel(c: CallDocInput): DocModel {
  return base(
    c,
    'Call transcript',
    c.segments.length
      ? [transcriptBlock(c)]
      : [{ kind: 'paragraph', text: 'There is no transcript for this call.', muted: true }],
  );
}

function header(c: CallDocInput, what: string) {
  return [`${what} · ${c.title}`, ...facts(c).map(([k, v]) => `${k}: ${v}`), ''].join('\n');
}

function notesTextBody(c: CallDocInput) {
  const shared = c.notes.filter((n) => n.shared);
  const mine = c.notes.filter((n) => !n.shared && n.authorId === c.me);
  const list = (l: CallNote[]) =>
    l.length
      ? l.map((n) => `- ${CALL_NOTE_KIND_LABEL[n.kind]}: ${noteLine(n)}`).join('\n')
      : '- (none)';
  return `SHARED NOTES\n${list(shared)}\n\nMY PRIVATE NOTES (only in your copy)\n${list(mine)}\n`;
}

export function callNotesText(c: CallDocInput): string {
  return `${header(c, 'Call notes')}\n${notesTextBody(c)}`;
}

export function callSummaryText(c: CallDocInput): string {
  const sum = buildCallSummary(c.notes, c.segments, c.me);
  const parts = [header(c, 'Call summary')];
  parts.push(
    'DECISIONS',
    sum.decisions.length
      ? sum.decisions.map((n, i) => `${i + 1}. ${noteLine(n)}`).join('\n')
      : '- (none)',
    '',
    'ACTION ITEMS AND FOLLOW-UPS',
    sum.actions.length
      ? sum.actions
          .map(
            (n) =>
              `[${n.done ? 'x' : ' '}] ${noteLine(n)}${n.followUpAt ? ` · by ${n.followUpAt.slice(0, 10)}` : ''}`,
          )
          .join('\n')
      : '- (none)',
    '',
  );
  if (sum.moments.length)
    parts.push(
      'IMPORTANT MOMENTS',
      sum.moments.map((m) => `[${formatTimestamp(m.atMs)}] ${m.label}`).join('\n'),
      '',
    );
  parts.push(notesTextBody(c));
  if (c.segments.length)
    parts.push(
      `TRANSCRIPT${c.fromLive ? ' (live)' : ''}`,
      c.segments
        .map((s) => `[${formatTimestamp(s.startMs)}] ${s.speakerName}: ${s.text}`)
        .join('\n'),
    );
  return parts.join('\n') + '\n';
}
