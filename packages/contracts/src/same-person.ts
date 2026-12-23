/**
 * One person = one chat (docs/unified-app.md → One chat per person).
 *
 * A colleague can reach you two ways: from your organization (a work DM) and from their linked
 * SampConnect Network identity (a Network DM). They are the same person, so the inbox folds the
 * two into one row: the work chat, with the Network chat's unread count, latest activity and
 * history attached. `colleagues` maps a colleague's Network user id to their work user id
 * (GET /v1/network/colleagues; only identities linked from your own organization, never a
 * guess by name or email).
 */

export interface PersonChatRef {
  space: 'work' | 'network';
  conversationId: string;
  kind: string;
  memberIds: readonly string[];
  /** Your user id in that account. */
  me: string;
  /** A Social group: the work group it belongs to (docs/messaging.md → Work and Social mode). */
  socialOf?: { conversationId: string } | null;
}

/**
 * The work user id of the colleague a 1:1 chat is with, or null (groups, outsiders, notes).
 * A work DM keys on the other member; a Network DM only when that member is a colleague.
 */
export function colleagueKey(
  c: PersonChatRef,
  colleagues: ReadonlyMap<string, string>,
): string | null {
  if (c.kind !== 'dm') return null;
  const others = c.memberIds.filter((id) => id !== c.me);
  if (others.length !== 1) return null;
  const other = others[0]!;
  if (c.space === 'work') return other;
  return colleagues.get(other) ?? null;
}

/** What a chat folds on: the colleague (1:1), or the work group (a group and its Social side). */
function foldKey(c: PersonChatRef, colleagues: ReadonlyMap<string, string>): string | null {
  if (c.kind !== 'group') return colleagueKey(c, colleagues);
  if (c.space === 'work') return `group:${c.conversationId}`;
  return c.socialOf ? `group:${c.socialOf.conversationId}` : null;
}

export interface FoldedChat<T> {
  /** The row shown: the work chat when there is one. */
  primary: T;
  /** The other chats with the same person (their Network chat), folded under it. */
  twins: T[];
}

/**
 * Folds chats with the same colleague into one row, keeping the input order of first
 * appearance. The work DM wins; without one, the first Network DM stands alone (opening it
 * starts the work chat, so the next time there is one).
 */
export function foldSamePerson<T>(
  rows: readonly T[],
  ref: (row: T) => PersonChatRef,
  colleagues: ReadonlyMap<string, string>,
): FoldedChat<T>[] {
  const out: FoldedChat<T>[] = [];
  const byPerson = new Map<string, FoldedChat<T>>();
  for (const row of rows) {
    const r = ref(row);
    const key = foldKey(r, colleagues);
    const known = key ? byPerson.get(key) : undefined;
    if (!key || !known) {
      const f: FoldedChat<T> = { primary: row, twins: [] };
      if (key) byPerson.set(key, f);
      out.push(f);
      continue;
    }
    if (r.space === 'work' && ref(known.primary).space !== 'work') {
      known.twins.unshift(known.primary);
      known.primary = row;
    } else known.twins.push(row);
  }
  return out;
}

/** The later of two ISO times (null counts as never). */
export function laterOf(a: string | null | undefined, b: string | null | undefined) {
  if (!a) return b ?? null;
  if (!b) return a;
  return a > b ? a : b;
}

/**
 * Names that appear on more than one person's row: those rows get a second line (company,
 * job title or @Connect ID) so two different people called the same are told apart.
 */
export function clashingNames(
  rows: readonly { title: string; personKey: string | null }[],
): Set<string> {
  const people = new Map<string, Set<string>>();
  for (const r of rows) {
    if (!r.personKey) continue;
    const name = r.title.trim().toLowerCase();
    if (!name) continue;
    const set = people.get(name) ?? new Set<string>();
    set.add(r.personKey);
    people.set(name, set);
  }
  return new Set([...people].filter(([, s]) => s.size > 1).map(([n]) => n));
}
