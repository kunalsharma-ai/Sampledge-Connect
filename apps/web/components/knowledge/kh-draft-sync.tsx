'use client';
import { useKhDraftSync } from '@/lib/knowledge';

/** Keeps sending unsaved notes whatever screen is open (docs/knowledge-hub.md → Saving). */
export function KhDraftSync() {
  useKhDraftSync();
  return null;
}
