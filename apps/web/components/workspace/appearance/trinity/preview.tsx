'use client';
import * as React from 'react';
import {
  BarChart3,
  Calendar,
  Contact,
  FolderKanban,
  Library,
  ListFilter,
  Mic,
  MoreHorizontal,
  Paperclip,
  Phone,
  Plus,
  Search,
  Send,
  Smile,
  MessagesSquare,
  Settings,
  SquareCheck,
  Video,
} from 'lucide-react';
import { ZONE_LABELS, type ZoneId } from '@sampledge/contracts';
import {
  Avatar,
  ZoneLooksProvider,
  ZonePanel,
  ZoneScope,
  cn,
  zoneProps,
  type ZoneLooks,
} from '@sampledge/ui';
import { SectionIcon, SectionTitle } from '../../../section/section-identity';

export type PreviewView = 'app' | ZoneId;
export type PreviewDevice = 'desktop' | 'tablet' | 'phone';

const MENU = [
  ['messages', 'Messages', MessagesSquare, 3],
  ['calls', 'Calls', Phone, 0],
  ['contacts', 'Contacts', Contact, 0],
  ['channels', 'Teams & Channels', MessagesSquare, 0],
  ['projects', 'Projects', FolderKanban, 0],
  ['tasks', 'Tasks', SquareCheck, 2],
  ['knowledge', 'Knowledge Hub', Library, 0],
  ['calendar', 'Calendar', Calendar, 0],
  ['analytics', 'Reports', BarChart3, 0],
  ['settings', 'Settings', Settings, 0],
] as const;
const CHATS = [
  ['Aarav Kapoor', 'Did you see the new designs?', '10:45', 0],
  ['Fieldwork team', 'Lena: Wave 3 is live 🎉', '10:12', 4],
  ['Nadia Rahman', 'Call me when you’re free', '09:58', 1],
  ['Client updates', 'You: Report sent', 'Yesterday', 0],
  ['Marco Silva', 'Thanks a lot!', 'Yesterday', 0],
] as const;

/** Real size of each view; the preview is drawn at this size and scaled to fit. */
const SIZE: Record<PreviewDevice, { w: number; h: number }> = {
  desktop: { w: 1000, h: 640 },
  tablet: { w: 760, h: 640 },
  phone: { w: 360, h: 640 },
};
const ZONE_W: Record<ZoneId, number> = { nav: 300, list: 380, main: 620 };

/**
 * A working copy of the app in the looks being designed: the menu, the chats and the message box
 * respond, so hover, chosen rows, menus and typing can be judged before applying. It is drawn
 * with the app's own classes and zone rules, so what shows here is what the app will show.
 */
