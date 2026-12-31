'use client';
import * as React from 'react';
import type {
  BookingServiceInput,
  BookingSettingsInput,
  BookingSlots,
  BookingNumbers,
  BookingUpdateInput,
  BookingsHome,
  MoveBookingInput,
  TeamBookingInput,
  Visit,
  VisitList,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { API_URL } from './config';

type Query = Record<string, string | number | undefined | null>;
export const bookingQuery = (q: Query) =>
  new URLSearchParams(
    Object.entries(q).flatMap(([k, v]) => (v || v === 0 ? [[k, String(v)]] : [])),
  ).toString();

/** Business → Bookings (docs/bookings.md). */
export function useBookingsApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const req = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, `/v1/business/bookings${path}`, {
        token: await getAccessToken(),
        body,
      });
    const enc = encodeURIComponent;
    return {
      home: () => req<BookingsHome>('GET', '/home'),
      saveSettings: (b: BookingSettingsInput) => req<BookingsHome>('PUT', '/settings', b),
      saveService: (id: string | null, b: BookingServiceInput) =>
        id
          ? req<BookingsHome>('PUT', `/services/${enc(id)}`, b)
          : req<BookingsHome>('POST', '/services', b),
      deleteService: (id: string) => req<BookingsHome>('DELETE', `/services/${enc(id)}`),
      slots: (q: Query) => req<BookingSlots>('GET', `/slots?${bookingQuery(q)}`),
      list: (q: Query) => req<VisitList>('GET', `?${bookingQuery(q)}`),
      numbers: (days: number) => req<BookingNumbers>('GET', `/numbers?days=${days}`),
      get: (id: string) => req<Visit>('GET', `/${enc(id)}`),
      create: (b: TeamBookingInput) => req<Visit>('POST', '', b),
      update: (id: string, b: BookingUpdateInput) => req<Visit>('PATCH', `/${enc(id)}`, b),
      move: (id: string, b: MoveBookingInput) => req<Visit>('POST', `/${enc(id)}/move`, b),
      makeOrder: (id: string) => req<Visit>('POST', `/${enc(id)}/order`, {}),
      exportAll: async () => {
        const res = await fetch(`${API_URL}/v1/business/bookings/export`, {
          headers: { authorization: `Bearer ${await getAccessToken()}` },
        });
        if (!res.ok) throw new Error(`Export failed (${res.status})`);
        const url = URL.createObjectURL(await res.blob());
        const a = document.createElement('a');
        a.href = url;
        a.download = 'bookings.csv';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
    };
  }, [getAccessToken]);
}
export type BookingsApi = ReturnType<typeof useBookingsApi>;
