import { Linking } from 'react-native';
import { isTrustedLink } from '@sampledge/contracts';
import { securityGate } from './securityGate';

/** Our own apps open without a question. */
const ours = (host: string) => host === 'sampledge.com' || host.endsWith('.sampledge.com');

/**
 * Opens an address someone wrote or shared. Trusted websites, calls and emails open at once; for
 * others the reader first sees where it really goes (components/security, docs/security.md).
 * `says`: another website that the words of the link name.
 */
export function openAddress(
  url: string,
  more: { says?: string | null; messageId?: string } = {},
): Promise<unknown> {
  const host = /^https?:\/\/(?:[^/?#]*@)?([^/?#:]+)/i.exec(url)?.[1]?.toLowerCase();
  if (!host || ours(host)) return Linking.openURL(url);
  const o = securityGate.get().opening;
  if (!more.says && (!o.warn || isTrustedLink(url, o.trusted))) return Linking.openURL(url);
  securityGate.leave({ url, says: more.says ?? null, messageId: more.messageId });
  return Promise.resolve();
}
