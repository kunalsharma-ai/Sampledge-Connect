import { Inject, Injectable } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import {
  CONNECT_SECTION_IDS,
  ERROR_CODES,
  PANEL_MAX_FILE_BYTES,
  TEEN_CONNECT_SECTIONS,
  type ConnectSection,
  type PanelNetworkSettings,
  type PanelState,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, toApiError } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { memberRoute, panelRouteExists, routePath } from './panel-routes.js';
import { PanelStore } from './panel-store.js';

const TTL_MS = 5_000;

export interface PanelMember {
  state: PanelState;
  audience: 'adult' | 'teen';
  groups: string[];
  /** Allowed by MADP to hold official live sessions. */
  host: boolean;
}

/** The sections one person has: switched on by MADP, and within what a teen may have. */
export function sectionsFor(s: PanelNetworkSettings, m: PanelMember): ConnectSection[] {
  if (!s.enabled || (m.state !== 'listed' && m.state !== 'teen')) return [];
  const off = new Set([...s.sectionsOff, ...m.groups.flatMap((g) => s.sectionsOffFor[g] ?? [])]);
  return CONNECT_SECTION_IDS.filter(
    (x) =>
      !off.has(x) &&
      (m.state === 'listed' || (TEEN_CONNECT_SECTIONS.includes(x) && s.teenSections.includes(x))),
  );
}

/**
 * What a member of MADP's panels may do (docs/panel-network.md). Everything is decided here, on
 * the server; the web app only hides what this would refuse. Does nothing on a normal
 * installation (`on` is false).
 */
@Injectable()
export class PanelAccess {
  readonly on: boolean;
  private readonly members = new Map<string, { at: number; member: PanelMember | null }>();
  private current: { at: number; settings: PanelNetworkSettings } | null = null;

  constructor(
    @Inject(APP_CONFIG) cfg: AppConfig,
    private readonly store: PanelStore,
    private readonly network: NetworkTenant,
  ) {
    this.on = cfg.PANEL_NETWORK;
  }

  /**
   * First in line for every request: a route that is not on the list does not exist here, and no
   * upload over 1 MB is read, whichever route it is for.
   */
  readonly middleware = (req: Request, res: Response, next: NextFunction): void => {
    if (!this.on) return next();
    const refuse = (e: AppError) => {
      // The rest of the body is not read: the connection ends with the answer.
      res.setHeader('Connection', 'close');
      res.status(ERROR_CODES[e.code].status).json({ error: toApiError(e) });
    };
    if (!panelRouteExists(req.method, routePath(req.originalUrl))) return refuse(notFound('Page'));
    const type = String(req.headers['content-type'] ?? '');
    // JSON has its own, smaller limit in the parser.
    if (!/^application\/json\b/i.test(type)) {
      if (req.headers['transfer-encoding'])
        return refuse(new AppError('VALIDATION_FAILED', 'Send the file with its size'));
      if (Number(req.headers['content-length'] ?? 0) > PANEL_MAX_FILE_BYTES)
        return refuse(new AppError('PAYLOAD_TOO_LARGE', 'Files can be up to 1 MB'));
    }
    next();
  };

  async settings(): Promise<PanelNetworkSettings> {
    if (this.current && Date.now() - this.current.at < TTL_MS) return this.current.settings;
    const settings = await this.store.settings();
    this.current = { at: Date.now(), settings };
    return settings;
  }

  /** The member's state now, or null for an account MADP did not make. */
  async member(userId: string): Promise<PanelMember | null> {
    const hit = this.members.get(userId);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.member;
    const net = await this.network.scoped();
    const p = await net.network_profiles.findOne(
      { userId },
      { projection: { panel: 1, suspendedAt: 1, accountOff: 1 } },
    );
    const member: PanelMember | null = p?.panel
      ? {
          audience: p.panel.audience,
          groups: p.panel.groups,
          host: !!p.panel.host,
          // Suspended by the safety rules of SampConnect itself, not by MADP.
          state: p.suspendedAt && !p.accountOff ? 'suspended' : p.panel.state,
        }
      : null;
    if (this.members.size > 20_000) this.members.clear();
    this.members.set(userId, { at: Date.now(), member });
    return member;
  }

