import { Ionicons } from '@expo/vector-icons';
import {
  CARD_NOTE_MAX,
  CARD_PEOPLE_MAX,
  cardFor,
  cardLinkPath,
  creativeText,
  readEmailList,
  uuidv7,
  type CardEmails,
  type CardLink,
  type CreateCardLink,
  type CrmContactList,
} from '@sampledge/contracts';
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { Button } from '../../components/Button';
import { CardMaker, type MadeFile, type Maker } from '../../components/creative/CardMaker';
import { CardStill, CardViewer } from '../../components/creative/CardStill';
import { ChipRow, Choice, Field, firstName } from '../../components/creative/fields';
import { HtmlViewer } from '../../components/creative/HtmlBubble';
import { HtmlFrame } from '../../components/creative/HtmlFrame';
import { EmailState } from '../../components/creative/SharedCards';
import { ScheduleSheet } from '../../components/ScheduleSheet';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { cardToSend, type SendableCard } from '../../lib/cardToSend';
import { uploadCardPhoto } from '../../lib/creativePhoto';
import { keepPickedFile, shareDocument } from '../../lib/localFiles';
import { formatSendAt } from '../../lib/schedule';
import { useApp, useWorkspace } from '../../state/AppProvider';
import {
  chatLabel,
  conversationTitle,
  useConversations,
  useDirectory,
  usePeople,
} from '../../state/hooks';
import { useBusinessPath, useBusinessMe } from '../../state/useBusiness';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

type Way = 'chats' | 'email' | 'link' | 'save';
type Format = 'card' | 'png' | 'gif' | 'video';
const WAYS: { id: Way; name: string }[] = [
  { id: 'chats', name: 'Chats' },
  { id: 'email', name: 'Email' },
  { id: 'link', name: 'Link' },
  { id: 'save', name: 'Save a copy' },
];
const FORMATS: { id: Format; name: string }[] = [
  { id: 'card', name: 'Card that opens' },
  { id: 'png', name: 'Picture' },
  { id: 'gif', name: 'GIF' },
  { id: 'video', name: 'Video' },
];
const COPIES = [
  ['png', 'Picture', 'A sharp PNG of the open card.'],
  ['gif', 'GIF', 'Moves by itself in almost any app.'],
  ['video', 'Video', 'The card opening, with its music. Takes about 20 seconds.'],
] as const;
const DAYS = [
  { id: '', name: 'Until I turn it off' },
  { id: '7', name: 'A week' },
  { id: '30', name: 'A month' },
  { id: '365', name: 'A year' },
];
/** A person you have no chat with yet. */
const NEW = 'u:';

/** Every way to send a studio card (docs/creative-studio.md → Sending), as on the web. */
export default function SendCardScreen() {
  const [card] = useState(cardToSend);
  // Opened by a link, or after the app was restarted: there is no card to send.
  useEffect(() => {
    if (!card) router.back();
  }, [card]);
  return card ? <SendCard card={card} /> : null;
}

