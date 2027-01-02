'use client';
import { AvatarNameBadge } from '@/components/avatar/status';
import { CompanyAppBadges } from '@/components/company-app-badges';
import * as React from 'react';
import { useCopyProtected } from '@/lib/copy-protection';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookUser,
  CheckSquare,
  Copy,
  ListChecks,
  Globe,
  Lock,
  MessageCircle,
  Phone,
  Search,
  Send,
  ShieldCheck,
  Square,
  Star,
  Undo2,
  UserMinus,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { SectionAmbientArt } from '../section/section-ambient';
import {
  CONTACT_FILTER_LABELS,
  contactCounts,
  contactFiltersFor,
  contactMatches,
  contactPhoneText,
  contactSourceText,
  filterContacts,
  groupContacts,
  splitPhone,
  type Contact,
  type ContactFilter,
  type ProfileAudience,
  type RemovedContact,
} from '@sampledge/contracts';
import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  StateView,
  Tooltip,
  cn,
  useToast,
  PersonLink,
} from '@sampledge/ui';
import { DeleteConfirm, useSelection } from './delete-confirm';
import { useContactSearch, useContacts, useOtherContacts } from '@/lib/contacts';
import { useAccountView } from '@/lib/auth';
import { useAccountEntry } from '@/lib/accounts';
import { useCalls } from '@/lib/calls';
import { Flag } from '../auth/country';
import { useProfileViewer } from '../profile/profile-viewer';
import { avatarUrl } from './helpers';
import { useCallChoices } from '@/lib/features';

const AUDIENCES: { id: ProfileAudience; label: string }[] = [
  { id: 'everyone', label: 'Everyone' },
  { id: 'connections', label: 'My contacts' },
  { id: 'nobody', label: 'Nobody' },
];

/**
 * Contacts (docs/contacts.md): everyone you know on SampConnect with their number (when they
 * share it), searchable by name, Connect ID or mobile number, with one-tap chat, voice and video.
 * Colleagues in a workspace; friends, connections, followers and following in the Network.
 */
