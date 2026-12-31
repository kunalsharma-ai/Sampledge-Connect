'use client';
import * as React from 'react';
import { Gamepad2, Headset, Settings } from 'lucide-react';
import { GAMING_CENTER, HUB_GAMES, listedHubGames, type HubGame } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { BrandLoader } from '@/components/brand';
import { AccountScope, useAuth } from '@/lib/auth';
import { QuietEngineProvider } from '@/lib/engine';
import { useConnect } from '@/lib/connect';
import { usePanelNews } from '@/lib/panel-news';
import { GameArt } from '../games/game-art';
import { FullScreenButton } from './full-screen';
import { ConnectBrand } from './nav';
import { PanelNewsRows, TeenPanelPopup } from './panel-news';
import { useSupportChats } from './support';
import dynamic from 'next/dynamic';

const loading = () => <BrandLoader label="Opening…" />;
const ConnectSettings = dynamic(() => import('./settings').then((m) => m.ConnectSettings), {
  loading,
});
const SoloRunner = dynamic(() => import('../games/play').then((m) => m.SoloRunner), { loading });
const SupportScreen = dynamic(() => import('./support').then((m) => m.SupportScreen), { loading });

const TEEN_GAMES = listedHubGames(HUB_GAMES).filter(
  (g) => g.modes.includes('solo') || g.modes.includes('computer'),
);

/** Teens: games against the computer and the support team. No other people. */
/** A teen's side: games, support and settings (docs/panel-network.md). */
export function TeenConnect() {
  const connect = useConnect()!;
  const me = useAuth().session!.user.userId;
  const panel = usePanelNews(me);
  const [tab, setTab] = React.useState<'games' | 'support' | 'settings' | null>(null);
  const [game, setGame] = React.useState<HubGame | null>(null);
  const tabs = [{ id: 'games' as const, label: GAMING_CENTER, icon: Gamepad2 }].filter((t) =>
    connect.has(t.id),
  );
  const support = useSupportChats(true);
  const all = [
    ...tabs,
    { id: 'support' as const, label: 'Support', icon: Headset },
    { id: 'settings' as const, label: 'Settings', icon: Settings },
  ];
  const open = all.find((t) => t.id === tab)?.id ?? all[0]!.id;
  return (
    <AccountScope slot="current">
      <QuietEngineProvider>
        <div className="flex h-dvh flex-col" data-testid="connect-teen">
          <TeenPanelPopup
            support={open === 'support' ? null : support.unread}
            onSupport={() => setTab('support')}
          />
          <header className="flex min-h-16 flex-wrap items-center gap-3 border-b border-border bg-surface px-3 py-2 sm:px-6">
            <ConnectBrand className="flex-1" />
            <nav aria-label="Sections" className="flex max-w-full gap-1 overflow-x-auto">
              {all.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-current={open === t.id ? 'page' : undefined}
                  onClick={() => {
                    setGame(null);
                    setTab(t.id);
                  }}
                  className={cn(
                    'flex min-h-11 items-center gap-2 rounded-full px-4 text-label',
                    open === t.id
                      ? 'bg-accent text-accent-fg'
                      : 'text-text-muted hover:bg-surface-raised hover:text-text',
                  )}
                >
                  <t.icon className="size-4" aria-hidden /> {t.label}
                  {t.id === 'support' && support.unread ? (
                    <span className="rounded-full bg-badge px-1.5 text-[11px] text-badge-fg">
                      {support.unread}
                      <span className="sr-only"> new</span>
                    </span>
                  ) : null}
                </button>
              ))}
            </nav>
            <FullScreenButton />
          </header>
          <div className="flex min-h-0 flex-1">
            {open === 'support' ? (
              <SupportScreen chats={support.chats} reload={support.reload} />
            ) : open === 'settings' ? (
              <ConnectSettings onSupport={() => setTab('support')} />
            ) : game ? (
              <main className="min-w-0 flex-1 overflow-y-auto p-3 sm:p-6">
                <div className="mx-auto max-w-3xl">
                  <SoloRunner
                    game={game}
                    mode={game.modes.includes('solo') ? 'solo' : 'computer'}
                    difficulty="easy"
                    onExit={() => setGame(null)}
                  />
                </div>
              </main>
            ) : (
              <main className="min-w-0 flex-1 overflow-y-auto p-3 sm:p-6">
                {/* No bell on this side: what is new in the dashboard stands above the games. */}
                {panel.items.length ? (
                  <ul
                    aria-label="News of your panel"
                    className="mb-4 flex max-w-xl flex-col gap-1 rounded-2xl border border-border bg-surface p-1.5"
                  >
                    <PanelNewsRows userId={me} />
                  </ul>
                ) : null}
                <h1 className="mb-3 font-display text-h2 text-text">Games</h1>
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                  {TEEN_GAMES.map((g) => (
                    <li key={g.id}>
                      <button
                        type="button"
                        onClick={() => setGame(g)}
                        className="flex h-full w-full flex-col overflow-hidden rounded-3xl border border-border bg-surface text-start transition-shadow hover:shadow-md"
                      >
                        <span className="block aspect-[4/3]">
                          <GameArt game={g} />
                        </span>
                        <span className="block p-3">
                          <span className="block text-label font-semibold text-text">
                            {g.title}
                          </span>
                          <span className="line-clamp-2 text-meta text-text-muted">{g.blurb}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </main>
            )}
          </div>
        </div>
      </QuietEngineProvider>
    </AccountScope>
  );
}
