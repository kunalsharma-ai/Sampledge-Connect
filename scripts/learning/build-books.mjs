#!/usr/bin/env node
/**
 * The first list of the Free E-Book Library (docs/learning-hub.md → Books): titles and links only,
 * no texts. The API fetches the public-domain ones itself, one every few seconds.
 *
 *   pnpm --filter @sampledge/api build
 *   node scripts/learning/build-books.mjs <folder>
 *
 * <folder> holds what the sources answered: `cat.csv.gz` (Project Gutenberg's catalogue from its
 * mirror), `osx.json` (OpenStax' list of books) and `doab/*.xml` (Directory of Open Access Books).
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import {
  csvRows,
  readCatalogRow,
  readDoab,
  readOpenStax,
} from '../../apps/api/dist/learning/book-sources.js';

const VERSION = 1;
const CLASSICS = 1100;
const LINKS = 4200;
const YEAR = 2026;
const from = process.argv[2];
if (!from) throw new Error('Usage: build-books.mjs <folder>');

// ─── classics ───────────────────────────────────────────────────────────────

/** Authors many people look for; each of their books counts as known. */
const KNOWN =
  /Jane Austen|Charles Dickens|Mark Twain|Arthur Conan Doyle|Robert Louis Stevenson|Lewis Carroll|Mary Wollstonecraft Shelley|Bram Stoker|Oscar Wilde|Emily Brontë|Charlotte Brontë|Anne Brontë|George Eliot|Thomas Hardy|Herman Melville|Edgar Allan Poe|Nathaniel Hawthorne|Louisa May Alcott|Jules Verne|H\. G\. .*Wells|Rudyard Kipling|Jack London|L\. Frank .*Baum|J\. M\. .*Barrie|Kenneth Grahame|Beatrix Potter|Frances Hodgson Burnett|Jonathan Swift|Daniel Defoe|William Shakespeare|Homer$|Virgil|Dante|Plato$|Aristotle|Marcus Aurelius|Epictetus|Seneca|Leo Tolstoy|Fyodor Dostoyevsky|Anton Pavlovich Chekhov|Ivan .*Turgenev|Nikolai .*Gogol|Victor Hugo|Alexandre Dumas|Gustave Flaubert|Honoré de Balzac|Émile Zola|Guy de Maupassant|Gaston Leroux|Molière|Voltaire|Jean-Jacques Rousseau|Charles Baudelaire|Stendhal|George Sand|Johann Wolfgang von Goethe|Friedrich Schiller|Heinrich Heine|Jacob Grimm|Wilhelm Grimm|H\. C\. .*Andersen|Franz Kafka|Theodor Storm|Theodor Fontane|Friedrich .*Nietzsche|Immanuel Kant|René Descartes|David Hume|John Locke|Adam Smith|John Stuart Mill|Karl Marx|Charles Darwin|Isaac Newton|Michael Faraday|William James|Ralph Waldo Emerson|Henry David Thoreau|Walt Whitman|Emily Dickinson|John Keats|Percy Bysshe Shelley|William Wordsworth|William Blake|Alfred Tennyson|Robert Browning|Lord Byron|George Gordon Byron|Samuel Taylor Coleridge|John Milton|Geoffrey Chaucer|Edmund Spenser|Miguel de Cervantes|Benito Pérez Galdós|Gustavo Adolfo Bécquer|Calderón|Lope de Vega|Machado de Assis|Eça de Queirós|Camilo Castelo Branco|Luís de Camões|Dante Alighieri|Alessandro Manzoni|Carlo Collodi|Luigi Pirandello|Giovanni Verga|Italo Svevo|Grazia Deledda|Henrik Ibsen|August Strindberg|Selma Lagerlöf|Edith Wharton|Henry James|Stephen Crane|O\. Henry|Kate Chopin|Joseph Conrad|G\. K\. .*Chesterton|Wilkie Collins|Anthony Trollope|William Makepeace Thackeray|Elizabeth Cleghorn Gaskell|Walter Scott|Washington Irving|James Fenimore Cooper|Edgar Rice Burroughs|Zane Grey|Benjamin Franklin|Frederick Douglass|Abraham Lincoln|Ulysses S\. .*Grant|Booker T\. .*Washington|Edward Gibbon|Thucydides|Herodotus|Plutarch|Julius Caesar|Tacitus|Sun ?zi|Sunzi|Laozi|Confucius|Rabindranath Tagore|Vatsyayana|Kālidāsa|Kalidasa|Valmiki|Swami Vivekananda|Sigmund Freud|P\. .*Ouspensky|Andrew Lang|Joseph Jacobs|Aesop|Anna Sewell|E\. .*Nesbit|Lucy Maud Montgomery|L\. M\. .*Montgomery|Johanna Spyri|Howard Pyle|Thomas Paine|Edmund Burke|Mary Wollstonecraft|Niccolò Machiavelli|Baruch Spinoza|Benedictus de Spinoza|Blaise Pascal|Michel de Montaigne|Augustine|Thomas More|Francis Bacon|Samuel Smiles|James Allen|Orison Swett Marden|Arnold Bennett|Ambrose Bierce|William Hope Hodgson|Gilbert Keith|Baroness Orczy|Emmuska|Maurice Leblanc|R\. Austin|Anna Katharine Green|Marie Curie|John Ruskin|Flinders Petrie|Euclid|Lafcadio Hearn/i;
