import {
  offerSmall,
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
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { benefitReason, useOnce, type BenefitsApi, type OrdersView } from '../../lib/benefits';
import { alpha, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { Button } from '../Button';
import { Confetti } from '../Confetti';
import { PillRow } from '../streaks/SphereBits';
import { Text } from '../Text';
import {
  BrandMark,
  Fact,
  GiftFace,
  OrderList,
  PINK,
  StateTag,
  Terms,
  Tick,
  day,
  ends,
  moment,
  num,
  orderLine,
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
  const no = !redeem ? 'SampCoins can’t be used yet. Come back soon.' : (r.blocked?.text ?? null);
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
          <BigFace r={r} />
          {r.brand ? (
            <View style={[styles.line, { gap: 8 }]}>
              <BrandMark brand={r.brand} />
              <Text variant="label" style={{ fontWeight: '800' }}>
                {r.brand.name}
              </Text>
            </View>
          ) : null}
          {offerSmall(r) ? (
            <Text variant="label" style={{ fontWeight: '800' }}>
              {offerSmall(r)}
            </Text>
          ) : null}
          {r.description ? <Text>{r.description}</Text> : null}
        </>
      ) : (
        <View style={styles.line}>
          <GiftFace r={r} small width={120} />
          <Text style={{ flex: 1 }}>
            {r.points
              ? `We take ${pts(r.points)} for “${r.title}”. This can’t be undone.`
              : `“${r.title}” goes to My Rewards. It costs nothing.`}
          </Text>
        </View>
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
        {r.opensAt ? <Fact label="Opens">{day(r.opensAt)}</Fact> : null}
        {r.until ? <Fact label="Offer ends">{ends(r.until, 'On').text}</Fact> : null}
        {r.useFrom || r.useTo ? (
          <Fact label="Can be used">
            {[r.useFrom ? `from ${day(r.useFrom)}` : '', r.useTo ? `until ${day(r.useTo)}` : '']
              .filter(Boolean)
              .join(' ')}
          </Fact>
        ) : null}
        {r.perPerson ? (
          <Fact label="For one person">{`${num(r.mine)} of ${num(r.perPerson)} taken`}</Fact>
        ) : null}
      </View>
      {r.delivery === 'link' ? (
        <Text variant="meta" style={[styles.note, { backgroundColor: alpha(c.text, 0.06) }]}>
          You leave SampConnect. The offer opens on{' '}
          {r.brand ? `the site of ${r.brand.name}` : 'the partner’s own site'}. What you buy there
          is between you and them.
        </Text>
      ) : null}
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
          style={styles.pink}
          onPress={() => void before().then((ok) => ok && setStep('sure'))}
        />
      ) : (
        <Button title="Yes, get it" style={styles.pink} busy={busy} onPress={() => void take()} />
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

/** The card in the middle of a sheet, as wide as there is room. */
function BigFace({ r, dim }: { r: Parameters<typeof GiftFace>[0]['r']; dim?: boolean }) {
  const width = Math.min(useWindowDimensions().width - space.lg * 2 - 24, 340);
  return (
    <View style={{ alignItems: 'center', paddingTop: 4, paddingBottom: 14 }}>
      <GiftFace r={r} width={width} dim={dim} />
    </View>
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
  /** What I did is shown at once; the server keeps the first time of each. */
  const mark = (what: 'viewedAt' | 'copiedAt') =>
    setO((x) => ({
      ...x,
      events: { ...x.events, [what]: x.events[what] ?? new Date().toISOString() },
    }));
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
    <ScrollView
      contentContainerStyle={{ gap: space.md }}
      keyboardShouldPersistTaps="handled"
      testID="benefit-order"
    >
      {fresh && o.state === 'ready' ? <Confetti count={40} /> : null}
      <BigFace r={o} dim={o.state === 'expired' || o.state === 'failed'} />
      <View style={styles.line}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '800' }}>{o.title}</Text>
          <Text variant="meta" tone="muted">
            {[orderLine(o), offerSmall(o)].filter(Boolean).join('. ')}
          </Text>
        </View>
        <StateTag o={o} />
      </View>
      {o.useFrom && Date.parse(o.useFrom) > Date.now() ? (
        <Text variant="label" style={[styles.note, { backgroundColor: alpha(c.text, 0.06) }]}>
          It can be used from {day(o.useFrom)}.
        </Text>
      ) : null}
      {o.note ? (
        <Text variant="label" style={[styles.note, { backgroundColor: alpha(c.text, 0.06) }]}>
          {o.note}
        </Text>
      ) : null}
      {o.state === 'waiting' ? (
        <Text variant="label">
          Our team looks at it. You get a notification as soon as it is ready. If it can’t be
          delivered, your SampCoins come back.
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
                      () => {
                        setCopied(true);
                        mark('copiedAt');
                        void api.copied(o.orderId).catch(() => undefined);
                      },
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
            style={styles.pink}
            onPress={() =>
              void run(async () => {
                const s = await api.open(o.orderId);
                setSecret(s);
                mark('viewedAt');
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
      {mine ? <Steps o={o} /> : null}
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
      <Help o={o} api={api} onSent={setO} />
      {/* What the shop confirmed is no longer ours to change. */}
      {(o.state === 'ready' || o.state === 'used') && !o.events.confirmedAt ? (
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

/** Handed over, looked at, used at the shop: three things, each with its own time. */
function Steps({ o }: { o: BenefitOrder }) {
  const c = useTheme().theme.colors;
  const e = o.events;
  const steps: [string, string | null, string][] = [
    ['Issued', e.issuedAt, e.issuedAt ? moment(e.issuedAt) : 'on its way'],
    [
      o.delivery === 'link' ? 'Opened' : 'Viewed',
      e.viewedAt,
      e.viewedAt ? moment(e.viewedAt) : 'not yet',
    ],
    [
      'Used',
      e.confirmedAt ?? e.usedAt,
      e.confirmedAt
        ? `confirmed, ${moment(e.confirmedAt)}`
        : e.usedAt
          ? `you said so, ${moment(e.usedAt)}`
          : 'not yet',
    ],
  ];
  return (
    <View style={{ flexDirection: 'row' }} testID="benefit-steps">
      {steps.map(([name, at, text], i) => (
        <View key={name} accessible style={{ flex: 1, alignItems: 'center', gap: 2 }}>
          {i ? (
            <View
              style={[styles.rail, { backgroundColor: at ? '#0C9A5B' : alpha(c.text, 0.15) }]}
            />
          ) : null}
          <View
            style={[
              styles.stepDot,
              at
                ? { backgroundColor: '#08713F', borderColor: '#08713F' }
                : { backgroundColor: c.surfaceRaised, borderColor: c.border },
            ]}
          >
            {at ? (
              <Ionicons name="checkmark" size={18} color="#fff" />
            ) : (
              <Text variant="label" tone="muted" style={{ fontWeight: '900' }}>
                {i + 1}
              </Text>
            )}
          </View>
          <Text variant="label" style={{ fontWeight: '800' }}>
            {name}
          </Text>
          <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
            {text}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** A question about this one reward, and what the team answered. */
function Help({
  o,
  api,
  onSent,
}: {
  o: BenefitOrder;
  api: BenefitsApi;
  onSent: (o: BenefitOrder) => void;
}) {
  const c = useTheme().theme.colors;
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      onSent(await api.help(o.orderId, text.trim()));
      setOpen(false);
      setText('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: space.sm }} testID="benefit-help">
      {o.help ? (
        <View style={[styles.help, { borderColor: c.border }]}>
          <Text variant="meta" tone="muted">
            You asked, {moment(o.help.at)}
          </Text>
          <Text variant="label">{o.help.text}</Text>
          <Text variant="meta" tone="muted">
            {o.help.answeredAt ? `Our team, ${moment(o.help.answeredAt)}` : 'Our team'}
          </Text>
          <Text variant="label">{o.help.answer ?? 'We are looking at it.'}</Text>
        </View>
      ) : null}
      {open ? (
        <View style={[styles.help, { borderColor: c.border }]}>
          <Text variant="label" style={{ fontWeight: '800' }}>
            What is wrong with it?
          </Text>
          <TextInput
            value={text}
            onChangeText={setText}
            multiline
            maxLength={600}
            accessibilityLabel="What is wrong with it?"
            style={[styles.input, { borderColor: c.border, color: c.text }]}
          />
          {error ? (
            <Text variant="label" accessibilityRole="alert">
              {error}
            </Text>
          ) : null}
          <Button
            title="Send to our team"
            busy={busy}
            disabled={text.trim().length < 5}
            onPress={() => void send()}
          />
        </View>
      ) : !o.help || o.help.answer ? (
        <Button
          title="Get help with this"
          icon="help-buoy-outline"
          kind="quiet"
          onPress={() => setOpen(true)}
        />
      ) : null}
    </View>
  );
}

const VIEWS: [OrdersView, string][] = [
  ['ready', 'Available'],
  ['gift_cards', 'My Gift Cards'],
  ['vouchers', 'My Vouchers'],
  ['waiting', 'Being checked'],
  ['used', 'Redeemed'],
  ['expired', 'Expired'],
  ['all', 'History'],
];
const EMPTY: Partial<Record<OrdersView, [string, string]>> = {
  ready: ['No rewards yet', 'What you get for your SampCoins, and what you win, is kept here.'],
  gift_cards: ['No gift cards yet', 'Gift cards you redeem or win are kept here.'],
  vouchers: ['No vouchers yet', 'Vouchers you redeem or win are kept here.'],
};
export function MyRewards({
  api,
  version,
  view,
  onView,
  waiting,
  onOpen,
  onShop,
}: {
  api: BenefitsApi;
  /** Raised when something of mine changed. */
  version: number;
  view: OrdersView;
  onView: (v: OrdersView) => void;
  /** How many are being checked: the pill is there only for them. */
  waiting: number;
  onOpen: (o: BenefitOrder) => void;
  onShop: () => void;
}) {
  const { list, error, more, next, reset } = usePages(
    (before) => api.mine(view, before),
    [api, view, version],
  );
  return (
    <View style={{ gap: space.md }} testID="my-rewards">
      <PillRow
        label="Which rewards"
        value={view}
        options={VIEWS.filter(([id]) => id !== 'waiting' || waiting > 0 || view === id)}
        onChange={(v) => {
          if (v !== view) reset();
          onView(v);
        }}
      />
      {error ? <Text accessibilityRole="alert">{error}</Text> : null}
      {!list ? (
        error ? null : (
          <Text tone="muted">Loading…</Text>
        )
      ) : !list.items.length ? (
        <EmptyState icon="gift" title={EMPTY[view]?.[0] ?? 'Nothing here'} body={EMPTY[view]?.[1]}>
          {EMPTY[view] ? <Button title="See the rewards" onPress={onShop} /> : null}
        </EmptyState>
      ) : (
        <OrderList items={list.items} onOpen={onOpen} />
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
  pink: { backgroundColor: PINK },
  rail: {
    position: 'absolute',
    top: 15,
    left: '-50%',
    right: '50%',
    marginHorizontal: 19,
    height: 4,
  },
  stepDot: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  help: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 6 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    minHeight: 84,
    padding: 10,
    fontSize: 15,
    textAlignVertical: 'top',
  },
});
