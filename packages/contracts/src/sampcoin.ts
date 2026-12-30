/**
 * SampCoin: the one currency people earn and use inside SampConnect (docs/sampcoin.md). It is what
 * used to be called "points"; one old point is one SampCoin, so no balance changes. In code and in
 * the database the amounts keep their old field name `points`.
 *
 * A closed loop: no cash value, never bought, sold, sent or withdrawn. The rewards for surveys on
 * the panels are something else and keep their own name, and so do the scores inside a game.
 */
export const COIN_NAME = 'SampCoin';
export const COINS_NAME = 'SampCoins';
export const COIN_CODE = 'SC';

/** "1,250 SC". */
export const sc = (n: number) => `${n.toLocaleString('en')} ${COIN_CODE}`;

/**
 * Texts the Console saved before the new name still say "points". They are shown with the new name
 * without rewriting what is stored; `{points}` and other placeholders stay as they are.
 * A text that would no longer fit in `max` characters keeps its old words.
 */
export function sampCoinWords(text: string, max = Infinity): string {
  const next = text.replace(
    /(\{[a-zA-Z]+\})|(?:(\d[\d,.]*|\{[a-zA-Z]+\})\s+)?\b(points?)\b/gi,
    (
      all: string,
      slot: string | undefined,
      amount: string | undefined,
      word: string,
      at: number,
    ) => {
      if (slot) return slot;
      const before = /\{[a-zA-Z]+\}\s+$/.exec(text.slice(0, at));
      if (amount) return `${amount} ${COIN_CODE}`;
      if (before) return COIN_CODE;
      return word.toLowerCase() === 'point' ? COIN_NAME : COINS_NAME;
    },
  );
  return next.length > max ? text : next;
}