export function TrinityPreview({
  looks,
  view,
  device,
  editing,
  onPickZone,
}: {
  looks: ZoneLooks;
  view: PreviewView;
  device: PreviewDevice;
  /** Outlined, in the designer. */
  editing?: ZoneId | null;
  onPickZone?: (z: ZoneId) => void;
}) {
  const box = React.useRef<HTMLDivElement>(null);
  const [fit, setFit] = React.useState(0.5);
  const size =
    view === 'app' ? SIZE[device] : { w: device === 'phone' ? 360 : ZONE_W[view], h: 640 };
  React.useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setFit(Math.min(1, el.clientWidth / size.w));
    measure();
    const o = new ResizeObserver(measure);
    o.observe(el);
    return () => o.disconnect();
  }, [size.w]);

  const [active, setActive] = React.useState('messages');
  const [chat, setChat] = React.useState(0);
  const [onPhone, setOnPhone] = React.useState<'list' | 'chat'>('chat');
  const [menu, setMenu] = React.useState(false);
  const [text, setText] = React.useState('');
  const [sent, setSent] = React.useState<string[]>([]);
  const phone = view === 'app' && device === 'phone';
  const show = (z: ZoneId) =>
    view === z ||
    (view === 'app' &&
      (!phone || (z === 'list' ? onPhone === 'list' : z === 'main' && onPhone === 'chat')));
  const ring = (z: ZoneId) =>
    cn(
      'relative',
      editing === z && view === 'app' && 'outline outline-2 -outline-offset-2 outline-[#F59E0B]',
    );
  const pick = (z: ZoneId) => ({ onPointerDownCapture: () => onPickZone?.(z) });
  const wideNav = view === 'nav' || (view === 'app' && device === 'desktop');
  const send = () => {
    if (!text.trim()) return;
    setSent((s) => [...s.slice(-2), text.trim()]);
    setText('');
  };

  return (
    <div ref={box} className="w-full" data-testid="trinity-preview">
      <div
        className="mx-auto overflow-hidden rounded-xl border border-border bg-bg shadow-md"
        style={{ width: size.w * fit, height: size.h * fit }}
        role="group"
        aria-label="Live preview"
      >
        <ZoneLooksProvider looks={looks}>
          <div
            className="flex origin-top-left text-left"
            style={{ width: size.w, height: size.h, transform: `scale(${fit})` }}
          >
            {show('nav') && !phone ? (
              <ZonePanel
                zone="nav"
                as="nav"
                aria-label={`${ZONE_LABELS.nav.name} preview`}
                {...pick('nav')}
                className={cn(
                  'flex h-full shrink-0 flex-col border-e border-border bg-surface-glass',
                  view === 'nav' ? 'w-full' : wideNav ? 'w-[208px]' : 'w-[68px]',
                  ring('nav'),
                )}
              >
                <div className="flex h-[58px] items-center gap-2.5 px-4">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-button text-label font-bold text-button-fg">
                    S
                  </span>
                  {wideNav ? (
                    <span className="min-w-0">
                      <span className="block truncate text-label text-text">SampConnect</span>
                      <span className="block text-meta text-text-subtle">Workspace</span>
                    </span>
                  ) : null}
                </div>
                {wideNav ? (
                  <div className="mx-3 mb-2 grid grid-cols-3 rounded-lg border border-border bg-surface-sunken p-0.5 text-center text-[11px] font-medium text-text-muted">
                    <span className="rounded-md bg-surface py-1 text-text shadow-sm">Work</span>
                    <span className="py-1">Connect</span>
                    <span className="py-1">Business</span>
                  </div>
                ) : null}
                <ul className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2.5">
                  {MENU.map(([id, label, Icon, n]) => (
                    <li key={id}>
                      <button
                        type="button"
                        onClick={() => setActive(id)}
                        data-active={active === id ? '' : undefined}
                        title={label}
                        className={cn(
                          'sc-nav-item relative flex h-10 w-full items-center gap-2.5 rounded-lg px-2 text-label',
                          active === id
                            ? 'text-text'
                            : 'text-text-muted hover:bg-surface-raised hover:text-text',
                          !wideNav && 'justify-center',
                        )}
                      >
                        <SectionIcon section={id} icon={Icon} size={26} muted={active !== id} />
                        {wideNav ? (
                          <>
                            <span className="sc-nav-label flex-1 truncate text-start">{label}</span>
                            {n ? (
                              <span className="rounded-full bg-badge px-1.5 text-[11px] font-semibold text-badge-fg">
                                {n}
                              </span>
                            ) : null}
                          </>
                        ) : null}
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="flex items-center gap-2.5 border-t border-border p-3">
                  <Avatar name="You" size="sm" />
                  {wideNav ? <span className="text-label text-text">Your account</span> : null}
                </div>
              </ZonePanel>
            ) : null}

            {show('list') ? (
              <ZonePanel
                zone="list"
                as="aside"
                aria-label={`${ZONE_LABELS.list.name} preview`}
                {...pick('list')}
                className={cn(
                  'flex h-full shrink-0 flex-col border-r border-border bg-surface',
                  view === 'list' || phone ? 'w-full' : 'w-[272px]',
                  ring('list'),
                )}
              >
                <div className="flex h-[58px] shrink-0 items-center gap-2 px-4">
                  <span className="flex-1 font-display text-h3 text-text">Messages</span>
                  <button
                    type="button"
                    aria-label="New chat (preview)"
                    className="flex size-8 items-center justify-center rounded-lg bg-accent-soft text-accent"
                  >
                    <Plus className="size-4" />
                  </button>
                </div>
                <label className="mx-3 flex h-9 shrink-0 items-center gap-2 rounded-md border border-border bg-surface-sunken px-2.5">
                  <Search className="size-4 text-text-subtle" aria-hidden />
                  <input
                    aria-label="Search (preview)"
                    placeholder="Find a conversation"
                    className="min-w-0 flex-1 bg-transparent text-meta text-text outline-none placeholder:text-text-subtle"
                  />
                  <ListFilter className="size-3.5 text-text-subtle" aria-hidden />
                </label>
                <div className="flex shrink-0 gap-1.5 px-3 py-2.5 text-[11px] font-medium">
                  <span className="rounded-full bg-accent-soft px-2.5 py-1 text-accent">All</span>
                  <span className="rounded-full border border-border px-2.5 py-1 text-text-muted">
                    Unread
                  </span>
                  <span className="rounded-full border border-border px-2.5 py-1 text-text-muted">
                    Groups
                  </span>
                </div>
                <ul className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2">
                  {CHATS.map(([name, last, at, n], i) => (
                    <li key={name}>
                      <button
                        type="button"
                        aria-current={chat === i ? 'true' : undefined}
                        onClick={() => {
                          setChat(i);
                          if (phone) setOnPhone('chat');
                        }}
                        className={cn(
                          'flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left',
                          chat === i ? 'bg-surface-raised' : 'hover:bg-surface-raised',
                        )}
                      >
                        <Avatar name={name} size="md" />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline gap-2">
                            <span className="flex-1 truncate text-label text-text">{name}</span>
                            <span className="text-[11px] text-text-subtle">{at}</span>
                          </span>
                          <span className="flex items-center gap-2">
                            <span className="flex-1 truncate text-meta text-text-muted">
                              {last}
                            </span>
                            {n ? (
                              <span className="min-w-[18px] rounded-full bg-badge px-1 text-center text-[11px] font-semibold text-badge-fg">
                                {n}
                              </span>
                            ) : null}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                {phone ? <PhoneBar looks={looks} onList={() => setOnPhone('list')} /> : null}
              </ZonePanel>
            ) : null}

            {show('main') ? (
              <ZonePanel
                zone="main"
                as="section"
                aria-label={`${ZONE_LABELS.main.name} preview`}
                {...pick('main')}
                className={cn('flex h-full min-w-0 flex-1 flex-col bg-bg', ring('main'))}
              >
                <header className="relative z-20 flex h-[58px] shrink-0 items-center gap-2.5 border-b border-border px-4">
                  <button
                    type="button"
                    aria-label="Show the chat list (preview)"
                    onClick={() => phone && setOnPhone('list')}
                    className="shrink-0"
                  >
                    <Avatar name={CHATS[chat]![0]} size="md" />
                  </button>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-label text-text">
                      <SectionTitle>{CHATS[chat]![0]}</SectionTitle>
                    </span>
                    <span className="block text-[11px] text-success">Online</span>
                  </span>
                  {[Phone, Video, Search].map((Icon, i) => (
                    <span
                      key={i}
                      className="flex size-8 items-center justify-center rounded-md text-text-muted hover:bg-surface-raised"
                    >
                      <Icon className="size-4" aria-hidden />
                    </span>
                  ))}
                  <button
                    type="button"
                    aria-label="Menu (preview)"
                    aria-expanded={menu}
                    onClick={() => setMenu((m) => !m)}
                    className="flex size-8 items-center justify-center rounded-md text-text-muted hover:bg-surface-raised"
                  >
                    <MoreHorizontal className="size-4" />
                  </button>
                  {menu ? (
                    <span className="absolute right-3 top-12 z-30 w-44 rounded-lg border border-border bg-surface p-1 text-label shadow-lg">
                      {['View details', 'Pin chat', 'Mute notifications'].map((l) => (
                        <button
                          key={l}
                          type="button"
                          onClick={() => setMenu(false)}
                          className="block w-full rounded-md px-2.5 py-1.5 text-left text-text hover:bg-surface-raised"
                        >
                          {l}
                        </button>
                      ))}
                      <span className="block px-2.5 py-1.5 text-danger">Delete chat</span>
                    </span>
                  ) : null}
                </header>
                <div className="flex min-h-0 flex-1 flex-col justify-end gap-2 overflow-hidden p-4 text-[13px]">
                  <span className="mx-auto rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11px] text-text-subtle">
                    Today
                  </span>
                  <div className="max-w-[74%] self-start rounded-xl rounded-tl-sm border border-border bg-bubble-other px-3 py-2 text-bubble-other-fg shadow-sm">
                    Did you see the new designs? 🎨 The report is at{' '}
                    <span className="text-accent underline">northwind.example/wave-3</span>
                  </div>
                  <div className="max-w-[74%] self-end rounded-xl rounded-tr-sm bg-bubble-own px-3 py-2 text-bubble-own-fg shadow-sm">
                    Yes, they look great. Sending my notes now.
                  </div>
                  <div className="flex max-w-[74%] items-center gap-3 self-start rounded-xl rounded-tl-sm border border-border bg-bubble-other px-3 py-2 text-bubble-other-fg shadow-sm">
                    <span className="flex size-9 items-center justify-center rounded-lg bg-accent-soft text-accent">
                      <Paperclip className="size-4" aria-hidden />
                    </span>
                    <span>
                      Wave-3-summary.pdf
                      <span className="block text-[11px] opacity-80">2.4 MB</span>
                    </span>
                  </div>
                  {sent.map((m, i) => (
                    <div
                      key={i}
                      className="max-w-[74%] self-end rounded-xl rounded-tr-sm bg-bubble-own px-3 py-2 text-bubble-own-fg shadow-sm"
                    >
                      {m}
                    </div>
                  ))}
                  <span className="text-[11px] text-text-subtle">Aarav is typing…</span>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    send();
                  }}
                  className="p-3 pt-0"
                >
                  <div className="flex items-center gap-2 rounded-xl border border-input-border bg-input p-2 text-text-muted">
                    <Smile className="size-4" aria-hidden />
                    <Paperclip className="size-4" aria-hidden />
                    <input
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      aria-label="Message (preview)"
                      placeholder="Write a message"
                      className="min-w-0 flex-1 bg-transparent text-label font-normal text-text outline-none placeholder:text-text-subtle"
                    />
                    <Mic className="size-4" aria-hidden />
                    <button
                      type="submit"
                      className="flex h-8 items-center gap-1.5 rounded-md bg-button px-3 text-meta font-medium text-button-fg hover:bg-button-hover"
                    >
                      <Send className="size-3.5" aria-hidden /> Send
                    </button>
                  </div>
                </form>
                {phone ? <PhoneBar looks={looks} onList={() => setOnPhone('list')} /> : null}
              </ZonePanel>
            ) : null}
          </div>
        </ZoneLooksProvider>
      </div>
    </div>
  );
}

/** On a phone the side menu is the bar at the bottom. */
function PhoneBar({ looks, onList }: { looks: ZoneLooks; onList: () => void }) {
  return (
    <ZoneScope zone="nav">
      <div
        {...zoneProps('nav', looks.nav)}
        className="flex h-14 shrink-0 border-t border-border bg-surface-glass"
      >
        {MENU.slice(0, 5).map(([id, label, Icon], i) => (
          <button
            key={id}
            type="button"
            onClick={onList}
            className={cn(
              'flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[10px]',
              i ? 'text-text-muted' : 'font-semibold text-accent',
            )}
          >
            <SectionIcon section={id} icon={Icon} size={22} muted={i > 0} />
            <span className="max-w-full truncate px-0.5">{label.split(' ')[0]}</span>
          </button>
        ))}
      </div>
    </ZoneScope>
  );
}

/** A small still picture of three panels, for the galleries. */
export function ZoneThumb({ looks, className }: { looks: ZoneLooks; className?: string }) {
  const pane = (z: ZoneId) => zoneProps(z, looks[z]);
  const bar = 'h-1 rounded-full bg-text-muted opacity-70';
  return (
    <span aria-hidden className={cn('flex overflow-hidden rounded-lg', className)}>
      <span {...pane('nav')} className="flex w-[22%] flex-col gap-1.5 bg-surface p-1.5">
        <span className="size-2.5 rounded bg-button" />
        <span
          className="h-2.5 rounded-sm bg-surface-raised"
          style={looks.nav ? { background: 'var(--zone-active)' } : undefined}
        />
        <span className={cn(bar, 'w-4/5')} />
        <span className={cn(bar, 'w-3/5')} />
        <span className={cn(bar, 'w-4/5')} />
      </span>
      <span
        {...pane('list')}
        className="flex w-[32%] flex-col gap-1.5 border-x border-border bg-surface p-1.5"
      >
        <span className="h-2.5 rounded-sm border border-input-border bg-input" />
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className={cn(
              'flex items-center gap-1 rounded-sm p-0.5',
              i === 0 && 'bg-surface-raised',
            )}
            style={i === 0 && looks.list ? { background: 'var(--zone-selected)' } : undefined}
          >
            <span className="size-2.5 shrink-0 rounded-full bg-accent" />
            <span className={cn(bar, 'flex-1')} />
          </span>
        ))}
      </span>
      <span {...pane('main')} className="flex flex-1 flex-col gap-1.5 bg-bg p-1.5">
        <span className={cn(bar, 'w-1/2')} />
        <span className="mt-auto h-3.5 w-3/5 rounded-md rounded-tl-none border border-border bg-bubble-other" />
        <span className="h-3.5 w-1/2 self-end rounded-md rounded-tr-none bg-bubble-own" />
        <span className="flex h-3 items-center justify-end rounded-sm border border-input-border bg-input p-0.5">
          <span className="h-full w-3 rounded-sm bg-button" />
        </span>
      </span>
    </span>
  );
}
