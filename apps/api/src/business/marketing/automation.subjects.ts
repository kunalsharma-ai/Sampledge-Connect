import { Injectable } from '@nestjs/common';
import { networkContactId, networkUserIdOf, type WorkflowPerson } from '@sampledge/contracts';
import type {
  ClientProfileDoc,
  CrmContactDoc,
  ExternalConversationDoc,
} from '../../database/documents.js';
import { TenantDb } from '../../database/tenant-db.js';
import { NETWORK_MEMBER } from '../reach/business-reach.service.js';
import { clientIdOf, clientSubjectId } from './subject-id.js';

/**
 * Somebody in a workflow. The same person can be a CRM contact, a customer of the Business Inbox
 * and a member of SampConnect; nobody is copied, the three are looked up when they are needed.
 */
export interface Subject {
  /** How new rows name them: CRM contact first, then SampConnect, then the inbox. */
  id: string;
  /** Every name they can have in rows. */
  ids: string[];
  /** The CRM contact; for others an empty one that is not stored. */
  contact: CrmContactDoc;
  inCrm: boolean;
  networkId: string | null;
  client: ClientProfileDoc | null;
}

@Injectable()
export class AutomationSubjects {
  constructor(private readonly db: TenantDb) {}

  async load(tenantId: string, id: string): Promise<Subject | null> {
    const t = this.db.for(tenantId);
    let networkId = networkUserIdOf(id);
    let contact: CrmContactDoc | null = null;
    let clientId = clientIdOf(id);
    if (networkId)
      clientId =
        (
          await t.external_accounts.findOne({
            provider: 'sampconnect',
            externalUserId: networkId,
          })
        )?.clientId ?? null;
    else if (!clientId) {
      contact = await t.crm_contacts.findOne({ _id: id });
      if (!contact) return null;
      clientId = contact.inboxClientId;
    }
    let client = clientId ? await t.client_profiles.findOne({ _id: clientId }) : null;
    if (client?.mergedInto) client = await t.client_profiles.findOne({ _id: client.mergedInto });
    if (clientIdOf(id) && !client) return null;
    if (client) {
      contact ??= await t.crm_contacts.findOne({ inboxClientId: client._id });
      networkId ??=
        (await t.external_accounts.findOne({ provider: 'sampconnect', clientId: client._id }))
          ?.externalUserId ?? null;
    }
    const ids = [
      contact?._id,
      networkId ? networkContactId(networkId) : null,
      client ? clientSubjectId(client._id) : null,
      id,
    ].filter((x): x is string => !!x);
    return {
      id: ids[0]!,
      ids: [...new Set(ids)],
      contact: contact ?? this.blank(tenantId, ids[0]!, client),
      inCrm: !!contact,
      networkId,
      client,
    };
  }

  /** Somebody who is not in the CRM: known by what they told the inbox, or not at all. */
  private blank(tenantId: string, id: string, c: ClientProfileDoc | null): CrmContactDoc {
    const name = c?.name ?? NETWORK_MEMBER;
    const now = new Date();
    return {
      _id: id,
      tenantId,
      kind: 'person',
      name,
      nameLower: name.toLowerCase(),
      title: null,
      companyId: null,
      emails: c?.email ? [c.email] : [],
      phones: c?.phone ? [c.phone] : [],
      website: null,
      city: null,
      country: null,
      timezone: null,
      source: '',
      sourceDetail: null,
      lifecycle: '',
      ownerId: null,
      tags: [],
      customFields: {},
      consent: {},
      consentAt: null,
      notes: null,
      inboxClientId: c?._id ?? null,
      lastActivityAt: null,
      nextFollowUpAt: null,
      createdBy: '',
      createdAt: now,
      updatedAt: now,
    };
  }

  /** Their latest conversation with the business. */
  async conversation(tenantId: string, s: Subject): Promise<ExternalConversationDoc | null> {
    if (!s.client) return null;
    return this.db
      .for(tenantId)
      .external_conversations.findOne({ clientId: s.client._id }, { sort: { updatedAt: -1 } });
  }

  /** Names for lists. Members who never wrote to the business stay "SampConnect member". */
  async names(tenantId: string, ids: string[]): Promise<Map<string, WorkflowPerson>> {
    const t = this.db.for(tenantId);
    const want = [...new Set(ids)];
    const net = want.map(networkUserIdOf).filter((x): x is string => !!x);
    const accounts = net.length
      ? await t.external_accounts
          .find(
            { provider: 'sampconnect', externalUserId: { $in: net } },
            { projection: { externalUserId: 1, clientId: 1 } },
          )
          .toArray()
      : [];
    const clientOf = new Map<string, string>(
      accounts.map((a) => [networkContactId(a.externalUserId), a.clientId]),
    );
    for (const id of want) {
      const c = clientIdOf(id);
      if (c) clientOf.set(id, c);
    }
    const clientIds = [...new Set(clientOf.values())];
    const crmIds = want.filter((id) => !clientIdOf(id) && !networkUserIdOf(id));
    const [clients, contacts] = await Promise.all([
      clientIds.length
        ? t.client_profiles.find({ _id: { $in: clientIds } }, { projection: { name: 1 } }).toArray()
        : [],
      t.crm_contacts
        .find(
          {
            $or: [
              { _id: { $in: crmIds } },
              ...(clientIds.length ? [{ inboxClientId: { $in: clientIds } }] : []),
            ],
          },
          { projection: { name: 1, inboxClientId: 1 } },
        )
        .toArray(),
    ]);
    const client = new Map(clients.map((c) => [c._id, c.name]));
    const byClient = new Map(contacts.map((c) => [c.inboxClientId, c]));
    const byId = new Map(contacts.map((c) => [c._id, c]));
    const out = new Map<string, WorkflowPerson>();
    for (const id of want) {
      const c = clientOf.get(id);
      const contact = byId.get(id) ?? (c ? byClient.get(c) : undefined);
      if (contact) out.set(id, { id: contact._id, name: contact.name, inCrm: true });
      else if (c && client.has(c)) out.set(id, { id, name: client.get(c)!, inCrm: false });
      else if (networkUserIdOf(id)) out.set(id, { id, name: NETWORK_MEMBER, inCrm: false });
    }
    return out;
  }
}
