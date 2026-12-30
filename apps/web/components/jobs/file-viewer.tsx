'use client';
import * as React from 'react';
import type { JobFile } from '@sampledge/contracts';
import { Button, Dialog, DialogContent, StateView } from '@sampledge/ui';
import { useJobsApi } from '@/lib/jobs';

/** Looks at a document or a CV here: no download button and nothing to pass on. */
export function FileViewer({
  file,
  path,
  onClose,
}: {
  file: JobFile;
  path: string;
  onClose: () => void;
}) {
  const { file: load } = useJobsApi();
  const [url, setUrl] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    let live = true;
    let made: string | null = null;
    void load(path)
      .then(async (b) => {
        // The kind comes from the server's own check, never from the name.
        made = URL.createObjectURL(new Blob([await b.arrayBuffer()], { type: file.mimeType }));
        if (live) setUrl(made);
        else URL.revokeObjectURL(made);
      })
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [load, path, file.mimeType]);
  const pdf = file.mimeType === 'application/pdf';
  const picture = file.mimeType.startsWith('image/');
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={file.name}
        titleClassName="truncate text-label font-semibold"
        className="flex h-[min(860px,calc(100dvh-1rem))] w-[min(860px,calc(100vw-1rem))] flex-col p-3 sm:p-4"
        bodyClassName="mt-3 flex min-h-0 flex-1 flex-col gap-2"
        data-testid="job-file-viewer"
      >
        {error ? (
          <StateView state="error" title="This could not load" description={error} />
        ) : !url ? (
          <StateView state="loading" title="Opening" />
        ) : picture ? (
          <div className="grid min-h-0 flex-1 place-items-center overflow-auto">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={url}
              alt={file.name}
              draggable={false}
              onContextMenu={(e) => e.preventDefault()}
              className="max-h-full max-w-full rounded-lg object-contain"
            />
          </div>
        ) : pdf ? (
          <>
            <iframe
              src={`${url}#toolbar=0`}
              title={file.name}
              className="min-h-0 w-full flex-1 rounded-lg bg-white"
            />
            {/* Phones without a PDF reader in the page open it with their own. */}
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="self-center text-meta text-accent underline-offset-4 hover:underline sm:hidden"
            >
              Open it on the whole screen
            </a>
          </>
        ) : (
          <StateView
            state="empty"
            title="A Word file"
            description="A browser can’t show it. Save it on your device to read it, and only for this application."
            action={
              <Button asChild>
                <a href={url} download={file.name}>
                  Save to read
                </a>
              </Button>
            }
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
