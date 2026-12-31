import {
  FEEDBACK_ABOUT_LABELS,
  FEEDBACK_FILTERS,
  FEEDBACK_FILTER_LABELS,
  rewardText,
  shopMoney,
  uuidv7,
  type FeedbackFilter,
  type FeedbackList,
  type FeedbackRow,
  type LoyaltyHome,
  type LoyaltyMember,
  type LoyaltyMemberList,
} from '@sampledge/contracts';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, Share, View } from 'react-native';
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
import { useBusinessAct, useBusinessPath } from '../../state/useBusiness';
import { space } from '../../theme/themes';

const L = '/v1/business/loyalty';
type Tab = 'overview' | 'members' | 'feedback';
const TABS: Record<Tab, string> = {
  overview: 'Overview',
  members: 'Members',
  feedback: 'Feedback',
};
const n = (x: number) => x.toLocaleString();
const fail = (e: Error) => Alert.alert('That didn’t work', e.message);
const row = { flexDirection: 'row', alignItems: 'center', gap: space.sm } as const;

/** Business → Loyalty & Feedback on the phone (docs/loyalty.md). The programme is set up on the web. */
export default function LoyaltyScreen() {
  const params = useLocalSearchParams<{ answer?: string; member?: string }>();
  const [tab, setTab] = useState<Tab>(params.answer ? 'feedback' : 'overview');
  const [member, setMember] = useState<string | null>(params.member ?? null);
  const home = useBusinessPath<LoyaltyHome>(`${L}/home`, ['loyalty']);
  const act = useBusinessAct();
  const h = home.data;
  const claim = (id: string, what: 'given' | 'cancel') =>
    void act('POST', `${L}/rewards/${id}/${what}`, {}).then(home.reload, fail);
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Loyalty & Feedback' }} />
      <ScrollView
        contentContainerStyle={bs.body}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={false} onRefresh={home.reload} />}
      >
        {member && h ? (
          <Member id={member} home={h} onClose={() => setMember(null)} />
        ) : !h ? (
          <Text tone={home.error ? 'danger' : 'muted'}>{home.error ?? 'Loading…'}</Text>
        ) : (
          <>
            <PillRow label="Loyalty & Feedback">
              {(Object.keys(TABS) as Tab[]).map((t) => (
                <Pill
                  key={t}
                  label={TABS[t]}
                  on={tab === t}
                  count={t === 'feedback' && h.lowOpen ? h.lowOpen : undefined}
                  onPress={() => setTab(t)}
                />
              ))}
            </PillRow>
            {tab === 'members' ? (
              <Members home={h} onOpen={setMember} />
            ) : tab === 'feedback' ? (
              <Feedback start={h.lowOpen && !params.answer ? 'open' : 'all'} lit={params.answer} />
            ) : (
              <>
                <Card title="Programme">
                  {h.settings.on ? (
                    <>
                      <Text>
                        {n(h.members)} members hold {n(h.points)} {h.settings.pointsName}.
                      </Text>
                      <View style={{ ...row, marginTop: space.sm }}>
                        <SmallButton
                          title="Share the points page"
                          onPress={() => void Share.share({ message: h.pointsUrl })}
                        />
                      </View>
                    </>
                  ) : (
                    <Text tone="muted">
                      The programme is off. A Business manager can set it up on the web.
                    </Text>
                  )}
                </Card>
                <Card title="Last 90 days">
                  <Text>
                    {h.scores.csat === null
                      ? 'No satisfaction answers yet'
                      : `${h.scores.csat}% satisfied customers (${h.scores.csatCount} answers)`}
                  </Text>
                  <Text style={{ marginTop: 4 }}>
                    {h.scores.nps === null
                      ? 'No recommendation answers yet'
                      : `Recommendation (NPS) ${h.scores.nps} (${h.scores.npsCount} answers)`}
                  </Text>
                  {h.feedback.page ? (
                    <View style={{ ...row, marginTop: space.sm }}>
                      <SmallButton
                        title="Share the feedback page"
                        onPress={() => void Share.share({ message: h.feedbackUrl })}
                      />
                    </View>
                  ) : null}
                </Card>
                {h.toHandOver.length ? (
                  <Card title="Gifts to hand over">
                    {h.toHandOver.map((c) => (
                      <View key={c.id} style={{ paddingVertical: space.sm, gap: space.xs }}>
                        <Pressable accessibilityRole="button" onPress={() => setMember(c.memberId)}>
                          <Text variant="label">{c.name}</Text>
                          <Text variant="meta" tone="subtle">
                            {c.memberName}, {shortWhen(c.at)}
                          </Text>
                        </Pressable>
                        <View style={row}>
                          <SmallButton
                            kind="primary"
                            title="Handed over"
                            onPress={() => claim(c.id, 'given')}
                          />
                          <SmallButton
                            title="Cancel"
                            onPress={() =>
                              Alert.alert(
                                'Cancel this reward?',
                                'The customer gets the points back.',
                                [
                                  { text: 'Keep it', style: 'cancel' },
                                  { text: 'Cancel reward', onPress: () => claim(c.id, 'cancel') },
                                ],
                              )
                            }
                          />
                        </View>
                      </View>
                    ))}
                  </Card>
                ) : null}
              </>
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

function Members({ home, onOpen }: { home: LoyaltyHome; onOpen: (id: string) => void }) {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  const list = useBusinessPath<LoyaltyMemberList>(`${L}/members?q=${encodeURIComponent(q)}`, [
    'loyalty',
  ]);
  return (
    <>
      <FieldInput
        label="Find a member"
        placeholder="Name, email, phone or card code"
        value={text}
        autoCapitalize="none"
        autoCorrect={false}
        onChangeText={setText}
      />
      {!list.data ? (
        <Text tone={list.error ? 'danger' : 'muted'}>{list.error ?? 'Loading…'}</Text>
      ) : list.data.members.length ? (
        <Card title={`${n(list.data.total)} members`}>
          {list.data.members.map((m) => (
            <Pressable
              key={m.id}
              accessibilityRole="button"
              onPress={() => onOpen(m.id)}
              style={{ ...row, minHeight: 52 }}
            >
              <View style={{ flex: 1 }}>
                <Text variant="label" numberOfLines={1}>
                  {m.name}
                </Text>
                <Text variant="meta" tone="subtle" numberOfLines={1}>
                  {[m.code, m.level].filter(Boolean).join(', ')}
                </Text>
              </View>
              <Text variant="label">
                {n(m.points)} {home.settings.pointsName}
              </Text>
            </Pressable>
          ))}
        </Card>
      ) : (
        <Text tone="muted">{q ? 'Nobody found.' : 'No members yet.'}</Text>
      )}
    </>
  );
}

function Member({ id, home, onClose }: { id: string; home: LoyaltyHome; onClose: () => void }) {
  const act = useBusinessAct();
  const d = useBusinessPath<LoyaltyMember>(`${L}/members/${id}`, ['loyalty']);
  const [many, setMany] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  // The same change sent again after a lost connection counts once.
  const key = useRef(uuidv7());
  const s = home.settings;
  const m = d.data;
  const run = (path: string, body: object) => {
    if (busy) return;
    setBusy(true);
    act('POST', `${L}/members/${id}/${path}`, { ...body, key: key.current })
      .then(() => {
        key.current = uuidv7();
        setMany('');
        setReason('');
        d.reload();
      }, fail)
      .finally(() => setBusy(false));
  };
  const give = (sign: 1 | -1) => {
    if (!Number(many) || !reason.trim())
      return Alert.alert('Almost', 'Enter how many, and why. Your team sees the reason.');
    run('points', { points: Number(many) * sign, reason });
  };
  return (
    <>
      <View style={row}>
        <SmallButton icon="arrow-back" title="Back" onPress={onClose} />
      </View>
      {!m ? (
        <Text tone={d.error ? 'danger' : 'muted'}>{d.error ?? 'Loading…'}</Text>
      ) : (
        <>
          <Card>
            <Text variant="title">{m.name}</Text>
            <Text>
              {n(m.points)} {s.pointsName}
              {m.level ? `, ${m.level}` : ''}
            </Text>
            <Text variant="meta" tone="subtle">
              Card {m.code}, {n(m.earned)} collected in all
              {m.brought ? `, brought ${m.brought} friends` : ''}
            </Text>
            <View style={{ ...row, marginTop: space.sm }}>
              <SmallButton
                title="Share the card with them"
                onPress={() => void Share.share({ message: m.link })}
              />
            </View>
          </Card>
          {s.on ? (
            <Card title={`Give or take ${s.pointsName}`}>
              <FieldInput
                label="How many"
                keyboardType="number-pad"
                value={many}
                onChangeText={(t) => setMany(t.replace(/\D/g, '').slice(0, 7))}
              />
              <View style={{ height: space.sm }} />
              <FieldInput label="Why" maxLength={200} value={reason} onChangeText={setReason} />
              <View style={{ ...row, marginTop: space.sm }}>
                <SmallButton kind="primary" title="Give" onPress={() => give(1)} />
                <SmallButton title="Take away" onPress={() => give(-1)} />
              </View>
            </Card>
          ) : null}
          {s.on && s.rewards.some((r) => r.active) ? (
            <Card title="Rewards">
              {s.rewards
                .filter((r) => r.active && (r.kind === 'gift' || home.has.orders))
                .map((r) => (
                  <View key={r.id} style={{ ...row, minHeight: 48 }}>
                    <View style={{ flex: 1 }}>
                      <Text variant="label">{r.name}</Text>
                      <Text variant="meta" tone="subtle">
                        {rewardText(r, (x) => shopMoney(x, home.currency))}, {n(r.points)}{' '}
                        {s.pointsName}
                      </Text>
                    </View>
                    {r.points <= m.points ? (
                      <SmallButton
                        title="Give it"
                        onPress={() =>
                          Alert.alert(
                            `Give “${r.name}”?`,
                            `${n(r.points)} ${s.pointsName} are used.`,
                            [
                              { text: 'Not now', style: 'cancel' },
                              {
                                text: 'Give it',
                                onPress: () => run('rewards', { rewardId: r.id }),
                              },
                            ],
                          )
                        }
                      />
                    ) : (
                      <Text variant="meta" tone="subtle">
                        Not enough yet
                      </Text>
                    )}
                  </View>
                ))}
            </Card>
          ) : null}
          {m.claims.length ? (
            <Card title="Taken">
              {m.claims.map((c) => (
                <View key={c.id} style={{ ...row, paddingVertical: 6 }}>
                  <Text style={{ flex: 1 }}>{c.name}</Text>
                  <Text variant="meta" tone="subtle">
                    {c.state === 'cancelled'
                      ? 'Cancelled'
                      : c.code
                        ? `${c.code}${c.codeUsed ? ', used' : ''}`
                        : c.state === 'ready'
                          ? 'To hand over'
                          : 'Handed over'}
                  </Text>
                </View>
              ))}
            </Card>
          ) : null}
          <Card title="History">
            {m.entries.map((e) => (
              <View key={e.id} style={{ ...row, paddingVertical: 6 }}>
                <View style={{ flex: 1 }}>
                  <Text>{e.text}</Text>
                  <Text variant="meta" tone="subtle">
                    {shortWhen(e.at)}
                    {e.byName ? `, ${e.byName}` : ''}
                  </Text>
                </View>
                <Text variant="label">
                  {e.points > 0 ? '+' : ''}
                  {n(e.points)}
                </Text>
              </View>
            ))}
            {!m.entries.length ? <Text tone="muted">Nothing yet.</Text> : null}
          </Card>
        </>
      )}
    </>
  );
}

function Feedback({ start, lit }: { start: FeedbackFilter; lit?: string }) {
  const act = useBusinessAct();
  const [filter, setFilter] = useState<FeedbackFilter>(start);
  const [doing, setDoing] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const d = useBusinessPath<FeedbackList>(`${L}/feedback?filter=${filter}`, ['loyalty']);
  const done = (a: FeedbackRow, on: boolean) =>
    void act('POST', `${L}/feedback/${a.id}/done`, { done: on, note: on ? note : '' }).then(() => {
      setDoing(null);
      setNote('');
      d.reload();
    }, fail);
  const list = [...(d.data?.answers ?? [])].sort((a, b) => Number(b.id === lit) - Number(a.id === lit)); // prettier-ignore
  return (
    <>
      <PillRow label="Which answers">
        {FEEDBACK_FILTERS.map((f) => (
          <Pill
            key={f}
            label={FEEDBACK_FILTER_LABELS[f]}
            on={filter === f}
            count={d.data?.counts[f]}
            onPress={() => setFilter(f)}
          />
        ))}
      </PillRow>
      {!d.data ? (
        <Text tone={d.error ? 'danger' : 'muted'}>{d.error ?? 'Loading…'}</Text>
      ) : !list.length ? (
        <Text tone="muted">{filter === 'open' ? 'Nothing to look after.' : 'No answers yet.'}</Text>
      ) : (
        list.map((a) => (
          <Card key={a.id}>
            <View style={row}>
              <Text variant="label" tone={a.low ? 'danger' : 'default'}>
                {a.score} of {a.question === 'csat' ? 5 : 10}
              </Text>
              <Text variant="label" style={{ flex: 1 }} numberOfLines={1}>
                {a.name || 'Without a name'}
              </Text>
              <Text variant="meta" tone="subtle">
                {shortWhen(a.at)}
              </Text>
            </View>
            <Text variant="meta" tone="subtle">
              {a.about === 'order' || a.about === 'page'
                ? a.what
                : `${FEEDBACK_ABOUT_LABELS[a.about]}: ${a.what}`}
              {a.staffName ? `, with ${a.staffName}` : ''}
            </Text>
            {a.comment ? <Text style={{ marginTop: space.sm }}>{a.comment}</Text> : null}
            {a.done ? (
              <Text variant="meta" tone="subtle" style={{ marginTop: space.sm }}>
                Looked after by {a.done.byName}
                {a.done.note ? `: ${a.done.note}` : ''}
              </Text>
            ) : doing === a.id ? (
              <View style={{ marginTop: space.sm, gap: space.sm }}>
                <FieldInput
                  label="What you did (optional)"
                  maxLength={500}
                  value={note}
                  onChangeText={setNote}
                />
                <View style={row}>
                  <SmallButton kind="primary" title="Save" onPress={() => done(a, true)} />
                  <SmallButton title="Not now" onPress={() => setDoing(null)} />
                </View>
              </View>
            ) : a.low ? (
              <View style={{ ...row, marginTop: space.sm }}>
                <SmallButton
                  title="Mark as looked after"
                  onPress={() => {
                    setNote('');
                    setDoing(a.id);
                  }}
                />
              </View>
            ) : null}
          </Card>
        ))
      )}
    </>
  );
}
