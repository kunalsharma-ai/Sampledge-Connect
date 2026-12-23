import { Ionicons } from '@expo/vector-icons';
import { AvatarNameBadge } from '../components/AvatarStatus';
import {
  CONTACT_FILTER_LABELS,
  contactCounts,
  contactFiltersFor,
  contactMatches,
  contactPhoneText,
  contactSourceText,
  filterContacts,
  flagEmoji,
  groupContacts,
  normaliseAddressBook,
  splitPhone,
  telHref,
  toE164,
  type Contact,
  type ContactFilter,
  type ContactsSearchResult,
} from '@sampledge/contracts';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import { mix } from '@sampledge/design-tokens';
import { useSectionLook, withSection } from '../ui/section';
import { router, Stack } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { PersonAvatar } from '../components/Avatar';
import { DeleteConfirm, useSelection } from '../components/DeleteConfirm';
import { Screen } from '../components/Screen';
import { Text } from '../components/Text';
import { useApp, useWorkspace } from '../state/AppProvider';
import { useCalls, useConversations } from '../state/hooks';
import { useContacts, usePhonebookMatches } from '../state/useContacts';
import { alpha, fonts, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { EmptyState } from '../ui/EmptyState';
import { PressableScale } from '../ui/PressableScale';
import { useCallChoices } from '../lib/features';

/**
 * Contacts (docs/contacts.md): everyone you know on SampConnect with their number when they
 * share it, searchable by name, Connect ID or mobile number, with one-tap chat, voice and video,
 * the phone's own dialler for numbers you can see, and an opt-in address-book match.
 */
function ContactsScreen() {
  const { theme } = useTheme();
  const look = useSectionLook('contacts');
  const HERO: [string, string, string] = [
    look.stops[0],
    mix(look.stops[1], look.stops[0], 0.35),
    mix(look.stops[2], look.stops[0], 0.5),
  ];
  const c = theme.colors;
  const { engine } = useWorkspace();
  const { engineState } = useApp();
  const calls = useCalls();
  const { conversations } = useConversations();
  const offline = engineState?.connectivity === 'offline';
  const book = useContacts();
  const phonebook = usePhonebookMatches();
  const [filter, setFilter] = useState<ContactFilter>('all');
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<ContactsSearchResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // Remove people from your Contacts, one or many, with Restore (docs/delete-controls.md).
  const sel = useSelection();
  const [confirm, setConfirm] = useState<'selected' | 'imported' | null>(null);
  const q = query.trim();
  const network = !!book.network;
  const canCall = !offline && calls.config?.enabled !== false;
  const voiceOn = useCallChoices().voice;

  const all = book.contacts ?? [];
  const counts = useMemo(() => contactCounts(all), [all]);
  const shown = useMemo(
    () => filterContacts(all, filter).filter((x) => contactMatches(x, q)),
    [all, filter, q],
  );
  const sections = useMemo(
    () => groupContacts(shown).map((g) => ({ title: g.letter, data: g.contacts })),
    [shown],
  );
  const favourites = useMemo(() => all.filter((x) => x.favourite), [all]);

  // People outside your Contacts: by name or Connect ID, or an exact full number they let find them.
  useEffect(() => {
    if (!network || offline || q.replace(/^@/, '').length < 2) return setFound(null);
    let live = true;
    const t = setTimeout(() => {
      engine
        .searchContacts(q, book.me?.country)
        .then((r) => live && setFound(r))
        .catch(() => live && setFound(null));
    }, 350);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [engine, network, offline, q, book.me?.country]);

  const dm = async (x: Contact) => {
    const existing = conversations.find(
      (v) => v.kind === 'dm' && v.memberIds.includes(x.userId) && v.memberIds.length === 2,
    );
    return (
      existing?.conversationId ??
      (await engine.createConversation({ kind: 'dm', memberIds: [x.userId] }))
    );
  };
  const message = async (x: Contact) => {
    try {
      setBusy(x.userId);
      const id = await dm(x);
      router.push({ pathname: '/conversation/[id]', params: { id } });
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Starting a chat needs a connection');
    } finally {
      setBusy(null);
    }
  };
  const call = async (x: Contact, media: 'audio' | 'video') => {
    try {
      setBusy(x.userId);
      const id = await dm(x);
      const live = calls.live[id];
      const cur = live
        ? await engine.calls.join(live.callId, media)
        : await engine.calls.start(id, media);
      if (cur) router.push({ pathname: '/call/[id]', params: { id: cur.call.callId } });
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Calls need a connection');
    } finally {
      setBusy(null);
    }
  };
  const doRemove = async () => {
    const which = confirm;
    setConfirm(null);
    if (which === 'imported') {
      await phonebook.save(null, new Map());
      setNote('Matches from your phone contacts cleared from this phone.');
      return;
    }
    const people = all.filter((x) => sel.has(x.userId));
    sel.stop();
    await book.remove(people);
    setNote(
      people.length === 1
        ? `${people[0]!.displayName} removed. Restore from Removed contacts.`
        : `${people.length} people removed. Restore from Removed contacts.`,
    );
  };
  const open = (x: Contact) =>
    router.push(
      network
        ? { pathname: '/network/person/[id]', params: { id: x.userId } }
        : { pathname: '/person/[id]', params: { id: x.userId } },
    );

  const findFromPhone = async () => {
    if (Platform.OS === 'web')
      return setNote('Finding friends from your contacts works in the phone app.');
    try {
      setBusy('book');
      const Contacts = await import('expo-contacts/legacy');
      const perm = await Contacts.requestPermissionsAsync();
      if (perm.status !== 'granted') return setNote('Allow access to contacts to find friends.');
      const { data } = await Contacts.getContactsAsync({ fields: [Contacts.Fields.PhoneNumbers] });
      const names = new Map<string, string>();
      const raw: string[] = [];
      const country =
        book.me?.country ?? (book.me?.phone ? splitPhone(book.me.phone).country : null);
      for (const p of data)
        for (const n of p.phoneNumbers ?? []) {
          if (!n.number) continue;
          raw.push(n.number);
          const e = toE164(n.number, country);
          if (e && p.name) names.set(e, p.name);
        }
      const r = await engine.matchAddressBook(normaliseAddressBook(raw, country), country);
      await phonebook.save(r, names);
      setNote(
        r.matches.length
          ? `${r.matches.length} of your contacts ${r.matches.length === 1 ? 'is' : 'are'} on SampConnect.`
          : 'None of your contacts are on SampConnect yet. Invite them!',
      );
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Couldn’t read your contacts');
    } finally {
      setBusy(null);
    }
  };

  const discover = found?.discover ?? [];
  const typed =
    found?.phone ?? (q && /^[\d\s+().-]+$/.test(q) ? toE164(q, book.me?.country) : null);

  const header = (
    <View>
      <LinearGradient colors={HERO} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
        <View style={styles.blob} />
        <View style={styles.heroTop}>
          <View style={styles.heroIcon}>
            <Ionicons name="people" size={22} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroTitle}>Contacts</Text>
            <Text variant="meta" style={{ color: 'rgba(255,255,255,0.85)' }}>
              {book.contacts
                ? `${counts.all} people · ${counts.withPhone} with a number`
                : 'Everyone you know on SampConnect'}
            </Text>
          </View>
        </View>
        {network ? (
          <View style={styles.stats}>
            <Stat n={counts.friends} label="Friends" />
            <Stat n={counts.connections} label="Connections" />
            <Stat n={counts.followers} label="Followers" />
            <Stat n={counts.following} label="Following" />
          </View>
        ) : null}
        <View style={[styles.search, { backgroundColor: c.surface }]}>
          <Ionicons name="search" size={18} color={c.textSubtle} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={network ? 'Name, Connect ID or mobile number' : 'Name or mobile number'}
            placeholderTextColor={c.textSubtle}
            style={[styles.input, { color: c.text }]}
            autoCorrect={false}
            autoCapitalize="none"
            accessibilityLabel="Search contacts"
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={18} color={c.textSubtle} />
            </Pressable>
          ) : null}
        </View>
      </LinearGradient>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
      >
        {contactFiltersFor(network).map((f) => {
          const on = filter === f;
          return (
            <Pressable
              key={f}
              onPress={() => setFilter(f)}
              accessibilityRole="tab"
              aria-selected={on}
              style={[
                styles.chip,
                {
                  borderColor: on ? look.ink : c.border,
                  backgroundColor: on ? look.ink : 'transparent',
                },
              ]}
            >
              {f === 'favourites' ? (
                <Ionicons name="star" size={12} color={on ? look.inkFg : '#F59E0B'} />
              ) : null}
              <Text variant="label" style={{ color: on ? look.inkFg : c.textMuted }}>
                {CONTACT_FILTER_LABELS[f]} {counts[f]}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {offline ? (
        <View style={[styles.note, { backgroundColor: alpha(c.warning, 0.12) }]}>
          <Ionicons name="cloud-offline-outline" size={16} color={c.warning} />
          <Text variant="meta" style={{ flex: 1 }}>
            Offline. Showing contacts saved on this phone
            {book.queued
              ? `; ${book.queued} change${book.queued > 1 ? 's' : ''} will be sent later`
              : ''}
            .
          </Text>
        </View>
      ) : null}
      {note ? (
        <Pressable
          onPress={() => setNote(null)}
          style={[styles.note, { backgroundColor: alpha(c.accent, 0.12) }]}
        >
          <Ionicons name="information-circle-outline" size={16} color={c.accent} />
          <Text variant="meta" style={{ flex: 1 }}>
            {note}
          </Text>
        </Pressable>
      ) : null}

      {!q && filter === 'all' && book.me ? (
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <LinearGradient colors={look.stops} style={styles.round40}>
              <Ionicons name="call" size={18} color="#fff" />
            </LinearGradient>
            <View style={{ flex: 1 }}>
              <Text variant="meta" tone="subtle" style={{ letterSpacing: 0.8 }}>
                YOUR NUMBER
              </Text>
              <Text variant="bodyStrong">
                {book.me.phone
                  ? `${flagEmoji(splitPhone(book.me.phone).country ?? '')} ${contactPhoneText(book.me.phone)}`
                  : 'Add your mobile number'}
              </Text>
              <Text variant="meta" tone="muted">
                Seen by{' '}
                {book.me.phoneAudience === 'everyone'
                  ? 'everyone'
                  : book.me.phoneAudience === 'nobody'
                    ? 'nobody'
                    : network
                      ? 'your connections'
                      : 'your colleagues'}
                {book.me.findableByPhone ? ' · people with your number can find you' : ''}
              </Text>
            </View>
            <Pressable
              onPress={() => router.push('/profile/edit')}
              style={[styles.smallBtn, { borderColor: c.border }]}
              accessibilityRole="button"
            >
              <Text variant="label">{book.me.phone ? 'Edit' : 'Add'}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {!q && filter === 'all' && network ? (
        <PressableScale onPress={() => void findFromPhone()} disabled={busy === 'book' || offline}>
          <LinearGradient
            colors={['#F59E0B', '#F97316']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.bookCta}
          >
            {busy === 'book' ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Ionicons name="people-circle" size={30} color="#fff" />
            )}
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong" style={{ color: '#fff' }}>
                Find friends from my phone contacts
              </Text>
              <Text variant="meta" style={{ color: 'rgba(255,255,255,0.9)' }}>
                {phonebook.matches
                  ? `${phonebook.matches.length} found · tap to check again`
                  : 'Only when you tap. Your contacts are checked, never stored.'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#fff" />
          </LinearGradient>
        </PressableScale>
      ) : null}

      {!q && filter === 'all' && phonebook.matches?.length ? (
        <View style={{ paddingHorizontal: space.lg, gap: space.xs, marginBottom: space.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text variant="meta" tone="subtle" style={[styles.overline, { flex: 1 }]}>
              FROM YOUR PHONE CONTACTS
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear matches from your phone contacts"
              hitSlop={8}
              onPress={() => setConfirm('imported')}
            >
              <Text variant="meta" tone="accent">
                Clear
              </Text>
            </Pressable>
          </View>
          {phonebook.matches.map((m) => (
            <Row
              key={m.contact.userId}
              x={m.contact}
              subtitle={m.localName ? `Saved as ${m.localName}` : undefined}
              canCall={canCall}
              busy={busy === m.contact.userId}
              onOpen={() => open(m.contact)}
              onMessage={() => void message(m.contact)}
              onCall={(media) => void call(m.contact, media)}
            />
          ))}
        </View>
      ) : null}

      {!q && filter === 'all' && favourites.length ? (
        <View style={{ paddingHorizontal: space.lg, marginBottom: space.sm }}>
          <Text variant="meta" tone="subtle" style={styles.overline}>
            ★ FAVOURITES
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={{ flexDirection: 'row', gap: space.lg }}>
              {favourites.map((x) => (
                <Pressable
                  key={x.userId}
                  onPress={() =>
                    x.canMessage && canCall && voiceOn ? void call(x, 'audio') : open(x)
                  }
                  onLongPress={() => open(x)}
                  accessibilityLabel={x.canMessage ? `Voice call ${x.displayName}` : x.displayName}
                  style={{ alignItems: 'center', width: 64, gap: 4 }}
                >
                  <View style={[styles.favRing]}>
                    <PersonAvatar
                      userId={x.userId}
                      uri={x.avatarUrl}
                      name={x.displayName}
                      size={54}
                    />
                  </View>
                  <Text variant="meta" numberOfLines={1}>
                    {x.displayName.split(' ')[0]}
                  </Text>
                </Pressable>
              ))}
            </View>
          </ScrollView>
        </View>
      ) : null}
    </View>
  );

  const footer = (
    <View style={{ paddingHorizontal: space.lg, gap: space.xs }}>
      {q && discover.length ? (
        <>
          <Text variant="meta" tone="subtle" style={styles.overline}>
            MORE PEOPLE ON SAMPCONNECT
          </Text>
          {discover.map((x) => (
            <Row
              key={x.userId}
              x={x}
              canCall={canCall}
              busy={busy === x.userId}
              onOpen={() => open(x)}
              onMessage={() => void message(x)}
              onCall={(m) => void call(x, m)}
            />
          ))}
        </>
      ) : null}
      {q && typed && !shown.length && !discover.length ? (
        <View style={[styles.invite, { borderColor: look.ink }]}>
          <Ionicons name="paper-plane" size={20} color={look.ink} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">Invite {contactPhoneText(typed)}</Text>
            <Text variant="meta" tone="muted">
              Nobody you know has this number. Send them a link to join you.
            </Text>
          </View>
          <Pressable
            onPress={() =>
              network
                ? router.push({ pathname: '/network/invite', params: { phone: typed } })
                : void Linking.openURL(`sms:${typed}`)
            }
            style={[styles.smallBtn, { backgroundColor: look.ink, borderColor: look.ink }]}
          >
            <Text variant="label" style={{ color: look.inkFg }}>
              Invite
            </Text>
          </Pressable>
        </View>
      ) : null}
      <View style={{ height: 110 }} />
    </View>
  );

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen
        options={{
          title: 'Contacts',
          headerRight: () => (
            <View style={{ flexDirection: 'row', gap: 4 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={sel.on ? 'Done selecting' : 'Select contacts'}
                hitSlop={8}
                disabled={!all.length}
                onPress={() => (sel.on ? sel.stop() : sel.start())}
                style={{ padding: 6, opacity: all.length ? 1 : 0.4 }}
                testID="contacts-select"
              >
                <Ionicons
                  name={sel.on ? 'close-circle-outline' : 'checkbox-outline'}
                  size={21}
                  color={sel.on ? c.accent : c.textMuted}
                />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Removed contacts"
                hitSlop={8}
                onPress={() => router.push('/removed-contacts')}
                style={{ padding: 6 }}
                testID="contacts-removed"
              >
                <Ionicons name="person-remove-outline" size={20} color={c.textMuted} />
              </Pressable>
            </View>
          ),
        }}
      />
      {book.contacts === null ? (
        <View style={{ flex: 1 }}>
          {header}
          {book.loading ? (
            <ActivityIndicator style={{ marginTop: space.xl }} color={c.accent} />
          ) : null}
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(x) => x.userId}
          ListHeaderComponent={header}
          ListFooterComponent={footer}
          stickySectionHeadersEnabled={false}
          refreshControl={
            <RefreshControl refreshing={false} onRefresh={() => void book.reload()} />
          }
          ListEmptyComponent={
            q && (discover.length || typed) ? undefined : (
              <EmptyState
                icon="book-outline"
                title={q ? 'No one matches' : 'Your contacts will show here'}
                body={
                  q
                    ? 'Try a name, a Connect ID or a mobile number.'
                    : network
                      ? 'Connect with friends or follow people, and they appear here with their numbers.'
                      : 'Your colleagues appear here once they join your organization.'
                }
              />
            )
          }
          renderSectionHeader={({ section }) => (
            <View style={styles.letter}>
              <Text variant="label" style={{ color: look.ink, fontFamily: fonts.bold }}>
                {section.title}
              </Text>
            </View>
          )}
          renderItem={({ item: x }) => (
            <View style={{ paddingHorizontal: space.lg }}>
              <Row
                x={x}
                canCall={canCall}
                busy={busy === x.userId}
                selected={sel.on ? sel.has(x.userId) : undefined}
                onOpen={() => (sel.on ? sel.toggle(x.userId) : open(x))}
                onMessage={() => void message(x)}
                onCall={(m) => void call(x, m)}
                onStar={() => void book.setFavourite(x, !x.favourite)}
              />
            </View>
          )}
        />
      )}
      {sel.on ? (
        <View
          testID="contacts-bulk-bar"
          style={[styles.bulkBar, { backgroundColor: c.surface, borderColor: c.border }]}
        >
          <Pressable
            accessibilityRole="button"
            onPress={() => sel.setAll(shown.map((x) => x.userId))}
            style={{ padding: 6 }}
          >
            <Text variant="label" tone="accent">
              Select all
            </Text>
          </Pressable>
          <Text variant="meta" tone="muted" style={{ flex: 1 }}>
            {sel.count} selected
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Remove ${sel.count} contacts`}
            disabled={!sel.count}
            onPress={() => setConfirm('selected')}
            style={[styles.bulkDelete, { backgroundColor: c.danger, opacity: sel.count ? 1 : 0.4 }]}
            testID="contacts-remove-selected"
          >
            <Ionicons name="person-remove-outline" size={16} color="#fff" />
            <Text variant="label" style={{ color: '#fff' }}>
              Remove {sel.count || ''}
            </Text>
          </Pressable>
        </View>
      ) : null}
      <DeleteConfirm
        visible={!!confirm}
        action="remove"
        count={confirm === 'imported' ? (phonebook.matches?.length ?? 0) : sel.count}
        singular={confirm === 'imported' ? 'phone contact match' : 'contact'}
        title={confirm === 'imported' ? 'Clear matches from your phone contacts?' : undefined}
        confirmLabel={confirm === 'imported' ? 'Clear' : undefined}
        details={
          confirm === 'imported'
            ? [
                'Only the list saved on this phone is cleared. Nobody is removed or told.',
                'Tap “Find friends from my phone contacts” to check again.',
              ]
            : [
                'Only your Contacts list changes. They aren’t told, and chats, calls and connections stay.',
                'Put them back from Removed contacts.',
              ]
        }
        onCancel={() => setConfirm(null)}
        onConfirm={() => void doRemove()}
        testID="contacts-remove-confirm"
      />
    </Screen>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={{ color: '#fff', fontFamily: fonts.bold, fontSize: 17 }}>{n}</Text>
      <Text variant="meta" style={{ color: 'rgba(255,255,255,0.85)', fontSize: 11 }}>
        {label}
      </Text>
    </View>
  );
}

function Row({
  x,
  subtitle,
  canCall,
  busy,
  onOpen,
  onMessage,
  onCall,
  onStar,
  selected,
}: {
  x: Contact;
  subtitle?: string;
  /** Select mode: ticked or not (undefined = not selecting). */
  selected?: boolean;
  canCall: boolean;
  busy: boolean;
  onOpen: () => void;
  onMessage: () => void;
  onCall: (media: 'audio' | 'video') => void;
  onStar?: () => void;
}) {
  const choices = useCallChoices();
  const { theme } = useTheme();
  const c = theme.colors;
  const sub =
    subtitle ??
    (x.sources.includes('colleague')
      ? [x.headline, x.department].filter(Boolean).join(' · ') || 'Colleague'
      : contactSourceText(x) || x.headline || '');
  const country = x.phone ? splitPhone(x.phone).country : null;
  return (
    <Pressable
      onPress={onOpen}
      onLongPress={selected === undefined ? onStar : undefined}
      accessibilityRole="button"
      accessibilityState={selected !== undefined ? { selected } : undefined}
      accessibilityLabel={`${x.displayName}${x.phone ? `, ${contactPhoneText(x.phone)}` : ''}`}
      style={[
        styles.row,
        selected && { backgroundColor: alpha(c.accent, 0.1), borderRadius: radius.lg },
      ]}
    >
      {selected !== undefined ? (
        <Ionicons
          name={selected ? 'checkbox' : 'square-outline'}
          size={22}
          color={selected ? c.accent : c.textMuted}
        />
      ) : null}
      <PersonAvatar userId={x.userId} uri={x.avatarUrl} name={x.displayName} size={46} />
      <View style={{ flex: 1, gap: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
            {x.displayName}
          </Text>
          <AvatarNameBadge userId={x.userId} />
          {x.mood ? <Text variant="meta">{x.mood.emoji}</Text> : null}
          {x.favourite ? <Ionicons name="star" size={12} color="#F59E0B" /> : null}
        </View>
        {x.phone ? (
          <Pressable
            onPress={() => void Linking.openURL(telHref(x.phone!))}
            onLongPress={() => void Clipboard.setStringAsync(x.phone!)}
            hitSlop={4}
            accessibilityLabel={`Dial ${contactPhoneText(x.phone)}`}
          >
            <Text variant="label" style={{ color: c.text }}>
              {country ? `${flagEmoji(country)} ` : ''}
              {contactPhoneText(x.phone)}
            </Text>
          </Pressable>
        ) : (
          <Text variant="meta" tone="subtle">
            {x.phoneHidden ? '🔒 Number private' : 'No number'}
          </Text>
        )}
        {sub ? (
          <Text variant="meta" tone="muted" numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
      {selected !== undefined ? null : busy ? (
        <ActivityIndicator color={c.accent} />
      ) : x.canMessage ? (
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Action
            icon="chatbubble"
            colors={['#38BDF8', '#2563EB']}
            label={`Chat with ${x.displayName}`}
            onPress={onMessage}
          />
          {choices.voice ? (
            <Action
              icon="call"
              colors={['#34D399', '#16A34A']}
              label={`Voice call ${x.displayName}`}
              onPress={() => onCall('audio')}
              disabled={!canCall}
            />
          ) : null}
          {choices.video ? (
            <Action
              icon="videocam"
              colors={['#D946EF', '#7C3AED']}
              label={`Video call ${x.displayName}`}
              onPress={() => onCall('video')}
              disabled={!canCall}
            />
          ) : null}
        </View>
      ) : x.pending ? (
        <Text variant="meta" tone="muted">
          {x.pending === 'outgoing' ? 'Requested' : 'Wants to connect'}
        </Text>
      ) : x.canConnect ? (
        <Pressable onPress={onOpen} style={[styles.smallBtn, { borderColor: c.border }]}>
          <Text variant="label">Connect</Text>
        </Pressable>
      ) : null}
    </Pressable>
  );
}

function Action({
  icon,
  colors,
  label,
  onPress,
  disabled,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  colors: [string, string];
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <LinearGradient colors={colors} style={[styles.action, disabled && { opacity: 0.4 }]}>
        <Ionicons name={icon} size={16} color="#fff" />
      </LinearGradient>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  hero: {
    margin: space.lg,
    marginBottom: space.sm,
    borderRadius: radius.xl,
    padding: space.lg,
    gap: space.md,
    overflow: 'hidden',
  },
  blob: {
    position: 'absolute',
    right: -50,
    top: -60,
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  heroIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  heroTitle: { color: '#fff', fontFamily: fonts.bold, fontSize: 26, lineHeight: 32 },
  stats: { flexDirection: 'row', gap: space.sm },
  stat: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 6,
    borderRadius: radius.md,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderRadius: radius.lg,
    paddingHorizontal: space.md,
    height: 46,
  },
  input: { flex: 1, fontFamily: fonts.regular, fontSize: 15, height: 46 },
  chips: { paddingHorizontal: space.lg, gap: space.sm, paddingBottom: space.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginHorizontal: space.lg,
    marginBottom: space.sm,
    padding: space.sm,
    borderRadius: radius.md,
  },
  card: {
    marginHorizontal: space.lg,
    marginBottom: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  round40: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallBtn: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  bookCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginHorizontal: space.lg,
    marginBottom: space.md,
    padding: space.md,
    borderRadius: radius.lg,
  },
  overline: { letterSpacing: 0.8, marginBottom: space.xs },
  bulkBar: {
    position: 'absolute',
    left: space.md,
    right: space.md,
    bottom: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.sm,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  bulkDelete: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.md,
    paddingVertical: 8,
    borderRadius: radius.md,
  },
  favRing: { borderRadius: 31, borderWidth: 2.5, borderColor: '#FBBF24', padding: 2 },
  letter: { paddingHorizontal: space.lg + 4, paddingVertical: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 9 },
  action: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  invite: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: radius.lg,
  },
});

export default withSection('contacts', ContactsScreen);
