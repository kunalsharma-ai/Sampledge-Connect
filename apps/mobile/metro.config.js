// Learn more: https://docs.expo.dev/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// expo-sqlite's web build loads a wasm module (used by the web preview only).
config.resolver.assetExts.push('wasm');

// Customizable symbols (docs/iconverse.md): `Ionicons` from '@expo/vector-icons' is the app's own
// wrapper, which draws the symbols somebody changed in Iconverse Studio. Its subpaths (used by
// the wrapper itself and by menu tiles) stay the original.
const symbols = require('node:path').join(__dirname, 'src/ui/Symbols.tsx');
// react-native-web 0.22 dropped its CommonJS folder, which expo-system-ui still asks for in the
// web preview; the same function lives on under dist/exports.
const MOVED = {
  'react-native-web/dist/cjs/modules/normalizeColor':
    'react-native-web/dist/exports/StyleSheet/compiler/normalizeColor',
};
// The app's font (docs/appearance.md → The font): every Text and TextInput, also those of libraries,
// comes from the app's own wrapper around 'react-native'.
const ui = require('node:path').join(__dirname, 'src/ui');
const letters = `${ui}/reactNative.js`;
/** The web preview's build turns `import { Text } from 'react-native'` into an import of this. */
const WEB_PART = /^react-native-web\/dist\/(?:cjs\/)?exports\/(Text|TextInput|Animated)$/;
config.resolver.resolveRequest = (context, name, platform) =>
  name === 'react-native' && context.originModulePath !== letters
    ? { type: 'sourceFile', filePath: letters }
    : WEB_PART.test(name)
      ? { type: 'sourceFile', filePath: `${ui}/web/${WEB_PART.exec(name)[1]}.js` }
      : name === '@expo/vector-icons' && !context.originModulePath.includes('node_modules')
        ? { type: 'sourceFile', filePath: symbols }
        : context.resolveRequest(context, MOVED[name] ?? name, platform);

// SharedArrayBuffer for expo-sqlite on web needs cross-origin isolation in dev.
config.server.enhanceMiddleware = (middleware) => (req, res, next) => {
  res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  middleware(req, res, next);
};

module.exports = config;
