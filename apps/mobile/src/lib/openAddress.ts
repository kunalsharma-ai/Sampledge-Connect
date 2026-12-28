import { Linking } from 'react-native';
import { securityGate } from './securityGate';

/** Our own apps open without a question. */
const ours = (host: string) => host === 'sampledge.com' || host.endsWith('.sampledge.com');

/**
 * Opens an address someone wrote or shared. A website first shows where it really goes and what
 * the server knows about it (components/security); calls and emails open at once.
 */
export function openAddress(url: string): Promise<unknown> {
  const host = /^https?:\/\/(?:[^/?#]*@)?([^/?#:]+)/i.exec(url)?.[1]?.toLowerCase();
  if (!host || ours(host)) return Linking.openURL(url);
  securityGate.leave(url);
  return Promise.resolve();
}
