import {
  APP_DETAIL_FROM_LABELS,
  APP_GUIDE_SUPPORT_LABELS,
  type AppGuide,
} from '@sampledge/contracts';
import type { Block, DocLogo, DocModel } from '../documents/model.js';

/** "Details needed" for one application, to print or send to its team. Never holds a secret. */
export function appChecklistModel(
  g: AppGuide,
  ws: { issuer: string; orgName: string; appName: string; logo: DocLogo | null; brand: string },
): DocModel {
  const table = (required: boolean): Block => ({
    kind: 'table',
    columns: ['Detail', 'What it is for', 'Where to get it', 'Value'],
    widths: [0.22, 0.25, 0.33, 0.2],
    rows: g.details
      .filter((d) => d.required === required)
      .map((d) => [
        d.detail,
        d.purpose,
        `${APP_DETAIL_FROM_LABELS[d.from]}. ${d.where}`,
        d.detail === 'Issuer URL'
          ? ws.issuer
          : d.detail === 'Client secret'
            ? 'Do not write it here'
            : '',
      ]),
  });
  const blocks: Block[] = [
    { kind: 'paragraph', text: g.summary },
    { kind: 'heading', text: 'Details needed' },
    table(true),
  ];
  if (g.details.some((d) => !d.required))
    blocks.push({ kind: 'heading', text: 'Optional details' }, table(false));
  blocks.push(
    { kind: 'heading', text: `Steps in ${g.key === 'other' ? 'the application' : g.name}` },
    { kind: 'list', style: 'number', items: g.steps },
    { kind: 'heading', text: 'What the application’s team must build' },
    g.teamMustBuild.length
      ? { kind: 'list', style: 'check', items: g.teamMustBuild }
      : { kind: 'paragraph', text: 'Nothing. It works with the application as it is today.' },
    { kind: 'heading', text: 'Accounts' },
    { kind: 'paragraph', text: g.account },
    { kind: 'heading', text: 'If something goes wrong' },
    {
      kind: 'list',
      style: 'bullet',
      items: g.troubleshooting.map((x) => `${x.problem}. ${x.fix}`),
    },
    {
      kind: 'paragraph',
      muted: true,
      text: `${ws.appName} is the sign-in server: it makes the Client ID and Client secret, and they are pasted into the application, not the other way round. Send the secret only to the person who sets it up, never by email or chat.`,
    },
  );
  return {
    title: `Connect ${g.key === 'other' ? 'an application' : g.name}`,
    subtitle: `Details needed for one-click sign-in from ${ws.appName}`,
    eyebrow: 'Connection checklist',
    orgName: ws.orgName,
    appName: ws.appName,
    logo: ws.logo,
    brand: ws.brand,
    language: 'en',
    facts: [
      ['Today', APP_GUIDE_SUPPORT_LABELS[g.support]],
      ['Issuer URL', ws.issuer],
      ...(g.checkedOn ? [['Checked against its code on', g.checkedOn] as [string, string]] : []),
    ],
    blocks,
    footer: `${ws.appName} · Connection checklist`,
    watermark: null,
    author: ws.orgName,
    subject: `Details needed to connect ${g.name}`,
  };
}
