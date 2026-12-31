import { currencyDigits, type ApiContact } from '@sampledge/contracts';
import type {
  BusinessFeedbackDoc,
  CrmContactDoc,
  CrmDealDoc,
  FormAnswerDoc,
  ServiceBookingDoc,
  ShopOrderDoc,
  ShopProductDoc,
  SupportTicketDoc,
} from '../../database/documents.js';

/**
 * Records as other systems get them, from the REST API and in events. Every field is named here,
 * so what is added to a record later never leaves SampConnect by itself. Notes of the team, access
 * tokens and SampConnect accounts stay inside. Money is in the currency itself (499.5).
 */

const major = (n: number, currency: string) => n / 10 ** currencyDigits(currency);

export const contactView = (c: CrmContactDoc): ApiContact => ({
  id: c._id,
  kind: c.kind,
  name: c.name,
  emails: c.emails,
  phones: c.phones,
  city: c.city,
  country: c.country,
  stage: c.lifecycle,
  source: c.source,
  tags: c.tags,
  consent: c.consent,
  fields: c.customFields,
  createdAt: c.createdAt.toISOString(),
  updatedAt: c.updatedAt.toISOString(),
});
export const dealView = (d: CrmDealDoc, stage: string | null) => ({
  id: d._id,
  title: d.title,
  contactId: d.contactId,
  companyId: d.companyId,
  value: d.value,
  currency: d.currency,
  stage,
  status: d.status,
  expectedCloseAt: d.expectedCloseAt?.toISOString() ?? null,
  closedAt: d.closedAt?.toISOString() ?? null,
  createdAt: d.createdAt.toISOString(),
  updatedAt: d.updatedAt.toISOString(),
});
export const orderView = (o: ShopOrderDoc) => ({
  id: o._id,
  number: o.number,
  status: o.status,
  currency: o.currency,
  total: major(o.total, o.currency),
  paid: major(o.paid - o.refunded, o.currency),
  receive: o.receive,
  lines: o.lines.map((l) => ({
    productId: l.productId,
    name: l.name,
    quantity: l.qty,
    price: major(l.unit, o.currency),
  })),
  customer: { ...o.customer },
  /** The email or phone was only typed, not checked. */
  contactId: o.contactId,
  createdAt: o.createdAt.toISOString(),
  updatedAt: o.updatedAt.toISOString(),
});
export const bookingView = (b: ServiceBookingDoc) => ({
  id: b._id,
  number: b.number,
  status: b.status,
  service: b.serviceName,
  people: b.people,
  startsAt: b.startsAt.toISOString(),
  endsAt: b.endsAt.toISOString(),
  customer: { ...b.customer },
  contactId: b.contactId,
  createdAt: b.createdAt.toISOString(),
  updatedAt: b.updatedAt.toISOString(),
});
export const productView = (p: ShopProductDoc, currency: string) => ({
  id: p._id,
  name: p.name,
  sku: p.sku,
  state: p.state,
  price: major(p.price, currency),
  currency,
  stock: p.stock,
  choices: p.variants.map((v) => ({
    id: v.id,
    name: v.name,
    price: major(v.price ?? p.price, currency),
    stock: v.stock,
  })),
  updatedAt: p.updatedAt.toISOString(),
});
export const formAnswerView = (a: FormAnswerDoc, form: string) => ({
  id: a._id,
  form,
  name: a.name,
  email: a.email,
  phone: a.phone,
  answers: a.answers,
  contactId: a.contactId,
  at: a.at.toISOString(),
});
export const ticketView = (t: SupportTicketDoc) => ({
  id: t._id,
  number: t.number,
  subject: t.subject,
  status: t.status,
  priority: t.priority,
  customer: { ...t.customer },
  contactId: t.contactId,
  dueAt: t.dueAt.toISOString(),
  solvedAt: t.solvedAt?.toISOString() ?? null,
  createdAt: t.createdAt.toISOString(),
  updatedAt: t.updatedAt.toISOString(),
});
export const feedbackView = (f: BusinessFeedbackDoc) => ({
  id: f._id,
  about: f.what,
  question: f.question,
  score: f.score,
  comment: f.comment,
  name: f.customer.name,
  contactId: f.contactId,
  at: f.answeredAt?.toISOString() ?? null,
});
