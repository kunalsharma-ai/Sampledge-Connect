'use client';
import * as React from 'react';
import { useToast } from '@sampledge/ui';
import { SureButton } from '@/components/business/shop-parts';
import { shopError } from '@/lib/shop';

/** One reward with the button that takes it; asks once more, because the points go at once. */
export function RewardRow({
  title,
  text,
  points,
  pointsName,
  disabled,
  onTake,
}: {
  title: string;
  text: string;
  points: number;
  pointsName: string;
  disabled: boolean;
  onTake: (key: string) => Promise<void>;
}) {
  const { toast } = useToast();
  // One key for this row: pressing twice, or again after a lost connection, takes it once.
  const key = React.useRef('');
  const [busy, setBusy] = React.useState(false);
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3">
      <div className="min-w-0 flex-1">
        <p className="text-label text-text">{title}</p>
        <p className="text-meta text-text-subtle">
          {text}, {points.toLocaleString()} {pointsName}
        </p>
      </div>
      <SureButton
        variant="secondary"
        className="text-text"
        disabled={disabled || busy}
        sure={`Use ${points.toLocaleString()}?`}
        onSure={() => {
          key.current ||= crypto.randomUUID();
          setBusy(true);
          onTake(key.current)
            .then(() => (key.current = ''))
            .catch((e) => toast({ title: shopError(e), tone: 'danger' }))
            .finally(() => setBusy(false));
        }}
      >
        {disabled ? 'Not enough yet' : 'Take it'}
      </SureButton>
    </li>
  );
}
