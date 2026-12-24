import type {
  HubContentRow,
  HubMetricId,
  HubMetricValue,
  HubSectionData,
  ResolvedPeriod,
} from '@sampledge/contracts';
import type { ChatInfo } from './chat-days.service.js';

/** One day of one person's messaging, as numbers (insight_days). Zeroes are left out. */
export interface ChatDay {
  /** Sent, and received from others. */
  s?: number;
  r?: number;
  /** Of the sent ones: voice, photo or video, other file, contains a link, is a reply. */
  vo?: number;
  md?: number;
  fl?: number;
  ln?: number;
  rp?: number;
  /** Reactions others put on them. */
  rx?: number;
  /** Replies in one-to-one chats: total seconds waited, and how many. */
  ws?: number;
  wn?: number;
  /** Sent per local hour ("0"–"23"). */
  h?: Record<string, number>;
  /** Per conversation id: sent, received, reactions on anyone's messages. */
  c?: Record<string, [number, number, number]>;
}

/** An account whose activity belongs to the person: their personal one and their work one. */
export interface HubAccount {
  tenantId: string;
  userId: string;
  network: boolean;
  /** First local day this workspace keeps numbers for (retention rule); null = no limit. */
  keepFrom: string | null;
}

/** One group of figures, computed and cached together. Sections are put together from these. */
export interface Fact
  extends
    Pick<HubSectionData, 'metrics' | 'breakdowns' | 'heatmaps'>,
    Partial<
      Pick<
        HubSectionData,
        | 'calendar'
        | 'stories'
        | 'storyRuns'
        | 'groups'
        | 'meetings'
        | 'topics'
        | 'badges'
        | 'streaks'
        | 'missions'
      >
    > {
  /** Local hours with a message or a call, per day (Productivity). */
  hours?: Record<string, number[]>;
  callsConnected?: HubMetricValue;
  groupChats?: { info: ChatInfo; messages: number; mine: number; rx: number }[];
  /** Everything with activity in the period (Content performance and Smart insights). */
  content?: HubContentRow[];
  /** When posts went out, and what they got (Smart insights). */
  publishing?: { weekday: number; hour: number; impressions: number; engagements: number }[];
}

export interface Span {
  tz: string;
  range: ResolvedPeriod;
  /** The first instant of the comparison period, of the period, and the end of the period. */
  start: Date;
  current: Date;
  end: Date;
}
