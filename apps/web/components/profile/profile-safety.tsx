'use client';
import * as React from 'react';
import { Ban, Flag } from 'lucide-react';
import type { RichProfile } from '@sampledge/contracts';
import { Button, Dialog, DialogContent, useToast } from '@sampledge/ui';
import { useMySafetyActions } from '@/lib/my-safety';
import { useNetworkOptional } from '@/lib/network';
import { SafetyReportDialog } from '../workspace/safety-parts';
import { ReportDialog } from '../network/report-dialog';
import { errorText } from '../network/ui';

/**
 * Block and report someone, WhatsApp/Instagram style. In the personal space blocking ends the
 * connection and follows; they can no longer see your profile, status or posts, message or
 * call you, or find you in search. Returns the buttons and an unblock action for the page.
 */
export function useProfileSafety(p: RichProfile | null, reload: () => void) {
  const net = useNetworkOptional();
  const { toast } = useToast();
  const [reporting, setReporting] = React.useState(false);
  const [confirming, setConfirming] = React.useState(false);
  const mine = useMySafetyActions();
  if (!p || p.isSelf || (p.handle && !net)) return { actions: null, onUnblock: undefined };
  /** A colleague: blocked for you only, at work and in the personal network. */
  const work = !p.handle;
  const first = p.displayName.split(' ')[0] ?? p.displayName;
  const setBlocked = async (block: boolean) => {
    try {
      if (work) await mine.setBlocked(p.userId, block);
      else
        await net!.act({
          method: block ? 'PUT' : 'DELETE',
          path: `/v1/network/blocks/${p.userId}`,
          label: `${block ? 'Block' : 'Unblock'} ${p.displayName}`,
          scopes: ['blocks', 'connections', 'statuses'],
        });
      toast({
        title: block ? `${p.displayName} is blocked` : `${p.displayName} is unblocked`,
        description: block || work ? undefined : 'Connect again to message each other.',
        tone: 'success',
      });
      reload();
    } catch (e) {
      toast({ title: 'That didn’t work', description: errorText(e), tone: 'danger' });
    }
  };
  // In the Network the More menu has these (network/person-card.tsx); here only while blocked.
  if (!work && !p.blockedByMe) return { actions: null, onUnblock: undefined };
  const actions = (
    <>
      <Button
        size="icon"
        variant="secondary"
        aria-label={`Report ${p.displayName}`}
        title="Report"
        onClick={() => setReporting(true)}
        data-testid="profile-report"
      >
        <Flag />
      </Button>
      {!p.blockedByMe ? (
        <Button
          size="icon"
          variant="secondary"
          aria-label={`Block ${p.displayName}`}
          title="Block"
          onClick={() => setConfirming(true)}
          data-testid="profile-block"
        >
          <Ban />
        </Button>
      ) : null}
      {work ? (
        <SafetyReportDialog
          targetType="profile"
          targetId={p.userId}
          name={p.displayName}
          open={reporting}
          onOpenChange={setReporting}
        />
      ) : (
        <ReportDialog
          targetType="user"
          targetId={p.userId}
          name={p.displayName}
          blockName={p.blockedByMe ? undefined : first}
          open={reporting}
          onOpenChange={setReporting}
          onSent={(blocked) => blocked && reload()}
        />
      )}
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent
          title={`Block ${p.displayName}?`}
          description={
            work
              ? `${first} won’t be able to message you, call you, send you files or add you to groups. Shared groups stay, with their messages hidden from you. They aren’t told.`
              : `${first} won’t be able to see your profile, status or posts, message or call you, follow you or find you in search. Your connection ends. They aren’t told.`
          }
        >
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              data-testid="confirm-block"
              onClick={() => {
                setConfirming(false);
                void setBlocked(true);
              }}
            >
              <Ban /> Block
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
  return { actions, onUnblock: () => void setBlocked(false) };
}
