import {
  worthText,
  type BenefitOrder,
  type BenefitReward,
  type BenefitSecret,
  type BenefitTaken,
  type BenefitsHome,
} from '@sampledge/contracts';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { benefitReason, useOnce, type BenefitsApi, type OrdersView } from '../../lib/benefits';
import { alpha, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { Button } from '../Button';
import { PillRow } from '../streaks/SphereBits';
import { Text } from '../Text';
import {
  BrandMark,
  Fact,
  StateTag,
  Tag,
  Terms,
  Tick,
  VoucherArt,
  day,
  num,
  price,
  pts,
} from './Parts';

/**
 * Taking a reward, and My Rewards on the phone (docs/rewards-benefits.md → My Rewards). The
 * bodies share one sheet: iOS can't put a second one up while the first goes away.
 */
interface Body {
  api: BenefitsApi;
  onTitle: (title: string) => void;
  /** The sheet stays open while something is on its way. */
  lock: (on: boolean) => void;
}

export function AgreeBody({
  terms,
  api,
  onTitle,
  lock,
  onDone,
}: Body & { terms: NonNullable<BenefitsHome['terms']>; onDone: () => void }) {
  const c = useTheme().theme.colors;
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => onTitle('Before your first reward'), [onTitle]);
  const agree = async () => {
    setBusy(true);
    lock(true);
    setError(null);
    try {
      await api.agree(terms.version);
      lock(false);
      onDone();
    } catch (e) {
      lock(false);
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: space.md }} testID="benefit-terms">
      <ScrollView style={[styles.terms, { borderColor: c.border }]}>
        <Text variant="label" style={{ paddingBottom: 20 }}>
          {terms.text}
        </Text>
      </ScrollView>
      <Tick on={ok} onChange={setOk} testID="benefit-adult">
        I am 18 or older and I agree
      </Tick>
      {error ? (
        <Text variant="label" accessibilityRole="alert" style={{ color: c.danger }}>
          {error}
        </Text>
      ) : null}
      <Button title="Agree and go on" disabled={!ok} busy={busy} onPress={() => void agree()} />
    </View>
  );
}

/** Look at a reward, see what it costs and what stays, and confirm. */
export function TakeBody({
  reward: r,
  colors,
  usable,
  redeem,
  api,
  before,
  onTitle,
  lock,
  onClose,
  onTaken,
  onChanged,
}: Body & {
  reward: BenefitReward;
  colors: [string, string];
  usable: number;
  redeem: boolean;
  /** The terms, asked once; false: they said no. */
  before: () => Promise<boolean>;
  onClose: () => void;
  onTaken: (t: BenefitTaken) => void;
  /** What we know is old: a price, the stock. */
  onChanged: () => void;
}) {
  const c = useTheme().theme.colors;
  const once = useOnce();
  const [step, setStep] = useState<'look' | 'sure'>('look');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const title = step === 'sure' ? 'Are you sure?' : r.title;
  useEffect(() => onTitle(title), [onTitle, title]);
  const no = !redeem ? 'Points can’t be used yet. Come back soon.' : (r.blocked?.text ?? null);
  const take = async () => {
    setBusy(true);
    lock(true);
    setError(null);
    try {
      const t = await api.take(r.rewardId, once.id(), r.points);
      once.settle();
      lock(false);
      onTaken(t);
    } catch (e) {
      once.settle(e);
      lock(false);
      setError((e as Error).message);
      setBusy(false);
      if (benefitReason(e)) {
        setStep('look');
        onChanged();
      }
    }
  };
  return (
    <ScrollView contentContainerStyle={{ gap: space.md }} testID="benefit-take">
      {step === 'look' ? (
        <>
          <VoucherArt r={r} colors={colors} height={132} rounded={18} />
          {r.brand ? (
            <Text variant="label" style={{ fontWeight: '800' }}>
              by {r.brand.name}
            </Text>
          ) : null}
          {r.description ? <Text>{r.description}</Text> : null}
        </>
      ) : (
        <Text>
          {r.points
            ? `We take ${pts(r.points)} for “${r.title}”. This can’t be undone.`
            : `“${r.title}” goes to My Rewards. It costs nothing.`}
        </Text>
      )}
      <View>
        <Fact label="Price">{price(r.points)}</Fact>
        {r.points ? <Fact label="You have">{pts(usable)}</Fact> : null}
        {r.points ? (
          <Fact label={usable >= r.points ? 'You keep' : 'Remaining'}>
            {pts(Math.abs(usable - r.points))}
          </Fact>
        ) : null}
        {r.worth ? <Fact label="Worth">{worthText(r.worth)}</Fact> : null}
        {r.validDays ? <Fact label="Use it within">{`${r.validDays} days`}</Fact> : null}
        {r.until ? <Fact label="Offer ends">{day(r.until)}</Fact> : null}
        {r.perPerson ? (
          <Fact label="For one person">{`${num(r.mine)} of ${num(r.perPerson)} taken`}</Fact>
        ) : null}
      </View>
      {r.affiliate ? (
        <Text variant="meta" style={[styles.note, { backgroundColor: alpha(c.text, 0.06) }]}>
          Affiliate link. We may earn something when you buy there. The price for you is the same.
        </Text>
      ) : null}
      {r.delivery === 'manual' ? (
        <Text variant="meta" tone="muted">
          Our team delivers this one. You are told as soon as it is ready.
        </Text>
      ) : null}
      <Terms title="How to use it" text={r.how} />
      <Terms title="Terms" text={r.terms} />
      {error || (no && step === 'look') ? (
        <Text variant="label" accessibilityRole={error ? 'alert' : undefined}>
          {error ?? no}
        </Text>
      ) : null}
      {step === 'look' ? (
        <Button
          title={r.points ? `Get it for ${pts(r.points)}` : 'Get it'}
          disabled={!!no}
          onPress={() => void before().then((ok) => ok && setStep('sure'))}
        />
      ) : (
        <Button title="Yes, get it" busy={busy} onPress={() => void take()} />
      )}
      <Button
        title={step === 'sure' ? 'Back' : 'Close'}
        kind="quiet"
        disabled={busy}
        onPress={() => (step === 'sure' ? setStep('look') : onClose())}
      />
    </ScrollView>
  );
}

