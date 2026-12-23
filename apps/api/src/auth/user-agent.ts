/** "Chrome on Windows" from a User-Agent header, for sign-in history; null when unrecognised. */
export function describeUserAgent(ua: string | null | undefined): string | null {
  if (!ua) return null;
  if (/okhttp|CFNetwork|Expo\//i.test(ua))
    return /okhttp/i.test(ua) ? 'Phone app on Android' : 'Phone app on iOS';
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Electron\//.test(ua)
      ? 'Desktop app'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Chrome\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : null;
  // Phones first: iPhones say "like Mac OS X" and Android says "Linux".
  const os = /iPhone|iPad/.test(ua)
    ? 'iOS'
    : /Android/.test(ua)
      ? 'Android'
      : /Windows/.test(ua)
        ? 'Windows'
        : /Mac OS X/.test(ua)
          ? 'macOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : null;
  return browser ? `${browser}${os ? ` on ${os}` : ''}` : null;
}
