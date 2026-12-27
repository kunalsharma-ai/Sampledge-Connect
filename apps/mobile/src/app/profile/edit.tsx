import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import {
  MOOD_SUGGESTIONS,
  PROFILE_FIELDS,
  PROFILE_FIELD_LABELS,
  PROFILE_MODES,
  PROFILE_MODE_INFO,
  profileMediaKind,
  type DefaultModeChoice,
  type MyRichProfile,
  type ProfileAudience,
  type UpdateRichProfile,
} from '@sampledge/contracts';
import { Avatar } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { PeoplePicker } from '../../components/PeoplePicker';
import {
  CareerSections,
  EducationSections,
  MoreSections,
  WorkSections,
  type ProfileFile,
} from '../../components/ProfileSectionsEditor';
import * as DocumentPicker from 'expo-document-picker';
import { MODE_LOOK } from '../../components/profile/IdentityToggle';
import { SideLookEditor } from '../../components/profile/SideLookEditor';
import { SocialLinksEditor } from '../../components/profile/SocialLinksEditor';
import { Screen } from '../../components/Screen';
import { NetworkListingRow } from '../../components/InviteBits';
import { Text } from '../../components/Text';
import { prepareAvatar, prepareAvatarFile } from '../../lib/avatarImage';
import { prepareCoverFile } from '../../lib/bannerImage';
import { ProfileCover } from '../../components/profile/ProfileCover';
import { draftOf, richChanges, type Draft } from '../../lib/richProfile';
import { confirmThen } from '../../lib/confirm';
import { useApp, useWorkspace } from '../../state/AppProvider';
import { useDirectory, useRichProfile } from '../../state/hooks';
import { alpha, radius, space, type as typeScale } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

type Tab =
  | 'basics'
  | 'work'
  | 'career'
  | 'education'
  | 'more'
  | 'photos'
  | 'modes'
  | 'contact'
  | 'social'
  | 'privacy';
const TABS: { id: Tab; label: string }[] = [
  { id: 'basics', label: 'Basics' },
  { id: 'work', label: 'Work' },
  { id: 'career', label: 'Portfolio & skills' },
  { id: 'education', label: 'Education' },
  { id: 'more', label: 'More about you' },
  { id: 'photos', label: 'Photos' },
  { id: 'modes', label: 'CareerSpace & SocialSphere' },
  { id: 'contact', label: 'Contact' },
  { id: 'social', label: 'External accounts' },
  { id: 'privacy', label: 'Privacy' },
];

const AUDIENCES: { id: ProfileAudience; label: string }[] = [
  { id: 'everyone', label: 'Everyone' },
  { id: 'connections', label: 'Connections' },
  { id: 'nobody', label: 'Only me' },
];

/**
 * Edit your rich profile: cover photo, photo, name, headline, bio, mood, pronouns, contact,
 * birthday, location, social accounts, work, education, certifications, featured links, websites,
 * skills, languages, interests, personal details and privacy. Works offline (sent when you reconnect),
 * except changing your sign-in email.
 */
