'use client';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookUser,
  Copy,
  Globe,
  Lock,
  MessageCircle,
  Phone,
  Search,
  Send,
  ShieldCheck,
  Star,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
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
} from '@sampledge/contracts';
import { Avatar, Button, StateView, Tooltip, cn, useToast } from '@sampledge/ui';
import { useContactSearch, useContacts } from '@/lib/contacts';
import { useCalls } from '@/lib/calls';
import { Flag } from '../auth/country';
import { useProfileViewer } from '../profile/profile-viewer';
import { avatarUrl } from './helpers';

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
}: {
  onMessage: (userId: string) => void;
  onCall: (userId: string, media: 'audio' | 'video') => void;
}) {
  const c = useContacts();
  const calls = useCalls();
  const callsOn = calls.config?.enabled !== false;
  const { openProfile } = useProfileViewer();
  const { toast } = useToast();
  const [filter, setFilter] = React.useState<ContactFilter>('all');
  const [query, setQuery] = React.useState('');
  const q = query.trim();
  const search = useContactSearch(q, c.online && !!c.network);
  const listRef = React.useRef<HTMLDivElement>(null);

  const all = c.contacts ?? [];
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
    onCall(x.userId, media);
  };

  const jump = (letter: string) =>
    listRef.current
      ?.querySelector(`[data-letter="${letter}"]`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <main className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0">
      {/* Hero */}
      <header className="relative shrink-0 overflow-hidden border-b border-border">
        <div
          aria-hidden
          className="absolute inset-0 bg-gradient-to-br from-emerald-500 via-teal-600 to-cyan-700"
        />
        <div
          aria-hidden
          className="absolute -right-16 -top-20 size-64 rounded-full bg-white/10 blur-2xl"
        />
        <div
          aria-hidden
          className="absolute -bottom-24 left-1/3 size-72 rounded-full bg-amber-300/20 blur-3xl"
        />
        <div className="relative mx-auto flex max-w-4xl flex-col gap-4 px-4 py-5 text-white sm:px-6">
          <div className="flex items-center gap-3">
            <span className="flex size-11 items-center justify-center rounded-2xl bg-white/15 shadow-lg ring-1 ring-white/25 backdrop-blur">
              <BookUser className="size-6" aria-hidden />
            </span>
            <div className="min-w-0">
              <h1 className="font-display text-h2 leading-tight">Contacts</h1>
              <p className="text-meta text-white/80">
                {c.contacts
                  ? `${counts.all} ${counts.all === 1 ? 'person' : 'people'} · ${counts.withPhone} with a number`
                  : 'Everyone you know on SampConnect'}
              </p>
            </div>
            {c.network ? (
              <div className="ml-auto hidden gap-2 sm:flex">
                <Stat label="Friends" value={counts.friends} />
                <Stat label="Connections" value={counts.connections} />
                <Stat label="Followers" value={counts.followers} />
              </div>
            ) : null}
          </div>
          <label className="relative block">
            <span className="sr-only">Search contacts</span>
            <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                c.network
                  ? 'Search by name, Connect ID or mobile number'
                  : 'Search colleagues by name or mobile number'
              }
              className="h-12 w-full rounded-2xl border-0 bg-surface pl-11 pr-10 text-body text-text shadow-xl placeholder:text-text-subtle focus:outline-none focus:ring-4 focus:ring-white/40"
            />
            {query ? (
              <button
                aria-label="Clear search"
                onClick={() => setQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-text-subtle hover:text-text"
              >
                <X className="size-4" />
              </button>
            ) : null}
          </label>
        </div>
      </header>

      <div
        role="tablist"
        className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-border px-4 py-2.5 sm:px-6"
      >
        {filters.map((f) => (
          <button
            key={f}
            role="tab"
            aria-selected={filter === f}
            onClick={() => setFilter(f)}
            className={cn(
              'flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1 text-meta font-medium transition-colors',
              filter === f
                ? 'border-emerald-600 bg-emerald-600 text-white'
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
                    void c
                      .setPhoneAudience(a)
                      .catch((e: Error) =>
                        toast({
                          title: 'Couldn’t change that',
                          description: e.message,
                          tone: 'danger',
                        }),
                      )
                  }
                  onFindable={(v) =>
                    void c
                      .setFindableByPhone(v)
                      .catch((e: Error) =>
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
                  <div className="flex gap-4 overflow-x-auto pb-1">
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
                          className="relative rounded-full ring-[3px] ring-amber-300/70 ring-offset-2 ring-offset-bg transition group-hover:ring-emerald-500"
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
                  <h2 className="sticky top-0 z-[1] bg-bg/90 px-3 py-1 text-label font-semibold text-emerald-600 backdrop-blur">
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
                            onOpen={() => openProfile(x.userId)}
                            onMessage={() => onMessage(x.userId)}
                            onCall={(m) => call(x, m)}
                            onStar={() => void c.setFavourite(x.userId, !x.favourite)}
                            onCopy={() => {
                              if (!x.phone) return;
                              void navigator.clipboard?.writeText(x.phone);
                              toast({
                                title: 'Number copied',
                                description: contactPhoneText(x.phone),
                              });
                            }}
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
                <div className="mx-3 mt-2 flex items-center gap-3 rounded-2xl border border-dashed border-emerald-500/50 bg-emerald-500/5 p-4">
                  <span className="flex size-10 items-center justify-center rounded-full bg-emerald-500 text-white">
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
                className="rounded px-1 text-[11px] font-semibold text-emerald-600 hover:bg-emerald-500/10"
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

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-white/15 px-3 py-1.5 text-center ring-1 ring-white/20 backdrop-blur">
      <p className="text-label font-semibold leading-tight">{value}</p>
      <p className="text-[11px] text-white/80">{label}</p>
    </div>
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
}: {
  c: Contact;
  callsOn: boolean;
  onOpen: () => void;
  onMessage: () => void;
  onCall: (media: 'audio' | 'video') => void;
  onStar?: () => void;
  onCopy?: () => void;
}) {
  const sub = c.sources.includes('colleague')
    ? [c.headline, c.department].filter(Boolean).join(' · ') || 'Colleague'
    : contactSourceText(c) || c.headline || '';
  return (
    <div className="group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-surface-raised">
      <button
        onClick={onOpen}
        className="shrink-0 rounded-full"
        aria-label={`Open ${c.displayName}’s profile`}
      >
        <Avatar name={c.displayName} src={avatarUrl(c.avatarUrl)} userId={c.userId} size="md" />
      </button>
      <button onClick={onOpen} className="min-w-0 flex-1 text-left">
        <p className="flex items-center gap-1.5 truncate text-label text-text">
          <span className="truncate">{c.displayName}</span>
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
        {c.canMessage ? (
          <>
            <RoundAction
              label={`Chat with ${c.displayName}`}
              onClick={onMessage}
              className="bg-gradient-to-br from-sky-400 to-blue-600 text-white shadow-sm hover:brightness-110"
            >
              <MessageCircle className="size-4" />
            </RoundAction>
            <RoundAction
              label={`Voice call ${c.displayName}`}
              onClick={() => onCall('audio')}
              disabled={!callsOn}
              className="bg-gradient-to-br from-emerald-400 to-green-600 text-white shadow-sm hover:brightness-110"
            >
              <Phone className="size-4" />
            </RoundAction>
            <RoundAction
              label={`Video call ${c.displayName}`}
              onClick={() => onCall('video')}
              disabled={!callsOn}
              className="bg-gradient-to-br from-fuchsia-500 to-violet-600 text-white shadow-sm hover:brightness-110"
            >
              <Video className="size-4" />
            </RoundAction>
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
  return (
    <section
      aria-label="Your number"
      className="mx-3 mb-4 overflow-hidden rounded-2xl border border-border bg-surface shadow-sm"
    >
      <div className="flex flex-wrap items-center gap-3 p-4">
        <span className="flex size-10 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 to-teal-600 text-white">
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
          <ShieldCheck className="size-3.5 text-emerald-600" /> Who sees it
        </span>
        <div role="radiogroup" aria-label="Who sees your number" className="flex gap-1">
          {AUDIENCES.map((a) => (
            <button
              key={a.id}
              role="radio"
              aria-checked={me.phoneAudience === a.id}
              disabled={!online}
              onClick={() => onAudience(a.id)}
              className={cn(
                'rounded-full px-3 py-1 text-meta transition-colors disabled:opacity-50',
                me.phoneAudience === a.id
                  ? 'bg-emerald-600 text-white'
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
              className="size-4 accent-emerald-600"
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
