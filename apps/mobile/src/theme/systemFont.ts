import { Platform } from 'react-native';

/** The phone's own font by name, for SVG text (other text only sets a weight). */
export const SYSTEM_FONT = Platform.select({
  ios: 'System',
  web: 'system-ui, -apple-system, Roboto, sans-serif',
  default: 'sans-serif',
});
