'use client';
import * as React from 'react';
import type { ReportTarget } from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Textarea, cn, useToast } from '@sampledge/ui';
import { isConnect } from '@/lib/connect-mode';
import { newActionId, useNetwork } from '@/lib/network';
import { errorText } from './ui';

export function ReportDialog({
  targetType,
  targetId,
  name,
  open,
  onOpenChange,
  blockName,
  onSent,
}: {
  targetType: ReportTarget;
  targetId: string;
  name: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** Offer "Also block <name>" (the person behind a profile, status or message). */
  blockName?: string;
  onSent?: (blocked: boolean) => void;
}) {
  const net = useNetwork();
  const { toast } = useToast();
  const [reason, setReason] = React.useState<
    'spam' | 'harassment' | 'impersonation' | 'inappropriate' | 'other'
  >('spam');
  const [details, setDetails] = React.useState('');
  const [alsoBlock, setAlsoBlock] = React.useState(false);
  const block = !!blockName && alsoBlock;
  const send = async () => {
    try {
      await net.act({
        method: 'POST',
        path: '/v1/network/reports',
        body: { clientActionId: newActionId(), targetType, targetId, reason, details, block },
        label: `Report ${name}`,
        scopes: block
          ? ['blocks', 'connections', 'statuses']
          : targetType === 'status'
            ? ['statuses']
            : [],
      });
      toast({
        title: block ? `Reported and blocked ${blockName}` : 'Thanks, we’ve got your report',
        tone: 'success',
      });
      onSent?.(block);
      onOpenChange(false);
    } catch (e) {
      toast({ title: 'Couldn’t send the report', description: errorText(e), tone: 'danger' });
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={`Report ${name}`}
        description={
          isConnect()
            ? 'Our team reads every report. No one is told who reported.'
            : 'Reports go to the SampConnect team, and to the community’s moderators for messages in a community. No one is told who reported.'
        }
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(['spam', 'harassment', 'impersonation', 'inappropriate', 'other'] as const).map(
              (r) => (
                <button
                  key={r}
                  onClick={() => setReason(r)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-meta capitalize',
                    reason === r
                      ? 'border-accent bg-accent-soft text-text'
                      : 'border-border text-text-muted',
                  )}
                >
                  {r}
                </button>
              ),
            )}
          </div>
          <Textarea
            rows={3}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder="Anything else we should know (optional)"
          />
          {blockName ? (
            <label className="flex items-center gap-2 text-label text-text">
              <input
                type="checkbox"
                className="size-4 accent-danger"
                checked={alsoBlock}
                onChange={(e) => setAlsoBlock(e.target.checked)}
                data-testid="report-also-block"
              />
              Also block {blockName}
            </label>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => void send()}>
              Send report
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
