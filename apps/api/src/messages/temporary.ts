import {
  TEMPORARY_DEFAULT_EXPIRES_SECONDS,
  TemporaryOptionsSchema,
  allowedViews,
  temporaryKindOf,
  type TemporaryInfo,
} from '@sampledge/contracts';
import { parse } from '../common/errors.js';
import type { AttachmentDoc } from '../database/documents.js';

/**
 * What a new temporary message stores: `metadata.temporary` and its `metadata.expiresAt`
 * (the sender's time, at most 30 days, and never later than the chat's disappearing timer).
 */
export function prepareTemporary(
  input: unknown,
  text: string,
  files: Pick<AttachmentDoc, 'mimeType' | 'recording'>[],
  chatDisappearingSeconds: number | null | undefined,
  now = Date.now(),
): { temporary: TemporaryInfo; expiresAt: string } {
  const o = parse(TemporaryOptionsSchema, input);
  const temporary: TemporaryInfo = {
    mode: o.mode,
    views: allowedViews(o),
    viewSeconds: o.mode === 'timed' ? o.viewSeconds : null,
    allowReplay: o.mode === 'expiring' ? false : o.allowReplay,
    allowDownload: o.allowDownload,
    allowForward: o.allowForward,
    allowSave: o.allowSave,
    kind: temporaryKindOf(files),
    files: files.length,
    hasText: text.trim().length > 0,
    viewers: [],
  };
  const seconds = Math.min(
    o.expiresInSeconds ?? TEMPORARY_DEFAULT_EXPIRES_SECONDS,
    chatDisappearingSeconds || Number.POSITIVE_INFINITY,
  );
  return { temporary, expiresAt: new Date(now + seconds * 1000).toISOString() };
}
