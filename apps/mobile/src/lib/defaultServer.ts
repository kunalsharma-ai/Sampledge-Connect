/**
 * Server address the sign-in screens start with. Set EXPO_PUBLIC_SERVER_URL for an EAS build
 * (eas env:create, see docs/mobile-builds.md) so people only type their workspace and email.
 * People can still change it on the screen. Empty when the build has none.
 */
export const DEFAULT_SERVER_URL: string = process.env.EXPO_PUBLIC_SERVER_URL?.trim() ?? '';
