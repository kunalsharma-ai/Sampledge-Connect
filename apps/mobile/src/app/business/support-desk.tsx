import {
  TICKET_PRIORITY_LABELS,
  TICKET_STATUS_LABELS,
  TICKET_VIEWS,
  TICKET_VIEW_LABELS,
  type SupportHome,
  type Ticket,
  type TicketList,
  type TicketPatch,
  type TicketView,
  uuidv7,
} from '@sampledge/contracts';
import { Stack, router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Linking, Pressable, RefreshControl, ScrollView, Share, View } from 'react-native';
import {
  Card,
  FieldInput,
  Pill,
  PillRow,
  businessStyles as bs,
  shortWhen,
} from '../../components/BusinessBits';
import { SmallButton } from '../../components/NetworkBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useBusinessAct, useBusinessMe, useBusinessPath } from '../../state/useBusiness';
import { space } from '../../theme/themes';

const S = '/v1/business/support';
const fail = (e: Error) => Alert.alert('That didn’t work', e.message);
const row = { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm } as const; // prettier-ignore

/**
 * Business → Tickets & Help on the phone (docs/support-tickets.md): answer and move tickets, read
 * and share help articles. Settings, categories and writing articles are on the web.
 */
export default function SupportDeskScreen() {
  const p = useLocalSearchParams<{ id?: string }>();
  const id = p.id && p.id !== 'articles' ? p.id : undefined;
  const [tab, setTab] = useState<'tickets' | 'help'>(p.id === 'articles' ? 'help' : 'tickets');
  const home = useBusinessPath<SupportHome>(`${S}/home`, ['support']);
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: id ? 'Ticket' : 'Tickets & Help' }} />
      {id ? (
        <OneTicket key={id} id={id} home={home.data} />
      ) : (
        <ListView tab={tab} setTab={setTab} home={home.data} error={home.error} />
      )}
    </Screen>
  );
}

