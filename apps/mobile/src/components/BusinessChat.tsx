import { Ionicons } from '@expo/vector-icons';
import {
  businessMessageOf,
  type BusinessMessagePreferences,
  type Conversation,
  type MyPointsCard,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, Switch, View } from 'react-native';
import { useWorkspace } from '../state/AppProvider';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { netErrorText, SmallButton } from './NetworkBits';
import { Text } from './Text';

const B = '/v1/network/business';

/** What a person does with messages of businesses (docs/broadcasts.md → SampConnect). */
function useBusinessMessages() {
  const { engine } = useWorkspace();
  return useMemo(
    () => ({
      press: (messageId: string, buttonId: string) =>
        engine.netNow<{ picked: string }>('POST', `${B}/press`, { messageId, buttonId }),
      preferences: () => engine.netPage<BusinessMessagePreferences>(`${B}/preferences`),
      setAllow: (allow: boolean) =>
        engine.netNow<BusinessMessagePreferences>('PUT', `${B}/preferences`, { allow }),
      set: (id: string, v: { offers?: boolean; stopped?: boolean }) =>
        engine.netNow<BusinessMessagePreferences>(
          'PUT',
          `${B}/preferences/${encodeURIComponent(id)}`,
          v,
        ),
    }),
    [engine],
  );
}

