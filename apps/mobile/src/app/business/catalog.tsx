import {
  PRODUCT_STATE_LABELS,
  shopMoney,
  type Product,
  type ProductPatchInput,
  type ShopHome,
} from '@sampledge/contracts';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Share, Switch, View } from 'react-native';
import { Card, FieldInput, businessStyles as bs } from '../../components/BusinessBits';
import { SmallButton } from '../../components/NetworkBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useBusinessAct, useBusinessPath } from '../../state/useBusiness';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

const S = '/v1/business/shop';

/** Business → Catalogue & Shop on the phone (docs/shop.md): stock, price, in or out, sharing. */
export default function CatalogScreen() {
  const l = useBusinessPath<ShopHome>(S, ['shop', 'orders']);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const home = l.data;
  const share = (message: string) => void Share.share({ message }).catch(() => undefined);
  const list = home?.products.filter((p) =>
    `${p.name} ${p.sku}`.toLowerCase().includes(q.trim().toLowerCase()),
  );
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Catalogue & Shop' }} />
      <ScrollView
        contentContainerStyle={bs.body}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={false} onRefresh={l.reload} />}
      >
        {l.error ? <Text tone="danger">{l.error}</Text> : null}
        {!home ? (
          l.loading ? (
            <Text tone="muted">Loading the catalogue…</Text>
          ) : null
        ) : (
          <>
            <Card>
              <Text variant="label">
                {home.settings.open ? 'Your shop is open' : 'Your shop is closed'}
              </Text>
              <Text variant="meta" tone="muted">
                {home.settings.open
                  ? home.url
                  : 'Only your team sees the catalogue. A manager opens the shop on a computer.'}
              </Text>
              {home.settings.open ? (
                <View style={{ alignItems: 'flex-start', marginTop: space.sm }}>
                  <SmallButton title="Share the shop" onPress={() => share(home.url)} />
                </View>
              ) : null}
            </Card>
            {home.products.length > 6 ? (
              <FieldInput label="Search" value={q} onChangeText={setQ} placeholder="Name or SKU" />
            ) : null}
            {list!.map((p) => (
              <Item
                key={p.id}
                p={p}
                home={home}
                open={open === p.id}
                onToggle={() => setOpen(open === p.id ? null : p.id)}
                onShare={() => share(`${p.name}\n${p.url}`)}
                onChanged={l.reload}
              />
            ))}
            <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
              {home.products.length ? '' : 'Nothing in the catalogue yet. '}
              Products, pictures, coupons and settings are made on a computer: Business → Catalogue
              & Shop.
            </Text>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

function Item({
  p,
  home,
  open,
  onToggle,
  onShare,
  onChanged,
}: {
  p: Product;
  home: ShopHome;
  open: boolean;
  onToggle: () => void;
  onShare: () => void;
  onChanged: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const act = useBusinessAct();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const patch = (b: ProductPatchInput) => {
    setBusy(true);
    setError(null);
    act('PATCH', `${S}/products/${p.id}`, b)
      .then(onChanged)
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  };
  const counted = p.variants.length ? p.variants.filter((v) => v.stock !== null) : [];
  const stock = p.variants.length
    ? counted.length
      ? `${counted.reduce((n, v) => n + v.stock!, 0)} in stock`
      : 'Not counted'
    : p.stock === null
      ? 'Not counted'
      : p.stock
        ? `${p.stock} in stock`
        : 'Sold out';
  return (
    <Card>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${p.name}, ${stock}`}
        style={{ flexDirection: 'row', gap: space.sm }}
      >
        <View style={{ flex: 1 }}>
          <Text variant="label" numberOfLines={2}>
            {p.name}
          </Text>
          <Text variant="meta" tone={p.stock === 0 && !p.variants.length ? 'danger' : 'muted'}>
            {stock} · {PRODUCT_STATE_LABELS[p.state]}
          </Text>
        </View>
        <Text variant="label">{shopMoney(p.price, home.settings.currency)}</Text>
      </Pressable>
      {open ? (
        <View style={{ gap: space.md, marginTop: space.md }}>
          <View style={bs.rowItem}>
            <Text style={{ flex: 1 }}>In the shop</Text>
            <Switch
              value={p.state === 'live'}
              disabled={busy}
              accessibilityLabel={`${p.name} in the shop`}
              trackColor={{ true: c.accent, false: c.border }}
              onValueChange={(on) => patch({ state: on ? 'live' : 'hidden' })}
            />
          </View>
          {p.kind === 'service' && !p.variants.length ? null : p.variants.length ? (
            p.variants.map((v) => (
              <Stock
                key={v.id}
                label={v.name}
                value={v.stock}
                busy={busy}
                onSave={(count) => patch({ stock: { variantId: v.id, count } })}
              />
            ))
          ) : (
            <Stock
              label="In stock"
              value={p.stock}
              busy={busy}
              onSave={(count) => patch({ stock: { count } })}
            />
          )}
          {error ? <Text tone="danger">{error}</Text> : null}
          {p.state === 'live' && home.settings.open ? (
            <View style={{ alignItems: 'flex-start' }}>
              <SmallButton title="Share it" onPress={onShare} />
            </View>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

function Stock({
  label,
  value,
  busy,
  onSave,
}: {
  label: string;
  value: number | null;
  busy: boolean;
  onSave: (n: number | null) => void;
}) {
  // null: not typed in yet, so what is sold meanwhile shows at once.
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? (value === null ? '' : String(value));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
      <View style={{ flex: 1 }}>
        <FieldInput
          label={label}
          value={shown}
          onChangeText={(t) => setText(t.replace(/\D/g, '').slice(0, 7))}
          keyboardType="number-pad"
          placeholder="Not counted"
        />
      </View>
      {text !== null && text !== (value === null ? '' : String(value)) ? (
        <SmallButton
          title="Save"
          onPress={() => {
            if (busy) return;
            onSave(text === '' ? null : Number(text));
            setText(null);
          }}
        />
      ) : null}
    </View>
  );
}
