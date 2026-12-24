import SMTPConnection from 'nodemailer/lib/smtp-connection';
import type { IntegrationValues } from '@sampledge/contracts';

/** SMTP settings ready to use: cleaned up, with the encryption that fits the port. */
export interface SmtpSettings {
  host: string;
  port: number;
  security: 'tls' | 'starttls' | 'none';
  username: string | null;
  password: string | null;
  fromName: string | null;
  fromEmail: string;
  replyTo: string | null;
  timeoutMs: number;
  allowSelfSigned: boolean;
}

/** Accepts "addr@host" or "Display Name <addr@host>". */
export function parseAddress(raw: string): { name: string; email: string } {
  const m = /^\s*"?([^"<]*?)"?\s*<([^<>]+)>\s*$/.exec(raw);
  return m ? { name: m[1]!.trim(), email: m[2]!.trim() } : { name: '', email: raw.trim() };
}

/**
 * Port 465 speaks TLS from the first byte and 587 or 25 start in plain text. The other
 * combination can never connect: both sides wait for each other until the timeout. So the
 * port decides between the two kinds of encryption, never whether to encrypt.
 */
export function securityFor(port: number, chosen: unknown): SmtpSettings['security'] {
  const c = chosen === 'tls' || chosen === 'none' ? chosen : 'starttls';
  if (port === 465) return 'tls';
  if (c === 'tls' && (port === 587 || port === 25)) return 'starttls';
  return c;
}

