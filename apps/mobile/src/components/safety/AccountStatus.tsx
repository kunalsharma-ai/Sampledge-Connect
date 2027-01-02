import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import {
  ACCOUNT_STATUS_INFO,
  SAFETY_CATEGORY_INFO,
  type AccountStatus,
  type AccountStatusTone,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { useAccountStatus } from '../../lib/accountStatus';
import { alpha } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';

/** "Suspended by SampConnect" on photos, beside names, on a profile and in a chat (docs/safety.md). */

const FILL: Record<AccountStatusTone, string> = {
  danger: '#C81E3A',
  warning: '#B45309',
  info: '#017149',
  success: '#15803D',
};
/** A different sign for each status, so it never depends on the colour alone. */
const SIGN: Record<AccountStatus, string> = {
  review: 'M10.9 7.6a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.6zm2.5 5.8 2.7 2.7',
  restricted: 'M12 7.2v4.9l3 1.9',
  suspended: 'M9.7 8v8M14.3 8v8',
  disabled: 'm9 9 6 6m0-6-6 6',
  lifted: 'm8.3 12.2 2.6 2.6 4.9-5.2',
};

export function AccountStatusIcon({ status, size }: { status: AccountStatus; size: number }) {
  const { theme } = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M12 1.6 21 5v6.4c0 5.4-3.7 9.6-9 11.2-5.3-1.6-9-5.8-9-11.2V5z"
        fill={FILL[ACCOUNT_STATUS_INFO[status].tone]}
        stroke={theme.colors.surface}
        strokeWidth={size < 24 ? 1.6 : 0}
      />
      <Path
        d={SIGN[status]}
        fill="none"
        stroke="#fff"
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function useInk() {
  const { theme } = useTheme();
  const c = theme.colors;
  return (tone: AccountStatusTone) => (tone === 'info' ? c.accent : c[tone]);
}

/** The words beside a name in a list. "Restriction lifted" only shows in the chat and profile. */
export function AccountStatusTag({ userId }: { userId: string | null | undefined }) {
  const t = useT();
  const ink = useInk();
  const s = useAccountStatus(userId);
  if (!s || s.status === 'lifted') return null;
  const info = ACCOUNT_STATUS_INFO[s.status];
  return (
    <View
      testID="account-status-tag"
      accessibilityLabel={t(info.label)}
      style={{
        borderRadius: 999,
        paddingHorizontal: 7,
        paddingVertical: 2,
        backgroundColor: alpha(ink(info.tone), 0.15),
      }}
    >
      <Text variant="meta" style={{ color: ink(info.tone), fontSize: 11, lineHeight: 14 }}>
        {t(info.short)}
      </Text>
    </View>
  );
}

const day = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });

/** The status card on a profile. */
export function AccountStatusCard({ userId }: { userId: string }) {
  const t = useT();
  const ink = useInk();
  const { theme } = useTheme();
  const s = useAccountStatus(userId, true);
  if (!s) return null;
  const info = ACCOUNT_STATUS_INFO[s.status];
  const color = ink(info.tone);
  const over = s.status === 'lifted';
  const facts: [string, string][] = [
    [t('Status'), t(info.label)],
    [over ? t('Restored on') : t('Since'), day(s.since)],
    ...(over
      ? []
      : ([
          [t('Until'), s.until ? day(s.until) : t('Until further notice')],
          ...(s.reason ? [[t('General reason'), t(SAFETY_CATEGORY_INFO[s.reason].label)]] : []),
        ] as [string, string][])),
    [t('Account'), t(info.can)],
  ];
  return (
    <View
      testID="account-status-card"
      style={{
        alignSelf: 'stretch',
        marginTop: 12,
        padding: 14,
        gap: 10,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: alpha(color, 0.4),
        backgroundColor: alpha(color, 0.1),
      }}
    >
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <AccountStatusIcon status={s.status} size={36} />
        <View style={{ flex: 1, gap: 3 }}>
          <Text variant="label" style={{ color, textTransform: 'uppercase' }}>
            {t(info.title)}
          </Text>
          <Text variant="meta">{t(info.text)}</Text>
        </View>
      </View>
      <View style={{ height: 1, backgroundColor: theme.colors.border }} />
      {facts.map(([k, v]) => (
        <View key={k} style={{ flexDirection: 'row', gap: 12 }}>
          <Text variant="meta" tone="muted" style={{ width: 104 }}>
            {k}
          </Text>
          <Text variant="meta" style={{ flex: 1 }}>
            {v}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Above the messages of a direct chat. */
export function AccountStatusBar({ userId }: { userId: string }) {
  const t = useT();
  const ink = useInk();
  const s = useAccountStatus(userId);
  if (!s) return null;
  const info = ACCOUNT_STATUS_INFO[s.status];
  const color = ink(info.tone);
  return (
    <View
      accessibilityLiveRegion="polite"
      testID="account-status-bar"
      style={{
        flexDirection: 'row',
        gap: 10,
        marginHorizontal: 12,
        marginBottom: 8,
        padding: 12,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: alpha(color, 0.4),
        backgroundColor: alpha(color, 0.1),
      }}
    >
      <AccountStatusIcon status={s.status} size={24} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="label" style={{ color, textTransform: 'uppercase' }}>
          {t(info.title)}
        </Text>
        <Text variant="meta">
          {t(info.text)}
          {s.status === 'suspended' || s.status === 'review'
            ? ` ${t('What you write now waits until the account works again.')}`
            : ''}
        </Text>
      </View>
    </View>
  );
}
