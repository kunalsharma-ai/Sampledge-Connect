import type { PreviewInfo } from '@sampledge/contracts';
import type { TenantContext } from '../common/tenant-context.js';

/** The console's read-only preview (docs/console-control.md → Preview), kept in Redis only. */
export const PREVIEW_SESSION = 'pv_';
export const previewKey = (id: string) => `preview:${id}`;
export const previewAreasKey = (id: string) => `preview-areas:${id}`;
export const previewCodeKey = (codeHash: string) => `preview-code:${codeHash}`;

export interface StoredPreview extends PreviewInfo {
  /** The Console Admin looking, for the audit log. */
  by: TenantContext;
}