  forget(userId?: string) {
    if (userId) this.members.delete(userId);
    else {
      this.members.clear();
      this.current = null;
    }
  }

  /** Called by the auth guard for every signed-in request. */
  async checkRoute(ctx: TenantContext, method: string, url: string): Promise<void> {
    const path = routePath(url);
    const route = memberRoute(method, path);
    if (!route) throw notFound('Page');
    const [settings, member, mine] = await Promise.all([
      this.settings(),
      this.member(ctx.userId),
      this.network.isNetwork(ctx.tenantId),
    ]);
    if (!mine || !member) throw forbidden('Open Connect from your dashboard');
    if (route.open === 'all') return;
    if (!settings.enabled) throw forbidden('Connect is closed right now');
    if (member.state !== 'listed' && !(member.state === 'teen' && route.open === 'teen'))
      throw forbidden(
        member.state === 'teen'
          ? 'This is not part of Connect for teens'
          : member.state === 'waiting' || member.state === 'left'
            ? 'Join Connect first'
            : 'Connect is not open for this account',
      );
    if (route.section && !sectionsFor(settings, member).includes(route.section))
      throw forbidden('This section is switched off');
    if (route.host && !member.host) throw forbidden('Only the team can go live');
    if (path === '/v1/uploads' && !settings.attachments)
      throw forbidden('Sending files is switched off');
    if (route.connectedTo !== undefined) {
      const other = path.split('/')[route.connectedTo] ?? '';
      if (other !== ctx.userId && !(await this.connected(ctx.userId, other)))
        throw forbidden('Only for people you are connected with');
    }
  }

  /** The live connection (new messages, typing, presence): only for listed members. */
  async assertLive(ctx: TenantContext): Promise<void> {
    const [settings, member] = await Promise.all([this.settings(), this.member(ctx.userId)]);
    if (!settings.enabled || member?.state !== 'listed')
      throw forbidden('Connect is not open for this account');
  }

  private async connected(a: string, b: string): Promise<boolean> {
    const net = await this.network.scoped();
    return !!(await net.network_connections.findOne({ userId: a, otherUserId: b }));
  }

  /**
   * Before a chat starts and before every message, edit and reaction in it: an accepted
   * connection, both people listed adults, and Messages on. A follow or a request that is still
   * waiting is not enough. Blocks and personal privacy were checked before (contact-rules.ts).
   */
  async assertMayWrite(me: string, other: string): Promise<void> {
    const [settings, mine, theirs] = await Promise.all([
      this.settings(),
      this.member(me),
      this.member(other),
    ]);
    if (!settings.messaging || !mine || !sectionsFor(settings, mine).includes('messages'))
      throw forbidden('Messages are switched off');
    if (theirs?.state !== 'listed') throw forbidden('This person is not available');
    if (!(await this.connected(me, other)))
      throw new AppError(
        'FORBIDDEN',
        'You can write to each other once your connection request is accepted',
        { reason: 'not_connected' },
      );
  }

  /** Before a connection request is sent or accepted. */
  async assertMayAsk(me: string, other: string): Promise<void> {
    const [settings, mine, theirs] = await Promise.all([
      this.settings(),
      this.member(me),
      this.member(other),
    ]);
    if (!settings.connectionRequests) throw forbidden('New connections are switched off');
    // The same answer as for someone who does not exist: nothing is given away about them.
    if (mine?.state !== 'listed' || theirs?.state !== 'listed') throw notFound('Person');
  }

  async assertFileFits(sizeBytes: number): Promise<void> {
    if (!this.on) return;
    const max = (await this.settings()).maxFileBytes;
    if (sizeBytes > max)
      throw new AppError(
        'VALIDATION_FAILED',
        `Files can be up to ${max >= 1024 * 1024 ? '1 MB' : `${Math.floor(max / 1024)} KB`}`,
        { reason: 'file-rules' },
      );
  }
}
