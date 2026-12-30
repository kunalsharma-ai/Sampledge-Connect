import { Inject, Injectable } from '@nestjs/common';
import type { Collection, Db } from 'mongodb';
import {
  PanelNetworkSettingsSchema,
  type KnockAnswer,
  type PanelKnock,
  type PanelNetworkSettings,
  type PanelState,
} from '@sampledge/contracts';
import { MONGO_DB } from '../database/database.module.js';

/** One person of MADP and the one account they have here. The id is MADP's person id. */
export interface PanelPersonDoc {
  _id: string;
  userId: string;
  displayName: string;
  audience: 'adult' | 'teen';
  active: boolean;
  noticeAt: Date | null;
  optedOutAt: Date | null;
  guardianConsentAt: Date | null;
  groups: string[];
  /** What the panel's profile said last. The person's own changes here always win over it. */
  place?: { country: string | null; city: string | null } | null;
  photo?: { panel: string; path: string } | null;
  /** The copy of that photo (`avatarKey`), and whether a new one still has to be fetched. */
  photoKey?: string | null;
  photoDue?: boolean;
  photoTries?: number;
  host?: boolean;
  /** Pressed Join or Leave inside Connect. */
  joinedAt: Date | null;
  leftAt: Date | null;
  suspended: { at: Date; reason: string; by: string } | null;
  /** The SampConnect Terms they agreed to, and where: a panel's sign-up, or here. */
  terms?: { version: string; at: Date; via: string } | null;
  /** They deleted their account here. MADP does not make it again; only they can start again. */
  deletedAt?: Date | null;
  /** When MADP last sent the answers of their panel's basic profile (docs/panel-network.md). */
  basicsAt?: Date | null;
  /** MADP switched SampConnect on for this teen. */
  teenAccess?: boolean;
  /** When everything of the account was gone. */
  erasedAt?: Date | null;
  /**
   * The country they last came in from, by their internet address. Only the two letters are kept,
   * never the address, and nothing is closed by it: MADP looks when it differs from the profile.
   */
  seenCountry?: { code: string; at: Date } | null;
  /**
   * The account behind this person is one they made themselves, with their own e-mail. It is an
   * ordinary account of the Network; the panel's rules count only in what a panel opened.
   */
  own?: boolean;
  /** Another account has the same mailbox: they show with a code that it is theirs before they join. */
  twin?: string | null;
  /** Keyed hashes of the e-mails their panels checked. Never an address. */
  emailKeys?: string[];
  /** Merged into this person in MADP; the account is closed. */
  mergedInto: string | null;
  state: PanelState;
  createdAt: Date;
  updatedAt: Date;
}

/** For counts and lists: a teen is not in them while SampConnect is off for teens. */
export const NO_CLOSED_TEENS = {
  $or: [{ audience: 'adult' as const }, { teenAccess: true }],
};

/** One panel account. The id is `<panel>:<member id on the panel>`, so it has one owner. */
export interface PanelAccountDoc {
  _id: string;
  panel: string;
  externalUserId: string;
  personId: string;
  linkedAt: Date;
  /** The last time they came in through this panel: a complaint belongs to that one. */
  openedAt?: Date;
}

/** Somebody a panel wanted to open SampConnect for and who can't come in yet. Same id as the account. */
export interface PanelKnockDoc {
  _id: string;
  panel: string;
  externalUserId: string;
  state: PanelKnock['state'];
  /** The newest try. */
  at: Date;
  /** Why MADP makes no account, or null while it has not looked. */
  answer: KnockAnswer | null;
  answeredAt: Date | null;
}

export interface PanelDoc {
  _id: string;
  name: string;
  origins: string[];
  enabled: boolean;
  listing: 'join' | 'notice';
  keyHash: string | null;
  keyPrefix: string | null;
  lastUsedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

/** MADP's own key, made in the Console (Connected apps → MADP). */
export interface MadpLinkDoc {
  _id: 'link';
  keyHash: string | null;
  keyPrefix: string | null;
  createdAt: Date;
  createdBy: string;
  lastUsedAt: Date | null;
}

type SettingsDoc = { _id: 'settings' } & Partial<PanelNetworkSettings>;

/** The collections of the panel network (migration 171). */
@Injectable()
export class PanelStore {
  readonly people: Collection<PanelPersonDoc>;
  readonly accounts: Collection<PanelAccountDoc>;
  readonly knocks: Collection<PanelKnockDoc>;
  readonly panels: Collection<PanelDoc>;
  /** Exists from the first connection code on, also after MADP was disconnected. */
  readonly link: Collection<MadpLinkDoc>;
  private readonly config: Collection<SettingsDoc>;

  constructor(@Inject(MONGO_DB) private readonly db: Db) {
    this.people = db.collection('panel_people');
    this.accounts = db.collection('panel_accounts');
    this.knocks = db.collection('panel_knocks');
    this.panels = db.collection('panel_panels');
    this.link = db.collection('panel_settings');
    this.config = db.collection('panel_settings');
  }

  async settings(): Promise<PanelNetworkSettings> {
    const doc = await this.config.findOne({ _id: 'settings' });
    return PanelNetworkSettingsSchema.parse(doc ?? {});
  }

  async saveSettings(patch: Partial<PanelNetworkSettings>): Promise<PanelNetworkSettings> {
    if (Object.keys(patch).length)
      await this.config.updateOne({ _id: 'settings' }, { $set: patch }, { upsert: true });
    return this.settings();
  }

  /**
   * An account is deleted: what is left of Publish and Communities. Both sections are gone (29
   * December 2026) and their data was kept. Likes and votes stay as numbers.
   */
  async forgetOldContent(userId: string): Promise<void> {
    await Promise.all([
      this.db.collection('connect_community_members').deleteMany({ userId }),
      this.db.collection('connect_post_marks').deleteMany({ userId }),
    ]);
  }

  /**
   * Panel accounts of teens for whom SampConnect is off. MADP is not shown their old chats and
   * complaints either; they are back when it is switched on.
   */
  async closedTeens(): Promise<string[]> {
    const people = await this.people
      .find({ audience: 'teen', teenAccess: { $ne: true } }, { projection: { _id: 1 } })
      .toArray();
    if (!people.length) return [];
    const rows = await this.accounts
      .find({ personId: { $in: people.map((p) => p._id) } }, { projection: { _id: 1 } })
      .toArray();
    return rows.map((r) => r._id);
  }
}
