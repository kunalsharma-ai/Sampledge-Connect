import type { Ionicons } from '@expo/vector-icons';
import type { FeatureHelpId } from '@sampledge/contracts';
import type { SectionKey } from '@sampledge/design-tokens';
import { useWindowDimensions, View } from 'react-native';
import { FeatureHelp } from '../components/FeatureHelp';
import { Text } from '../components/Text';
import { weights, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { GradientIcon } from './GradientIcon';

type IconName = keyof typeof Ionicons.glyphMap;

/** The icon each section's 3D tile shows on the phone. */
export const SECTION_IONICON: Record<SectionKey, IconName> = {
  home: 'home',
  'my-calendy': 'calendar-number',
  messages: 'chatbubbles',
  calls: 'call',
  contacts: 'book',
  feed: 'newspaper',
  channels: 'grid',
  meetings: 'calendar',
  projects: 'folder-open',
  tasks: 'checkbox',
  knowledge: 'library',
  vault: 'lock-closed',
  'client-inbox': 'mail',
  files: 'document',
  celebrations: 'gift',
  games: 'game-controller',
  publishing: 'megaphone',
  insights: 'trending-up',
  analytics: 'stats-chart',
  ai: 'sparkles',
  admin: 'shield-checkmark',
  platform: 'ribbon',
  people: 'person-add',
  'live-now': 'radio',
  'community-posts': 'megaphone',
  jobs: 'briefcase',
  communities: 'people',
  vibe: 'pulse',
  notifications: 'notifications',
  profile: 'person-circle',
  saved: 'bookmark',
  search: 'search',
  help: 'help-buoy',
  settings: 'settings',
  streaks: 'flame',
  rankings: 'trophy',
  benefits: 'gift',
  journey: 'leaf',
  avatar: 'happy',
  brain: 'bulb',
  reading: 'book',
  'my-notes': 'bookmarks',
  learning: 'earth',
  languages: 'language',
  'team-status': 'radio',
  apps: 'apps',
  'business-inbox': 'mail',
  crm: 'people-circle',
  campaigns: 'flag',
  broadcasts: 'megaphone',
  automation: 'git-branch',
  chatbot: 'hardware-chip',
  webchat: 'globe',
  bookings: 'calendar-number',
  'support-desk': 'help-buoy',
  'business-integrations': 'git-network',
  loyalty: 'gift',
  'business-reports': 'bar-chart',
  orders: 'cube',
  catalog: 'bag-handle',
  'business-profile': 'storefront',
  voice: 'chatbox-ellipses',
  live: 'radio',
};

/** Stack routes (first path segment) and the section they belong to. */
const ROUTE_SECTIONS: Record<string, SectionKey> = {
  knowledge: 'knowledge',
  calendar: 'meetings',
  meeting: 'meetings',
  meetings: 'meetings',
  'booking-pages': 'meetings',
  minutes: 'meetings',
  transcript: 'meetings',
  summary: 'meetings',
  task: 'tasks',
  tasks: 'tasks',
  approval: 'tasks',
  project: 'projects',
  projects: 'projects',
  planned: 'tasks',
  files: 'vault',
  vault: 'vault',
  recordings: 'vault',
  contacts: 'contacts',
  channels: 'channels',
  assistant: 'ai',
  inbox: 'client-inbox',
  insights: 'insights',
  'work-analytics': 'analytics',
  celebrations: 'celebrations',
  'my-calendy': 'my-calendy',
  journey: 'journey',
  games: 'games',
  brain: 'games',
  reading: 'reading',
  learning: 'learning',
  publishing: 'publishing',
  birthday: 'celebrations',
  greeting: 'celebrations',
  posts: 'feed',
  content: 'feed',
  'people-list': 'people',
  person: 'profile',
  profile: 'profile',
  'scan-profile': 'profile',
  admin: 'admin',
  platform: 'platform',
  help: 'help',
  voice: 'voice',
  live: 'live',
  saved: 'saved',
  pinned: 'saved',
  scheduled: 'messages',
  poll: 'messages',
  'your-day': 'home',
  settings: 'settings',
};

/** The section a stack route belongs to, or null (no section look). */
export function routeSection(routeName: string): SectionKey | null {
  const parts = routeName.split('/');
  if (parts[0] === 'network') return parts[1] === 'communities' ? 'communities' : 'people';
  return ROUTE_SECTIONS[parts[0]!] ?? null;
}

/**
 * Stack header title with the section's 3D tile, so every screen shows which section it is
 * in (and its colour), plus the gold help mark when the screen has a feature guide.
 */
export function SectionHeaderTitle({
  title,
  section,
  help,
}: {
  title: string;
  section: SectionKey;
  help?: FeatureHelpId;
}) {
  const { theme } = useTheme();
  // Between the back arrow and two header buttons, on the smallest phones too.
  const { width } = useWindowDimensions();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
        maxWidth: Math.min(270, width - 150),
      }}
    >
      <GradientIcon sectionKey={section} icon={SECTION_IONICON[section]} size={28} />
      <Text
        numberOfLines={1}
        style={{
          fontWeight: weights.semibold,
          fontSize: 17,
          color: theme.colors.text,
          flexShrink: 1,
        }}
        accessibilityRole="header"
      >
        {title}
      </Text>
      {help ? <FeatureHelp id={help} /> : null}
    </View>
  );
}