function ListView({
  tab,
  setTab,
  home,
  error,
}: {
  tab: 'tickets' | 'help';
  setTab: (t: 'tickets' | 'help') => void;
  home?: SupportHome;
  error: string | null;
}) {
  const [view, setView] = useState<TicketView>('answer');
  const [q, setQ] = useState('');
  const [find, setFind] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setFind(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const list = useBusinessPath<TicketList>(
    `${S}/tickets?view=${view}${find ? `&q=${encodeURIComponent(find)}` : ''}`,
    ['support'],
  );
  const l = list.data;
  const name = (u: string | null) => home?.people.find((x) => x.userId === u)?.name;
  return (
    <ScrollView
      contentContainerStyle={bs.body}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={false} onRefresh={list.reload} />}
    >
      <PillRow label="Tickets & Help">
        <Pill label="Tickets" on={tab === 'tickets'} onPress={() => setTab('tickets')} />
        <Pill label="Help articles" on={tab === 'help'} onPress={() => setTab('help')} />
      </PillRow>
      {tab === 'help' ? (
        !home ? (
          <Text tone={error ? 'danger' : 'muted'}>{error ?? 'Loading…'}</Text>
        ) : home.articles.length ? (
          home.articles.map((a) => <Article key={a.id} a={a} />)
        ) : (
          <Text tone="muted">No help articles yet. Write them on the web.</Text>
        )
      ) : (
        <>
          <PillRow label="Which tickets">
            {TICKET_VIEWS.map((v) => (
              <Pill
                key={v}
                label={TICKET_VIEW_LABELS[v]}
                on={view === v}
                count={v === 'done' || v === 'all' ? undefined : l?.counts[v] || undefined}
                onPress={() => setView(v)}
              />
            ))}
          </PillRow>
          <FieldInput
            label="Find a ticket"
            value={q}
            onChangeText={setQ}
            placeholder="Number, name or words"
          />
          {!l ? (
            <Text tone={list.error ? 'danger' : 'muted'}>{list.error ?? 'Loading…'}</Text>
          ) : l.tickets.length ? (
            l.tickets.map((t) => (
              <Pressable
                key={t.id}
                accessibilityRole="button"
                onPress={() => router.push(`/business/support-desk?id=${t.id}` as Href)}
              >
                <Card title={`#${t.number} ${t.subject}`}>
                  <Text variant="meta" tone="muted">
                    {t.customer.name}, {shortWhen(t.updatedAt)}
                  </Text>
                  <Text variant="meta" tone={t.late ? 'danger' : 'subtle'}>
                    {[
                      TICKET_STATUS_LABELS[t.status],
                      t.late ? 'Late' : '',
                      t.priority === 'normal' ? '' : TICKET_PRIORITY_LABELS[t.priority],
                      name(t.assigneeId) ?? 'Nobody has it',
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </Text>
                </Card>
              </Pressable>
            ))
          ) : (
            <Text tone="muted">Nothing here.</Text>
          )}
          {l?.next ? (
            <Text variant="meta" tone="subtle">
              Only the first ones are shown. Search to find an older ticket.
            </Text>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}

function Article({ a }: { a: SupportHome['articles'][number] }) {
  const [open, setOpen] = useState(false);
  return (
    <Card title={a.title}>
      <Text variant="meta" tone="subtle">
        {a.team ? 'Only for the team' : a.live ? 'Online' : 'Draft'}
        {a.section ? `, ${a.section}` : ''}
        {a.live && !a.team ? `, helped ${a.helped} of ${a.helped + a.notHelped}` : ''}
      </Text>
      {open ? <Text style={{ marginTop: space.sm }}>{a.body}</Text> : null}
      <View style={{ ...row, marginTop: space.sm }}>
        <SmallButton title={open ? 'Close' : 'Read'} onPress={() => setOpen(!open)} />
        {a.url ? (
          <SmallButton
            title="Share"
            onPress={() => void Share.share({ message: `${a.title}\n${a.url}` }).catch(fail)}
          />
        ) : null}
      </View>
    </Card>
  );
}

function OneTicket({ id, home }: { id: string; home?: SupportHome }) {
  const one = useBusinessPath<Ticket>(`${S}/tickets/${encodeURIComponent(id)}`, ['support']);
  const act = useBusinessAct();
  const me = useBusinessMe();
  const canWork = me.levels.support !== 'view';
  const [text, setText] = useState('');
  const [kind, setKind] = useState<'reply' | 'note'>('reply');
  const [solved, setSolved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<'who' | 'up' | null>(null);
  const [why, setWhy] = useState('');
  // The same key again after a lost connection: the server never writes it twice.
  const key = useRef(uuidv7());
  const t = one.data;
  if (!t)
    return (
      <View style={bs.body}>
        <Text tone={one.error ? 'danger' : 'muted'}>{one.error ?? 'Loading…'}</Text>
      </View>
    );
  const run = (method: 'POST' | 'PATCH', path: string, body: unknown, then?: () => void) => {
    if (busy) return;
    setBusy(true);
    act(method, `${S}/tickets/${t.id}${path}`, body)
      .then(() => {
        then?.();
        one.reload();
      }, fail)
      .finally(() => setBusy(false));
  };
  const patch = (b: TicketPatch) => run('PATCH', '', b);
  const closed = t.status === 'closed';
  const people = home?.people ?? [];
  const who = people.find((p) => p.userId === t.assigneeId)?.name;
  return (
    <ScrollView
      contentContainerStyle={bs.body}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={false} onRefresh={one.reload} />}
    >
      <Card title={`#${t.number} ${t.subject}`}>
        <Text>{t.customer.name}</Text>
        <Text variant="meta" tone={t.late ? 'danger' : 'subtle'}>
          {TICKET_STATUS_LABELS[t.status]}
          {t.late ? ', late' : ''}, {TICKET_PRIORITY_LABELS[t.priority]}, {who ?? 'nobody has it'}
        </Text>
        <Text variant="meta" tone="subtle">
          To be solved by {new Date(t.dueAt).toLocaleString()}
        </Text>
        {t.guess ? (
          <Text variant="meta" tone="subtle">
            You know this email or phone already. Nobody checked that it is really them.
          </Text>
        ) : null}
        <View style={{ ...row, marginTop: space.sm }}>
          {t.customer.phone ? (
            <SmallButton
              title="Call"
              onPress={() =>
                void Linking.openURL(`tel:${t.customer.phone.replace(/[^+\d]/g, '')}`).catch(fail)
              }
            />
          ) : null}
          {t.contactId && me.modules.includes('crm') ? (
            <SmallButton
              title="Open in the CRM"
              onPress={() => router.push(`/business/contact/${t.contactId}` as Href)}
            />
          ) : null}
          {canWork && !closed ? (
            <>
              <SmallButton title="Give to" onPress={() => setPick(pick === 'who' ? null : 'who')} />
              <SmallButton title="Hand up" onPress={() => setPick(pick === 'up' ? null : 'up')} />
              {t.status === 'solved' ? (
                <SmallButton title="Open again" onPress={() => patch({ status: 'open' })} />
              ) : (
                <SmallButton title="Mark as solved" onPress={() => patch({ status: 'solved' })} />
              )}
            </>
          ) : null}
        </View>
        {pick === 'up' ? (
          <View style={{ marginTop: space.sm }}>
            <FieldInput label="Why somebody else has to look" value={why} onChangeText={setWhy} />
          </View>
        ) : null}
        {pick ? (
          <View style={{ ...row, marginTop: space.sm }}>
            {people
              .filter((p) => p.userId !== t.assigneeId)
              .map((p) => (
                <Pill
                  key={p.userId}
                  label={p.name}
                  on={false}
                  onPress={() => {
                    if (pick === 'who') {
                      patch({ assigneeId: p.userId });
                      return setPick(null);
                    }
                    if (!why.trim()) return Alert.alert('Say why', 'One sentence is enough.');
                    run('POST', '/escalate', { toId: p.userId, note: why }, () => {
                      setWhy('');
                      setPick(null);
                    });
                  }}
                />
              ))}
          </View>
        ) : null}
      </Card>
      {t.messages.map((m) =>
        m.kind === 'event' ? (
          <Text key={m.id} variant="meta" tone="subtle">
            {m.text}, {shortWhen(m.at)}
          </Text>
        ) : (
          <Card key={m.id}>
            <Text variant="meta" tone={m.kind === 'note' ? 'accent' : 'subtle'}>
              {m.name}
              {m.kind === 'note' ? ', note for the team' : ''}, {shortWhen(m.at)}
            </Text>
            {m.text ? <Text style={{ marginTop: space.xs }}>{m.text}</Text> : null}
            {m.files.map((f) => (
              <SmallButton
                key={f.id}
                title={f.url ? f.name : `${f.name} (not available)`}
                onPress={() => f.url && void Linking.openURL(f.url).catch(fail)}
              />
            ))}
            {m.problem ? (
              <Text variant="meta" tone="danger" style={{ marginTop: space.xs }}>
                The customer was not told: {m.problem}. They see it on the page of the ticket.
              </Text>
            ) : null}
          </Card>
        ),
      )}
      {!canWork ? (
        <Text tone="muted">You can look at this section, not change it.</Text>
      ) : closed ? (
        <Text tone="muted">This ticket is closed.</Text>
      ) : (
        <Card>
          <PillRow label="What to write">
            <Pill label="Answer" on={kind === 'reply'} onPress={() => setKind('reply')} />
            <Pill label="Note for the team" on={kind === 'note'} onPress={() => setKind('note')} />
          </PillRow>
          <FieldInput
            label={kind === 'reply' ? 'Answer to the customer' : 'Only your team sees this'}
            value={text}
            onChangeText={setText}
            multiline
          />
          <View style={{ ...row, marginTop: space.sm }}>
            {kind === 'reply' ? (
              <Pill label="This solves it" on={solved} onPress={() => setSolved(!solved)} />
            ) : null}
            <SmallButton
              kind="primary"
              title={busy ? 'Sending…' : kind === 'reply' ? 'Send' : 'Save note'}
              onPress={() => {
                if (!text.trim()) return;
                run(
                  'POST',
                  `/${kind}`,
                  { key: key.current, text, status: solved ? 'solved' : 'waiting' },
                  () => {
                    key.current = uuidv7();
                    setText('');
                    setSolved(false);
                  },
                );
              }}
            />
          </View>
        </Card>
      )}
    </ScrollView>
  );
}
