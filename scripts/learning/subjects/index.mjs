import a from './1-science.mjs';
import b from './2-life-and-money.mjs';
import c from './3-people-and-tomorrow.mjs';

const at = new Map([...a, ...b, ...c].map((s) => [s.id, s]));
/** In the order they are shown. */
export const SUBJECTS = [
  'science', 'space', 'geography', 'history', 'ai', 'body', 'nature', 'ocean', 'mind', 'business',
  'finance', 'maths', 'cultures', 'inventions', 'general', 'future', 'environment', 'growth',
].map((id) => at.get(`sub-${id}`)); // prettier-ignore
