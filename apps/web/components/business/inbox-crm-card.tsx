'use client';
import * as React from 'react';
import { ExternalLink, UserPlus } from 'lucide-react';
import { LIFECYCLE_LABELS, type CrmContact } from '@sampledge/contracts';
import { Badge, Button, useToast } from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { useBusinessApi, useBusinessChange } from '@/lib/business';

/**
 * Business Inbox → client panel → CRM: the customer's CRM contact, or "Add to CRM" which
 * creates a lead linked to this inbox customer (docs/business.md → Inbox and CRM).
 * Only rendered for people with the CRM module.
 */
export function InboxCrmCard({
  client,
  onOpenContact,
}: {
  client: {
    clientId: string;
    name: string;
    email: string | null;
    phone: string | null;
    title?: string | null;
  };
  onOpenContact: (contactId: string) => void;
}) {
  const api = useBusinessApi();
  const { toast } = useToast();
  const [contact, setContact] = React.useState<CrmContact | null | undefined>(undefined);
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(() => {
    api
      .forInboxClient(client.clientId)
      .then((r) => setContact(r.contact))
      .catch(() => setContact(null));
  }, [api, client.clientId]);
  React.useEffect(load, [load]);
  useBusinessChange(['contacts'], load);

  const add = async () => {
    setBusy(true);
    try {
      const c = await api.createContact({
        name: client.name,
        title: client.title ?? null,
        emails: client.email ? [client.email] : [],
        phones: client.phone ? [client.phone] : [],
        source: 'inbox',
        lifecycle: 'lead',
        inboxClientId: client.clientId,
      });
      setContact(c);
      toast({ title: 'Added to CRM as a lead', tone: 'success' });
    } catch (e) {
      toast({
        title: 'Couldn’t add to CRM',
        description: e instanceof ApiFailure ? e.message : 'Try again.',
        tone: 'danger',
      });
    } finally {
      setBusy(false);
    }
  };

  if (contact === undefined) return <p className="text-meta text-text-subtle">Checking CRM…</p>;
  if (!contact)
    return (
      <div>
        <p className="text-meta text-text-subtle">This customer isn’t in your CRM yet.</p>
        <Button size="sm" className="mt-2" disabled={busy} onClick={() => void add()}>
          <UserPlus /> {busy ? 'Adding…' : 'Add to CRM as a lead'}
        </Button>
      </div>
    );
  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone="neutral">{LIFECYCLE_LABELS[contact.lifecycle]}</Badge>
        <Badge tone={contact.score.value >= 60 ? 'success' : 'neutral'}>
          Score {contact.score.value}
        </Badge>
        {contact.openDeals ? (
          <Badge tone="neutral">
            {contact.openDeals} open deal{contact.openDeals === 1 ? '' : 's'}
          </Badge>
        ) : null}
      </div>
      <p className="mt-1.5 text-meta text-text-subtle">
        Owner: {contact.owner?.displayName ?? 'Unassigned'}
        {contact.nextFollowUpAt
          ? ` · Follow-up ${new Date(contact.nextFollowUpAt).toLocaleDateString()}`
          : ''}
      </p>
      <Button
        size="sm"
        variant="secondary"
        className="mt-2"
        onClick={() => onOpenContact(contact.id)}
      >
        <ExternalLink /> Open in CRM
      </Button>
    </div>
  );
}
