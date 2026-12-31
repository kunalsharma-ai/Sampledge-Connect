/** Workflow id of somebody in the Business Inbox who is not in the CRM (automation.subjects.ts). */
export const clientSubjectId = (clientId: string) => `cli_${clientId}`;
export const clientIdOf = (id: string) => (id.startsWith('cli_') ? id.slice(4) : null);
