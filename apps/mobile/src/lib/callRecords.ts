import type { CallRecordStatus } from '@sampledge/contracts';

/** The colour of a record's status chip (docs/call-records.md). */
export function statusColor(
  s: CallRecordStatus,
  c: { success: string; warning: string; danger: string; accent: string; textMuted: string },
) {
  return s === 'ready'
    ? c.success
    : s === 'failed' || s === 'declined'
      ? c.danger
      : s === 'partial' || s === 'consent'
        ? c.warning
        : s === 'notes'
          ? c.textMuted
          : c.accent;
}
