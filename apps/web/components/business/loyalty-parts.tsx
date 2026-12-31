'use client';
import * as React from 'react';
import { Gift } from 'lucide-react';
import { Badge, Button, useToast } from '@sampledge/ui';
import { useBusinessChange } from '@/lib/business';
import { useLoyaltyApi, type LoyaltyApi } from '@/lib/loyalty';
import { shopError } from '@/lib/shop';

/** CRM contact → points, with a way into the programme. */
export function ContactPoints({ contactId }: { contactId: string }) {
  const { toast } = useToast();
  const api = useLoyaltyApi();
  const [x, setX] = React.useState<Awaited<ReturnType<LoyaltyApi['ofContact']>> | null>(null);
  const load = React.useCallback(() => {
    api.ofContact(contactId).then(setX, () => setX(null));
  }, [api, contactId]);
  React.useEffect(load, [load]);
  useBusinessChange(['loyalty'], load);
  if (!x?.on) return null;
  return (
    <section>
      <h3 className="mb-1.5 text-meta font-semibold uppercase tracking-wider text-text-subtle">
        Loyalty
      </h3>
      {x.member ? (
        <p className="flex items-center gap-2 text-label text-text">
          <Gift className="size-4 text-text-subtle" />
          {x.member.points.toLocaleString()} {x.pointsName}, card {x.member.code}
          {x.member.level ? <Badge tone="accent">{x.member.level}</Badge> : null}
        </p>
      ) : (
        <Button
          size="sm"
          variant="secondary"
          onClick={() =>
            void api
              .join(contactId)
              .then(load, (e) => toast({ title: shopError(e), tone: 'danger' }))
          }
        >
          <Gift /> Add to the points programme
        </Button>
      )}
    </section>
  );
}
