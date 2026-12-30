/** What happened to the request, from the server's answer (a connection has no `status`). */
export function answeredToast(
  r: { status?: string } | null | undefined,
  accept: boolean,
  name: string,
): { title: string; tone: 'success' | 'info' } {
  if (r?.status === 'cancelled')
    return { title: `${name} took the request back before you answered`, tone: 'info' };
  if (r?.status === 'declined' && accept)
    return { title: 'You had already declined this request', tone: 'info' };
  return accept
    ? { title: `You and ${name} are connected`, tone: 'success' }
    : { title: 'Request declined', tone: 'success' };
}
