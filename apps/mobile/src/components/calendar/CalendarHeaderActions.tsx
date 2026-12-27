import { useT } from '@sampledge/i18n/react';
import { router } from 'expo-router';
import { View } from 'react-native';
import { HeaderButton } from '../../ui/AppHeader';
import { HeaderMenu, type HeaderMenuItem } from '../../ui/HeaderMenu';
import { useVoiceMenuItem } from '../voice/VoiceShortcut';

/** Calendar and Meetings: schedule stays in the header, the rest is behind ⋮ so the title fits. */
export function CalendarHeaderActions() {
  const t = useT();
  const feedback = useVoiceMenuItem();
  const items: HeaderMenuItem[] = [
    {
      key: 'share',
      label: t('Share my calendar'),
      icon: 'link-outline',
      onPress: () => router.push('/booking-pages'),
    },
    {
      key: 'block',
      label: t('Block time'),
      icon: 'remove-circle-outline',
      onPress: () => router.push('/calendar/block'),
    },
    {
      key: 'hours',
      label: t('Working hours'),
      icon: 'time-outline',
      onPress: () => router.push('/settings/working-hours'),
    },
    ...(feedback ? [feedback] : []),
  ];
  return (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      <HeaderButton
        icon="add"
        label={t('Schedule a meeting')}
        onPress={() => router.push('/meetings/new')}
      />
      <HeaderMenu title={t('Calendar')} items={items} />
    </View>
  );
}
