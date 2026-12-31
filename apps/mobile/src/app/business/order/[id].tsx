import {
  ORDER_STATUS_LABELS,
  PAY_METHOD_LABELS,
  PAYMENT_STATE_LABELS,
  RETURN_STATE_LABELS,
  fromMinor,
  shopMoney,
  toMinor,
  uuidv7,
  type Order,
  type OrderStatus,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, RefreshControl, ScrollView, Share, View } from 'react-native';
import { Button } from '../../../components/Button';
import {
  Card,
  FieldInput,
  Pill,
  PillRow,
  businessStyles as bs,
  shortWhen,
} from '../../../components/BusinessBits';
import { SmallButton } from '../../../components/NetworkBits';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { useBusinessAct, useBusinessMe, useBusinessPath } from '../../../state/useBusiness';
import { space } from '../../../theme/themes';

const STEP: Record<OrderStatus, string> = {
  new: 'New',
  confirmed: 'Confirm',
  preparing: 'Start preparing',
  on_the_way: 'Send it',
  ready: 'Ready to pick up',
  completed: 'Complete',
  cancelled: 'Cancel the order',
};
type Doing =
  | { kind: 'step'; to: OrderStatus }
  | { kind: 'return'; to: 'accepted' | 'refused' | 'received' }
  | { kind: 'money'; key: string }
  | null;