export function ContactsScreen({
  onMessage,
  onCall,
  onOther,
}: {
  onMessage: (userId: string) => void;
  onCall: (userId: string, media: 'audio' | 'video') => void;
  /** A contact of your other account (one Contacts for both, docs/unified-app.md). */
  onOther?: (userId: string, action: 'message' | 'audio' | 'video') => void;
}) {
  const c = useContacts();
  const account = useAccountView();
  const otherContacts = useOtherContacts();
  const networkEntry = useAccountEntry(account.dual ? 'network' : null);
  const calls = useCalls();
  const callsOn = calls.config?.enabled !== false;
  const { openProfile } = useProfileViewer();
  const copyProtected = useCopyProtected();
  const { toast } = useToast();
  const [filter, setFilter] = React.useState<ContactFilter>('all');
  const [query, setQuery] = React.useState('');
  const q = query.trim();
  const search = useContactSearch(q, c.online && !!c.network);
  const listRef = React.useRef<HTMLDivElement>(null);
  // Remove people from your Contacts, one or many, with Restore (docs/delete-controls.md).
  const sel = useSelection<string>();
  const [confirmIds, setConfirmIds] = React.useState<string[] | null>(null);
  const [removing, setRemoving] = React.useState(false);
  const [removedOpen, setRemovedOpen] = React.useState(false);

  // Both accounts in one list: colleagues and people outside your company. A colleague who is
  // also in your network shows once, as a colleague.
  const externalIds = React.useMemo(() => {
    const ids = new Set<string>();
    const list = account.space === 'network' ? (c.contacts ?? []) : otherContacts;
    for (const x of list) if (!networkEntry?.colleagues.has(x.userId)) ids.add(x.userId);
    return ids;
  }, [account.space, c.contacts, otherContacts, networkEntry?.colleagues]);
  const otherIds = React.useMemo(
    () => new Set(otherContacts.map((x) => x.userId)),
    [otherContacts],
  );
  const all = React.useMemo(
    () =>
      [
        ...(c.contacts ?? []).filter(
          (x) =>
            account.space !== 'network' || !networkEntry?.colleagues.has(x.userId) || !account.dual,
        ),
        ...otherContacts.filter((x) => account.space === 'network' || externalIds.has(x.userId)),
      ].sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [c.contacts, otherContacts, externalIds, account.space, account.dual, networkEntry?.colleagues],
  );
  const counts = React.useMemo(() => contactCounts(all), [all]);
  const shown = React.useMemo(
    () => filterContacts(all, filter).filter((x) => contactMatches(x, q)),
    [all, filter, q],
  );
  const groups = React.useMemo(() => groupContacts(shown), [shown]);
  const favourites = React.useMemo(() => all.filter((x) => x.favourite), [all]);
  const discover = search.result?.discover ?? [];
  const typedNumber = search.result?.phone ?? null;
  const filters = contactFiltersFor(!!c.network);

  const call = (x: Contact, media: 'audio' | 'video') => {
    if (!c.online) return toast({ title: 'Calls need a connection', tone: 'danger' });
    if (otherIds.has(x.userId)) return onOther?.(x.userId, media);
    onCall(x.userId, media);
  };
  const message = (x: Contact) =>
    otherIds.has(x.userId) ? onOther?.(x.userId, 'message') : onMessage(x.userId);
  /** Only this account's own contacts can be removed here (the other account has its own list). */
  const removable = (x: Contact) => !otherIds.has(x.userId);
  const confirmName =
    confirmIds?.length === 1 ? all.find((x) => x.userId === confirmIds[0])?.displayName : null;
  const doRemove = async () => {
    if (!confirmIds) return;
    if (!c.online) {
      toast({ title: 'Removing contacts needs a connection', tone: 'danger' });
      return;
    }
    setRemoving(true);
    try {
      const ids = [...confirmIds];
      for (let i = 0; i < ids.length; i += 500) await c.remove(ids.slice(i, i + 500));
      sel.stop();
      toast({
        title: ids.length === 1 ? 'Removed from Contacts' : `${ids.length} people removed`,
        description: 'Find them under Removed to put them back.',
        action: { label: 'Undo', onClick: () => void c.restore(ids) },
      });
    } catch (e) {
      toast({ title: 'Couldn’t remove', description: (e as Error).message, tone: 'danger' });
    } finally {
      setRemoving(false);
      setConfirmIds(null);
    }
  };

  const jump = (letter: string) =>
    listRef.current
      ?.querySelector(`[data-letter="${letter}"]`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <main className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0">
      {/* Hero */}
      <header className="relative isolate shrink-0 overflow-hidden border-b border-border">
        <div aria-hidden className="sc-hero-bg" />
        <SectionAmbientArt section="contacts" onHero />
        {/* One slim row (two on a phone): the filters below carry the counts. */}
        <div className="sc-hero-text relative mx-auto flex max-w-4xl flex-col gap-2 px-4 py-2.5 text-white sm:flex-row sm:items-center sm:gap-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5 sm:flex-1">
            <span className="sc-glass-tile flex size-8 shrink-0 items-center justify-center rounded-lg">
              <BookUser className="size-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <h1 className="truncate font-display text-h3 leading-tight">Contacts</h1>
              <p className="truncate text-meta leading-tight text-white/85">
                {c.contacts
                  ? `${counts.all} ${counts.all === 1 ? 'person' : 'people'} · ${counts.withPhone} with a number`
                  : 'Everyone you know on SampConnect'}
              </p>
            </div>
          </div>
          <label className="relative block sm:w-[min(24rem,50%)]">
            <span className="sr-only">Search contacts</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              data-shortcut="app.findHere"
              placeholder={
                c.network
                  ? 'Search by name, Connect ID or mobile number'
                  : 'Search colleagues by name or mobile number'
              }
              className="h-9 w-full rounded-lg border-0 bg-surface pl-9 pr-9 text-label font-normal text-text shadow-md placeholder:text-text-subtle focus:outline-none focus:ring-2 focus:ring-white/70"
            />
            {query ? (
              <button
                aria-label="Clear search"
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-text-subtle hover:text-text"
              >
                <X className="size-4" />
              </button>
            ) : null}
          </label>
        </div>
      </header>

      <div className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-2.5 sm:px-6">
        <div role="tablist" className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto scroll-fade-x">
          {filters.map((f) => (
            <button
              key={f}
              role="tab"
              aria-selected={filter === f}
              onClick={() => setFilter(f)}
              className={cn(
                'flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1 text-meta font-medium transition-colors',
                filter === f
                  ? 'border-accent bg-accent text-accent-fg shadow-[0_6px_16px_-8px_var(--sec-glow)]'
                  : 'border-border bg-surface text-text-muted hover:text-text',
              )}
            >
              {f === 'favourites' ? <Star className="size-3.5" aria-hidden /> : null}
              {CONTACT_FILTER_LABELS[f]}
              <span
                className={cn('text-[11px]', filter === f ? 'text-white/80' : 'text-text-subtle')}
              >
                {counts[f]}
              </span>
            </button>
          ))}
        </div>
        <Button
          variant={sel.on ? 'secondary' : 'ghost'}
          size="sm"
          disabled={!c.contacts?.length || !c.online}
          onClick={() => (sel.on ? sel.stop() : sel.start())}
          data-testid="contacts-select"
        >
          <ListChecks />
          <span className="hidden sm:inline">{sel.on ? 'Done' : 'Select'}</span>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={!c.online}
          onClick={() => setRemovedOpen(true)}
          data-testid="contacts-removed"
        >
          <Undo2 />
          <span className="hidden sm:inline">Removed</span>
        </Button>
      </div>

      {sel.on ? (
        <div
          data-testid="contacts-bulk-bar"
          className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-surface px-4 py-2 sm:px-6"
        >
          <Button
            variant="ghost"
            size="sm"
            onClick={() => sel.setAll(shown.filter(removable).map((x) => x.userId))}
          >
            <CheckSquare /> Select all
          </Button>
          <span className="text-meta text-text-muted">{sel.count} selected</span>
          <Button
            className="ml-auto"
            variant="danger"
            size="sm"
            disabled={sel.count === 0}
            onClick={() => setConfirmIds([...sel.ids])}
            data-testid="contacts-remove-selected"
          >
            <UserMinus /> Remove {sel.count || ''}
          </Button>
        </div>
      ) : null}

      <DeleteConfirm
        open={!!confirmIds}
        action="remove"
        count={confirmIds?.length ?? 0}
        singular="contact"
        title={confirmName ? `Remove ${confirmName} from Contacts?` : undefined}
        details={[
          'Only your Contacts list changes. They are not told, and your chats, calls, connections and follows stay as they are.',
          'Put them back any time from Removed.',
        ]}
        busy={removing}
        onCancel={() => setConfirmIds(null)}
        onConfirm={() => void doRemove()}
        testId="contacts-remove-confirm"
      />
      <RemovedContactsDialog
        open={removedOpen}
        onClose={() => setRemovedOpen(false)}
        load={c.listRemoved}
        restore={c.restore}
      />

      {!c.online ? (
        <p className="border-b border-border bg-warning/10 px-4 py-2 text-meta text-warning sm:px-6">
          You’re offline. Showing contacts from your last connection
          {c.queued
            ? `; ${c.queued} change${c.queued > 1 ? 's' : ''} will be sent when you’re back`
            : ''}
          .
        </p>
      ) : null}

      <div className="relative flex min-h-0 flex-1">
        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto">
          {c.contacts === null ? (
            <StateView state={c.online ? 'loading' : 'offline'} />
          ) : (
            <div className="mx-auto max-w-4xl px-2 py-3 sm:px-4">
              {!q && filter === 'all' && c.me ? (
                <MyNumberCard
                  me={c.me}
                  network={!!c.network}
                  online={c.online}
                  onAudience={(a) =>
                    void c.setPhoneAudience(a).catch((e: Error) =>
                      toast({
                        title: 'Couldn’t change that',
                        description: e.message,
                        tone: 'danger',
                      }),
                    )
                  }
                  onFindable={(v) =>
                    void c.setFindableByPhone(v).catch((e: Error) =>
                      toast({
                        title: 'Couldn’t change that',
                        description: e.message,
                        tone: 'danger',
                      }),
                    )
                  }
                />
              ) : null}

              {!q && filter === 'all' && favourites.length ? (
                <section aria-label="Favourites" className="mb-4 px-3">
                  <h2 className="flex items-center gap-1.5 pb-2 text-overline uppercase text-text-subtle">
                    <Star className="size-3.5 fill-amber-400 text-amber-400" aria-hidden />
                    Favourites
                  </h2>
                  <div className="flex gap-4 overflow-x-auto pb-1 scroll-fade-x">
                    {favourites.map((x) => (
                      <div
                        key={x.userId}
                        className="group flex w-[76px] shrink-0 flex-col items-center gap-1.5"
                      >
                        <button
                          onClick={() =>
                            x.canMessage && callsOn ? call(x, 'audio') : openProfile(x.userId)
                          }
                          aria-label={x.canMessage ? `Voice call ${x.displayName}` : x.displayName}
                          className="relative rounded-full ring-[3px] ring-[color:var(--sec-line)] ring-offset-2 ring-offset-bg transition group-hover:ring-accent"
                        >
                          <Avatar
                            name={x.displayName}
                            src={avatarUrl(x.avatarUrl)}
                            userId={x.userId}
                            size="lg"
                          />
                          {x.canMessage ? (
                            <span className="absolute -bottom-1 -right-1 flex size-6 items-center justify-center rounded-full border-2 border-bg bg-emerald-500 text-white">
                              <Phone className="size-3" />
                            </span>
                          ) : null}
                        </button>
                        <span className="w-full truncate text-center text-meta text-text">
                          {x.displayName.split(' ')[0]}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}

              {shown.length === 0 && !discover.length ? (
                <StateView
                  state="empty"
                  title={
                    q
                      ? 'No one matches'
                      : all.length
                        ? 'No one here yet'
                        : 'Your contacts will show here'
                  }
                  description={
                    q
                      ? typedNumber
                        ? 'Nobody you know has this number, and nobody on SampConnect lets this number find them.'
                        : 'Try a name, a Connect ID or a mobile number.'
                      : c.network
                        ? 'Connect with friends, follow people or let them follow you, and they appear here with their numbers.'
                        : 'Your colleagues appear here once they join your organization.'
                  }
                />
              ) : null}

              {groups.map((g) => (
                <section key={g.letter} data-letter={g.letter} className="mb-2 scroll-mt-2">
                  <h2 className="sticky top-0 z-[1] bg-bg/90 px-3 py-1 text-label font-semibold text-accent backdrop-blur">
                    {g.letter}
                  </h2>
                  <ul className="flex flex-col">
                    <AnimatePresence initial={false}>
                      {g.contacts.map((x) => (
                        <motion.li
                          key={x.userId}
                          layout
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                        >
                          <ContactRow
                            c={x}
                            callsOn={callsOn}
                            selected={sel.on && removable(x) ? sel.has(x.userId) : undefined}
                            onSelect={() => sel.toggle(x.userId)}
                            onRemove={removable(x) ? () => setConfirmIds([x.userId]) : undefined}
                            external={account.dual && externalIds.has(x.userId)}
                            onOpen={() =>
                              otherIds.has(x.userId) ? message(x) : openProfile(x.userId)
                            }
                            onMessage={() => message(x)}
                            onCall={(m) => call(x, m)}
                            onStar={
                              otherIds.has(x.userId)
                                ? undefined
                                : () => void c.setFavourite(x.userId, !x.favourite)
                            }
                            onCopy={
                              copyProtected
                                ? undefined
                                : () => {
                                    if (!x.phone) return;
                                    void navigator.clipboard?.writeText(x.phone);
                                    toast({
                                      title: 'Number copied',
                                      description: contactPhoneText(x.phone),
                                    });
                                  }
                            }
                          />
                        </motion.li>
                      ))}
                    </AnimatePresence>
                  </ul>
                </section>
              ))}

              {q && discover.length ? (
                <section aria-label="On SampConnect" className="mt-4">
                  <h2 className="flex items-center gap-1.5 px-3 py-1 text-overline uppercase text-text-subtle">
                    <Globe className="size-3.5" aria-hidden /> More people on SampConnect
                  </h2>
                  <ul>
                    {discover.map((x) => (
                      <li key={x.userId}>
                        <ContactRow
                          c={x}
                          callsOn={callsOn}
                          onOpen={() => openProfile(x.userId)}
                          onMessage={() => onMessage(x.userId)}
                          onCall={(m) => call(x, m)}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {q && typedNumber && !discover.length && !shown.length && c.network ? (
                <div className="mx-3 mt-2 flex items-center gap-3 rounded-2xl border border-dashed border-accent/50 bg-accent-soft p-4">
                  <span className="flex size-10 items-center justify-center rounded-full bg-accent text-accent-fg">
                    <Send className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-label text-text">Invite {contactPhoneText(typedNumber)}</p>
                    <p className="text-meta text-text-muted">
                      Send them a link to join you on SampConnect.
                    </p>
                  </div>
                  <Button asChild size="sm">
                    <a
                      href={`sms:${typedNumber}?&body=${encodeURIComponent(
                        `Join me on SampConnect: ${typeof window !== 'undefined' ? window.location.origin : ''}/signup`,
                      )}`}
                    >
                      Invite
                    </a>
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </div>

        {groups.length > 6 ? (
          <nav
            aria-label="Jump to letter"
            className="hidden flex-col items-center justify-center gap-0.5 pr-2 sm:flex"
          >
            {groups.map((g) => (
              <button
                key={g.letter}
                onClick={() => jump(g.letter)}
                className="rounded px-1 text-[11px] font-semibold text-accent hover:bg-accent-soft"
              >
                {g.letter}
              </button>
            ))}
          </nav>
        ) : null}
      </div>
    </main>
  );
}

function PhoneLine({ phone }: { phone: string }) {
  const country = splitPhone(phone).country;
  return (
    <span className="inline-flex items-center gap-1.5 font-medium tabular-nums text-text">
      {country ? <Flag code={country} className="h-3 w-4 rounded-[2px]" /> : null}
      {contactPhoneText(phone)}
    </span>
  );
}

function ContactRow({
  c,
  callsOn,
  onOpen,
  onMessage,
  onCall,
  onStar,
  onCopy,
  onRemove,
  selected,
  onSelect,
  external = false,
}: {
  c: Contact;
  callsOn: boolean;
  /** Remove from your Contacts (asks first). */
  onRemove?: () => void;
  /** Select mode: whether this row is ticked (undefined = not selectable). */
  selected?: boolean;
  onSelect?: () => void;
  /** Someone outside your company (labelled External). */
  external?: boolean;
  onOpen: () => void;
  onMessage: () => void;
  onCall: (media: 'audio' | 'video') => void;
  onStar?: () => void;
  onCopy?: () => void;
}) {
  const choices = useCallChoices();
  const sub = c.sources.includes('colleague')
    ? [c.headline, c.department].filter(Boolean).join(' · ') || 'Colleague'
    : contactSourceText(c) || c.headline || '';
  return (
    <div className="group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-surface-raised">
      {selected !== undefined ? (
        <button
          type="button"
          onClick={onSelect}
          aria-label={selected ? `Unselect ${c.displayName}` : `Select ${c.displayName}`}
          aria-pressed={selected}
          className="grid size-8 shrink-0 place-items-center rounded-md text-accent"
        >
          {selected ? (
            <CheckSquare className="size-4" />
          ) : (
            <Square className="size-4 text-text-muted" />
          )}
        </button>
      ) : null}
      <button
        onClick={onOpen}
        className="shrink-0 rounded-full"
        aria-label={`Open ${c.displayName}’s profile`}
      >
        <Avatar name={c.displayName} src={avatarUrl(c.avatarUrl)} userId={c.userId} size="md" />
      </button>
      <button onClick={onOpen} className="min-w-0 flex-1 text-left">
        <p className="flex items-center gap-1.5 truncate text-label text-text">
          <span className="truncate">
            <PersonLink userId={c.userId} name={c.displayName} />
          </span>
          <AvatarNameBadge userId={c.userId} />
          <CompanyAppBadges userId={c.userId} />
          {external ? (
            <span className="shrink-0 rounded-full bg-[color-mix(in_oklab,#F59E0B_22%,transparent)] px-1.5 text-[10px] font-semibold leading-4 text-text">
              External
            </span>
          ) : null}
          {c.mood ? <span aria-label={c.mood.text ?? 'Mood'}>{c.mood.emoji}</span> : null}
          {c.favourite ? (
            <Star
              className="size-3 shrink-0 fill-amber-400 text-amber-400"
              aria-label="Favourite"
            />
          ) : null}
        </p>
        <p className="flex flex-wrap items-center gap-x-2 text-meta text-text-muted">
          {c.phone ? (
            <PhoneLine phone={c.phone} />
          ) : c.phoneHidden ? (
            <span className="inline-flex items-center gap-1 text-text-subtle">
              <Lock className="size-3" aria-hidden /> Number private
            </span>
          ) : (
            <span className="text-text-subtle">No number</span>
          )}
          {sub ? <span className="truncate">· {sub}</span> : null}
          {c.handle ? (
            <span className="hidden truncate text-text-subtle md:inline">@{c.handle}</span>
          ) : null}
        </p>
      </button>
      <div className="flex shrink-0 items-center gap-1">
        {onStar ? (
          <Tooltip content={c.favourite ? 'Remove from favourites' : 'Add to favourites'}>
            <button
              onClick={onStar}
              aria-pressed={c.favourite}
              aria-label={c.favourite ? 'Remove from favourites' : 'Add to favourites'}
              className="hidden rounded-full p-2 text-text-subtle hover:bg-amber-400/10 hover:text-amber-500 group-hover:block aria-pressed:block aria-pressed:text-amber-500"
            >
              <Star className={cn('size-4', c.favourite && 'fill-amber-400')} />
            </button>
          </Tooltip>
        ) : null}
        {c.phone && onCopy ? (
          <Tooltip content="Copy number">
            <button
              onClick={onCopy}
              aria-label="Copy number"
              className="hidden rounded-full p-2 text-text-subtle hover:bg-surface hover:text-text group-hover:block"
            >
              <Copy className="size-4" />
            </button>
          </Tooltip>
        ) : null}
        {onRemove && selected === undefined ? (
          <Tooltip content="Remove from Contacts">
            <button
              onClick={onRemove}
              aria-label={`Remove ${c.displayName} from Contacts`}
              className="hidden rounded-full p-2 text-text-subtle hover:bg-danger/10 hover:text-danger group-hover:block focus-visible:block"
            >
              <UserMinus className="size-4" />
            </button>
          </Tooltip>
        ) : null}
        {c.canMessage ? (
          <>
            <RoundAction
              label={`Chat with ${c.displayName}`}
              onClick={onMessage}
              className="bg-gradient-to-br from-emerald-500 to-emerald-700 text-white shadow-sm hover:brightness-110"
            >
              <MessageCircle className="size-4" />
            </RoundAction>
            {choices.voice ? (
              <RoundAction
                label={`Voice call ${c.displayName}`}
                onClick={() => onCall('audio')}
                disabled={!callsOn}
                className="bg-gradient-to-br from-emerald-400 to-green-600 text-white shadow-sm hover:brightness-110"
              >
                <Phone className="size-4" />
              </RoundAction>
            ) : null}
            {choices.video ? (
              <RoundAction
                label={`Video call ${c.displayName}`}
                onClick={() => onCall('video')}
                disabled={!callsOn}
                className="bg-gradient-to-br from-orange-500 to-orange-700 text-white shadow-sm hover:brightness-110"
              >
                <Video className="size-4" />
              </RoundAction>
            ) : null}
          </>
        ) : c.pending ? (
          <span className="rounded-full bg-surface px-3 py-1 text-meta text-text-muted">
            {c.pending === 'outgoing' ? 'Requested' : 'Wants to connect'}
          </span>
        ) : c.canConnect ? (
          <Button size="sm" variant="secondary" onClick={onOpen}>
            <UserPlus /> Connect
          </Button>
        ) : (
          <span className="hidden items-center gap-1 text-meta text-text-subtle sm:inline-flex">
            <Users className="size-3.5" /> Connect to chat
          </span>
        )}
      </div>
    </div>
  );
}

function RoundAction({
  label,
  onClick,
  disabled,
  className,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  className: string;
  children: React.ReactNode;
}) {
  return (
    <Tooltip content={label}>
      <button
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        className={cn(
          'flex size-9 items-center justify-center rounded-full transition-colors disabled:pointer-events-none disabled:opacity-40',
          className,
        )}
      >
        {children}
      </button>
    </Tooltip>
  );
}

function MyNumberCard({
  me,
  network,
  online,
  onAudience,
  onFindable,
}: {
  me: NonNullable<ReturnType<typeof useContacts>['me']>;
  network: boolean;
  online: boolean;
  onAudience: (a: ProfileAudience) => void;
  onFindable: (v: boolean) => void;
}) {
  const { editProfile } = useProfileViewer();
  // The finer choices of Profile privacy & visibility, on these three buttons.
  const phoneAudience =
    me.phoneAudience === 'hidden'
      ? 'nobody'
      : me.phoneAudience === 'members'
        ? 'everyone'
        : me.phoneAudience;
  return (
    <section
      aria-label="Your number"
      className="mx-3 mb-4 overflow-hidden rounded-2xl border border-border bg-surface shadow-sm"
    >
      <div className="flex flex-wrap items-center gap-3 p-4">
        <span className="sc-icon3d" style={{ width: 40, height: 40 }}>
          <Phone className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-overline uppercase text-text-subtle">Your number</p>
          {me.phone ? (
            <PhoneLine phone={me.phone} />
          ) : (
            <p className="text-label text-text">
              Add your mobile number so your contacts can reach you
            </p>
          )}
        </div>
        <Button size="sm" variant="secondary" onClick={() => editProfile('contact')}>
          {me.phone ? 'Change' : 'Add number'}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border bg-surface-raised/50 px-4 py-3">
        <span className="flex items-center gap-1.5 text-meta text-text-muted">
          <ShieldCheck className="size-3.5 text-accent" /> Who sees it
        </span>
        <div role="radiogroup" aria-label="Who sees your number" className="flex gap-1">
          {AUDIENCES.map((a) => (
            <button
              key={a.id}
              role="radio"
              aria-checked={phoneAudience === a.id}
              disabled={!online}
              onClick={() => onAudience(a.id)}
              className={cn(
                'rounded-full px-3 py-1 text-meta transition-colors disabled:opacity-50',
                phoneAudience === a.id
                  ? 'bg-accent text-accent-fg'
                  : 'bg-surface text-text-muted hover:text-text',
              )}
            >
              {network && a.id === 'connections'
                ? 'Connections'
                : a.id === 'connections'
                  ? 'Colleagues'
                  : a.label}
            </button>
          ))}
        </div>
        {network && me.findableByPhone !== null ? (
          <label className="ml-auto flex cursor-pointer items-center gap-2 text-meta text-text">
            <input
              type="checkbox"
              className="size-4 accent-[var(--sc-color-accent)]"
              checked={me.findableByPhone}
              disabled={!online}
              onChange={(e) => onFindable(e.target.checked)}
            />
            Let people who have my number find me
          </label>
        ) : null}
      </div>
    </section>
  );
}

/** People you removed from Contacts, with Restore (docs/delete-controls.md). */
function RemovedContactsDialog({
  open,
  onClose,
  load,
  restore,
}: {
  open: boolean;
  onClose: () => void;
  load: () => Promise<{ people: RemovedContact[] }>;
  restore: (userIds: string[]) => Promise<{ restored: number }>;
}) {
  const { toast } = useToast();
  const [people, setPeople] = React.useState<RemovedContact[] | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!open) return;
    setPeople(null);
    load()
      .then((r) => setPeople(r.people))
      .catch((e: Error) => {
        setPeople([]);
        toast({ title: 'Couldn’t load', description: e.message, tone: 'danger' });
      });
  }, [open, load, toast]);
  const put = async (ids: string[], key: string) => {
    setBusy(key);
    try {
      const r = await restore(ids);
      setPeople((cur) => (cur ?? []).filter((p) => !ids.includes(p.userId)));
      toast({
        title: r.restored === 1 ? 'Back in your Contacts' : `${r.restored} people back in Contacts`,
      });
    } catch (e) {
      toast({ title: 'Couldn’t restore', description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Removed contacts"
        description="People you took out of your Contacts. Restore puts them back on all your devices."
        className="w-[min(480px,calc(100vw-2rem))]"
      >
        <div data-testid="contacts-removed-list" className="flex flex-col gap-3">
          {people === null ? (
            <StateView state="loading" />
          ) : people.length === 0 ? (
            <p className="py-6 text-center text-label text-text-muted">
              You haven’t removed anyone.
            </p>
          ) : (
            <>
              <ul className="flex max-h-[50vh] flex-col overflow-y-auto">
                {people.map((p) => (
                  <li key={p.userId} className="flex items-center gap-3 rounded-xl px-2 py-2">
                    <Avatar
                      name={p.displayName}
                      src={avatarUrl(p.avatarUrl)}
                      userId={p.userId}
                      size="md"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-label text-text">{p.displayName}</p>
                      {p.handle ? (
                        <p className="truncate text-meta text-text-subtle">@{p.handle}</p>
                      ) : null}
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={busy === p.userId}
                      disabled={!!busy}
                      onClick={() => void put([p.userId], p.userId)}
                    >
                      <Undo2 /> Restore
                    </Button>
                  </li>
                ))}
              </ul>
              {people.length > 1 ? (
                <div className="flex justify-end">
                  <Button
                    loading={busy === 'all'}
                    disabled={!!busy}
                    onClick={() =>
                      void put(
                        people.map((p) => p.userId),
                        'all',
                      )
                    }
                  >
                    Restore all {people.length}
                  </Button>
                </div>
              ) : null}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
