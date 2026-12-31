'use client';
import * as React from 'react';
import type {
  Coupon,
  CouponInput,
  Order,
  OrderList,
  OrderNumbers,
  OrderPaymentInput,
  OrderReturnInput,
  OrderUpdateInput,
  Product,
  ProductInput,
  ProductPatchInput,
  ShopHome,
  ShopSettingsInput,
  TeamOrderInput,
  UploadTicket,
} from '@sampledge/contracts';
import { ApiFailure, apiRequest } from './api';
import { useAuth } from './auth';
import { API_URL } from './config';
import { imageSize, putBytes } from './uploads';

/** Business → Catalogue & Shop and Orders (docs/shop.md). */
export function useShopApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const req = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    const enc = encodeURIComponent;
    const S = '/v1/business/shop';
    const O = '/v1/business/orders';
    return {
      home: () => req<ShopHome>('GET', S),
      saveSettings: (b: ShopSettingsInput) => req<ShopHome>('PUT', `${S}/settings`, b),
      saveCollections: (collections: { id?: string; name: string }[]) =>
        req<ShopHome>('PUT', `${S}/collections`, { collections }),
      saveProduct: (id: string | null, b: ProductInput) =>
        id
          ? req<Product>('PUT', `${S}/products/${enc(id)}`, b)
          : req<Product>('POST', `${S}/products`, b),
      patchProduct: (id: string, b: ProductPatchInput) =>
        req<Product>('PATCH', `${S}/products/${enc(id)}`, b),
      deleteProduct: (id: string) => req('DELETE', `${S}/products/${enc(id)}`),
      saveCoupon: (id: string | null, b: CouponInput) =>
        id
          ? req<Coupon>('PUT', `${S}/coupons/${enc(id)}`, b)
          : req<Coupon>('POST', `${S}/coupons`, b),
      deleteCoupon: (id: string) => req('DELETE', `${S}/coupons/${enc(id)}`),
      /** Sends a picture and answers with its id. */
      addPicture: async (file: File, signal: AbortSignal): Promise<string> => {
        const t = await req<UploadTicket>('POST', `${S}/pictures`, {
          fileName: file.name,
          mimeType: file.type,
          sizeBytes: file.size,
          ...(await imageSize(file)),
        });
        await putBytes(t.uploadUrl, file, (await getAccessToken()) ?? '', () => undefined, signal);
        await req('POST', `/v1/uploads/${t.uploadId}/complete`);
        return t.uploadId;
      },

      orders: (q: Record<string, string | undefined>) =>
        req<OrderList>(
          'GET',
          `${O}?${new URLSearchParams(Object.entries(q).filter((x): x is [string, string] => !!x[1]))}`,
        ),
      numbers: (days: number) => req<OrderNumbers>('GET', `${O}/numbers?days=${days}`),
      order: (id: string) => req<Order>('GET', `${O}/${enc(id)}`),
      createOrder: (b: TeamOrderInput) => req<Order>('POST', O, b),
      updateOrder: (id: string, b: OrderUpdateInput) => req<Order>('PATCH', `${O}/${enc(id)}`, b),
      addPayment: (id: string, b: OrderPaymentInput) =>
        req<Order>('POST', `${O}/${enc(id)}/payments`, b),
      answerReturn: (id: string, b: OrderReturnInput) =>
        req<Order>('POST', `${O}/${enc(id)}/return`, b),
      exportOrders: async () => {
        const res = await fetch(`${API_URL}${O}/export`, {
          headers: { authorization: `Bearer ${await getAccessToken()}` },
        });
        if (!res.ok) throw new Error(`Export failed (${res.status})`);
        const url = URL.createObjectURL(await res.blob());
        const a = document.createElement('a');
        a.href = url;
        a.download = 'orders.csv';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
    };
  }, [getAccessToken]);
}
export type ShopApi = ReturnType<typeof useShopApi>;

/** Something the person can put right in the form. */
export class Problem extends Error {}
export const shopError = (e: unknown) =>
  e instanceof ApiFailure || e instanceof Problem ? e.message : 'Something went wrong. Try again.';
