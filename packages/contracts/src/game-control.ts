/**
 * Owner's games control centre and analytics (docs/game-control.md): which modules are on, the
 * combined change history, and workspace-level numbers from verified results only.
 */

export const GAME_CONFIG_AREAS: Record<string, string> = {
  settings: 'Games',
  competition: 'Win/loss SampCoins',
  missions: 'Missions',
  teams: 'Teams',
  tournaments: 'Tournaments and seasons',
  fame: 'Trophies and Hall of Fame',
  'brain-performance': 'Brain performance',
};

export interface GamesModuleStatus {
  id: string;
  label: string;
  on: boolean;
  detail: string;
  /** Anchor of its settings card in Game settings. */
  anchor: string;
}

export interface GamesOverview {
  modules: GamesModuleStatus[];
  history: { area: string; label: string; version: number; by: string; at: string }[];
}

export interface GamesInsights {
  from: string;
  to: string;
  members: number;
  players7: number;
  players30: number;
  /** players30 / members (%). */
  participation: number;
  games30: number;
  weeks: { week: string; games: number; players: number }[];
  topGames: { game: string; plays: number; players: number }[];
  points: { play: number; won: number; lost: number; prizes: number };
  competition: {
    matches: number;
    disputes: number;
    battles: number;
    tournaments: number;
    teams: number;
    cheers: number;
  };
  wellbeing: {
    /** People with more than 40 finished games in the last 7 days. */
    heavyPlayers: number;
    /** Share of points taken away vs given in competitive play (%). */
    deductionShare: number;
  };
}
