import {
  PERSONAL_SPACE_SUBTITLE,
  groupAllows,
  isGroupAdmin,
  type GroupSettings,
  type SetGroupIconRequest,
} from '@sampledge/contracts';
import { AvatarNameBadge } from '../../components/AvatarStatus';
import type { DeleteForEveryonePreview } from '@sampledge/contracts';
import { DeleteConfirm } from '../../components/DeleteConfirm';
import * as Clipboard from 'expo-clipboard';
import { GroupIconView } from '../../components/GroupIcon';
import { GroupIconSheet } from '../../components/GroupIconSheet';
import { PersonalSpaceAvatar } from '../../components/ChatSpaces';
import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { Avatar, PersonAvatar } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { Glass } from '../../components/Glass';
import { NOTIFY_ICON, NotifyLevelSheet } from '../../components/NotifyLevelSheet';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { canInConversation, canSetPostingPolicy, isUnjoinedChannel } from '../../lib/access';
import { confirmThen } from '../../lib/confirm';
import { canTurnOffForwarding } from '../../lib/forward';
import { useApp, useWorkspace } from '../../state/AppProvider';
import { conversationTitle, useConversation, usePeople, useTenantRole } from '../../state/hooks';
import { alpha, radius, space, type as typeScale } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

const KIND_LABEL = {
  dm: '',
  group: 'Group',
  channel_public: 'Public channel',
  channel_private: 'Private channel',
  personal: 'Personal Chat',
} as const;

const LEVEL_LABEL = { all: 'All activity', mentions: '@Mentions only', none: 'Off' } as const;

