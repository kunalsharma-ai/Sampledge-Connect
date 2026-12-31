'use client';
import * as React from 'react';
import { LifeBuoy, Plus } from 'lucide-react';
import { TICKET_STATUS_LABELS, type SupportHome, type TicketRow } from '@sampledge/contracts';
import { Badge, Button, useToast } from '@sampledge/ui';
import { useBusinessChange } from '@/lib/business';
import { shopError } from '@/lib/shop';
import { useTicketsApi } from '@/lib/tickets';
import { NewTicket } from './support-desk-screen';

function useTickets(q: { contactId?: string; conversationId?: string }) {
  const api = useTicketsApi();
  const { contactId, conversationId } = q;
  const [list, setList] = React.useState<TicketRow[] | null>(null);
  const load = React.useCallback(() => {
    api.list({ view: 'all', contactId, conversationId }).then(
      (r) => setList(r.tickets),
      () => setList(null),
    );
  }, [api, contactId, conversationId]);
  React.useEffect(load, [load]);
  useBusinessChange(['support'], load);
  return { api, list, load };
}

function Rows({ list, onOpen }: { list: TicketRow[]; onOpen: (id: string) => void }) {
  return (
    <ul className="flex flex-col gap-1.5">
      {list.map((t) => (
        <li key={t.id}>
          <button
            type="button"
            onClick={() => onOpen(t.id)}
            className="flex w-full items-center gap-2 rounded-lg border border-border px-3 py-2 text-start hover:bg-surface-raised"
          >
            <LifeBuoy className="size-4 shrink-0 text-text-subtle" />
            <span className="min-w-0 flex-1 truncate text-label text-text">
              #{t.number} {t.subject}
            </span>
            <Badge tone={t.late ? 'danger' : 'neutral'}>
              {t.late ? 'Late' : TICKET_STATUS_LABELS[t.status]}
            </Badge>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Tickets of a CRM contact. */
export function ContactTickets({
  contactId,
  onOpen,
}: {
  contactId: string;
  onOpen: (id: string) => void;
}) {
  const { list } = useTickets({ contactId });
  if (!list?.length) return null;
  return (
    <section>
      <h3 className="mb-1.5 text-meta font-semibold uppercase tracking-wider text-text-subtle">
        Tickets
      </h3>
      <Rows list={list} onOpen={onOpen} />
    </section>
  );
}

/** Business Inbox → client panel: what of this conversation needs more than an answer. */
export function InboxTickets({
  conversationId,
  client,
  onOpen,
}: {
  conversationId: string;
  client: { name: string; email: string | null; phone: string | null };
  onOpen: (id: string) => void;
}) {
  const { api, list, load } = useTickets({ conversationId });
  const { toast } = useToast();
  const [home, setHome] = React.useState<SupportHome | null>(null);
  if (!list) return null;
  return (
    <div className="space-y-2">
      <Rows list={list} onOpen={onOpen} />
      <Button
        size="sm"
        variant="secondary"
        onClick={() =>
          void api.home().then(setHome, (e) => toast({ title: shopError(e), tone: 'danger' }))
        }
      >
        <Plus /> Make a ticket
      </Button>
      {home ? (
        <NewTicket
          api={api}
          home={home}
          start={{
            name: client.name,
            email: client.email ?? '',
            phone: client.phone ?? '',
            conversationId,
          }}
          onClose={() => setHome(null)}
          onDone={(t) => {
            setHome(null);
            load();
            toast({ title: `Ticket ${t.number} is made`, tone: 'success' });
          }}
        />
      ) : null}
    </div>
  );
}