/** What there is too little of among the famous names: these may be by anybody. */
const SCARCE = {
  maths: 30,
  psychology: 25,
  science: 40,
  engineering: 25,
  environment: 30,
  education: 22,
  language: 18,
  reference: 12,
  finance: 20,
  business: 20,
  arts: 30,
  hobbies: 32,
  geography: 28,
  politics: 20,
  biography: 28,
  mystery: 25,
  children: 45,
  fantasy: 25,
  adventure: 25,
  poetry: 25,
  philosophy: 30,
  history: 32,
};
const SHARE = { en: 820, fr: 70, de: 60, es: 40, it: 30, pt: 30, nl: 14, fi: 10, te: 6, el: 6, la: 6, zh: 8, sv: 6, da: 6, pl: 4, hu: 6 }; // prettier-ignore
/** Not on a first list: needs a person's look, or isn't a book to read from start to end. */
const LATER =
  /\b(symphony no|midi|the monk|padre amaro|bohemian girl|venus|lady chatterley|ulysses|nana|bel[- ]ami|l'assommoir|la garçonne|bilitis|memoirs of .*(mistress|harlot)|bible|quran|koran|index|bibliograph\w*|catalogue|concordance|complete works|works of|delphi|dictionary|glossary|sermons?|hymns?|songbook|magazine|peter pan|volume \w+|vol\.? ?(\d+|[ivx]+)\b|part (\d+|[ivx]+|one|two)\b|(band|tome|tomo|deel|osa) (\d+|[ivx]+)\b|census|report of|proceedings|nigger|negro\w*|savages?|darkies|coon|jews?|jewish|slavery|uncle tom|tar[- ]baby|little black sambo|race|races|aryan|torture|suicid\w*|opium|hashish|witch\w*|medical|disease\w*|hygiene|remed(y|ies))\b/i;

/** On the shelf "Editor's picks" from the first day. */
const PICKS = [1342, 1661, 84, 11, 98, 1400, 2701, 1260, 768, 345, 174, 120, 164, 103, 55, 17396, 113, 271, 236, 2680, 1497, 132, 205, 1228, 2600, 1184, 135, 996, 74, 514, 45, 289, 2591, 2388, 7164, 108, 1080, 1232, 5827]; // prettier-ignore
const year = YEAR;
const classics = [];
const seen = new Set();
for (const r of csvRows(gunzipSync(readFileSync(join(from, 'cat.csv.gz'))).toString('utf8'))) {
  const f = readCatalogRow(r, year);
  if (!f || LATER.test(r[3]) || LATER.test(f.book.title)) continue;
  // Old medicine is history, not advice; that genre is filled with today's open-access books.
  if (f.book.genres.includes('health')) continue;
  const best = /Best Books Ever|Harvard Classics|Movie Books|Best Loved Spanish/i.test(r[8]);
  const known = f.book.authors.some((a) => KNOWN.test(a));
  classics.push({ f, no: Number(r[0]), score: Number(r[0]) / 1000 - (best ? 60 : 0) - (known ? 45 : 0), best, known: known || best }); // prettier-ignore
}
classics.sort((a, b) => a.score - b.score);
const chosen = new Map();
const byAuthor = new Map();
const byLang = new Map();
const key = (t) => t.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').replace(/^(the|a|an|le|la|les|der|die|das|el) /, '').split(' ').slice(0, 5).join(' '); // prettier-ignore
function take(x) {
  const b = x.f.book;
  const who = b.authors[0];
  const same = `${b.lang} ${who} ${key(b.title.split(':')[0])}`;
  if (chosen.has(x.no) || seen.has(same)) return false;
  if ((byAuthor.get(who) ?? 0) >= (x.known ? 14 : 3)) return false;
  if ((byLang.get(b.lang) ?? 0) >= (SHARE[b.lang] ?? 2)) return false;
  chosen.set(x.no, x);
  seen.add(same);
  byAuthor.set(who, (byAuthor.get(who) ?? 0) + 1);
  byLang.set(b.lang, (byLang.get(b.lang) ?? 0) + 1);
  return true;
}
for (const x of classics) if (PICKS.includes(x.no)) take(x);
for (const x of classics) if (x.best) take(x);
for (const [genre, n] of Object.entries(SCARCE)) {
  let left = n;
  for (const x of classics) {
    if (!left) break;
    if (x.f.book.lang === 'en' && x.f.book.genres[0] === genre && take(x)) left--;
  }
}
for (const x of classics) if (x.known && chosen.size < CLASSICS) take(x);
for (const x of classics) if (x.f.book.lang !== 'en' && chosen.size < CLASSICS) take(x);
const kept = [...chosen.values()].sort((a, b) => a.score - b.score);

// ─── links ──────────────────────────────────────────────────────────────────

const doab = new Map();
for (const file of readdirSync(join(from, 'doab')).filter((x) => x.endsWith('.xml')))
  for (const f of readDoab(readFileSync(join(from, 'doab', file), 'utf8')).books) {
    const b = f.book;
    if (b.text.length < 120 || !b.authors.length || !b.year || b.year < 2005) continue;
    if (/\b(sexual\w*|suicid\w*|gun violence|porn\w*|nazi\w*|genocide|holocaust|terroris\w*|proceedings|conference|jahrbuch|annual report|yearbook|tagung)\b/i.test(b.title)) continue; // prettier-ignore
    doab.set(f.id, f);
  }
/** Every subject gets its turn, the newest books of each first. */
const LANG_SHARE = { en: 2900, fr: 350, es: 350, de: 250, pt: 250, it: 60, pl: 60 };
const lines = new Map();
for (const f of [...doab.values()].sort(
  (a, b) => b.book.year - a.book.year || a.id.localeCompare(b.id),
)) {
  // prettier-ignore
  const g = `${f.book.lang === 'en' ? 'en' : 'other'} ${f.book.genres[0]}`;
  lines.set(g, [...(lines.get(g) ?? []), f]);
}
const links = [];
const langs = new Map();
const publishers = new Map();
for (let i = 0; links.length < LINKS && i < 20_000; i++) {
  let more = false;
  for (const list of lines.values()) {
    const f = list[i];
    if (!f) continue;
    more = true;
    const l = f.book.lang;
    const p = f.book.publisher || '-';
    if ((langs.get(l) ?? 0) >= (LANG_SHARE[l] ?? 20) || (publishers.get(p) ?? 0) >= 500) continue;
    if (links.length >= LINKS) break;
    links.push(f);
    langs.set(l, (langs.get(l) ?? 0) + 1);
    publishers.set(p, (publishers.get(p) ?? 0) + 1);
  }
  if (!more) break;
}
const stax = readOpenStax(readFileSync(join(from, 'osx.json'), 'utf8'));

const picks = new Set(PICKS.map((n) => `pg-${n}`));
const books = [
  ...kept.map((x) => ({ ...x.f, ...(picks.has(x.f.id) ? { featured: true } : {}) })),
  ...stax,
  ...links,
];
const out = new URL('../../apps/api/assets/learning/books.json.gz', import.meta.url);
writeFileSync(out, gzipSync(JSON.stringify({ version: VERSION, books }), { level: 9 }));
const n = (list, of) => Object.entries(Object.groupBy(list, of)).map(([k, v]) => `${k} ${v.length}`).join(', '); // prettier-ignore
console.log(`${kept.length} classics: ${n(kept, (x) => x.f.book.lang)}`);
console.log(n(kept, (x) => x.f.book.genres[0]));
console.log(`${stax.length} from OpenStax, ${links.length} links: ${n(links, (x) => x.book.lang)}`);
console.log(n(links, (x) => x.book.genres[0]));
console.log(`missing picks: ${PICKS.filter((p) => !chosen.has(p)).join(' ')}`);
if (process.argv[3] === '--list')
  for (const x of books) console.log(`${x.id} [${x.book.lang}] ${x.book.title.slice(0, 70)} — ${x.book.authors[0] ?? ''} (${x.book.genres[0]})`); // prettier-ignore