/** One reward that is yours: its code or link, how to use it, until when. */
export function OrderBody({
  order: first,
  fresh,
  api,
  onTitle,
  onClose,
  onChanged,
}: Omit<Body, 'lock'> & {
  order: BenefitOrder;
  /** Just taken. */
  fresh?: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const c = useTheme().theme.colors;
  const [o, setO] = useState(first);
  const [secret, setSecret] = useState<BenefitSecret | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const title = fresh && o.state === 'ready' ? 'It is yours! 🎉' : o.title;
  useEffect(() => onTitle(title), [onTitle, title]);
  const isLink = o.delivery === 'link';
  const mine = o.state === 'ready' || o.state === 'used' || o.state === 'expired';
  const run = async (what: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await what();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const visit = (url: string) =>
    Linking.openURL(url).catch(() => {
      throw new Error('The page didn’t open. Try again.');
    });
  return (
    <ScrollView contentContainerStyle={{ gap: space.md }} testID="benefit-order">
      <View style={styles.line}>
        {o.brand ? <BrandMark brand={o.brand} size={48} /> : null}
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '800' }}>{o.title}</Text>
          <Text variant="meta" tone="muted">
            {[o.brand?.name, worthText(o.worth)].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <StateTag o={o} />
      </View>
      {o.note ? (
        <Text variant="label" style={[styles.note, { backgroundColor: alpha(c.text, 0.06) }]}>
          {o.note}
        </Text>
      ) : null}
      {o.state === 'waiting' ? (
        <Text variant="label">
          Our team looks at it. You get a notification as soon as it is ready. If it can’t be
          delivered, your points come back.
        </Text>
      ) : o.state === 'pending' ? (
        <Text variant="label">On its way. This takes a moment.</Text>
      ) : o.state === 'failed' && o.points ? (
        <Text variant="label">{pts(o.points)} are back in your wallet.</Text>
      ) : null}
      {mine ? (
        secret && (secret.code || secret.url) ? (
          <View
            style={[styles.code, { borderColor: c.accent, backgroundColor: alpha(c.accent, 0.08) }]}
          >
            {secret.code ? (
              <>
                <Text variant="meta">Your code</Text>
                <Text
                  selectable
                  testID="benefit-code"
                  variant="title"
                  style={{ fontWeight: '900', textAlign: 'center' }}
                >
                  {secret.code}
                </Text>
                {secret.pin ? <Text selectable>PIN: {secret.pin}</Text> : null}
                <Button
                  title={copied ? 'Copied' : 'Copy the code'}
                  icon={copied ? 'checkmark' : 'copy-outline'}
                  kind="quiet"
                  onPress={() =>
                    void Clipboard.setStringAsync(secret.code!).then(
                      () => setCopied(true),
                      () => setError('Hold the code and copy it yourself.'),
                    )
                  }
                />
              </>
            ) : null}
            {secret.url ? (
              <Button
                title="Open the page"
                icon="open-outline"
                kind={secret.code ? 'quiet' : 'primary'}
                onPress={() => void run(() => visit(secret.url!))}
              />
            ) : null}
          </View>
        ) : (
          <Button
            title={isLink ? 'Open the offer' : 'Show my code'}
            icon={isLink ? 'open-outline' : 'eye-outline'}
            busy={busy}
            onPress={() =>
              void run(async () => {
                const s = await api.open(o.orderId);
                setSecret(s);
                if (isLink && s.url) await visit(s.url);
              })
            }
          />
        )
      ) : null}
      {error ? (
        <Text variant="label" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <View>
        <Fact label="Taken on">{day(o.at)}</Fact>
        {o.until ? (
          <Fact label={o.state === 'expired' ? 'Ran out on' : 'Use it until'}>{day(o.until)}</Fact>
        ) : null}
        <Fact label="Paid with">
          {o.source === 'scratch'
            ? 'Scratch card'
            : o.source === 'wheel'
              ? 'Wheel'
              : price(o.points)}
        </Fact>
        <Fact label="Reference">{o.ref}</Fact>
      </View>
      <Terms title="How to use it" text={o.how} />
      <Terms title="Terms" text={o.terms} />
      {o.state === 'ready' || o.state === 'used' ? (
        <Button
          title={o.state === 'used' ? 'Not used yet' : 'I used it'}
          icon="checkmark"
          kind="quiet"
          disabled={busy}
          onPress={() =>
            void run(async () => {
              setO(await api.used(o.orderId, o.state !== 'used'));
              onChanged();
            })
          }
        />
      ) : null}
      <Button title="Close" kind="quiet" onPress={onClose} />
    </ScrollView>
  );
}

const VIEWS: [OrdersView, string][] = [
  ['all', 'All'],
  ['ready', 'Ready'],
  ['waiting', 'Being checked'],
  ['used', 'Used'],
  ['expired', 'Expired'],
  ['failed', 'Not delivered'],
];
export function MyRewards({
  api,
  version,
  onOpen,
  onShop,
}: {
  api: BenefitsApi;
  /** Raised when something of mine changed. */
  version: number;
  onOpen: (o: BenefitOrder) => void;
  onShop: () => void;
}) {
  const c = useTheme().theme.colors;
  const [view, setView] = useState<OrdersView>('all');
  const { list, error, more, next, reset } = usePages(
    (before) => api.mine(view, before),
    [api, view, version],
  );
  return (
    <View style={{ gap: space.md }} testID="my-rewards">
      <PillRow
        label="Which rewards"
        value={view}
        options={VIEWS}
        onChange={(v) => {
          if (v !== view) reset();
          setView(v);
        }}
      />
      {error ? <Text accessibilityRole="alert">{error}</Text> : null}
      {!list ? (
        error ? null : (
          <Text tone="muted">Loading…</Text>
        )
      ) : !list.items.length ? (
        <EmptyState
          icon="gift"
          title={view === 'all' ? 'No rewards yet' : 'Nothing here'}
          body={
            view === 'all'
              ? 'What you get for your points, and what you win, is kept here.'
              : undefined
          }
        >
          {view === 'all' ? <Button title="See the rewards" onPress={onShop} /> : null}
        </EmptyState>
      ) : (
        list.items.map((o) => (
          <Pressable
            key={o.orderId}
            testID="my-reward"
            onPress={() => onOpen(o)}
            accessibilityRole="button"
            style={[styles.row, { backgroundColor: c.surface, borderColor: c.border }]}
          >
            {o.brand ? (
              <BrandMark brand={o.brand} />
            ) : (
              <Text style={{ fontSize: 28, lineHeight: 36 }}>🎁</Text>
            )}
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="label" numberOfLines={1} style={{ fontWeight: '800' }}>
                {o.title}
              </Text>
              <Text variant="meta" tone="muted">
                {day(o.at)}
                {o.until && o.state === 'ready' ? ` · use until ${day(o.until)}` : ''}
              </Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <StateTag o={o} />
                {o.source === 'scratch' || o.source === 'wheel' ? <Tag tone="gold">Won</Tag> : null}
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
          </Pressable>
        ))
      )}
      {list?.next ? (
        <Button title="Show more" kind="quiet" busy={more} onPress={() => void next()} />
      ) : null}
    </View>
  );
}

/** A list that comes page by page. */
export function usePages<T>(
  load: (before?: string) => Promise<{ items: T[]; next: string | null }>,
  deps: unknown[],
) {
  const [list, setList] = useState<{ items: T[]; next: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    let live = true;
    setError(null);
    load().then(
      (r) => live && setList(r),
      (e) => live && setError((e as Error).message),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  const next = async () => {
    if (!list?.next) return;
    setMore(true);
    try {
      const r = await load(list.next);
      setList({ items: [...list.items, ...r.items], next: r.next });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setMore(false);
    }
  };
  return { list, error, more, next, reset: () => setList(null) };
}

const styles = StyleSheet.create({
  terms: { maxHeight: 280, borderWidth: 1, borderRadius: 14, padding: 12 },
  note: { borderRadius: 14, padding: 12, overflow: 'hidden' },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  code: {
    borderWidth: 2,
    borderStyle: 'dashed',
    borderRadius: 18,
    padding: space.lg,
    gap: 8,
    alignItems: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 18,
    padding: 12,
  },
});
