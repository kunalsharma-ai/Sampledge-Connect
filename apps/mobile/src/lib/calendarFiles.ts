import { calendyIcs, type IcsEvent } from '@sampledge/contracts';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { downloadDocument, shareDocument } from './localFiles';

/** Files that leave My Calendar: an event for another calendar app, or a document on it. */

const saveInBrowser = (blob: Blob, name: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
};

/** A file Google Calendar, Outlook and Apple Calendar open. */
export async function exportEvents(events: IcsEvent[]): Promise<void> {
  const title =
    events.length === 1 ? events[0]!.title.replace(/[^\p{L}\p{N} _-]+/gu, '') : 'calendar';
  const name = `${title.trim().slice(0, 60) || 'event'}.ics`;
  const text = calendyIcs(events);
  if (Platform.OS === 'web')
    return saveInBrowser(new Blob([text], { type: 'text/calendar' }), name);
  const dir = new Directory(Paths.cache, 'documents');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const file = new File(dir, name);
  if (file.exists) file.delete();
  file.create();
  file.write(text);
  await shareDocument(file.uri, 'text/calendar', name);
}

/** Opens a document that is attached to an event. */
export async function openEventFile(
  from: { url: string; headers: Record<string, string> },
  name: string,
  mimeType: string,
): Promise<void> {
  if (Platform.OS === 'web') {
    const r = await fetch(from.url, { headers: from.headers });
    if (!r.ok) throw new Error('This file is no longer there');
    return saveInBrowser(await r.blob(), name);
  }
  const uri = await downloadDocument(from.url, { method: 'GET', headers: from.headers }, name);
  await shareDocument(uri, mimeType, name);
}
