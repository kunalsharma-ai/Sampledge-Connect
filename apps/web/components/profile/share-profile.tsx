'use client';
import * as React from 'react';
import { Copy, Download, Share2 } from 'lucide-react';
import { qrTemplate, renderQrCard, DEFAULT_QR_DESIGN } from '@sampledge/contracts';
import { Button, Dialog, DialogContent, useToast } from '@sampledge/ui';
import { downloadCard } from '@/lib/scan-profile';

/** The one link to somebody: what it shows without signing in is their own choice (Public page). */
export const profileLink = (handle: string) =>
  `${window.location.origin}/n/${encodeURIComponent(handle)}`;

/**
 * Share somebody's profile, or your own: a QR code, the link and the Connect ID. The link carries
 * only the Connect ID, so whoever opens it sees what the profile's privacy lets them see.
 */
export function ShareProfileDialog({
  person,
  mine,
  onClose,
}: {
  person: { displayName: string; handle: string };
  mine?: boolean;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const url = profileLink(person.handle);
  const card = React.useMemo(
    () =>
      renderQrCard({
        url,
        name: person.displayName,
        design: {
          ...(qrTemplate('executive')?.design ?? DEFAULT_QR_DESIGN),
          center: 'none',
          frame: 'none',
          caption: '',
          showName: false,
        },
      }),
    [url, person.displayName],
  );
  const copy = (text: string, what: string) =>
    void navigator.clipboard
      ?.writeText(text)
      .then(() => toast({ title: `${what} copied`, tone: 'success' }))
      .catch(() => toast({ title: 'Copy it by hand', description: text }));
  const send = async () => {
    try {
      await navigator.share({ title: `${person.displayName} on SampConnect`, url });
    } catch (e) {
      // Not allowed inside some dashboards: the link is copied instead.
      if ((e as Error).name !== 'AbortError') copy(url, 'Profile link');
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={mine ? 'Share your profile' : `Share ${person.displayName}`}
        description="Whoever opens it signs in to SampConnect and sees only what the profile shows them."
        className="max-w-sm"
      >
        <div className="flex flex-col items-center gap-4" data-testid="share-profile">
          <div
            role="img"
            aria-label={`QR code that opens the profile of ${person.displayName}`}
            className="size-52 overflow-hidden rounded-2xl border border-border bg-white p-2 [&>svg]:size-full"
            dangerouslySetInnerHTML={{ __html: card.svg }}
          />
          <div className="min-w-0 max-w-full text-center">
            <p className="truncate text-body font-semibold text-text">{person.displayName}</p>
            <p className="truncate text-label font-normal text-text-muted">@{person.handle}</p>
          </div>
          <div className="grid w-full grid-cols-2 gap-2">
            <Button onClick={() => copy(url, 'Profile link')} data-testid="share-copy">
              <Copy /> Copy link
            </Button>
            {typeof navigator !== 'undefined' && 'share' in navigator ? (
              <Button variant="secondary" onClick={() => void send()}>
                <Share2 /> Send to…
              </Button>
            ) : (
              <Button variant="secondary" onClick={() => copy(`@${person.handle}`, 'Connect ID')}>
                <Copy /> Copy ID
              </Button>
            )}
            <Button
              variant="ghost"
              className="col-span-2"
              onClick={() =>
                void downloadCard(card, 'png', person.displayName).catch(() =>
                  toast({ title: 'The picture could not be saved', tone: 'danger' }),
                )
              }
            >
              <Download /> Save the QR code
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