function SendCard({ card }: { card: SendableCard }) {
  const { conversationId } = useLocalSearchParams<{ conversationId?: string }>();
  const { engine, selfId } = useWorkspace();
  const { engineState } = useApp();
  const offline = engineState?.connectivity === 'offline';
  const c = useTheme().theme.colors;
  const maker = useRef<Maker>(null);
  const [way, setWay] = useState<Way>('chats');
  const [viewing, setViewing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [note, setNote] = useState<{ text: string; good?: boolean } | null>(null);
  const run = async (what: string, fn: () => Promise<void>) => {
    setBusy(what);
    setProgress(0);
    setNote(null);
    try {
      await fn();
    } catch (e) {
      setNote({ text: e instanceof Error ? e.message : String(e) });
    }
    setBusy(null);
  };
  /** A picture without anybody's name, for link previews and the top of an email. */
  const picture = async (): Promise<string | undefined> => {
    try {
      const f = await maker.current!.make(cardFor(card, ''), 'cover');
      return (await uploadCardPhoto(engine, f.uri, 1280)).url;
    } catch {
      return undefined; // The card itself still goes.
    }
  };

  // ─── chats ───────────────────────────────────────────────────────────────────────────────
  const nameOf = usePeople();
  const { conversations } = useConversations();
  const directory = useDirectory();
  const [picked, setPicked] = useState<string[]>([]);
  const [find, setFind] = useState('');
  const [format, setFormat] = useState<Format>('card');
  const [personal, setPersonal] = useState(true);
  const [at, setAt] = useState<Date | null>(null);
  const [asking, setAsking] = useState(false);
  const rows = useMemo(() => {
    const open = conversations.filter((x) => !x.archivedAt && x.myRole !== null);
    const known = new Set(open.filter((x) => x.kind === 'dm').flatMap((x) => x.memberIds));
    const all = [
      ...open.map((x) => ({
        id: x.conversationId,
        name: chatLabel(x, nameOf, selfId),
        icon: x.kind === 'dm' || x.kind === 'personal' ? 'person-outline' : 'people-outline',
      })),
      ...(offline ? [] : directory)
        .filter((u) => !known.has(u.userId))
        .map((u) => ({ id: NEW + u.userId, name: u.displayName, icon: 'person-add-outline' })),
    ];
    const q = find.trim().toLowerCase();
    return q ? all.filter((x) => x.name.toLowerCase().includes(q)) : all;
  }, [conversations, directory, find, nameOf, offline, selfId]);
  const nameFor = (id: string): string => {
    if (id.startsWith(NEW)) return firstName(nameOf(id.slice(2)));
    const x = conversations.find((y) => y.conversationId === id);
    if (!x || x.kind === 'personal') return card.card.to;
    return x.kind === 'dm'
      ? firstName(conversationTitle(x, nameOf, selfId))
      : chatLabel(x, nameOf, selfId).replace(/^#/, '');
  };
  const toChats = () =>
    run('chats', async () => {
      const missed: string[] = [];
      const made = new Map<string, MadeFile>();
      for (const [i, id] of picked.entries()) {
        const name = personal ? nameFor(id) : card.card.to;
        const mine = cardFor(card, name);
        try {
          const chat = id.startsWith(NEW)
            ? await engine.createConversation({ kind: 'dm', memberIds: [id.slice(2)] })
            : id;
          if (format !== 'card') {
            // The same words make the same file.
            const f =
              made.get(name) ??
              (await maker.current!.make(mine, format, (p) =>
                setProgress((i + p) / picked.length),
              ));
            made.set(name, f);
            const localUri = await keepPickedFile(f.uri, f.name);
            await engine.send(chat, '', {
              files: [{ localUri, fileName: f.name, mimeType: f.type, sizeBytes: f.size }],
            });
          } else if (at)
            await engine.scheduleMessage(chat, creativeText(mine, ''), at, { creative: mine });
          else await engine.send(chat, creativeText(mine, ''), { creative: mine });
        } catch {
          missed.push(id);
        }
        setProgress((i + 1) / picked.length);
      }
      const sent = picked.length - missed.length;
      // Only those stay picked, so trying again sends nothing twice.
      setPicked(missed);
      if (!missed.length) setAt(null);
      const people = `${sent} chat${sent === 1 ? '' : 's'}`;
      setNote(
        missed.length
          ? { text: `Not sent to ${missed.map(nameFor).join(', ')}. Try again.` }
          : {
              good: true,
              text: at
                ? `Scheduled for ${people}`
                : offline
                  ? `Goes to ${people} when you’re back online`
                  : `Sent to ${people}`,
            },
      );
    });

  // ─── email ───────────────────────────────────────────────────────────────────────────────
  const [emails, setEmails] = useState('');
  const [subject, setSubject] = useState('');
  const [words, setWords] = useState('');
  const [mailed, setMailed] = useState<CardLink[] | null>(null);
  const batch = useRef(uuidv7());
  const list = useMemo(() => readEmailList(emails), [emails]);
  const toEmail = () =>
    run('email', async () => {
      const body: CardEmails = {
        creative: card,
        picture: await picture(),
        batchId: batch.current,
        people: list.people,
        personal,
        subject,
        note: words,
        sendAt: at?.toISOString() ?? null,
      };
      const r = await engine.creativeCall<{ sent: CardLink[] }>('POST', 'emails', body);
      batch.current = uuidv7();
      setMailed(r.sent);
    });

  // ─── link ────────────────────────────────────────────────────────────────────────────────
  const [days, setDays] = useState('');
  const [link, setLink] = useState<string | null>(null);
  const makeLink = () =>
    run('link', async () => {
      const body: CreateCardLink = {
        creative: card,
        picture: await picture(),
        days: (days ? Number(days) : null) as CreateCardLink['days'],
      };
      const r = await engine.creativeCall<CardLink>('POST', 'links', body);
      setLink(engine.siteUrl(cardLinkPath(r.code)));
    });

  const save = (f: 'png' | 'gif' | 'video') =>
    run(f, async () => {
      const file = await maker.current!.make(card, f, setProgress);
      await shareDocument(file.uri, file.type, card.card.title);
    });

  const personalRow = (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text variant="label">Put each person’s own name on it</Text>
        <Text variant="meta" tone="muted">
          {personal
            ? 'Everyone gets a card made out to them.'
            : card.card.to
              ? `Every card says “${card.card.to}”.`
              : 'The cards name nobody.'}
        </Text>
      </View>
      <Switch
        value={personal}
        onValueChange={setPersonal}
        accessibilityLabel="Put each person’s own name on it"
      />
    </View>
  );
  const when = (
    <Choice
      label="When"
      list={[
        { id: 'now', name: 'Now' },
        { id: 'later', name: at ? formatSendAt(at.toISOString(), new Date()) : 'Later' },
      ]}
      value={at ? 'later' : 'now'}
      onChange={(x) => (x === 'now' ? setAt(null) : setAsking(true))}
    />
  );
  const making = busy && progress > 0 ? ` ${Math.round(progress * 100)}%` : '';
  return (
    <Screen edges={['bottom']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={96}
      >
        <View style={styles.head}>
          <View style={{ width: 66 }}>
            {card.kind === 'card' ? (
              <CardStill card={card.card} width={66} page={card.card.pages.length - 1} />
            ) : (
              <HtmlFrame card={{ ...card.card, shape: 'card' }} still />
            )}
          </View>
          <View style={{ flex: 1, gap: 8 }}>
            <Text variant="bodyStrong" numberOfLines={2}>
              {card.card.title}
            </Text>
            <Button title="Preview" icon="play" kind="quiet" onPress={() => setViewing(true)} />
          </View>
        </View>
        <View style={{ height: 48 }}>
          <ChipRow
            list={WAYS}
            value={way}
            onChange={(x) => {
              if (busy) return;
              setWay(x as Way);
              setAt(null);
              setNote(null);
            }}
          />
        </View>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {way === 'chats' ? (
            <>
              <Field
                tall
                height={46}
                label={`Send to (${picked.length} of up to ${CARD_PEOPLE_MAX} picked)`}
                placeholder="Find a chat or a person"
                value={find}
                autoCorrect={false}
                testID="send-find"
                onChangeText={setFind}
              />
              <ScrollView
                nestedScrollEnabled
                keyboardShouldPersistTaps="handled"
                style={[styles.list, { borderColor: c.border }]}
              >
                {rows.slice(0, 60).map((x) => {
                  const on = picked.includes(x.id);
                  const off = !on && picked.length >= CARD_PEOPLE_MAX;
                  return (
                    <Pressable
                      key={x.id}
                      disabled={off || !!busy}
                      onPress={() =>
                        setPicked((l) => (on ? l.filter((y) => y !== x.id) : [...l, x.id]))
                      }
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on, disabled: off }}
                      aria-checked={on}
                      accessibilityLabel={x.name}
                      style={[
                        styles.pick,
                        { backgroundColor: on ? alpha(c.accent, 0.12) : 'transparent' },
                      ]}
                    >
                      <Ionicons
                        name={x.icon as keyof typeof Ionicons.glyphMap}
                        size={18}
                        color={c.accent}
                      />
                      <Text variant="body" numberOfLines={1} style={{ flex: 1 }}>
                        {x.name}
                      </Text>
                      <Ionicons
                        name={on ? 'checkmark-circle' : 'ellipse-outline'}
                        size={22}
                        color={on ? c.accent : c.textSubtle}
                      />
                    </Pressable>
                  );
                })}
                {rows.length > 60 ? (
                  <Text variant="meta" tone="muted" style={{ padding: 12 }}>
                    Type a name to find more.
                  </Text>
                ) : null}
              </ScrollView>
              <Choice
                label="Send as"
                list={offline ? FORMATS.slice(0, 1) : FORMATS}
                value={format}
                onChange={(f) => {
                  setFormat(f);
                  if (f !== 'card') setAt(null);
                }}
              />
              {personalRow}
              {format === 'card' ? when : null}
            </>
          ) : way === 'email' ? (
            mailed ? (
              <View style={{ gap: 12 }} testID="emails-done">
                {mailed.map((m) => (
                  <View key={m.code} style={styles.row}>
                    <Text numberOfLines={1} style={{ flex: 1 }}>
                      {m.email!.name || m.email!.to}
                    </Text>
                    <EmailState link={m} />
                  </View>
                ))}
                <Button
                  kind="quiet"
                  title="Send to more people"
                  onPress={() => {
                    setMailed(null);
                    setEmails('');
                  }}
                />
              </View>
            ) : (
              <>
                <Field
                  tall
                  label="To"
                  placeholder="Asha Rao <asha@example.com>, ravi@example.com"
                  value={emails}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  testID="card-emails"
                  onChangeText={setEmails}
                />
                {list.wrong.length ? (
                  <Text variant="meta" tone="danger">
                    Check: {list.wrong.slice(0, 3).join(', ')}
                  </Text>
                ) : null}
                <BusinessPeople
                  onAdd={(x) =>
                    setEmails((t) => `${t.trim().replace(/,$/, '')}${t.trim() ? ', ' : ''}${x}`)
                  }
                />
                <Field
                  tall
                  height={46}
                  label="Subject"
                  placeholder={card.card.title}
                  value={subject}
                  maxLength={120}
                  onChangeText={setSubject}
                />
                <Field
                  tall
                  label="A few words above the button (optional)"
                  value={words}
                  maxLength={CARD_NOTE_MAX}
                  onChangeText={setWords}
                />
                {personalRow}
                {when}
              </>
            )
          ) : way === 'link' ? (
            <>
              <Text tone="muted">
                Anyone with the link can open the card on a phone or computer, without an account.
                Turn it off any time under My templates › Shared.
              </Text>
              {link ? (
                <>
                  <Text selectable testID="card-link">
                    {link}
                  </Text>
                  <View style={styles.row}>
                    <Button
                      style={{ flex: 1 }}
                      title="Share"
                      icon="share-outline"
                      onPress={() =>
                        void Share.share(
                          Platform.OS === 'ios' ? { url: link } : { message: link },
                        ).catch(() => undefined)
                      }
                    />
                    <Button
                      style={{ flex: 1 }}
                      kind="quiet"
                      title="Copy"
                      onPress={() =>
                        void Clipboard.setStringAsync(link).then(() =>
                          setNote({ text: 'Link copied', good: true }),
                        )
                      }
                    />
                    <Button
                      style={{ flex: 1 }}
                      kind="quiet"
                      title="Open it"
                      onPress={() => void WebBrowser.openBrowserAsync(link)}
                    />
                  </View>
                </>
              ) : (
                <Choice label="The link works" list={DAYS} value={days} onChange={setDays} />
              )}
            </>
          ) : (
            COPIES.map(([f, name, what]) => (
              <View key={f} style={[styles.copy, { borderColor: c.border }]}>
                <View style={{ flex: 1 }}>
                  <Text variant="label">{name}</Text>
                  <Text variant="meta" tone="muted">
                    {what}
                  </Text>
                </View>
                <Button
                  kind="quiet"
                  title={busy === f && making ? making.trim() : 'Save'}
                  accessibilityLabel={`Save as ${name}`}
                  disabled={!!busy || offline}
                  onPress={() => void save(f)}
                />
              </View>
            ))
          )}
        </ScrollView>
        {note || offline ? (
          <Text
            variant="meta"
            accessibilityLiveRegion="polite"
            testID="send-note"
            style={{
              color: note ? (note.good ? c.success : c.danger) : c.textMuted,
              paddingHorizontal: space.lg,
              paddingVertical: 6,
            }}
          >
            {note?.text ??
              (way === 'chats' ? 'You’re offline: cards wait and go later.' : 'Needs a connection')}
          </Text>
        ) : null}
        <View style={[styles.foot, { borderColor: c.border }]}>
          {way === 'chats' && (picked.length || !note?.good) ? (
            <Button
              style={{ flex: 1 }}
              title={`${at ? 'Schedule' : 'Send'}${making}`}
              icon="send"
              busy={busy === 'chats' && !making}
              disabled={!picked.length || !!busy}
              onPress={() => void toChats()}
            />
          ) : way === 'email' && !mailed ? (
            <Button
              style={{ flex: 1 }}
              title={at ? 'Schedule email' : 'Send email'}
              icon="mail"
              busy={busy === 'email'}
              disabled={
                offline ||
                !!busy ||
                !list.people.length ||
                list.people.length > CARD_PEOPLE_MAX ||
                !!list.wrong.length
              }
              onPress={() => void toEmail()}
            />
          ) : way === 'link' && !link ? (
            <Button
              style={{ flex: 1 }}
              title="Create link"
              icon="link"
              busy={busy === 'link'}
              disabled={offline || !!busy}
              onPress={() => void makeLink()}
            />
          ) : (
            <Button
              style={{ flex: 1 }}
              title="Done"
              disabled={!!busy}
              onPress={() =>
                conversationId
                  ? router.dismissTo({
                      pathname: '/conversation/[id]',
                      params: { id: conversationId },
                    })
                  : router.back()
              }
            />
          )}
        </View>
      </KeyboardAvoidingView>
      <CardMaker ref={maker} />
      <ScheduleSheet
        visible={asking}
        onPick={(d) => {
          setAt(d);
          setAsking(false);
        }}
        onClose={() => setAsking(false)}
      />
      {!viewing ? null : card.kind === 'card' ? (
        <CardViewer card={card.card} onClose={() => setViewing(false)} />
      ) : (
        <HtmlViewer card={card.card} onClose={() => setViewing(false)} />
      )}
    </Screen>
  );
}

/** Contacts from Business CRM, for people who have it; nothing shows for everyone else. */
function BusinessPeople({ onAdd }: { onAdd: (entry: string) => void }) {
  const me = useBusinessMe();
  const on = me.enabled && me.seat && me.modules.includes('crm');
  const [q, setQ] = useState('');
  const { data } = useBusinessPath<CrmContactList>(
    on ? `/v1/business/crm/contacts?q=${encodeURIComponent(q.trim())}` : null,
    ['contacts'],
  );
  const found = (data?.items ?? [])
    .flatMap((x) => (x.emails[0] ? [{ id: x.id, name: x.name, email: x.emails[0] }] : []))
    .slice(0, 8);
  if (!on || (!found.length && !q)) return null;
  return (
    <View style={{ gap: 8 }}>
      <Field
        tall
        height={46}
        label="Business contacts"
        placeholder="Find a client"
        value={q}
        onChangeText={setQ}
      />
      <Choice
        list={found.map((x) => ({ id: x.id, name: `+ ${x.name}` }))}
        value={null}
        onChange={(id) => {
          const x = found.find((y) => y.id === id)!;
          onAdd(`${x.name.replace(/[<>",;]/g, ' ')} <${x.email}>`);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  head: {
    flexDirection: 'row',
    gap: space.lg,
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    paddingBottom: space.sm,
  },
  body: { padding: space.lg, paddingTop: space.sm, gap: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  list: { maxHeight: 230, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md },
  pick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md,
    minHeight: 46,
  },
  copy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
  },
  foot: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
