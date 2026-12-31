'use client';
import * as React from 'react';
import { FileText, Paperclip, X } from 'lucide-react';
import {
  TICKET_FILES,
  TICKET_FILE_BYTES,
  TICKET_FILE_TYPES,
  type TicketFile,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';

/** Pictures and PDF of a message, for the team and the customer. */
export function TicketFiles({ files }: { files: TicketFile[] }) {
  if (!files.length) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-2">
      {files.map((f) => (
        <li key={f.id}>
          {!f.url ? (
            <span className="rounded-lg border border-border px-3 py-2 text-meta text-text-subtle">
              {f.name} can’t be shown
            </span>
          ) : f.mimeType.startsWith('image/') ? (
            <a href={f.url} target="_blank" rel="noreferrer">
              <img
                src={f.url}
                alt={f.name}
                loading="lazy"
                className="h-24 max-w-48 rounded-lg border border-border object-cover"
              />
            </a>
          ) : (
            <a
              href={f.url}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-label text-text hover:underline"
            >
              <FileText className="size-4" /> {f.name}
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Files of the message being written: each is sent at once, and goes along when it is posted. */
export function useTicketFiles(
  send: (file: File) => Promise<TicketFile>,
  onProblem: (text: string) => void,
  errorText: (e: unknown) => string,
) {
  const [files, setFiles] = React.useState<TicketFile[]>([]);
  const [busy, setBusy] = React.useState(0);
  const add = async (list: File[]) => {
    for (const f of list.slice(0, TICKET_FILES - files.length)) {
      if (!(TICKET_FILE_TYPES as readonly string[]).includes(f.type)) {
        onProblem('Add a picture (JPEG, PNG, WebP, GIF) or a PDF.');
        continue;
      }
      if (f.size > TICKET_FILE_BYTES) {
        onProblem(`${f.name} is larger than ${TICKET_FILE_BYTES / 1024 / 1024} MB.`);
        continue;
      }
      setBusy((n) => n + 1);
      try {
        const done = await send(f);
        setFiles((cur) => [...cur, done]);
      } catch (e) {
        onProblem(errorText(e));
      }
      setBusy((n) => n - 1);
    }
  };
  return {
    files,
    busy: busy > 0,
    add: (list: File[]) => void add(list),
    drop: (id: string) => setFiles((cur) => cur.filter((x) => x.id !== id)),
    clear: () => setFiles([]),
  };
}

export function FilePicker({
  state,
  className,
}: {
  state: ReturnType<typeof useTicketFiles>;
  className?: string;
}) {
  const ref = React.useRef<HTMLInputElement>(null);
  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      <input
        ref={ref}
        type="file"
        multiple
        accept={TICKET_FILE_TYPES.join(',')}
        className="sr-only"
        aria-label="Add a picture or PDF"
        tabIndex={-1}
        onChange={(e) => {
          state.add([...(e.target.files ?? [])]);
          e.target.value = '';
        }}
      />
      <button
        type="button"
        disabled={state.busy || state.files.length >= TICKET_FILES}
        onClick={() => ref.current?.click()}
        className="flex h-9 items-center gap-1.5 rounded-md border border-border px-3 text-label text-text disabled:opacity-60"
      >
        <Paperclip className="size-4" /> {state.busy ? 'Adding…' : 'Picture or PDF'}
      </button>
      {state.files.map((f) => (
        <span
          key={f.id}
          className="flex items-center gap-1 rounded-full bg-surface-sunken py-1 pe-1 ps-3 text-meta text-text"
        >
          {f.name}
          <button
            type="button"
            aria-label={`Remove ${f.name}`}
            onClick={() => state.drop(f.id)}
            className="grid size-6 place-items-center rounded-full hover:bg-surface"
          >
            <X className="size-3.5" />
          </button>
        </span>
      ))}
    </div>
  );
}
