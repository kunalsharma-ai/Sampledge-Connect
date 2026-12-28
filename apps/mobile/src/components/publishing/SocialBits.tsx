import { Ionicons } from '@expo/vector-icons';
import {
  SOCIAL_CATEGORIES,
  SOCIAL_CATEGORY_MAX,
  socialMoveTo,
  type SocialPostView,
} from '@sampledge/contracts';
import { useState, type ReactNode } from 'react';
import { Alert, Modal, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSocialApi } from '../../lib/socialPublishing';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Field } from '../ChannelBits';
import { Chips } from '../Chips';
import { MomentPick } from '../community/Moment';
import { Text } from '../Text';

/** A page over the screen, with its name and a close button. */
export function Page({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const c = useTheme().theme.colors;
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.background }}>
        <View
          style={{ flexDirection: 'row', alignItems: 'center', padding: space.lg, gap: space.md }}
        >
          <Text variant="heading" style={{ flex: 1 }} accessibilityRole="header">
            {title}
          </Text>
          <Pressable
            onPress={onClose}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <Ionicons name="close" size={24} color={c.text} />
          </Pressable>
        </View>
        {children}
      </SafeAreaView>
    </Modal>
  );
}

/** Another day and time for a draft, or for a post that hasn't gone out yet. */
export function MovePage({ post, onClose }: { post: SocialPostView; onClose: () => void }) {
  const api = useSocialApi();
  const draft = post.status === 'draft';
  const [at, setAt] = useState(() => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const planned = post.scheduledAt && new Date(post.scheduledAt) > new Date();
    return planned ? post.scheduledAt! : socialMoveTo(post.scheduledAt, tomorrow).toISOString();
  });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (new Date(at) <= new Date())
      return Alert.alert('That time has passed', 'Choose a later one.');
    setBusy(true);
    try {
      await api.move(post.id, new Date(at));
      onClose();
    } catch (e) {
      Alert.alert('Couldn’t move it', (e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Page title={post.scheduledAt ? 'Move this post' : 'Plan a day'} onClose={onClose}>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg }}>
        <Text numberOfLines={2} tone="muted">
          {post.title || post.caption || 'Post without words'}
        </Text>
        <MomentPick day={draft ? 'Planned for' : 'Goes out on'} value={at} onChange={setAt} />
        {draft ? (
          <Text variant="meta" tone="muted">
            It stays a draft until you schedule it.
          </Text>
        ) : null}
        <Button title="Save" busy={busy} onPress={() => void save()} />
      </ScrollView>
    </Page>
  );
}

/** Suggested words, and room for your own. */
export function CategoryField({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <View style={{ gap: space.sm }}>
      <Field
        label="Category (optional)"
        value={value}
        maxLength={SOCIAL_CATEGORY_MAX}
        autoCorrect
        onChangeText={onChange}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <Chips
          label="Suggested categories"
          options={SOCIAL_CATEGORIES.map((x) => ({ key: x as string, label: x }))}
          selected={[value]}
          onToggle={(k) => onChange(k === value ? '' : k)}
        />
      </ScrollView>
    </View>
  );
}
