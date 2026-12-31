// 'react-native' for the whole app, libraries included (metro.config.js): the same, except that
// Text and TextInput are drawn in the app's font (docs/appearance.md → The font).
const React = require('react');
const RN = require('react-native');

/** What a text stands in: nothing, a text in the app's font, or one with a family of its own. */
const Inside = React.createContext('none');
let font;
/** Late, because these import 'react-native', which is this file. */
const parts = () => (font ??= { ...require('./appFont'), ...require('./letters') });

function useLetters(style, inside) {
  const { currentLetters, lettersFor, onLetters } = parts();
  const letters = React.useSyncExternalStore(onLetters, currentLetters, currentLetters);
  const flat = RN.StyleSheet.flatten(style);
  const add = lettersFor(flat, letters, inside);
  return { own: !!flat?.fontFamily, style: add ? [style, add] : style };
}

function Text(props) {
  const inside = React.useContext(Inside);
  const s = useLetters(props.style, inside);
  const text = React.createElement(RN.Text, { ...props, style: s.style });
  // Only text with something inside it has to tell what it is.
  const c = props.children;
  if (c == null || typeof c === 'string' || typeof c === 'number') return text;
  const here = s.own || inside === 'own' ? 'own' : 'app';
  return here === inside ? text : React.createElement(Inside.Provider, { value: here }, text);
}

function TextInput(props) {
  const s = useLetters(props.style, 'none');
  return React.createElement(RN.TextInput, { ...props, style: s.style });
}
Object.defineProperty(TextInput, 'State', { get: () => RN.TextInput.State });

let animated;
const own = {
  Text: () => Text,
  TextInput: () => TextInput,
  Animated: () =>
    (animated ??= Object.defineProperties(
      {},
      {
        ...Object.getOwnPropertyDescriptors(RN.Animated),
        Text: { enumerable: true, value: RN.Animated.createAnimatedComponent(Text) },
      },
    )),
};
// Everything else as it is, still read only when it is used.
const all = Object.getOwnPropertyDescriptors(RN);
for (const [name, get] of Object.entries(own))
  all[name] = { enumerable: true, configurable: true, get };
module.exports = Object.defineProperties({}, all);