export default function EditProfile() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine, selfId } = useWorkspace();
  const { engineState } = useApp();
  const offline = engineState?.connectivity === 'offline';
  const p = useRichProfile(selfId) as MyRichProfile | null;
  const people = useDirectory().filter((u) => u.userId !== selfId);
  const params = useLocalSearchParams<{ tab?: Tab }>();
  const [tab, setTab] = useState<Tab>(params.tab ?? 'basics');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [email, setEmail] = useState<{ email: string; password: string } | null>(null);
  const [canPolish, setCanPolish] = useState(false);
  useEffect(() => {
    if (p && !draft) setDraft(draftOf(p));
  }, [p, draft]);
  useEffect(() => {
    if (tab === 'career' && !offline) void engine.canPolishProfile().then(setCanPolish);
  }, [tab, offline, engine]);

  if (!p || !draft || !p.privacy)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: 'Edit profile' }} />
        <ActivityIndicator color={c.accent} style={{ marginTop: space.xl }} />
      </Screen>
    );

  const input = [
    typeScale.body,
    styles.input,
    { color: c.text, backgroundColor: c.surfaceSunken, borderColor: c.border },
  ];
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    setNote(null);
    setDraft((d) => (d ? { ...d, [k]: v } : d));
  };
  const done = (text: string) =>
    setNote({
      ok: true,
      text: offline
        ? `${text} on this phone. Everyone sees it when you’re back online.`
        : `${text}.`,
    });
  const fail = (e: unknown) =>
    setNote({ ok: false, text: e instanceof Error ? e.message : String(e) });

  const setSections = (patch: Partial<Draft['sections']>) => {
    setNote(null);
    setDraft((d) => (d ? { ...d, sections: { ...d.sections, ...patch } } : d));
  };
  const changes = richChanges(p, draft);
  const dirty = typeof changes === 'string' || Object.keys(changes).length > 0;
  const save = async () => {
    if (typeof changes === 'string') return setNote({ ok: false, text: changes });
    setBusy('save');
    try {
      await engine.updateRichProfile(changes);
      // Start again from what was saved (links come back tidied, empty rows dropped).
      setDraft(null);
      done('Profile saved');
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };
  const setPrivacy = (body: UpdateRichProfile) =>
    void engine
      .updateRichProfile(body)
      .then(() => done('Privacy updated'))
      .catch(fail);

  const pick = async (kind: 'photo' | 'banner') => {
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      // Covers keep the whole picture: framing happens on the next screen, not by cropping.
      allowsEditing: kind === 'photo',
      aspect: [1, 1],
      quality: 1,
    });
    const a = r.canceled ? null : r.assets[0];
    if (!a) return;
    setBusy(kind);
    try {
      if (kind === 'banner') {
        const f = await prepareCoverFile(a.uri, a.width, a.height);
        router.push({
          pathname: '/profile/cover',
          params: { uri: f.uri, width: String(f.width), height: String(f.height) },
        });
        return;
      } else await engine.setAvatar(await prepareAvatar(a.uri, a.width, a.height));
      done('Photo saved');
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  /** Picks a photo, video or document and uploads it for a portfolio project. */
  const pickFile = async (kind: 'image' | 'any'): Promise<ProfileFile | null> => {
    let f: { uri: string; name: string; mimeType: string; size?: number } | null = null;
    if (kind === 'image') {
      const r = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.85,
      });
      const a = r.canceled ? null : r.assets[0];
      if (a)
        f = {
          uri: a.uri,
          name: a.fileName ?? 'photo.jpg',
          mimeType: a.mimeType ?? 'image/jpeg',
          size: a.fileSize,
        };
    } else {
      const r = await DocumentPicker.getDocumentAsync({
        type: ['video/*', 'application/pdf', 'application/*', 'image/*'],
        copyToCacheDirectory: true,
      });
      const a = r.canceled ? null : r.assets[0];
      if (a)
        f = {
          uri: a.uri,
          name: a.name,
          mimeType: a.mimeType ?? 'application/octet-stream',
          size: a.size,
        };
    }
    if (!f) return null;
    const size = f.size ?? (await (await fetch(f.uri)).blob()).size;
    const attachmentId = await engine.uploadProfileFile({ ...f, size });
    return { attachmentId, kind: profileMediaKind(f.mimeType), name: f.name.slice(0, 120) };
  };
  const pickModePhoto = async (mode: (typeof PROFILE_MODES)[number]) => {
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 1,
    });
    const a = r.canceled ? null : r.assets[0];
    if (!a) return;
    setBusy(`mode:${mode}`);
    try {
      await engine.setModePhoto(mode, await prepareAvatarFile(a.uri, a.width, a.height));
      done(`${PROFILE_MODE_INFO[mode].name} photo saved`);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };
  const mainPhoto = async (mode: (typeof PROFILE_MODES)[number]) => {
    setBusy(`mode:${mode}`);
    try {
      await engine.setModePhoto(mode, null);
      done(`${PROFILE_MODE_INFO[mode].name} uses your main photo`);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const field = (
    label: string,
    k: 'displayName' | 'headline' | 'pronouns' | 'bio' | 'phone' | 'location',
    opts: { max: number; placeholder?: string; multiline?: boolean; phone?: boolean } = {
      max: 80,
    },
  ) => (
    <View style={{ gap: 6 }}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <TextInput
        value={draft[k]}
        onChangeText={(t) => set(k, t)}
        maxLength={opts.max}
        placeholder={opts.placeholder}
        placeholderTextColor={c.textSubtle}
        multiline={opts.multiline}
        keyboardType={opts.phone ? 'phone-pad' : 'default'}
        accessibilityLabel={label}
        style={[input, opts.multiline && { minHeight: 96, textAlignVertical: 'top' }]}
      />
    </View>
  );

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Edit profile' }} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.tabs} accessibilityRole="tablist">
          {TABS.map((t) => (
            <Pressable
              key={t.id}
              onPress={() => setTab(t.id)}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === t.id }}
              aria-selected={tab === t.id}
              style={[
                styles.tab,
                {
                  backgroundColor: tab === t.id ? c.accent : c.surfaceSunken,
                },
              ]}
            >
              <Text variant="label" style={{ color: tab === t.id ? c.onAccent : c.textMuted }}>
                {t.label}
              </Text>
            </Pressable>
          ))}
        </View>
        <ScrollView
          contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 140 }}
          keyboardShouldPersistTaps="handled"
        >
          {offline ? (
            <View style={[styles.note, { backgroundColor: alpha(c.accent, 0.12) }]}>
              <Text variant="meta" style={{ color: c.accent }}>
                You are offline. Changes are kept on this phone and sent when you reconnect.
              </Text>
            </View>
          ) : null}

          {tab === 'basics' ? (
            <>
              <Section title="About you">
                {field('Name', 'displayName', { max: 80 })}
                {field('Headline', 'headline', {
                  max: 160,
                  placeholder: 'Insights Director · Qual and quant in 12 markets',
                })}
                {field('Pronouns', 'pronouns', {
                  max: 30,
                  placeholder: 'she/her, he/him, they/them',
                })}
                {field('Bio', 'bio', {
                  max: 1000,
                  multiline: true,
                  placeholder: 'What you do, what you love, what people can talk to you about…',
                })}
              </Section>
              <Section title="Mood">
                <Text variant="meta" tone="muted">
                  Shows beside your name everywhere in SampConnect.
                </Text>
                <View
                  style={styles.moodGrid}
                  accessibilityRole="radiogroup"
                  accessibilityLabel="Mood"
                >
                  {MOOD_SUGGESTIONS.map((m) => {
                    const on = draft.moodEmoji === m.emoji;
                    return (
                      <Pressable
                        key={m.emoji}
                        accessibilityRole="radio"
                        accessibilityLabel={m.text}
                        aria-checked={on}
                        accessibilityState={{ checked: on }}
                        onPress={() =>
                          setDraft((d) =>
                            d
                              ? { ...d, moodEmoji: on ? '' : m.emoji, moodText: on ? '' : m.text }
                              : d,
                          )
                        }
                        style={[
                          styles.moodCell,
                          {
                            backgroundColor: on ? alpha(c.accent, 0.18) : c.surfaceSunken,
                            borderColor: on ? c.accent : 'transparent',
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 24, lineHeight: 30 }}>{m.emoji}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <View style={{ flexDirection: 'row', gap: space.sm }}>
                  <TextInput
                    value={draft.moodEmoji}
                    onChangeText={(t) => set('moodEmoji', t.trim())}
                    placeholder="Any emoji"
                    placeholderTextColor={c.textSubtle}
                    maxLength={16}
                    accessibilityLabel="Mood emoji"
                    style={[input, { width: 110 }]}
                  />
                  <TextInput
                    value={draft.moodText}
                    onChangeText={(t) => set('moodText', t)}
                    placeholder="How you feel"
                    placeholderTextColor={c.textSubtle}
                    maxLength={40}
                    accessibilityLabel="Mood text"
                    style={[input, { flex: 1, minWidth: 0 }]}
                  />
                </View>
              </Section>
            </>
          ) : null}

          {tab === 'work' ? <WorkSections value={draft.sections} onChange={setSections} /> : null}
          {tab === 'career' ? (
            <CareerSections
              value={draft.sections}
              onChange={setSections}
              facts={{ title: p.title, company: p.organizationName }}
              media={p.media ?? {}}
              pickFile={pickFile}
              polish={canPolish ? (t) => engine.polishProfileText(t) : undefined}
            />
          ) : null}
          {tab === 'education' ? (
            <EducationSections value={draft.sections} onChange={setSections} />
          ) : null}
          {tab === 'more' ? <MoreSections value={draft.sections} onChange={setSections} /> : null}

          {tab === 'photos' ? (
            <Section title="Photos">
              <ProfileCover
                uri={p.bannerUrl}
                framing={p.bannerFraming}
                seed={p.displayName + p.userId}
                style={{ borderRadius: 16 }}
                testID="editor-cover"
              >
                {busy === 'banner' ? (
                  <ActivityIndicator color="#fff" style={StyleSheet.absoluteFill} />
                ) : null}
              </ProfileCover>
              <View style={styles.rowWrap}>
                <Button
                  title={p.bannerUrl ? 'Change cover photo' : 'Add cover photo'}
                  icon="image-outline"
                  kind="quiet"
                  onPress={() => void pick('banner')}
                />
                {p.bannerUrl ? (
                  <Button
                    title="Reposition"
                    icon="move-outline"
                    kind="quiet"
                    onPress={() => router.push('/profile/cover')}
                  />
                ) : null}
                {p.bannerUrl ? (
                  <Button
                    title="Remove"
                    icon="trash-outline"
                    kind="danger"
                    onPress={() =>
                      confirmThen(
                        'Remove your cover photo?',
                        'A colour gradient shows instead.',
                        'Remove',
                        () =>
                          void engine
                            .removeBanner()
                            .then(() => done('Cover photo removed'))
                            .catch(fail),
                      )
                    }
                  />
                ) : null}
              </View>
              <View style={[styles.rowWrap, { alignItems: 'center' }]}>
                <Avatar name={p.displayName} uri={p.avatarUrl} size={72} />
                <Button
                  title={p.avatarUrl ? 'Change photo' : 'Add photo'}
                  icon="camera-outline"
                  kind="quiet"
                  busy={busy === 'photo'}
                  onPress={() => void pick('photo')}
                />
                {p.avatarUrl ? (
                  <Button
                    title="Remove"
                    icon="trash-outline"
                    kind="danger"
                    onPress={() =>
                      confirmThen(
                        'Remove your photo?',
                        'Your initials show instead.',
                        'Remove',
                        () =>
                          void engine
                            .removeAvatar()
                            .then(() => done('Photo removed'))
                            .catch(fail),
                      )
                    }
                  />
                ) : null}
              </View>
            </Section>
          ) : null}

          {tab === 'contact' ? (
            <>
              <Section title="Email">
                {email ? (
                  <>
                    <TextInput
                      value={email.email}
                      onChangeText={(t) => setEmail({ ...email, email: t })}
                      autoCapitalize="none"
                      keyboardType="email-address"
                      accessibilityLabel="New email"
                      style={input}
                    />
                    <TextInput
                      value={email.password}
                      onChangeText={(t) => setEmail({ ...email, password: t })}
                      secureTextEntry
                      placeholder="Your password (to confirm it’s you)"
                      placeholderTextColor={c.textSubtle}
                      accessibilityLabel="Your password"
                      style={input}
                    />
                    <View style={styles.rowWrap}>
                      <Button title="Cancel" kind="quiet" onPress={() => setEmail(null)} />
                      <Button
                        title="Change email"
                        busy={busy === 'email'}
                        disabled={offline || !email.email.includes('@') || !email.password}
                        onPress={() => {
                          setBusy('email');
                          void engine
                            .changeEmail(email.email.trim(), email.password)
                            .then(() => {
                              setEmail(null);
                              setNote({
                                ok: true,
                                text: 'Email changed. Use it to sign in from now on.',
                              });
                            })
                            .catch(fail)
                            .finally(() => setBusy(null));
                        }}
                      />
                    </View>
                  </>
                ) : (
                  <View style={[styles.rowWrap, { alignItems: 'center' }]}>
                    <Text style={{ flex: 1 }}>{p.email}</Text>
                    <Button
                      title="Change"
                      kind="quiet"
                      disabled={offline}
                      onPress={() => setEmail({ email: p.email ?? '', password: '' })}
                    />
                  </View>
                )}
              </Section>
              <Section title="Details">
                {field('Phone', 'phone', { max: 32, placeholder: '+91 98765 43210', phone: true })}
                {field('Location', 'location', { max: 100, placeholder: 'Mumbai, India' })}
                <Text variant="label" tone="muted">
                  Birthday
                </Text>
                <View style={{ flexDirection: 'row', gap: space.sm }}>
                  <TextInput
                    value={draft.bDay}
                    onChangeText={(t) => set('bDay', t.replace(/\D/g, ''))}
                    placeholder="Day"
                    placeholderTextColor={c.textSubtle}
                    keyboardType="number-pad"
                    maxLength={2}
                    accessibilityLabel="Birthday day"
                    style={[input, { flex: 1 }]}
                  />
                  <TextInput
                    value={draft.bMonth}
                    onChangeText={(t) => set('bMonth', t.replace(/\D/g, ''))}
                    placeholder="Month (1–12)"
                    placeholderTextColor={c.textSubtle}
                    keyboardType="number-pad"
                    maxLength={2}
                    accessibilityLabel="Birthday month"
                    style={[input, { flex: 1.4 }]}
                  />
                  <TextInput
                    value={draft.bYear}
                    onChangeText={(t) => set('bYear', t.replace(/\D/g, ''))}
                    placeholder="Year"
                    placeholderTextColor={c.textSubtle}
                    keyboardType="number-pad"
                    maxLength={4}
                    accessibilityLabel="Birth year (optional)"
                    style={[input, { flex: 1.2 }]}
                  />
                </View>
                <Pressable
                  onPress={() => set('showYear', !draft.showYear)}
                  accessibilityRole="checkbox"
                  aria-checked={draft.showYear}
                  accessibilityState={{ checked: draft.showYear }}
                  style={styles.check}
                >
                  <Ionicons
                    name={draft.showYear ? 'checkbox' : 'square-outline'}
                    size={20}
                    color={c.accent}
                  />
                  <Text>Show the year on my profile</Text>
                </Pressable>
              </Section>
            </>
          ) : null}

          {tab === 'social' ? (
            <>
              <Section title="Professional Networks & External Profiles">
                <SocialLinksEditor
                  side="career"
                  value={draft.socials}
                  onChange={(socials) => setDraft((d) => (d ? { ...d, socials } : d))}
                />
              </Section>
              <Section title="Social Media & Social Handles">
                <SocialLinksEditor
                  side="social"
                  value={draft.socials}
                  onChange={(socials) => setDraft((d) => (d ? { ...d, socials } : d))}
                />
              </Section>
            </>
          ) : null}

          {tab === 'modes' ? (
            <>
              <Section title="Which side opens first">
                <Text variant="meta" tone="muted">
                  Visitors can always switch. Automatic: colleagues and connections land on
                  CareerSpace, everyone else on SocialSphere.
                </Text>
                <Segmented<DefaultModeChoice>
                  label="Default mode"
                  options={[
                    { id: 'auto', label: 'Automatic' },
                    { id: 'career', label: 'CareerSpace' },
                    { id: 'social', label: 'SocialSphere' },
                  ]}
                  value={p.modes?.defaultMode ?? 'auto'}
                  onChange={(defaultMode) =>
                    void engine
                      .updateRichProfile({ modes: { defaultMode } })
                      .then(() => done('Default mode saved'))
                      .catch(fail)
                  }
                />
              </Section>
              {PROFILE_MODES.map((m) => {
                const own = p.modes?.photo[m] === 'own';
                const uri = (own && p.identity?.photos[m]) || p.avatarUrl;
                return (
                  <Section key={m} title={`${PROFILE_MODE_INFO[m].name} photo`}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                      <View style={{ padding: 3, borderRadius: 999, overflow: 'hidden' }}>
                        <LinearGradient
                          colors={MODE_LOOK[m].colors}
                          style={StyleSheet.absoluteFill}
                        />
                        <Avatar name={p.displayName} uri={uri} size={72} />
                      </View>
                      <Text variant="meta" tone="muted" style={{ flex: 1 }}>
                        {own
                          ? `${PROFILE_MODE_INFO[m].name} shows its own photo.`
                          : `${PROFILE_MODE_INFO[m].name} shows your main profile photo.`}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
                      <Button
                        title={own ? 'Change photo' : 'Use a different photo'}
                        kind="quiet"
                        icon="image-outline"
                        busy={busy === `mode:${m}`}
                        disabled={offline}
                        onPress={() => void pickModePhoto(m)}
                      />
                      {own ? (
                        <Button
                          title="Use main photo"
                          kind="quiet"
                          icon="person-circle-outline"
                          disabled={offline || busy === `mode:${m}`}
                          onPress={() => void mainPhoto(m)}
                        />
                      ) : null}
                    </View>
                  </Section>
                );
              })}
              {PROFILE_MODES.map((m) => (
                <SideLookEditor
                  key={`look-${m}`}
                  mode={m}
                  me={p}
                  offline={offline}
                  onDone={done}
                  onError={fail}
                />
              ))}
            </>
          ) : null}

          {tab === 'privacy' ? (
            <>
              <NetworkListingRow />
              <Section title="Who can see your full profile">
                <Text variant="meta" tone="muted">
                  Anyone else sees only your name, and your photo if its setting allows.
                </Text>
                <Segmented
                  label="Profile visibility"
                  options={[
                    { id: 'everyone', label: 'Everyone' },
                    { id: 'connections', label: 'Connections' },
                    { id: 'selected', label: 'Selected' },
                  ]}
                  value={p.visibility.audience}
                  onChange={(audience) => setPrivacy({ visibility: { audience } })}
                />
                {p.visibility.audience === 'selected' ? (
                  <>
                    <Text variant="label" tone="muted">
                      People who can see it
                    </Text>
                    <View style={{ maxHeight: 280 }}>
                      <PeoplePicker
                        people={people}
                        selected={p.visibility.selectedUserIds}
                        onChange={(ids) => setPrivacy({ visibility: { selectedUserIds: ids } })}
                      />
                    </View>
                  </>
                ) : null}
                <Text variant="label" tone="muted">
                  Hide my profile from
                </Text>
                <View style={{ maxHeight: 280 }}>
                  <PeoplePicker
                    people={people}
                    selected={p.visibility.hiddenFromUserIds}
                    onChange={(ids) => setPrivacy({ visibility: { hiddenFromUserIds: ids } })}
                  />
                </View>
              </Section>
              <Section title="Who can see each part">
                {PROFILE_FIELDS.map((f) => (
                  <View key={f} style={{ gap: 6 }}>
                    <Text variant="bodyStrong">{PROFILE_FIELD_LABELS[f].label}</Text>
                    <Segmented
                      label={`Who can see: ${PROFILE_FIELD_LABELS[f].label}`}
                      options={AUDIENCES}
                      value={p.privacy[f]}
                      onChange={(a) => setPrivacy({ privacy: { [f]: a } })}
                    />
                  </View>
                ))}
              </Section>
            </>
          ) : null}

          {note ? (
            <View
              style={[
                styles.note,
                { backgroundColor: alpha(note.ok ? c.success : c.danger, 0.12) },
              ]}
              accessibilityLiveRegion="polite"
            >
              <Text variant="meta" style={{ color: note.ok ? c.success : c.danger }}>
                {note.text}
              </Text>
            </View>
          ) : null}
          {tab !== 'photos' && tab !== 'privacy' && tab !== 'modes' ? (
            <Button
              title="Save profile"
              icon="checkmark"
              busy={busy === 'save'}
              disabled={!dirty}
              onPress={() => void save()}
            />
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
      <Text variant="heading">{title}</Text>
      {children}
    </View>
  );
}

function Segmented<K extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { id: K; label: string }[];
  value: K;
  onChange: (k: K) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View
      style={[styles.segment, { backgroundColor: c.surfaceSunken }]}
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
    >
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable
            key={o.id}
            onPress={() => !on && onChange(o.id)}
            accessibilityRole="radio"
            aria-checked={on}
            accessibilityState={{ checked: on }}
            accessibilityLabel={o.label}
            style={[styles.segmentItem, on && { backgroundColor: c.surfaceRaised }]}
          >
            <Text variant="label" style={{ color: on ? c.text : c.textMuted }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    gap: space.sm,
  },
  tab: { paddingHorizontal: space.md, paddingVertical: 8, borderRadius: radius.pill },
  card: {
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.lg,
    gap: space.md,
  },
  input: {
    paddingHorizontal: space.md,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  note: { padding: space.md, borderRadius: radius.md },
  moodGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  moodCell: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  bannerBox: {
    height: 110,
    borderRadius: radius.lg,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  check: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  segment: { flexDirection: 'row', borderRadius: radius.md, padding: 3 },
  segmentItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 7,
    borderRadius: radius.sm,
  },
});
