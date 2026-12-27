/** The broadcast (or plan, room, replay) a VibeLive link of this server points at, or null. */
export function liveIdOf(url: string, serverUrl: string): string | null {
  try {
    const u = new URL(url);
    if (u.origin !== new URL(serverUrl).origin || !/\/app\/?$/.test(u.pathname)) return null;
    return u.searchParams.get('s') === 'live' ? u.searchParams.get('live') : null;
  } catch {
    return null;
  }
}
