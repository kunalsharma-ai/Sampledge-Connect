'use client';
import * as React from 'react';
import { motion } from 'motion/react';
import { ChevronsLeft, ChevronsRight, LayoutGrid, Settings } from 'lucide-react';
import { Avatar, Dialog, DialogContent, Tooltip, cn } from '@sampledge/ui';
import { motion as tokens } from '@sampledge/design-tokens';
import { SectionIcon, useSectionStyles } from '../section/section-identity';
import type { ModuleDef, ModuleId } from '../workspace/modules';
import { SECTION_HINT, connectGroups } from './menu';

/** The mark of SAM Connect: two people, one link. */
export function ConnectMark({ className }: { className?: string }) {
  const id = React.useId();
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6366F1" />
          <stop offset=".55" stopColor="#D946EF" />
          <stop offset="1" stopColor="#FB923C" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="12" fill={`url(#${id})`} />
      <path
        d="M14 25.5a5.5 5.5 0 0 1 0-11h4m4 0h4a5.5 5.5 0 0 1 0 11h-4M15.5 20h9"
        fill="none"
        stroke="#fff"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

interface NavProps {
  modules: ModuleDef[];
  active: ModuleId;
  onSelect: (m: ModuleId) => void;
  /** Counts on an entry: unread messages, requests waiting. */
  badges: Partial<Record<ModuleId, number>>;
  userName: string;
  userAvatar?: string | null;
}

const WIDE = '(min-width: 1180px)';
const KEY = 'sampconnect.connect-menu';

function Count({ n, dot }: { n: number; dot?: boolean }) {
  if (!n) return null;
  return (
    <span
      className={cn(
        'rounded-full bg-badge px-1.5 text-center text-[11px] font-semibold text-badge-fg',
        dot && 'absolute -end-1.5 -top-1 min-w-4 px-1 text-[10px] leading-4',
      )}
    >
      {n > 99 ? '99+' : n}
      <span className="sr-only"> new</span>
    </span>
  );
}

/** Side panel: open with names on a computer, icons on a tablet until it is opened. */
export function ConnectNav({ modules, active, onSelect, badges, userName, userAvatar }: NavProps) {
  const [open, setOpen] = React.useState(true);
  React.useEffect(() => {
    const wide = window.matchMedia(WIDE);
    let chosen: string | null = null;
    try {
      chosen = localStorage.getItem(KEY);
    } catch {
      /* storage blocked */
    }
    const follow = () => setOpen(wide.matches ? chosen !== 'closed' : false);
    follow();
    wide.addEventListener('change', follow);
    return () => wide.removeEventListener('change', follow);
  }, []);
  const toggle = () => {
    setOpen(!open);
    if (window.matchMedia(WIDE).matches)
      try {
        localStorage.setItem(KEY, open ? 'closed' : 'open');
      } catch {
        /* storage blocked */
      }
  };
  const groups = connectGroups(modules);
  const styles = useSectionStyles(
    modules.map((m) => m.id),
    'network',
  );
  const pick = (id: ModuleId) => {
    onSelect(id);
    // On a tablet the open panel gives its place back to the section.
    if (!window.matchMedia(WIDE).matches) setOpen(false);
  };
  return (
    <motion.nav
      aria-label="SAM Connect"
      data-testid="connect-nav"
      data-open={open ? '' : undefined}
      initial={false}
      animate={{ width: open ? 264 : 76 }}
      transition={tokens.spring.gentle}
      className="relative z-20 hidden h-full shrink-0 flex-col overflow-hidden border-e border-border bg-surface md:flex"
    >
      <div className="flex h-[72px] shrink-0 items-center gap-3 px-4">
        <ConnectMark className="size-11 shrink-0" />
        {open ? (
          <div className="min-w-0 whitespace-nowrap">
            <p className="font-display text-[15px] font-extrabold tracking-wide text-text">
              SAM CONNECT
            </p>
            <p className="text-[11.5px] text-text-muted">Your digital engagement space</p>
          </div>
        ) : null}
      </div>
      <div
        className={cn(
          'min-h-0 flex-1 overflow-y-auto overflow-x-hidden pb-3',
          open ? 'px-3' : 'scrollbar-none px-3.5',
        )}
      >
        {groups.map((g, i) => (
          <section key={g.id} aria-label={g.label}>
            {open ? (
              <h2 className="px-2.5 pb-0.5 pt-2 text-[10.5px] font-semibold uppercase tracking-wider text-text-subtle">
                {g.label}
              </h2>
            ) : i ? (
              <hr className="mx-1 my-2 border-border" />
            ) : null}
            <ul className="flex flex-col gap-0.5">
              {g.items.map((m) => {
                const on = active === m.id;
                const n = badges[m.id] ?? 0;
                const item = (
                  <button
                    type="button"
                    onClick={() => pick(m.id)}
                    aria-current={on ? 'page' : undefined}
                    data-section-item={m.id}
                    style={styles[m.id]}
                    className={cn(
                      'group relative flex w-full items-center gap-3 rounded-xl text-start outline-offset-[-2px] transition-colors',
                      open ? 'min-h-10 px-2.5 py-0.5' : 'h-12 justify-center',
                      on
                        ? 'bg-accent-soft text-text'
                        : 'text-text-muted hover:bg-surface-raised hover:text-text',
                    )}
                  >
                    {on ? (
                      <motion.span
                        layoutId="connect-active"
                        transition={tokens.spring.gentle}
                        className="absolute inset-y-2.5 start-0 w-1 rounded-full bg-accent"
                      />
                    ) : null}
                    <span className="relative flex shrink-0">
                      <SectionIcon
                        section={m.id}
                        icon={m.icon}
                        size={28}
                        space="network"
                        interactive
                      />
                      {open ? null : <Count n={n} dot />}
                    </span>
                    {open ? (
                      <>
                        <span className="min-w-0 flex-1">
                          <span className={cn('block truncate text-label', on && 'font-semibold')}>
                            {m.label}
                          </span>
                          {SECTION_HINT[m.id] ? (
                            <span className="block truncate text-[11.5px] leading-tight text-text-subtle">
                              {SECTION_HINT[m.id]}
                            </span>
                          ) : null}
                        </span>
                        <Count n={n} />
                      </>
                    ) : (
                      <span className="sr-only">{m.label}</span>
                    )}
                  </button>
                );
                return (
                  <li key={m.id}>{open ? item : <Tooltip content={m.label}>{item}</Tooltip>}</li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      <div
        className={cn('flex items-center gap-1 border-t border-border p-3', !open && 'flex-col')}
      >
        <button
          type="button"
          onClick={() => pick('profile')}
          aria-label="Your profile"
          data-testid="connect-profile"
          className={cn(
            'flex min-w-0 items-center gap-2.5 rounded-xl p-1.5 text-start hover:bg-surface-raised',
            open && 'flex-1',
          )}
        >
          <Avatar name={userName} src={userAvatar ?? undefined} size="sm" />
          {open ? <span className="truncate text-label text-text">{userName}</span> : null}
        </button>
        <IconButton label="Settings" onClick={() => pick('settings')}>
          <Settings className="size-[18px]" />
        </IconButton>
        <IconButton label={open ? 'Close the menu' : 'Open the menu'} onClick={toggle}>
          {open ? (
            <ChevronsLeft className="size-[18px]" />
          ) : (
            <ChevronsRight className="size-[18px]" />
          )}
        </IconButton>
      </div>
    </motion.nav>
  );
}

function IconButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip content={label}>
      <button
        type="button"
        aria-label={label}
        onClick={onClick}
        className="flex size-9 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-raised hover:text-text"
      >
        {children}
      </button>
    </Tooltip>
  );
}

const TABS: ModuleId[] = ['network-home', 'people', 'messages', 'publish'];

/** Phone: four sections in reach of the thumb, and all of them, in their groups, under More. */
export function ConnectMobileNav({
  modules,
  active,
  onSelect,
  badges,
  userName,
  userAvatar,
  hidden,
}: NavProps & {
  /** An open chat uses the whole height. */
  hidden?: boolean;
}) {
  const [more, setMore] = React.useState(false);
  const tabs = TABS.flatMap((id) => modules.find((m) => m.id === id) ?? []);
  const styles = useSectionStyles(
    modules.map((m) => m.id),
    'network',
  );
  const pick = (id: ModuleId) => {
    setMore(false);
    onSelect(id);
  };
  const waiting = Object.entries(badges).some(([id, n]) => n && !tabs.some((t) => t.id === id));
  return (
    <>
      <Dialog open={more} onOpenChange={setMore}>
        <DialogContent
          title="SAM Connect"
          description="Your digital engagement space"
          data-testid="connect-more"
          className="bottom-0 left-0 top-auto max-h-[86dvh] w-full max-w-none translate-x-0 translate-y-0 rounded-b-none rounded-t-3xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] md:hidden"
        >
          <button
            type="button"
            onClick={() => pick('profile')}
            className="mb-2 flex w-full items-center gap-3 rounded-2xl border border-border bg-surface-raised p-2.5 text-start"
          >
            <Avatar name={userName} src={userAvatar ?? undefined} size="md" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-label font-semibold text-text">{userName}</span>
              <span className="block text-meta text-text-muted">View your profile</span>
            </span>
          </button>
          {connectGroups(modules).map((g) => (
            <section key={g.id} aria-label={g.label}>
              <h3 className="px-1 pb-1.5 pt-3 text-[11px] font-semibold uppercase tracking-wider text-text-subtle">
                {g.label}
              </h3>
              <div className="grid grid-cols-3 gap-2 min-[420px]:grid-cols-4">
                {g.items.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => pick(m.id)}
                    style={styles[m.id]}
                    aria-current={active === m.id ? 'page' : undefined}
                    className={cn(
                      'relative flex min-h-[84px] flex-col items-center justify-center gap-1.5 rounded-2xl px-1 py-2 text-center text-[12px] leading-tight',
                      active === m.id
                        ? 'bg-accent-soft font-semibold text-text'
                        : 'bg-surface-raised text-text',
                    )}
                  >
                    <span className="relative">
                      <SectionIcon section={m.id} icon={m.icon} size={36} space="network" />
                      <Count n={badges[m.id] ?? 0} dot />
                    </span>
                    {m.label}
                  </button>
                ))}
              </div>
            </section>
          ))}
          <button
            type="button"
            onClick={() => pick('settings')}
            className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-border text-label text-text"
          >
            <Settings className="size-4 text-text-muted" aria-hidden /> Settings
          </button>
        </DialogContent>
      </Dialog>
      {hidden ? null : (
        <nav
          aria-label="Main sections"
          data-testid="connect-bar"
          className="fixed inset-x-0 bottom-0 z-30 flex h-16 border-t border-border bg-surface md:hidden"
        >
          {tabs.map((m) => {
            const on = active === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => pick(m.id)}
                aria-current={on ? 'page' : undefined}
                data-section-item={m.id}
                style={styles[m.id]}
                className={cn(
                  'relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px]',
                  on ? 'font-semibold text-text' : 'text-text-muted',
                )}
              >
                {on ? (
                  <motion.span
                    layoutId="connect-tab"
                    transition={tokens.spring.gentle}
                    className="absolute top-0 h-[3px] w-10 rounded-full bg-accent"
                  />
                ) : null}
                <span className="relative">
                  <SectionIcon section={m.id} icon={m.icon} size={26} space="network" muted={!on} />
                  <Count n={badges[m.id] ?? 0} dot />
                </span>
                <span className="max-w-full truncate px-1">{m.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMore(true)}
            aria-haspopup="dialog"
            aria-expanded={more}
            data-testid="connect-more-button"
            className={cn(
              'relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px]',
              tabs.some((t) => t.id === active) ? 'text-text-muted' : 'font-semibold text-text',
            )}
          >
            <span className="relative">
              <LayoutGrid className="size-[26px] p-0.5" aria-hidden />
              {waiting ? (
                <span className="absolute -end-0.5 -top-0.5 size-2 rounded-full bg-accent" />
              ) : null}
            </span>
            More
          </button>
        </nav>
      )}
    </>
  );
}