/** The clickable buttons under a message of a business account. */
export function BusinessButtons({
  messageId,
  metadata,
  color,
}: {
  messageId: string | null;
  metadata: Record<string, unknown>;
  color: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const api = useBusinessMessages();
  const b = businessMessageOf({ metadata });
  const [pressed, setPressed] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!b || !messageId || (!b.buttons.length && !b.footer)) return null;
  const picked = b.picked ?? pressed;
  const press = async (id: string) => {
    setPressed(id);
    setError(null);
    try {
      await api.press(messageId, id);
    } catch (e) {
      setPressed(null);
      setError(netErrorText(e));
    }
  };
  const open = (kind: string, value: string) => {
    const link =
      kind === 'phone'
        ? `tel:${value.replace(/[^+\d]/g, '')}`
        : /^https?:\/\//i.test(value)
          ? value
          : null;
    if (link) void Linking.openURL(link).catch((e) => setError(netErrorText(e)));
  };
  return (
    <View style={{ gap: 6, marginTop: space.sm, minWidth: 230 }} testID="business-buttons">
      {b.buttons.map((x) => {
        const link = x.kind === 'url' || x.kind === 'phone';
        const on = picked === x.id;
        const off = !link && !!picked;
        return (
          <Pressable
            key={x.id}
            accessibilityRole={link ? 'link' : 'button'}
            accessibilityState={{ disabled: off, selected: on }}
            disabled={off}
            onPress={() => (link ? open(x.kind, x.value) : void press(x.id))}
            style={{
              minHeight: 44,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              paddingHorizontal: space.md,
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: off && !on ? c.border : c.accent,
              backgroundColor: on ? c.accent : link ? alpha(c.accent, 0.12) : c.surface,
            }}
          >
            {link || on ? (
              <Ionicons
                name={on ? 'checkmark-circle' : x.kind === 'url' ? 'open-outline' : 'call-outline'}
                size={16}
                color={on ? c.onAccent : c.accent}
              />
            ) : null}
            <Text variant="label" style={{ color: on ? c.onAccent : off ? c.textMuted : c.accent }}>
              {x.label}
            </Text>
          </Pressable>
        );
      })}
      {b.footer ? (
        <Text variant="meta" style={{ color, opacity: 0.7 }}>
          {b.footer}
        </Text>
      ) : null}
      {error ? (
        <Text variant="meta" tone="danger" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

/** Above the messages of a chat with a business: what it may send, and Stop. */
export function BusinessChatBar({ business }: { business: NonNullable<Conversation['business']> }) {
  const t = useT();
  const { theme } = useTheme();
  const c = theme.colors;
  const api = useBusinessMessages();
  const [state, setState] = useState(business);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { businessId, offers, stopped } = business;
  useEffect(() => setState((s) => ({ ...s, offers, stopped })), [offers, stopped]);
  const set = async (v: { offers?: boolean; stopped?: boolean }) => {
    setBusy(true);
    setError(null);
    try {
      const p = await api.set(businessId, v);
      const mine = p.businesses.find((x) => x.businessId === businessId);
      if (mine) setState((s) => ({ ...s, offers: mine.offers, stopped: mine.stopped }));
    } catch (e) {
      setError(netErrorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View
      testID="business-chat-bar"
      style={{
        paddingHorizontal: space.md,
        paddingVertical: space.xs,
        borderBottomWidth: 1,
        borderBottomColor: c.border,
        backgroundColor: c.surfaceRaised,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 }}>
        <Ionicons name="storefront-outline" size={16} color={c.accent} />
        <Text variant="meta" tone="muted" style={{ flex: 1 }}>
          {state.stopped ? t('You stopped messages from this business.') : t('Business account')}
        </Text>
        {state.stopped ? (
          <SmallButton
            title={t('Allow messages again')}
            onPress={() => !busy && void set({ stopped: false })}
          />
        ) : (
          <>
            <Text variant="meta">{t('Offers')}</Text>
            <Switch
              value={state.offers === true}
              disabled={busy}
              accessibilityLabel={t('Offers from this business')}
              onValueChange={(on) => void set({ offers: on })}
            />
            <SmallButton title={t('Stop')} onPress={() => !busy && void set({ stopped: true })} />
          </>
        )}
      </View>
      {error ? (
        <Text variant="meta" tone="danger" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

/** Settings → My Safety & Privacy → Business messages. */
export function BusinessMessagesSettings() {
  const t = useT();
  const api = useBusinessMessages();
  const [p, setP] = useState<BusinessMessagePreferences | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    // Without a SampConnect account there is nothing to choose: the part stays empty.
    api.preferences().then(
      (v) => live && setP(v),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [api]);
  const { engine } = useWorkspace();
  const [cards, setCards] = useState<MyPointsCard[]>([]);
  useEffect(() => {
    let live = true;
    engine.netPage<{ cards: MyPointsCard[] }>('/v1/network/points').then(
      (v) => live && setCards(v?.cards ?? []),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [engine]);
  const run = useCallback((fn: () => Promise<BusinessMessagePreferences>) => {
    setError(null);
    fn().then(setP, (e: unknown) => setError(netErrorText(e)));
  }, []);
  if (!p) return null;
  return (
    <View style={{ gap: space.md }} testID="business-messages-settings">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Text style={{ flex: 1 }}>{t('Businesses may write to me first')}</Text>
        <Switch
          value={p.allow}
          accessibilityLabel={t('Businesses may write to me first')}
          onValueChange={(on) => run(() => api.setAllow(on))}
        />
      </View>
      {p.businesses.map((b) => (
        <View
          key={b.businessId}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}
        >
          <Text style={{ flex: 1 }} numberOfLines={1}>
            {b.name}
          </Text>
          {b.stopped ? (
            <SmallButton
              title={t('Allow messages again')}
              onPress={() => run(() => api.set(b.businessId, { stopped: false }))}
            />
          ) : (
            <>
              <Text variant="meta" tone="muted">
                {t('Offers')}
              </Text>
              <Switch
                value={b.offers === true}
                accessibilityLabel={t('Offers from {name}', { name: b.name })}
                onValueChange={(on) => run(() => api.set(b.businessId, { offers: on }))}
              />
              <SmallButton
                title={t('Stop')}
                onPress={() => run(() => api.set(b.businessId, { stopped: true }))}
              />
            </>
          )}
        </View>
      ))}
      {cards.length ? <Text variant="label">{t('Points cards')}</Text> : null}
      {cards.map((x) => (
        <View
          key={x.link}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}
          testID="points-card-row"
        >
          <Text style={{ flex: 1 }} numberOfLines={2}>
            {x.businessName}: {x.points.toLocaleString()} {x.pointsName}
          </Text>
          <SmallButton title={t('Open')} onPress={() => void Linking.openURL(x.link)} />
        </View>
      ))}
      {error ? (
        <Text variant="meta" tone="danger" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
