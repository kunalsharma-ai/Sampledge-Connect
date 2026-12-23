import { z } from 'zod';

/**
 * A call's activity history (docs/call-records.md → Call details): who joined, dropped, came
 * back and left, screen shares, recording steps and transcripts, in the order they happened.
 * Written by the server as things happen; never edited. Shown on the call details page.
 */
export const CALL_EVENT_TYPES = [
  'call.started',
  'call.ended',
  'person.joined',
  'person.rejoined',
  'person.dropped',
  'person.left',
  'person.declined',
  'guest.joined',
  'guest.left',
  'media.video',
  'screen.started',
  'screen.stopped',
  'recording.requested',
  'recording.allowed',
  'recording.refused',
  'recording.started',
  'recording.paused',
  'recording.resumed',
  'recording.stopped',
  'recording.ended',
  'recording.saved',
  'recording.failed',
  'recording.shared',
  'transcript.ready',
  'transcript.failed',
] as const;
export type CallEventType = (typeof CALL_EVENT_TYPES)[number];

export const CallEventSchema = z.object({
  eventId: z.string(),
  callId: z.string(),
  at: z.string().datetime(),
  type: z.enum(CALL_EVENT_TYPES),
  /** Who did it (null: the system, e.g. the recorder or a sweep). */
  userId: z.string().nullable(),
  /** Display name for guests and other people not in the directory. */
  name: z.string().nullable().default(null),
  data: z.record(z.string(), z.unknown()).default({}),
});
export type CallEvent = z.infer<typeof CallEventSchema>;

export const CallTimelineSchema = z.object({
  callId: z.string(),
  events: z.array(CallEventSchema),
});
export type CallTimeline = z.infer<typeof CallTimelineSchema>;

/** Groups for the timeline's filter chips and icons. */
export type CallEventGroup = 'people' | 'screen' | 'recording' | 'transcript' | 'call';
export function callEventGroup(type: CallEventType): CallEventGroup {
  if (type.startsWith('person.') || type.startsWith('guest.')) return 'people';
  if (type.startsWith('screen.')) return 'screen';
  if (type.startsWith('recording.')) return 'recording';
  if (type.startsWith('transcript.')) return 'transcript';
  return 'call';
}

const str = (v: unknown) => (typeof v === 'string' && v ? v : null);
const KIND: Record<string, string> = { audio: 'audio', video: 'video' };

/** One line of plain text for an event, e.g. "Asha dropped off (reconnecting)". */
export function callEventText(e: Pick<CallEvent, 'type' | 'data'>, who: string): string {
  const d = e.data ?? {};
  switch (e.type) {
    case 'call.started':
      return `${who} started a ${d.media === 'video' ? 'video' : 'voice'} call`;
    case 'call.ended':
      return 'The call ended';
    case 'person.joined':
    case 'guest.joined':
      return `${who} joined`;
    case 'person.rejoined':
      return `${who} reconnected`;
    case 'person.dropped':
      return `${who} dropped off (reconnecting)`;
    case 'person.left':
    case 'guest.left':
      return `${who} left`;
    case 'person.declined':
      return `${who} declined`;
    case 'media.video':
      return `${who} switched the call to video`;
    case 'screen.started':
      return `${who} started sharing ${d.sound ? 'their screen with sound' : 'their screen'}`;
    case 'screen.stopped':
      return `${who} stopped sharing their screen`;
    case 'recording.requested':
      return `${who} asked to record (${str(d.what) ?? 'recording'})`;
    case 'recording.allowed':
      return `${who} allowed the recording`;
    case 'recording.refused':
      return `${who} didn't allow the recording`;
    case 'recording.started':
      return `Recording started${str(d.where) ? ` (${d.where})` : ''}${
        typeof d.part === 'number' && d.part > 1 ? `, part ${d.part}` : ''
      }`;
    case 'recording.paused':
      return d.why === 'consent'
        ? `Recording paused until ${str(d.name) ?? 'someone who joined'} answers`
        : `${who} paused the recording`;
    case 'recording.resumed':
      return d.why === 'consent'
        ? 'Recording went on: everyone in the call allows it'
        : `${who} resumed the recording`;
    case 'recording.stopped':
      return `${who} stopped the recording`;
    case 'recording.ended':
      return d.why === 'limit'
        ? 'Recording stopped at the time limit'
        : d.why === 'declined'
          ? 'Recording cancelled: someone didn’t allow it'
          : d.why === 'lapsed'
            ? 'Recording request lapsed: not everyone answered'
            : d.why === 'cancelled'
              ? 'Recording request cancelled'
              : d.why === 'consent_withdrawn'
                ? 'Recording stopped: someone no longer allowed it'
                : d.why === 'failed'
                  ? 'Recording failed'
                  : 'Recording ended';
    case 'recording.saved':
      return `${KIND[str(d.kind) ?? ''] === 'video' ? 'Video' : 'Audio'} recording saved${
        d.partial ? ' (partly)' : ''
      }`;
    case 'recording.failed':
      return `${KIND[str(d.kind) ?? ''] === 'video' ? 'Video' : 'Audio'} recording failed${
        str(d.error) ? `: ${d.error}` : ''
      }`;
    case 'recording.shared':
      return `${who} shared the recording with ${typeof d.count === 'number' ? d.count : 1} ${d.count === 1 ? 'person' : 'people'}`;
    case 'transcript.ready':
      return 'Transcript ready';
    case 'transcript.failed':
      return `Transcript failed${str(d.error) ? `: ${d.error}` : ''}`;
  }
}
