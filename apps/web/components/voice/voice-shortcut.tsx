'use client';
import * as React from 'react';
import dynamic from 'next/dynamic';
import { MessageSquareHeart } from 'lucide-react';
import { voiceSectionLabel, voiceSectionOf, type VoiceHome } from '@sampledge/contracts';
import { Dialog, DialogContent, StateView, Tooltip, cn } from '@sampledge/ui';
import { useT } from '@sampledge/i18n/react';
import { useOpenVoiceShortcut, useVoice } from '@/lib/voice';

const VoiceForm = dynamic(() => import('./voice-form').then((m) => m.VoiceForm), {
  loading: () => <StateView state="loading" />,
});

/**
 * The feedback shortcut in the header of every screen (docs/your-voice.md → The shortcut). It sits
 * in the header, so it never covers anything, and opens over the screen you are on with that
 * screen already chosen. Closing it puts you back exactly where you were.
 */
export function VoiceShortcut({
  slim = false,
  screen,
  active,
  onOpenSubmission,
}: {
  /** In the thin strip that is left while the header is hidden. */
  slim?: boolean;
  /** The screen in view. */
  screen: string;
  /** This account is the one on screen (both can be mounted). */
  active: boolean;
  onOpenSubmission: (id: string) => void;
}) {
  const t = useT();
  const [open, setOpen] = React.useState(false);
  useOpenVoiceShortcut(() => active && setOpen(true));
  const label = t('Send feedback');
  const home = useVoice<VoiceHome>(open ? '/v1/voice/me' : null);
  const sectionId = voiceSectionOf(screen);
  const section = voiceSectionLabel(sectionId);
  return (
    <>
      <Tooltip content={label} side="bottom">
        <button
          type="button"
          data-testid="voice-shortcut"
          aria-label={label}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          className={cn(
            'flex items-center justify-center text-text-muted transition-colors hover:bg-surface-raised hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            slim
              ? 'h-6 gap-1 rounded-b-lg border border-t-0 border-border bg-surface-glass px-2 text-meta font-medium'
              : 'size-9 rounded-full',
          )}
        >
          <MessageSquareHeart className={slim ? 'size-3.5' : 'size-[18px]'} aria-hidden />
          {slim ? <span className="hidden sm:inline">{t('Feedback')}</span> : null}
        </button>
      </Tooltip>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          title={t('Send feedback')}
          description={
            section ? `About ${section}. You stay where you are.` : 'You stay where you are.'
          }
          className="w-[min(640px,calc(100vw-1.5rem))] p-4 sm:p-6"
        >
          {home.data ? (
            <VoiceForm
              compact
              home={home.data}
              kind="feedback"
              sectionId={sectionId}
              onOpen={(id) => {
                setOpen(false);
                onOpenSubmission(id);
              }}
              onDone={() => setOpen(false)}
            />
          ) : home.error ? (
            <StateView state="error" description={home.error.message} />
          ) : (
            <StateView state="loading" />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
