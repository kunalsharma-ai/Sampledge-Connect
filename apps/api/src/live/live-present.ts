import {
  LIVE_MOD_RIGHT_IDS,
  liveBattleWinner,
  type LiveBattle,
  type LiveComment,
  type LiveMe,
  type LiveModRight,
  type LivePoll,
  type LiveQuestion,
  type LiveStagePerson,
  type LiveStatus,
} from '@sampledge/contracts';
import type {
  LivePollDoc,
  LiveQuestionDoc,
  LiveSessionDoc,
  LiveViewerDoc,
} from '../database/documents.js';
import type { ScopedDb } from '../database/tenant-db.js';
import { toPerson } from '../network/network.service.js';

/** How what is on screen in a broadcast is shown to the apps (docs/vibelive.md). */

export type StatusExtras = Pick<
  LiveStatus,
  'pinned' | 'stage' | 'question' | 'poll' | 'battle' | 'recording'
>;
export const NO_EXTRAS: StatusExtras = {
  pinned: null,
  stage: [],
  question: null,
  poll: null,
  battle: null,
  recording: null,
};

const people = async (net: ScopedDb, ids: string[]) =>
  new Map(
    ids.length
      ? (await net.network_profiles.find({ userId: { $in: [...new Set(ids)] } }).toArray()).map(
          (p) => [p.userId, toPerson(p)],
        )
      : [],
  );

/** What somebody may manage: everything for the host and co-hosts. */
export function rightsOf(l: LiveSessionDoc, userId: string): LiveModRight[] {
  if (l.hostId === userId || l.stage.some((s) => s.userId === userId && s.cohost))
    return [...LIVE_MOD_RIGHT_IDS];
  return l.moderators.find((m) => m.userId === userId)?.rights ?? [];
}

export function toQuestion(
  q: LiveQuestionDoc,
  author: LiveQuestion['author'],
  l: Pick<LiveSessionDoc, 'questionId'>,
  me: { userId: string; voted: boolean } | null,
): LiveQuestion {
  return {
    questionId: q._id,
    text: q.text,
    author: q.anonymous ? null : author,
    mine: q.userId === me?.userId,
    votes: q.votes,
    voted: !!me?.voted,
    state: q.state,
    pinned: l.questionId === q._id && q.state !== 'answering',
    createdAt: q.createdAt.toISOString(),
  };
}

async function toPoll(net: ScopedDb, p: LivePollDoc): Promise<LivePoll> {
  const leaders =
    p.kind === 'quiz' && !p.open
      ? await net.live_votes
          .aggregate<{ _id: string; n: number }>([
            { $match: { liveId: p.liveId, right: true } },
            { $group: { _id: '$userId', n: { $sum: 1 } } },
            { $sort: { n: -1, _id: 1 } },
            { $limit: 5 },
          ])
          .toArray()
      : [];
  const who = await people(
    net,
    leaders.map((x) => x._id),
  );
  return {
    pollId: p._id,
    kind: p.kind,
    question: p.question,
    options: p.options,
    multiple: p.multiple,
    voters: p.voters,
    open: p.open,
    endsAt: p.endsAt?.toISOString() ?? null,
    correct: p.open ? null : p.correct,
    leaders: leaders.flatMap((x) => {
      const person = who.get(x._id);
      return person ? [{ person, right: x.n }] : [];
    }),
    createdAt: p.createdAt.toISOString(),
  };
}

export async function extrasOf(
  net: ScopedDb,
  l: LiveSessionDoc,
  pinned: LiveComment | null,
): Promise<StatusExtras> {
  const [q, p] = await Promise.all([
    l.questionId ? net.live_questions.findOne({ _id: l.questionId }) : null,
    l.pollId ? net.live_polls.findOne({ _id: l.pollId }) : null,
  ]);
  const b = l.battle;
  const who = await people(net, [
    ...l.stage.map((s) => s.userId),
    ...(b?.sides.map((s) => s.id) ?? []),
    ...(q && !q.anonymous ? [q.userId] : []),
    ...(l.recording?.refused ?? []),
  ]);
  const name = (id: string) => who.get(id)?.displayName ?? 'A guest';
  const side = (i: 0 | 1) => {
    const s = b!.sides[i]!;
    return { person: who.get(s.id)!, votes: s.votes, points: s.points };
  };
  const round = b?.open && b.roundEndsAt ? b.rounds[b.round] : undefined;
  const battle: LiveBattle | null =
    b && b.sides.every((s) => who.has(s.id))
      ? {
          battleId: b.id,
          mode: b.mode,
          topic: b.topic,
          sides: [side(0), side(1)],
          open: b.open,
          endsAt: b.endsAt.toISOString(),
          round: round
            ? {
                n: b.round + 1,
                of: b.rounds.length,
                question: round.q,
                options: round.options,
                endsAt: b.roundEndsAt!.toISOString(),
                answered: Object.keys(b.answers),
              }
            : null,
          last: b.last,
          winnerId: b.open ? null : liveBattleWinner(b),
        }
      : null;
  return {
    pinned,
    stage: l.stage.flatMap((s): LiveStagePerson[] => {
      const person = who.get(s.userId);
      return person
        ? [
            {
              person,
              cohost: s.cohost,
              mic: s.mic,
              cam: s.cam,
              screen: s.screen,
              joinedAt: s.at.toISOString(),
              until: s.until?.toISOString() ?? null,
            },
          ]
        : [];
    }),
    question: q && q.state !== 'hidden' ? toQuestion(q, who.get(q.userId) ?? null, l, null) : null,
    poll: p ? await toPoll(net, p) : null,
    battle,
    recording: l.recording
      ? {
          state: l.recording.state,
          since: l.recording.since?.toISOString() ?? null,
          waitingFor: l.stage
            .filter((s) => !s.consent && !l.recording!.refused.includes(s.userId))
            .map((s) => name(s.userId)),
          refused: l.recording.refused.map(name),
        }
      : null,
  };
}

/** What is only this person's: role, place on screen, their votes. */
export async function meOf(
  net: ScopedDb,
  l: LiveSessionDoc,
  userId: string,
  mine: LiveViewerDoc | null,
): Promise<LiveMe> {
  const on = l.stage.find((s) => s.userId === userId);
  const topics = [l.pollId, l.battle?.id].filter((x): x is string => !!x);
  const [votes, registered] = await Promise.all([
    topics.length ? net.live_votes.find({ topic: { $in: topics }, userId }).toArray() : [],
    l.registeredOnly && l.eventId && l.hostId !== userId
      ? net.live_event_people.findOne({ eventId: l.eventId, userId, going: true })
      : true,
  ]);
  const poll = votes.find((v) => v.topic === l.pollId);
  const battle = votes.find((v) => v.topic === l.battle?.id);
  return {
    rights: rightsOf(l, userId),
    cohost: !!on?.cohost,
    guest: on ? 'on' : (mine?.guest ?? 'none') === 'on' ? 'none' : (mine?.guest ?? 'none'),
    spotlightSeconds: mine?.guest === 'invited' ? (mine.spotlightSeconds ?? null) : null,
    poll: poll ? { pollId: poll.topic, choices: poll.choices } : null,
    battle: battle?.choice ? { battleId: battle.topic, userId: battle.choice } : null,
    consentAsked:
      !!on &&
      !on.consent &&
      l.recording?.state === 'asking' &&
      !l.recording.refused.includes(userId),
    registerFor: registered ? null : l.eventId,
  };
}