export function smtpFrom(v: IntegrationValues): SmtpSettings | null {
  const host = String(v.host ?? '')
    .trim()
    .replace(/^[a-z]+:\/\//i, '')
    .replace(/\/+$/, '');
  if (!host || !v.from) return null;
  const port = Number(v.port ?? 587);
  const from = parseAddress(String(v.from));
  // Copying a password from a web page often brings a space or line break with it.
  let password = v.password ? String(v.password).trim() : null;
  // Google shows app passwords as "abcd efgh ijkl mnop"; the spaces aren't part of it.
  if (password && /^([a-z]{4} ){3}[a-z]{4}$/i.test(password)) password = password.replace(/ /g, '');
  const timeout = Number(v.timeout ?? 15);
  return {
    host,
    port,
    security: securityFor(port, v.security),
    username: v.username ? String(v.username).trim() : null,
    password,
    fromName: String(v.fromName ?? '').trim() || from.name || null,
    fromEmail: from.email,
    replyTo: v.replyTo ? String(v.replyTo).trim() : null,
    timeoutMs: (Number.isFinite(timeout) ? Math.min(60, Math.max(5, timeout)) : 15) * 1000,
    allowSelfSigned: v.allowSelfSigned === true,
  };
}

/** Options shared by sending and by the checks, so a passing check means sending works too. */
export function smtpOptions(s: SmtpSettings) {
  return {
    host: s.host,
    port: s.port,
    secure: s.security === 'tls',
    requireTLS: s.security === 'starttls',
    connectionTimeout: s.timeoutMs,
    greetingTimeout: s.timeoutMs,
    socketTimeout: Math.max(30_000, s.timeoutMs),
    // "None" still encrypts when the server offers it. Its certificate isn't checked then:
    // unverified encryption is better than the plain text that was asked for.
    tls: { rejectUnauthorized: !(s.allowSelfSigned || s.security === 'none') },
  };
}

interface SmtpError {
  code?: string;
  responseCode?: number;
  response?: string;
  command?: string;
  message?: string;
  cause?: { code?: string };
}

/** A failure to send, in words an administrator can act on. Never holds credentials. */
export class MailError extends Error {
  constructor(
    message: string,
    /** Worth trying again by itself: connection trouble, or a "try later" answer. */
    readonly transient: boolean,
    readonly smtpResponse: string | null = null,
  ) {
    super(message);
  }
}

const CERT_CODES =
  /SELF_SIGNED|CERT_|UNABLE_TO_|DEPTH_ZERO|ERR_TLS_CERT|certificate|self.signed|altnames/i;

/** The server's answer, without any address or token it may repeat back at length. */
const answer = (r: string | undefined) =>
  r
    ? r
        .replace(/[\r\n]+/g, ' ')
        .trim()
        .slice(0, 300)
    : null;

export function explainSmtpError(e: unknown, s: SmtpSettings | null): MailError {
  if (e instanceof MailError) return e;
  const err = (e ?? {}) as SmtpError;
  const said = answer(err.response);
  const text = `${err.code ?? ''} ${err.cause?.code ?? ''} ${err.message ?? ''}`;
  const at = s ? `${s.host}:${s.port}` : 'the mail server';
  if (err.code === 'EAUTH' || err.responseCode === 535 || err.responseCode === 534) {
    const host = s?.host ?? '';
    const hint = /gmail|google/i.test(host)
      ? ' Gmail needs an app password (Google Account → Security → App passwords).'
      : /office365|outlook|microsoft/i.test(host)
        ? ' Microsoft 365 also needs “Authenticated SMTP” switched on for this mailbox.'
        : /zoho|yahoo|mail\.me|icloud/i.test(host)
          ? ' This provider needs an app password when two-step verification is on.'
          : '';
    if (/missing credentials/i.test(err.message ?? ''))
      return new MailError('Enter the username and the password for the mail server.', true, said);
    return new MailError(`The mail server refused the username or password.${hint}`, true, said);
  }
  if (CERT_CODES.test(text))
    return new MailError(
      `${at} has a security certificate that can’t be trusted (${/altnames|ALTNAME/i.test(text) ? 'it is for another name' : /expired/i.test(text) ? 'it has expired' : 'it is self-signed or incomplete'}). Fix the certificate or, for your own server, accept a self-signed one.`,
      true,
      said,
    );
  if (/wrong version number|EPROTO|packet length too long|ssl3_get_record/i.test(text))
    return new MailError(
      `${at} doesn’t use the encryption that was chosen. Use port 465 with SSL/TLS or port 587 with STARTTLS.`,
      true,
      said,
    );
  if (err.command === 'STARTTLS' || (/STARTTLS/i.test(text) && !err.responseCode))
    return new MailError(
      `${at} doesn’t offer STARTTLS. Use port 465 with SSL/TLS, or ask your mail provider.`,
      true,
      said,
    );
  if (/ENOTFOUND|EAI_AGAIN|EDNS/.test(text))
    return new MailError(
      `The mail server ${s?.host ?? ''} was not found. Check the host name.`,
      true,
    );
  if (/ECONNREFUSED/.test(text))
    return new MailError(`${at} refused the connection. Check the host and port.`, true);
  if (/ETIMEDOUT|ECONNECTION|ESOCKET|ECONNRESET|EHOSTUNREACH|ENETUNREACH|timeout/i.test(text))
    return new MailError(
      `${at} did not answer in time. Check the port, and that this server’s firewall or hosting provider allows outgoing mail on it.`,
      true,
      said,
    );
  if (err.responseCode) {
    const temporary = err.responseCode < 500;
    if (
      err.command === 'MAIL FROM' ||
      /sender|not owned|not allowed to send|relay/i.test(said ?? '')
    )
      return new MailError(
        `The mail server refused the sender ${s?.fromEmail ?? 'address'}. Use the mailbox you sign in with, or an alias it may send as.`,
        true,
        said,
      );
    if (err.command === 'RCPT TO' || err.code === 'EENVELOPE')
      return new MailError(
        temporary
          ? 'The mail server can’t accept mail for this address right now.'
          : 'The mail server refused the recipient’s address. Check it for typing mistakes.',
        temporary,
        said,
      );
    return new MailError(
      `The mail server refused the message: ${said ?? err.responseCode}`,
      temporary,
      said,
    );
  }
  return new MailError(String(err.message ?? 'Sending failed').slice(0, 200), false, said);
}

/**
 * Connects to the mail server, and signs in when `signIn` is true. Nothing is sent. Throws a
 * MailError when a step fails.
 */
export async function checkSmtp(
  s: SmtpSettings,
  signIn: boolean,
): Promise<{ ok: true; message: string }> {
  const c = new SMTPConnection(smtpOptions(s));
  try {
    await new Promise<void>((resolve, reject) => {
      c.once('error', reject);
      c.connect((e?: Error | null) => (e ? reject(e) : resolve()));
    });
    c.on('error', () => undefined);
    const how = c.secure ? 'with an encrypted connection' : 'without encryption';
    if (!signIn) return { ok: true, message: `Reached ${s.host}:${s.port} ${how}.` };
    if (!s.username)
      return {
        ok: true,
        message: `Reached ${s.host}:${s.port} ${how}. No username is set, so there was no sign-in to check.`,
      };
    await new Promise<void>((resolve, reject) => {
      c.once('error', reject);
      c.login({ user: s.username!, pass: s.password ?? '' }, (e?: Error | null) =>
        e ? reject(e) : resolve(),
      );
    });
    return { ok: true, message: `Signed in to ${s.host} as ${s.username} ${how}.` };
  } catch (e) {
    throw explainSmtpError(e, s);
  } finally {
    try {
      c.quit();
    } catch {
      /* already closed */
    }
    c.close();
  }
}