/** One order on the phone (docs/shop.md): next step, payment, return, customer. */
export default function OrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const path = `/v1/business/orders/${id}`;
  const act = useBusinessAct();
  const crm = useBusinessMe().modules.includes('crm');
  const l = useBusinessPath<Order>(path, ['orders']);
  const o = l.data;
  const [doing, setDoing] = useState<Doing>(null);
  const [message, setMessage] = useState('');
  const [tracking, setTracking] = useState('');
  const [amount, setAmount] = useState('');
  const [how, setHow] = useState('Cash');
  const [restock, setRestock] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const start = (d: Doing) => {
    setDoing(d);
    setMessage('');
    setError(null);
    setTracking(o?.tracking ?? '');
    setAmount(o ? fromMinor(o.due, o.currency) : '');
  };
  const go = async () => {
    if (!doing || !o) return;
    setError(null);
    const money = toMinor(amount, o.currency);
    if (doing.kind === 'money' && !money) return setError('Enter the amount as a number.');
    setBusy(true);
    try {
      if (doing.kind === 'step')
        await act('PATCH', path, {
          status: doing.to,
          message,
          ...(doing.to === 'on_the_way' ? { tracking } : {}),
        });
      else if (doing.kind === 'return')
        await act('POST', `${path}/return`, {
          state: doing.to,
          message,
          restock: doing.to === 'received' && restock,
        });
      else
        await act('POST', `${path}/payments`, {
          key: doing.key,
          kind: 'payment',
          amount: money,
          how,
        });
      setDoing(null);
      l.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const m = (n: number) => shopMoney(n, o!.currency);
  const [main, ...others] = o?.next.filter((s) => s !== 'cancelled') ?? [];
  const open = (url: string) => void Linking.openURL(url).catch(() => undefined);
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: o ? `Order ${o.number}` : 'Order' }} />
      <ScrollView
        contentContainerStyle={bs.body}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={false} onRefresh={l.reload} />}
      >
        {l.error ? <Text tone="danger">{l.error}</Text> : null}
        {!o ? null : (
          <>
            <Card>
              <Text variant="heading">{ORDER_STATUS_LABELS[o.status]}</Text>
              <Text variant="meta" tone="muted">
                {PAYMENT_STATE_LABELS[o.payment]} · {PAY_METHOD_LABELS[o.pay]} ·{' '}
                {shortWhen(o.createdAt)}
              </Text>
              {o.return ? (
                <Text style={{ marginTop: space.sm }}>
                  {RETURN_STATE_LABELS[o.return.state]}: {o.return.reason}
                </Text>
              ) : null}
              {!doing ? (
                <View style={{ gap: space.sm, marginTop: space.md }}>
                  {main ? (
                    <Button title={STEP[main]} onPress={() => start({ kind: 'step', to: main })} />
                  ) : null}
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                    {others.map((s) => (
                      <SmallButton
                        key={s}
                        title={STEP[s]}
                        onPress={() => start({ kind: 'step', to: s })}
                      />
                    ))}
                    {o.next.length ? (
                      <SmallButton
                        title={STEP.cancelled}
                        onPress={() => start({ kind: 'step', to: 'cancelled' })}
                      />
                    ) : null}
                    {o.return?.state === 'asked' ? (
                      <>
                        <SmallButton
                          title="Accept the return"
                          onPress={() => start({ kind: 'return', to: 'accepted' })}
                        />
                        <SmallButton
                          title="Refuse the return"
                          onPress={() => start({ kind: 'return', to: 'refused' })}
                        />
                      </>
                    ) : o.return?.state === 'accepted' ? (
                      <SmallButton
                        title="It came back"
                        onPress={() => start({ kind: 'return', to: 'received' })}
                      />
                    ) : null}
                  </View>
                </View>
              ) : (
                <View style={{ gap: space.md, marginTop: space.md }}>
                  <Text variant="label">
                    {doing.kind === 'step'
                      ? STEP[doing.to]
                      : doing.kind === 'money'
                        ? 'Record a payment you received'
                        : RETURN_STATE_LABELS[doing.to]}
                  </Text>
                  {doing.kind === 'money' ? (
                    <>
                      <FieldInput
                        label={`Amount (${o.currency})`}
                        value={amount}
                        onChangeText={setAmount}
                        keyboardType="decimal-pad"
                      />
                      <PillRow label="How">
                        {['Cash', 'UPI', 'Card', 'Bank transfer'].map((x) => (
                          <Pill key={x} label={x} on={x === how} onPress={() => setHow(x)} />
                        ))}
                      </PillRow>
                    </>
                  ) : (
                    <>
                      {doing.to === 'cancelled' ? (
                        <Text variant="meta" tone="muted">
                          This can’t be undone. The stock goes back.
                          {o.paid > o.refunded
                            ? ` They paid ${m(o.paid - o.refunded)}: give it back yourself.`
                            : ''}
                        </Text>
                      ) : null}
                      {doing.to === 'on_the_way' ? (
                        <FieldInput
                          label="Tracking number or link (optional)"
                          value={tracking}
                          onChangeText={setTracking}
                          maxLength={300}
                        />
                      ) : null}
                      {doing.to === 'received' ? (
                        <PillRow label="Stock">
                          <Pill
                            label="Back in stock"
                            on={restock}
                            onPress={() => setRestock(true)}
                          />
                          <Pill
                            label="Not in stock"
                            on={!restock}
                            onPress={() => setRestock(false)}
                          />
                        </PillRow>
                      ) : null}
                      <FieldInput
                        label="Message to the customer (optional)"
                        value={message}
                        onChangeText={setMessage}
                        maxLength={600}
                        multiline
                      />
                    </>
                  )}
                  {error ? <Text tone="danger">{error}</Text> : null}
                  <Button
                    title={busy ? 'One moment…' : 'Do it'}
                    disabled={busy}
                    onPress={() => void go()}
                  />
                  <SmallButton title="Not now" onPress={() => setDoing(null)} />
                </View>
              )}
            </Card>

            <Card title="What they ordered">
              {o.lines.map((x) => (
                <View key={`${x.productId}${x.variantId}`} style={bs.rowItem}>
                  <Text style={{ flex: 1 }}>
                    {x.qty} × {x.name}
                    {x.variant ? `, ${x.variant}` : ''}
                  </Text>
                  <Text>{m(x.unit * x.qty)}</Text>
                </View>
              ))}
              {(
                [
                  ['Discount', o.discount ? `−${m(o.discount)}` : ''],
                  ['Delivery', o.delivery ? m(o.delivery) : ''],
                  [`Tax${o.taxIncluded ? ', included' : ''}`, o.tax ? m(o.tax) : ''],
                ] as const
              )
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <View key={k} style={{ flexDirection: 'row' }}>
                    <Text variant="meta" tone="muted" style={{ flex: 1 }}>
                      {k}
                    </Text>
                    <Text variant="meta" tone="muted">
                      {v}
                    </Text>
                  </View>
                ))}
              <View style={{ flexDirection: 'row', marginTop: space.sm }}>
                <Text variant="heading" style={{ flex: 1 }}>
                  Total
                </Text>
                <Text variant="heading">{m(o.total)}</Text>
              </View>
              {o.due ? (
                <View style={{ gap: space.sm, marginTop: space.sm }}>
                  <Text tone="muted">{m(o.due)} still to collect</Text>
                  <View style={{ alignItems: 'flex-start' }}>
                    <SmallButton
                      title="Record a payment"
                      onPress={() => start({ kind: 'money', key: uuidv7() })}
                    />
                  </View>
                </View>
              ) : null}
            </Card>

            <Card title="Customer">
              <Text variant="label">{o.customer.name}</Text>
              {o.customer.address ? <Text tone="muted">{o.customer.address}</Text> : null}
              {o.note ? <Text tone="muted">“{o.note}”</Text> : null}
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  gap: space.sm,
                  marginTop: space.sm,
                }}
              >
                {o.customer.phone ? (
                  <SmallButton title="Call" onPress={() => open(`tel:${o.customer.phone}`)} />
                ) : null}
                {o.customer.email ? (
                  <SmallButton title="Email" onPress={() => open(`mailto:${o.customer.email}`)} />
                ) : null}
                <SmallButton
                  title={o.invoiceNumber ? 'Send the invoice' : 'Send their link'}
                  onPress={() => void Share.share({ message: o.link }).catch(() => undefined)}
                />
                {crm && o.contactId ? (
                  <SmallButton
                    title="Open in CRM"
                    onPress={() =>
                      router.push({
                        pathname: '/business/contact/[id]',
                        params: { id: o.contactId! },
                      })
                    }
                  />
                ) : null}
              </View>
            </Card>

            {o.teamNote ? (
              <Card title="Note for your team">
                <Text>{o.teamNote}</Text>
              </Card>
            ) : null}
            <Card title="History">
              {[...o.history].reverse().map((h, i) => (
                <View key={i} style={{ paddingVertical: 4 }}>
                  <Text>{h.text}</Text>
                  <Text variant="meta" tone="subtle">
                    {shortWhen(h.at)}
                    {h.byName ? ` · ${h.byName}` : ''}
                  </Text>
                </View>
              ))}
            </Card>
            <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
              Refunds and new orders are written down on a computer: Business → Orders.
            </Text>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
