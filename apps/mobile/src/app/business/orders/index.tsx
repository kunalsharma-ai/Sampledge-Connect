import {
  ORDER_FILTERS,
  ORDER_FILTER_LABELS,
  ORDER_STATUS_LABELS,
  PAYMENT_STATE_LABELS,
  RETURN_STATE_LABELS,
  shopMoney,
  type OrderFilter,
  type OrderList,
  type OrderNumbers,
} from '@sampledge/contracts';
import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { EmptyIcon } from '../../../components/AnimatedLogo';
import {
  Card,
  FieldInput,
  Pill,
  PillRow,
  businessStyles as bs,
  shortWhen,
} from '../../../components/BusinessBits';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { useBusinessPath } from '../../../state/useBusiness';
import { space } from '../../../theme/themes';

const O = '/v1/business/orders';

/** Business → Orders on the phone (docs/shop.md): what to do now, found by name or number. */
export default function OrdersScreen() {
  const [filter, setFilter] = useState<OrderFilter>('open');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const path = useMemo(() => {
    const s = new URLSearchParams({ filter });
    if (query.trim()) s.set('q', query.trim());
    return `${O}?${s.toString()}`;
  }, [filter, query]);
  const list = useBusinessPath<OrderList>(path, ['orders']);
  const n = useBusinessPath<OrderNumbers>(`${O}/numbers?days=30`, ['orders']).data;
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Orders' }} />
      <PillRow label="Which orders">
        {ORDER_FILTERS.map((f) => (
          <Pill
            key={f}
            label={ORDER_FILTER_LABELS[f]}
            count={list.data?.counts[f]}
            on={f === filter}
            onPress={() => setFilter(f)}
          />
        ))}
      </PillRow>
      <ScrollView
        contentContainerStyle={[bs.body, { paddingTop: 0 }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={false} onRefresh={list.reload} />}
      >
        {n && filter === 'open' && !query ? (
          <Card title="Last 30 days">
            <Text variant="label">
              {n.orders} {n.orders === 1 ? 'order' : 'orders'} · {shopMoney(n.received, n.currency)}{' '}
              received
            </Text>
            <Text variant="meta" tone="muted">
              {shopMoney(n.toCollect, n.currency)} still to collect
            </Text>
          </Card>
        ) : null}
        <FieldInput
          label="Search"
          value={q}
          onChangeText={setQ}
          onSubmitEditing={() => setQuery(q)}
          onBlur={() => setQuery(q)}
          returnKeyType="search"
          placeholder="Number, name, phone or product"
        />
        {list.error && !list.data ? (
          <Text tone="danger">{list.error}</Text>
        ) : list.loading ? (
          <Text tone="muted">Loading orders…</Text>
        ) : !list.data?.orders.length ? (
          <View style={bs.empty}>
            <EmptyIcon icon="cube-outline" size={32} />
            <Text tone="muted" style={{ textAlign: 'center' }}>
              {query || list.data?.counts.all
                ? 'No order fits this list.'
                : 'No orders yet. Share the link of your shop from Catalogue & Shop.'}
            </Text>
          </View>
        ) : (
          list.data.orders.map((o) => (
            <Pressable
              key={o.id}
              accessibilityRole="button"
              accessibilityLabel={`Order ${o.number}, ${o.customerName}, ${ORDER_STATUS_LABELS[o.status]}`}
              onPress={() =>
                router.push({ pathname: '/business/order/[id]', params: { id: o.id } })
              }
            >
              <Card>
                <View style={{ flexDirection: 'row', gap: space.sm }}>
                  <Text variant="label" style={{ flex: 1 }} numberOfLines={1}>
                    {o.number} · {o.customerName}
                  </Text>
                  <Text variant="label">{shopMoney(o.total, o.currency)}</Text>
                </View>
                <Text variant="meta" tone="muted" numberOfLines={1}>
                  {o.summary}
                </Text>
                <View style={{ flexDirection: 'row', gap: space.sm, marginTop: 4 }}>
                  <Text variant="meta" tone={o.status === 'cancelled' ? 'danger' : 'accent'}>
                    {ORDER_STATUS_LABELS[o.status]}
                  </Text>
                  <Text variant="meta" tone="subtle" style={{ flex: 1 }} numberOfLines={1}>
                    {PAYMENT_STATE_LABELS[o.payment]}
                    {o.return ? ` · ${RETURN_STATE_LABELS[o.return.state]}` : ''}
                  </Text>
                  <Text variant="meta" tone="subtle">
                    {shortWhen(o.createdAt)}
                  </Text>
                </View>
              </Card>
            </Pressable>
          ))
        )}
        {list.data?.next ? (
          <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
            The newest {list.data.orders.length} are shown. Search finds the older ones.
          </Text>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
