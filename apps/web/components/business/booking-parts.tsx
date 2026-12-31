'use client';
import * as React from 'react';
import { CalendarCheck } from 'lucide-react';
import {
  BOOKING_STEP_LABELS,
  visitWhen,
  type BookingServiceItem,
  type BookingStep,
  type BookingsHome,
  type VisitList,
} from '@sampledge/contracts';
import { Badge, Button, Dialog, DialogContent, StateView } from '@sampledge/ui';
import { useBookingsApi } from '@/lib/bookings';
import { useBusinessChange } from '@/lib/business';
import { shopError } from '@/lib/shop';

/** Small parts Bookings, the CRM and the Business Inbox share (docs/bookings.md). */

const TONE: Record<BookingStep, 'warning' | 'accent' | 'success' | 'danger' | 'neutral'> = {
  pending: 'warning',
  confirmed: 'accent',
  completed: 'success',
  no_show: 'danger',
  cancelled: 'neutral',
};
export const StepBadge = ({ status }: { status: BookingStep }) => (
  <Badge tone={TONE[status]}>{BOOKING_STEP_LABELS[status]}</Badge>
);

/** Services and settings, kept up to date with every device. */
export function useBookingsHome() {
  const api = useBookingsApi();
  const [home, setHome] = React.useState<BookingsHome | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(() => {
    api.home().then(
      (h) => (setHome(h), setError(null)),
      (e) => setError(shopError(e)),
    );
  }, [api]);
  React.useEffect(load, [load]);
  useBusinessChange(['bookings'], load);
  return { api, home, setHome, error, load };
}

/** CRM contact → Bookings. */
export function ContactBookings({
  contactId,
  onOpen,
}: {
  contactId: string;
  onOpen?: (bookingId: string) => void;
}) {
  const api = useBookingsApi();
  const [list, setList] = React.useState<VisitList | null>(null);
  const load = React.useCallback(() => {
    api.list({ filter: 'all', contactId }).then(setList, () => setList(null));
  }, [api, contactId]);
  React.useEffect(load, [load]);
  useBusinessChange(['bookings'], load);
  if (!list) return null;
  return (
    <section>
      <h3 className="mb-1.5 text-meta font-semibold uppercase tracking-wider text-text-subtle">
        Bookings
      </h3>
      {list.bookings.length ? (
        <ul className="flex flex-col gap-1.5">
          {list.bookings.map((b) => (
            <li key={b.id}>
              <button
                type="button"
                disabled={!onOpen}
                onClick={() => onOpen?.(b.id)}
                className="flex w-full items-center gap-2 rounded-lg border border-border px-3 py-2 text-start enabled:hover:bg-surface-raised"
              >
                <CalendarCheck className="size-4 shrink-0 text-text-subtle" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label text-text">{b.serviceName}</span>
                  <span className="block text-meta text-text-subtle">
                    {visitWhen(b.startsAt, list.timeZone)}
                  </span>
                </span>
                <StepBadge status={b.status} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-meta text-text-subtle">No bookings yet.</p>
      )}
    </section>
  );
}

/** Business Inbox: put the booking page, or one service, into a reply. */
export function BookingLinkPicker({
  onPick,
  onClose,
}: {
  onPick: (service: BookingServiceItem | null, home: BookingsHome) => void;
  onClose: () => void;
}) {
  const { home, error } = useBookingsHome();
  const live = home?.services.filter((s) => s.live) ?? [];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Share a booking link"
        description="The customer chooses a free time themselves."
      >
        {!home ? (
          <StateView state={error ? 'error' : 'loading'} description={error ?? undefined} />
        ) : !home.settings.open || !live.length ? (
          <StateView
            state="empty"
            title={live.length ? 'The booking page is closed' : 'There is no service to book yet'}
            description="Set it up under Business → Bookings first."
          />
        ) : (
          <ul className="space-y-1" data-testid="booking-link-picker">
            {[null, ...live].map((s) => (
              <li key={s?.id ?? 'all'}>
                <Button
                  variant="ghost"
                  className="w-full justify-start"
                  onClick={() => onPick(s, home)}
                >
                  <CalendarCheck /> {s?.name ?? 'The whole booking page'}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
