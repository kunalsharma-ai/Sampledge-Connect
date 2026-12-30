const GMAIL = new Set(['gmail.com', 'googlemail.com']);

/**
 * One mailbox, one spelling (docs/network.md → One e-mail, one account): small letters, no spaces, no
 * `+tag`, and for Gmail no dots. Only for finding the same mailbox again; mail goes to the address as
 * the person wrote it. Null for the made-up addresses of accounts that have none.
 */
export function mailboxOf(email: string): string | null {
  const s = email.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
  const at = s.lastIndexOf('@');
  if (at < 1 || at === s.length - 1) return null;
  let local = s.slice(0, at);
  let domain = s.slice(at + 1).replace(/\.$/, '');
  if (!domain || domain.endsWith('.invalid')) return null;
  const plus = local.indexOf('+');
  if (plus > 0) local = local.slice(0, plus);
  if (GMAIL.has(domain)) {
    domain = 'gmail.com';
    local = local.replaceAll('.', '');
  }
  return local ? `${local}@${domain}` : null;
}
