/**
 * New people choose their own password from an invitation (docs/email.md). On a test server
 * without email the answer to POST /v1/users holds the activation link: this opens it and sets
 * `password`, so the spec can sign them in. Everything else passes through unchanged.
 */
export async function activateInvited<T>(
  apiUrl: string,
  path: string,
  body: unknown,
  answer: T,
): Promise<T> {
  const link = (answer as { invite?: { link: string | null } } | null)?.invite?.link;
  const password = (body as { password?: string } | undefined)?.password;
  if (path !== '/v1/users' || !link || !password) return answer;
  const token = /token=([^&]+)/.exec(link)![1];
  const res = await fetch(`${apiUrl}/v1/auth/invitation/accept`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token, newPassword: password }),
  });
  if (!res.ok) throw new Error(`activating the account: ${res.status} ${await res.text()}`);
  return answer;
}
