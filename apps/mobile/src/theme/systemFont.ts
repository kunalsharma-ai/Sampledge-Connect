import { Platform } from 'react-native';

/** The app's font by name, for SVG text (other text only sets a weight, see ui/reactNative.js). */
export const SYSTEM_FONT = Platform.select({
  web: 'Poppins-Medium, system-ui, -apple-system, Roboto, sans-serif',
  default: 'Poppins-Medium',
});