/** Who is here and what you can change: members, notifications, leave and archive. */
export default function ConversationInfo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine, selfId } = useWorkspace();
  const serverUrl = useApp().session?.serverUrl ?? '';
  const role = useTenantRole();
  const conv = useConversation(id);
  const nameOf = usePeople();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [edit, setEdit] = useState<{ name: string; topic: string } | null>(null);
  const [iconOpen, setIconOpen] = useState(false);
  const blocked = engine.serverActionBlocker();
  // Delete for everyone (docs/delete-controls.md): the server's counts, shown before it happens.
  const [deletePreview, setDeletePreview] = useState<DeleteForEveryonePreview | null>(null);

  if (!conv) {
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: 'Details' }} />
        <Text tone="muted" style={{ padding: space.xl, textAlign: 'center' }}>
          This conversation is no longer on this phone.
        </Text>
      </Screen>
    );
  }

  const title = conversationTitle(conv, nameOf, selfId);
  // My Personal Space has no members to manage, like a direct message.
  const isDm = conv.kind === 'dm' || conv.kind === 'personal';
  const member = conv.myRole !== null;
  const can = (p: Parameters<typeof canInConversation>[2]) => canInConversation(conv, role, p);
  const isGroup = conv.kind === 'group';
  const settings = conv.group?.groupSettings;
  const iAmAdmin = isGroupAdmin(conv.myRole) && !conv.archivedAt;
  const admins = new Set(conv.group?.adminIds ?? []);
  const ownerId = conv.group?.ownerId ?? null;
  // Groups follow their own permissions (docs/groups.md); channels the role rules.
  const canAdd = isGroup
    ? !conv.archivedAt && groupAllows(settings, conv.myRole, 'addMembers')
    : !isDm && can('members.add');
  const canRemove = !isDm && can('members.remove');
  const canArchive = canInConversation({ ...conv, archivedAt: null }, role, 'conversation.archive');
  const isChannel = conv.kind === 'channel_public' || conv.kind === 'channel_private';
  const canDeleteForEveryone =
    (conv.kind === 'group' || isChannel) &&
    canInConversation({ ...conv, archivedAt: null }, role, 'conversation.delete');
  // Owners and moderators of a group or channel (the server checks the same).
  const canRename = isGroup
    ? !conv.archivedAt && groupAllows(settings, conv.myRole, 'editInfo')
    : !isDm && !conv.archivedAt && (conv.myRole === 'owner' || conv.myRole === 'moderator');
  const saveEdit = async () => {
    if (!edit) return;
    if (isChannel && !edit.name.trim()) return setError('A channel needs a name.');
    const patch: { name?: string; topic?: string | null } = {};
    if (edit.name.trim() !== (conv.name ?? '')) patch.name = edit.name.trim();
    if (!isDm && edit.topic.trim() !== (conv.topic ?? '')) patch.topic = edit.topic.trim() || null;
    setError(null);
    try {
      if (Object.keys(patch).length) await engine.updateConversation(id, patch);
      setEdit(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const input = [
    typeScale.body,
    {
      color: c.text,
      backgroundColor: c.surfaceSunken,
      borderColor: c.border,
      borderWidth: StyleSheet.hairlineWidth,
      borderRadius: radius.md,
      paddingHorizontal: space.md,
      paddingVertical: 10,
    },
  ];
  const members = [...conv.memberIds].sort((a, b) =>
    a === selfId ? -1 : b === selfId ? 1 : nameOf(a).localeCompare(nameOf(b)),
  );

  const run = async (key: string, fn: () => Promise<void>, after?: () => void) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
      after?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const leave = () =>
    confirmThen(
      `Leave ${title}?`,
      conv.kind === 'channel_public'
        ? 'You can rejoin from Browse channels at any time.'
        : 'Someone in it will need to add you back.',
      'Leave',
      () =>
        void run(
          'leave',
          () => engine.removeMember(id, selfId),
          () => router.dismissTo('/messages'),
        ),
    );

  const remove = (userId: string) =>
    confirmThen(
      `Remove ${nameOf(userId)}?`,
      'They lose access to this conversation on all their devices.',
      'Remove',
      () => void run(`rm:${userId}`, () => engine.removeMember(id, userId)),
    );

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Details' }} />
      <NotifyLevelSheet
        visible={notifyOpen}
        level={conv.notifyLevel}
        pending={conv.notifyLevelPending}
        onPick={(level) => void engine.setNotifyLevel(id, level)}
        onClose={() => setNotifyOpen(false)}
      />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 80 }}>
        <View style={styles.hero}>
          {conv.kind === 'personal' ? (
            <PersonalSpaceAvatar size={72} />
          ) : isDm ? (
            <Avatar name={title} size={72} />
          ) : (
            <Pressable
              onPress={canRename ? () => setIconOpen(true) : undefined}
              disabled={!canRename || !!blocked}
              accessibilityRole={canRename ? 'button' : undefined}
              accessibilityLabel={canRename ? 'Change group icon' : undefined}
              testID="group-icon-button"
            >
              <GroupIconView icon={conv.group?.icon} name={title} kind={conv.kind} size={96} />
              {canRename ? (
                <View
                  style={[
                    styles.iconEdit,
                    { backgroundColor: c.surfaceRaised, borderColor: c.border },
                  ]}
                >
                  <Ionicons name="camera-outline" size={16} color={c.accent} />
                </View>
              ) : null}
            </Pressable>
          )}
          <GroupIconSheet
            visible={iconOpen}
            current={conv.group?.icon}
            name={title}
            onClose={() => setIconOpen(false)}
            onPick={(icon) =>
              void run('icon', () =>
                engine.setGroupIcon(id, icon as SetGroupIconRequest | null).then(() => undefined),
              )
            }
          />
          <Text variant="title" style={{ textAlign: 'center' }}>
            {title}
          </Text>
          <Text variant="meta" tone="muted">
            {KIND_LABEL[conv.kind]}
            {conv.archivedAt ? `${KIND_LABEL[conv.kind] ? ' · ' : ''}Archived` : ''}
            {!isDm && conv.myRole && conv.myRole !== 'member'
              ? ` · You are ${conv.myRole === 'owner' ? 'an owner' : 'a moderator'}`
              : ''}
            {isUnjoinedChannel(conv) ? ' · Not joined' : ''}
          </Text>
          {conv.kind === 'personal' ? (
            <Text tone="muted" style={{ textAlign: 'center' }}>
              {PERSONAL_SPACE_SUBTITLE}
            </Text>
          ) : null}
          {conv.topic ? (
            <Text tone="muted" style={{ textAlign: 'center' }}>
              {conv.topic}
            </Text>
          ) : null}
          {isGroup && !conv.topic && canRename && !edit ? (
            <Pressable onPress={() => setEdit({ name: conv.name ?? '', topic: '' })}>
              <Text variant="label" style={{ color: c.accent }}>
                Add group description
              </Text>
            </Pressable>
          ) : null}
          {canRename && !edit ? (
            <Button
              title={isChannel ? 'Edit name and description' : 'Edit name and description'}
              icon="create-outline"
              kind="quiet"
              onPress={() => setEdit({ name: conv.name ?? '', topic: conv.topic ?? '' })}
            />
          ) : null}
        </View>
        {edit ? (
          <Glass style={{ padding: space.md, gap: space.md }}>
            <Text variant="meta" tone="muted">
              Everyone in the conversation sees the change, on every device.
            </Text>
            <TextInput
              value={edit.name}
              onChangeText={(name) => setEdit({ ...edit, name })}
              maxLength={80}
              placeholder={isChannel ? 'Channel name' : 'Group name (empty: members’ names)'}
              placeholderTextColor={c.textSubtle}
              accessibilityLabel="Name"
              style={input}
            />
            {!isDm ? (
              <TextInput
                value={edit.topic}
                onChangeText={(topic) => setEdit({ ...edit, topic })}
                maxLength={250}
                multiline
                placeholder="Description"
                placeholderTextColor={c.textSubtle}
                accessibilityLabel="Description"
                style={[input, { minHeight: 64, textAlignVertical: 'top' }]}
              />
            ) : null}
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Button
                title="Cancel"
                kind="quiet"
                onPress={() => setEdit(null)}
                style={{ flex: 1 }}
              />
              <Button title="Save" onPress={() => void saveEdit()} style={{ flex: 1 }} />
            </View>
          </Glass>
        ) : null}

        {blocked && !isDm ? (
          <View style={[styles.note, { backgroundColor: alpha(c.warning, 0.12) }]}>
            <Text variant="meta" style={{ color: c.warning }}>
              {blocked} Members and settings shown are the ones saved on this phone.
            </Text>
          </View>
        ) : null}
        {error ? (
          <View style={[styles.note, { backgroundColor: alpha(c.danger, 0.12) }]}>
            <Text variant="meta" tone="danger" accessibilityLiveRegion="polite">
              {error}
            </Text>
          </View>
        ) : null}

        {isUnjoinedChannel(conv) ? (
          <Button
            title="Join channel"
            icon="enter-outline"
            onPress={() => void run('join', () => engine.joinChannel(id))}
            busy={busy === 'join'}
            disabled={!!blocked}
          />
        ) : null}

        {member ? (
          <Glass>
            <Pressable
              onPress={() => setNotifyOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={`Notifications, ${LEVEL_LABEL[conv.notifyLevel]}`}
              style={styles.row}
            >
              <Ionicons name={NOTIFY_ICON[conv.notifyLevel]} size={20} color={c.accent} />
              <Text variant="bodyStrong" style={{ flex: 1 }}>
                Notifications
              </Text>
              <Text variant="label" tone="muted">
                {LEVEL_LABEL[conv.notifyLevel]}
              </Text>
              <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
            </Pressable>
            <Pressable
              onPress={() => router.push({ pathname: '/summary/[id]', params: { id } })}
              accessibilityRole="button"
              accessibilityLabel="Summarize with AI"
              style={[
                styles.row,
                { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
              ]}
            >
              <Ionicons name="sparkles-outline" size={20} color={c.accent} />
              <Text variant="bodyStrong" style={{ flex: 1 }}>
                Summarize with AI
              </Text>
              <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
            </Pressable>
            <Pressable
              onPress={() =>
                router.push({ pathname: '/conversation-shared/[id]', params: { id, title } })
              }
              accessibilityRole="button"
              accessibilityLabel="Media, links and files in this conversation"
              style={[
                styles.row,
                { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
              ]}
            >
              <Ionicons name="folder-outline" size={20} color={c.accent} />
              <Text variant="bodyStrong" style={{ flex: 1 }}>
                Media, links and files
              </Text>
              <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
            </Pressable>
            <Pressable
              onPress={() =>
                router.push({
                  pathname: '/settings/chat-theme',
                  params: { conversationId: id, title },
                })
              }
              accessibilityRole="button"
              accessibilityLabel="My chat theme for this conversation, only you see it"
              testID="my-chat-theme"
              style={[
                styles.row,
                { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
              ]}
            >
              <Ionicons name="color-palette-outline" size={20} color={c.accent} />
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">My chat theme</Text>
                <Text variant="meta" tone="muted">
                  Only you see it
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
            </Pressable>
            {conv.kind !== 'personal' ? (
              <View
                testID="shared-chat-theme"
                style={[
                  styles.row,
                  { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
                ]}
              >
                <Ionicons name="people-outline" size={20} color={c.accent} />
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">
                    {conv.kind === 'dm' ? 'Theme for both' : 'Theme for everyone'}
                  </Text>
                  <Text variant="meta" tone="muted">
                    {conv.sharedTheme
                      ? `“${conv.sharedTheme.name}”, set by ${
                          conv.sharedTheme.setBy === selfId ? 'you' : nameOf(conv.sharedTheme.setBy)
                        }`
                      : 'None. Share one from My chat theme → Apply for both.'}
                  </Text>
                </View>
                {conv.sharedTheme &&
                (conv.kind === 'dm' || conv.myRole === 'owner' || conv.myRole === 'moderator') ? (
                  <Pressable
                    testID="reset-shared-theme"
                    accessibilityRole="button"
                    accessibilityLabel="Reset shared theme"
                    hitSlop={8}
                    onPress={() =>
                      void engine
                        .setSharedTheme(id, null)
                        .catch((e: Error) => Alert.alert('Couldn’t reset the theme', e.message))
                    }
                  >
                    <Text variant="meta" style={{ color: c.accent }}>
                      Reset
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            <Pressable
              onPress={() =>
                router.push({ pathname: '/chat-background', params: { conversationId: id, title } })
              }
              accessibilityRole="button"
              accessibilityLabel="Set a picture for everyone in this conversation"
              style={[
                styles.row,
                { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
              ]}
            >
              <Ionicons name="image-outline" size={20} color={c.accent} />
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">Picture for everyone</Text>
                <Text variant="meta" tone="muted">
                  Shared with this chat, unless someone picks their own theme
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
            </Pressable>
            <Pressable
              onPress={() =>
                router.push({ pathname: '/minutes', params: { conversationId: id, title } })
              }
              accessibilityRole="button"
              accessibilityLabel="Minutes of meetings in this conversation"
              style={[
                styles.row,
                { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
              ]}
            >
              <Ionicons name="document-text-outline" size={20} color={c.accent} />
              <Text variant="bodyStrong" style={{ flex: 1 }}>
                Minutes of meetings
              </Text>
              <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
            </Pressable>
            <Pressable
              onPress={() =>
                router.push({ pathname: '/export-chat', params: { conversationId: id, title } })
              }
              accessibilityRole="button"
              accessibilityLabel="Export this conversation"
              style={[
                styles.row,
                { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
              ]}
            >
              <Ionicons name="download-outline" size={20} color={c.accent} />
              <Text variant="bodyStrong" style={{ flex: 1 }}>
                Export chat
              </Text>
              <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
            </Pressable>
            <Pressable
              onPress={() =>
                router.push({ pathname: '/recordings', params: { conversationId: id, title } })
              }
              accessibilityRole="button"
              accessibilityLabel="Recordings in this conversation"
              style={[
                styles.row,
                { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
              ]}
            >
              <Ionicons name="recording-outline" size={20} color={c.accent} />
              <Text variant="bodyStrong" style={{ flex: 1 }}>
                Recordings
              </Text>
              <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
            </Pressable>
            {canSetPostingPolicy(conv, role) ? (
              <View
                style={[
                  styles.row,
                  { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
                ]}
              >
                <Ionicons name="megaphone-outline" size={20} color={c.accent} />
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">Announcement channel</Text>
                  <Text variant="meta" tone="muted">
                    Only owners and moderators post. Everyone can read and react.
                  </Text>
                </View>
                {busy === 'policy' ? (
                  <ActivityIndicator size="small" color={c.accent} />
                ) : (
                  <Switch
                    value={conv.postingPolicy === 'moderators'}
                    disabled={!!blocked}
                    onValueChange={(on) =>
                      void run('policy', () =>
                        engine.setPostingPolicy(id, on ? 'moderators' : 'everyone'),
                      )
                    }
                    accessibilityLabel="Announcement channel"
                  />
                )}
              </View>
            ) : null}
            {canTurnOffForwarding(conv) && canInConversation(conv, role, 'conversation.rename') ? (
              <View
                style={[
                  styles.row,
                  { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
                ]}
              >
                <Ionicons name="arrow-redo-outline" size={20} color={c.accent} />
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">Allow forwarding</Text>
                  <Text variant="meta" tone="muted">
                    When off, messages here can only be shared again inside this conversation.
                  </Text>
                </View>
                {busy === 'forwarding' ? (
                  <ActivityIndicator size="small" color={c.accent} />
                ) : (
                  <Switch
                    value={conv.allowForwarding}
                    disabled={!!blocked}
                    onValueChange={(on) =>
                      void run('forwarding', () => engine.setForwarding(id, on))
                    }
                    accessibilityLabel="Allow forwarding"
                  />
                )}
              </View>
            ) : null}
          </Glass>
        ) : null}

        {isGroup && member ? (
          <GroupSettingsCard
            settings={settings}
            canChange={iAmAdmin && !blocked}
            busy={busy === 'settings'}
            onChange={(s) =>
              void run('settings', () => engine.setGroupSettings(id, s).then(() => undefined))
            }
          />
        ) : null}
        {isGroup && member ? (
          <InviteLinkCard
            code={conv.group?.invite?.code ?? null}
            canShare={canAdd && !blocked}
            busy={busy === 'invite'}
            serverUrl={serverUrl}
            title={title}
            onCreate={(reset) =>
              void run('invite', () => engine.createGroupInvite(id, reset).then(() => undefined))
            }
            onRevoke={() =>
              void run('invite', () => engine.revokeGroupInvite(id).then(() => undefined))
            }
          />
        ) : null}

        <View style={{ gap: space.sm }}>
          <Text variant="overline" tone="subtle" style={{ marginLeft: space.xs }}>
            {members.length} member{members.length === 1 ? '' : 's'}
          </Text>
          <Glass>
            {canAdd ? (
              <Pressable
                onPress={() => router.push({ pathname: '/add-members/[id]', params: { id } })}
                disabled={!!blocked}
                accessibilityRole="button"
                accessibilityLabel="Add people"
                style={[styles.row, blocked ? { opacity: 0.5 } : null]}
              >
                <View style={[styles.addIcon, { backgroundColor: alpha(c.accent, 0.14) }]}>
                  <Ionicons name="person-add-outline" size={18} color={c.accent} />
                </View>
                <Text variant="bodyStrong" tone="accent" style={{ flex: 1 }}>
                  Add people
                </Text>
              </Pressable>
            ) : null}
            {members.map((userId, i) => (
              <View
                key={userId}
                style={[
                  styles.row,
                  (i > 0 || canAdd) && {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: c.border,
                  },
                ]}
              >
                <Pressable
                  onPress={() => router.push({ pathname: '/person/[id]', params: { id: userId } })}
                  accessibilityRole="button"
                  accessibilityLabel={`Profile of ${nameOf(userId, { asWritten: true })}`}
                  style={styles.person}
                >
                  <PersonAvatar
                    userId={userId}
                    name={nameOf(userId, { asWritten: true })}
                    size={36}
                  />
                  <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
                    {userId === selfId
                      ? `${nameOf(userId, { asWritten: true })} (you)`
                      : nameOf(userId)}
                  </Text>
                  <AvatarNameBadge userId={userId} />
                  {userId === ownerId ? (
                    <View style={[styles.badge, { backgroundColor: alpha(c.accent, 0.14) }]}>
                      <Text variant="meta" style={{ color: c.accent }}>
                        Owner
                      </Text>
                    </View>
                  ) : admins.has(userId) ? (
                    <View style={[styles.badge, { backgroundColor: alpha(c.accent, 0.14) }]}>
                      <Text variant="meta" style={{ color: c.accent }}>
                        Group admin
                      </Text>
                    </View>
                  ) : null}
                </Pressable>
                {!isDm && iAmAdmin && userId !== selfId && userId !== ownerId ? (
                  <Pressable
                    onPress={() =>
                      Alert.alert(nameOf(userId), undefined, [
                        {
                          text: admins.has(userId) ? 'Dismiss as admin' : 'Make group admin',
                          onPress: () =>
                            void run(`role:${userId}`, () =>
                              engine
                                .setGroupAdmin(id, userId, !admins.has(userId))
                                .then(() => undefined),
                            ),
                        },
                        {
                          text: 'Remove from group',
                          style: 'destructive',
                          onPress: () => remove(userId),
                        },
                        { text: 'Cancel', style: 'cancel' },
                      ])
                    }
                    disabled={!!blocked}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Manage ${nameOf(userId)}`}
                    testID={`manage-${userId}`}
                  >
                    <Ionicons
                      name="ellipsis-horizontal-circle-outline"
                      size={22}
                      color={c.textMuted}
                    />
                  </Pressable>
                ) : null}
                {canRemove && !isGroup && userId !== selfId ? (
                  <Pressable
                    onPress={() => remove(userId)}
                    disabled={!!blocked || busy === `rm:${userId}`}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${nameOf(userId)}`}
                    style={{ opacity: blocked ? 0.4 : 1 }}
                  >
                    <Ionicons name="remove-circle-outline" size={22} color={c.danger} />
                  </Pressable>
                ) : null}
              </View>
            ))}
          </Glass>
        </View>

        {conv.myRole !== null ? (
          <View style={{ gap: space.sm }}>
            <Button
              title={conv.myFavourite ? 'Remove from Favourites' : 'Add to Favourites'}
              kind="quiet"
              icon={conv.myFavourite ? 'star' : 'star-outline'}
              onPress={() => void engine.setMyFavourite([id], !conv.myFavourite)}
            />
            {conv.kind !== 'personal' ? (
              <Button
                title={conv.myArchived ? 'Unarchive chat' : 'Archive chat (only for you)'}
                kind="quiet"
                icon={conv.myArchived ? 'arrow-undo-outline' : 'archive-outline'}
                accessibilityLabel={conv.myArchived ? 'Unarchive chat' : 'Archive chat'}
                onPress={() => void engine.setMyArchived([id], !conv.myArchived)}
              />
            ) : null}
          </View>
        ) : null}

        {!isDm && (member || canArchive) ? (
          <View style={{ gap: space.sm }}>
            {canArchive ? (
              <Button
                title={conv.archivedAt ? 'Unarchive' : 'Archive for everyone'}
                kind="quiet"
                icon="archive-outline"
                onPress={() =>
                  conv.archivedAt
                    ? void run('archive', () => engine.setArchived(id, false))
                    : confirmThen(
                        `Archive ${title}?`,
                        'It becomes read-only for everyone. You can unarchive it later.',
                        'Archive',
                        () => void run('archive', () => engine.setArchived(id, true)),
                      )
                }
                busy={busy === 'archive'}
                disabled={!!blocked}
              />
            ) : null}
            {member ? (
              <Button
                title={conv.kind.startsWith('channel') ? 'Leave channel' : 'Exit group'}
                kind="danger"
                icon="exit-outline"
                onPress={leave}
                busy={busy === 'leave'}
                disabled={!!blocked}
              />
            ) : null}
          </View>
        ) : null}
        {canDeleteForEveryone ? (
          <Button
            title="Delete for everyone"
            kind="danger"
            icon="trash-outline"
            busy={busy === 'delete'}
            disabled={!!blocked}
            onPress={() =>
              void run('delete', async () => {
                setDeletePreview(await engine.previewDeleteForEveryone(id));
              })
            }
          />
        ) : null}
      </ScrollView>
      <DeleteConfirm
        visible={!!deletePreview}
        count={1}
        singular={conv.kind === 'group' ? 'group' : 'channel'}
        confirmLabel="Delete for everyone"
        title={`Delete “${title}” for everyone?`}
        busy={busy === 'delete'}
        details={
          deletePreview
            ? [
                `“${title}” disappears for all ${deletePreview.members} members, with its ${deletePreview.messages} messages and ${deletePreview.files} files.`,
                `The workspace owner, admins and you can restore it for ${deletePreview.restoreDays} days in Chat management, Deleted groups. Then it is erased for good.`,
                ...(deletePreview.held
                  ? ['A legal hold covers it: it is kept while the hold lasts.']
                  : []),
              ]
            : []
        }
        onCancel={() => setDeletePreview(null)}
        onConfirm={() =>
          void run(
            'delete',
            async () => {
              await engine.deleteForEveryone(id);
              setDeletePreview(null);
            },
            () => router.dismissTo('/messages'),
          )
        }
        testID="group-delete-confirm"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  person: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
  hero: { alignItems: 'center', gap: space.xs, paddingVertical: space.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: 12,
  },
  addIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  note: { padding: space.md, borderRadius: radius.md },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  iconEdit: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
});

const PERMISSION_ROWS: { key: keyof GroupSettings; title: string; hint: string }[] = [
  { key: 'editInfo', title: 'Edit group info', hint: 'Name, icon, description, picture' },
  { key: 'sendMessages', title: 'Send messages', hint: 'Only admins: an announcement group' },
  { key: 'addMembers', title: 'Add people', hint: 'And share the invite link' },
];

/** Group permissions (WhatsApp style): all members or only admins, for each. */
function GroupSettingsCard({
  settings,
  canChange,
  busy,
  onChange,
}: {
  settings: GroupSettings | undefined;
  canChange: boolean;
  busy: boolean;
  onChange: (s: Partial<GroupSettings>) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const s = settings ?? { editInfo: 'admins', addMembers: 'admins', sendMessages: 'everyone' };
  return (
    <View style={{ gap: space.sm }} testID="group-permissions">
      <Text variant="overline" tone="subtle" style={{ marginLeft: space.xs }}>
        Group permissions{canChange ? '' : ' · set by admins'}
      </Text>
      <Glass>
        {PERMISSION_ROWS.map((r, i) => (
          <View
            key={r.key}
            style={[
              styles.row,
              { flexWrap: 'wrap' },
              i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
            ]}
          >
            <View style={{ flex: 1, minWidth: 140 }}>
              <Text variant="bodyStrong">{r.title}</Text>
              <Text variant="meta" tone="muted">
                {r.hint}
              </Text>
            </View>
            <View
              style={{
                flexDirection: 'row',
                backgroundColor: c.surfaceSunken,
                borderRadius: 10,
                padding: 2,
              }}
            >
              {(['everyone', 'admins'] as const).map((v) => (
                <Pressable
                  key={v}
                  disabled={!canChange || busy}
                  onPress={() => s[r.key] !== v && onChange({ [r.key]: v })}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: s[r.key] === v, disabled: !canChange }}
                  accessibilityLabel={`${r.title}: ${v === 'everyone' ? 'All members' : 'Only admins'}`}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 8,
                    backgroundColor: s[r.key] === v ? c.surfaceRaised : 'transparent',
                  }}
                >
                  <Text variant="meta" style={{ color: s[r.key] === v ? c.text : c.textMuted }}>
                    {v === 'everyone' ? 'All' : 'Admins'}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        ))}
      </Glass>
    </View>
  );
}

/** The group's invite link: create, share, copy, reset or turn off. */
function InviteLinkCard({
  code,
  canShare,
  busy,
  serverUrl,
  title,
  onCreate,
  onRevoke,
}: {
  code: string | null;
  canShare: boolean;
  busy: boolean;
  serverUrl: string;
  title: string;
  onCreate: (reset: boolean) => void;
  onRevoke: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  // The web app lives on the same address as the API (one origin, docs/deploy.md).
  let origin = serverUrl;
  try {
    origin = new URL(serverUrl).origin;
  } catch {
    /* keep as typed */
  }
  const link = code ? `${origin}/app?join=${encodeURIComponent(code)}` : null;
  return (
    <View style={{ gap: space.sm }} testID="group-invite">
      <Text variant="overline" tone="subtle" style={{ marginLeft: space.xs }}>
        Invite link
      </Text>
      <Glass style={{ padding: space.md, gap: space.sm }}>
        {!canShare ? (
          <Text variant="meta" tone="muted">
            Only group admins can share the invite link.
          </Text>
        ) : link ? (
          <>
            <Text variant="meta" style={{ color: c.accent }} numberOfLines={2} selectable>
              {link}
            </Text>
            <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
              <Button
                title="Share"
                icon="share-outline"
                onPress={() =>
                  void Share.share({ message: `Join “${title}” on SampConnect: ${link}` })
                }
              />
              <Button
                title="Copy"
                icon="copy-outline"
                kind="quiet"
                onPress={() => void Clipboard.setStringAsync(link)}
              />
              <Button
                title="Reset"
                icon="refresh"
                kind="quiet"
                busy={busy}
                onPress={() => onCreate(true)}
              />
              <Button
                title="Turn off"
                icon="close-circle-outline"
                kind="quiet"
                onPress={onRevoke}
              />
            </View>
          </>
        ) : (
          <Button
            title="Create invite link"
            icon="link-outline"
            busy={busy}
            onPress={() => onCreate(false)}
          />
        )}
        <Text variant="meta" tone="muted">
          Anyone in your workspace with the link can see the group and join it.
        </Text>
      </Glass>
    </View>
  );
}
