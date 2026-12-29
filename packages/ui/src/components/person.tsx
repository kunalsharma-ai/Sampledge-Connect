'use client';
import * as React from 'react';
import { cn } from '../cn.js';

/**
 * Click any person's photo or name to open their profile (docs/profiles.md → Open a profile
 * from anywhere). The app mounts one ProfileOpenerProvider (the profile viewer); every Avatar
 * that knows its person's userId and every PersonLink then opens that person's profile card.
 *
 * Rules:
 * - Inside something that is already clickable (a chat row, a picker option, a menu item, a
 *   link), the photo or name stays plain text so the row keeps doing what it did.
 * - `open = null` (call screens, public pages, the console) turns it off for everything below.
 * - Privacy and blocks are the profile card's job: it shows only what that person allows.
 */
export type OpenProfile = (userId: string) => void;

const OpenerCtx = React.createContext<OpenProfile | null>(null);
/** What the app puts behind a person's name (the blue tick, docs/profiles.md). */
export type PersonBadge = React.ComponentType<{ userId: string }>;
const BadgeCtx = React.createContext<PersonBadge | null>(null);

export function ProfileOpenerProvider({
  open,
  badge,
  children,
}: {
  open: OpenProfile | null;
  /** Kept from further up when it isn't given. */
  badge?: PersonBadge;
  children: React.ReactNode;
}) {
  const above = React.useContext(BadgeCtx);
  return (
    <BadgeCtx.Provider value={badge ?? above}>
      <OpenerCtx.Provider value={open}>{children}</OpenerCtx.Provider>
    </BadgeCtx.Provider>
  );
}

/** The app's "open this person's profile" (null when profiles can't open here). */
export function useProfileOpener(): OpenProfile | null {
  return React.useContext(OpenerCtx);
}

/** Ancestors that already act on a click: a person inside one stays plain. */
export const INTERACTIVE_ANCESTOR = [
  'button',
  'a[href]',
  'label',
  'summary',
  'input',
  'select',
  'textarea',
  '[role="button"]',
  '[role="link"]',
  '[role="option"]',
  '[role="menuitem"]',
  '[role="menuitemradio"]',
  '[role="menuitemcheckbox"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="switch"]',
  '[role="tab"]',
  '[role="treeitem"]',
  '[contenteditable="true"]',
  '[data-no-profile]',
].join(',');

/** True when `el` sits inside something clickable (so it must not become a button itself). */
export function insideInteractive(el: Element | null): boolean {
  return !!el?.parentElement?.closest(INTERACTIVE_ANCESTOR);
}

type PersonProps<E> = React.HTMLAttributes<E> & { 'data-person-link'?: string };

const useIsoLayoutEffect = typeof window === 'undefined' ? React.useEffect : React.useLayoutEffect;

/**
 * Props that make an element open `userId`'s profile on click / Enter / Space, or nothing when
 * it can't (no opener, no userId, `enabled` false, or it sits inside something clickable).
 */
export function useOpensProfile<E extends HTMLElement>(
  userId: string | null | undefined,
  label: string,
  enabled = true,
): { ref: React.RefObject<E | null>; props: PersonProps<E> | null } {
  const open = useProfileOpener();
  const ref = React.useRef<E | null>(null);
  const [nested, setNested] = React.useState(true);
  const want = !!(open && userId && enabled);
  useIsoLayoutEffect(() => {
    if (want) setNested(insideInteractive(ref.current));
  }, [want]);
  if (!want || nested) return { ref, props: null };
  const go = (e: React.SyntheticEvent) => {
    e.stopPropagation();
    e.preventDefault();
    open!(userId!);
  };
  return {
    ref,
    props: {
      role: 'button',
      tabIndex: 0,
      title: `Open ${label}'s profile`,
      onClick: go,
      onKeyDown: (e) => {
        if (e.key === 'Enter' || e.key === ' ') go(e);
      },
      'data-person-link': userId,
    },
  };
}

/**
 * A person's name that opens their profile (group senders, assignees, attendees, players,
 * "shared by", comments...). Falls back to plain text where profiles can't open.
 */
export function PersonLink({
  userId,
  name,
  children,
  className,
  as: Tag = 'span',
}: {
  userId: string | null | undefined;
  /** Spoken in "Open <name>'s profile"; also the text when there are no children. */
  name: string;
  children?: React.ReactNode;
  className?: string;
  as?: 'span' | 'b' | 'strong' | 'div' | 'p';
}) {
  const { ref, props } = useOpensProfile<HTMLElement>(userId, name);
  const Badge = React.useContext(BadgeCtx);
  return (
    <Tag
      ref={ref as React.Ref<never>}
      className={cn(
        props &&
          'cursor-pointer rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
        className,
      )}
      {...props}
    >
      {children ?? name}
      {Badge && userId ? <Badge userId={userId} /> : null}
    </Tag>
  );
}
