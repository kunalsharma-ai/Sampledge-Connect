/**
 * Adds the great books of India to the library that comes with the app (docs/learning-hub.md →
 * Great books of India): their entries go into library.json.gz, their texts into texts/<lang>.json.br.
 *
 *   node scripts/learning/build-epics.mjs <folder with the corrected texts>
 *
 * A text is `<lang>-<name>.json`: a list of `{ title, blocks: [{ t, s }] }`, as the reader shows it.
 * It was read from old printed books by hand and by rule, so it cannot be fetched again from here;
 * running this once more replaces the same books and leaves every other one alone.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  brotliCompressSync,
  brotliDecompressSync,
  constants,
  gunzipSync,
  gzipSync,
} from 'node:zlib';

const from = process.argv[2];
if (!from) throw new Error('Name the folder with the texts');
const own = new URL('../../apps/api/assets/learning/', import.meta.url).pathname;

const WIKI = { name: 'Wikisource', url: '' };
const SCAN = { name: 'Internet Archive', url: '' };
const wiki = (page) => ({ ...WIKI, url: `https://hi.wikisource.org/wiki/${encodeURI(page)}` });
const scan = (id) => ({ ...SCAN, url: `https://archive.org/details/${id}` });
const SHARE = 'Wikisource volunteers, CC BY-SA 4.0. Changed by us: ';

const BOOKS = [
  {
    file: 'hi-gita',
    book: {
      title: 'श्रीमद्भगवद्गीता',
      subtitle: 'Shrimad Bhagavad Gita: every shlok with its meaning in Hindi',
      authors: ['वेदव्यास (Vyasa)', 'बाल गंगाधर तिलक (B. G. Tilak)', 'माधवराव सप्रे (Madhavrao Sapre)'],
      text: 'कुरुक्षेत्र में अर्जुन और श्रीकृष्ण का संवाद: सभी 18 अध्याय और 700 श्लोक, हर श्लोक के साथ लोकमान्य तिलक का अर्थ, माधवराव सप्रे के हिन्दी अनुवाद में। All 700 verses in Sanskrit, each with its meaning in Hindi.',
      genres: ['philosophy', 'mythology'],
      year: 1917,
      edition: 'गीता-रहस्य, पहला हिन्दी संस्करण 1917',
      licence: 'cc-by-sa',
      source: wiki('गीतारहस्य अथवा कर्मयोगशास्त्र'),
      credit: `${SHARE}only the verses and their meaning are given, without Tilak's commentary; mistakes of the scan were corrected and the spelling evened out. Tilak died in 1920, Sapre in 1926.`,
    },
  },
  {
    file: 'hi-ramcharitmanas',
    book: {
      title: 'श्रीरामचरितमानस',
      subtitle: 'Ramayan: the Ramcharitmanas of Tulsidas, all seven kaands',
      authors: ['गोस्वामी तुलसीदास (Tulsidas)'],
      text: 'तुलसीदास की रामायण, सातों काण्ड पूरे: बालकाण्ड से उत्तरकाण्ड तक, चौपाई, दोहे, सोरठे और छंद। The Ramayan as Tulsidas sang it in Awadhi, complete in its own words.',
      genres: ['mythology', 'poetry'],
      year: 1925,
      edition: 'Belvedere Press, Prayag 1925',
      licence: 'cc-by-sa',
      source: wiki('रामचरितमानस'),
      credit: `${SHARE}only the verses of Tulsidas are given, without the printed Hindi meaning; missing pages and mistakes were completed and corrected from other copies, and spelling and punctuation were evened out. Editions of the Manas differ in single words.`,
    },
  },
  {
    file: 'hi-mahabharat',
    book: {
      title: 'महाभारत',
      subtitle: 'Mahabharat: the whole story retold in Hindi prose',
      authors: ['महावीर प्रसाद द्विवेदी (Mahavir Prasad Dwivedi)', 'सुरेन्द्रनाथ ठाकुर (Surendranath Tagore)'],
      text: 'पाण्डवों और कौरवों की पूरी कथा सरल हिन्दी गद्य में: वंशावली और बालपन से वनवास, कुरुक्षेत्र का युद्ध और स्वर्गारोहण तक। The whole story in readable Hindi prose, from the birth of the princes to the last journey.',
      genres: ['mythology', 'fiction'],
      year: 1908,
      edition: 'सचित्र महाभारत, Indian Press',
      licence: 'cc-by-sa',
      source: wiki('सचित्र महाभारत'),
      credit: `${SHARE}the pictures and the preface are left out; mistakes of the scan were corrected by rule, so a few may remain. The spelling is that of 1908. A retelling, not a translation of every verse. Surendranath Tagore died in 1940, Dwivedi in 1938.`,
    },
  },
  {
    file: 'hi-ashtavakra',
    book: {
      title: 'अष्टावक्र गीता',
      subtitle: 'Ashtavakra Gita: every shlok with a simple meaning in Hindi',
      authors: ['अष्टावक्र (Ashtavakra)'],
      text: 'राजा जनक और ऋषि अष्टावक्र का संवाद: आत्मज्ञान, वैराग्य और मुक्ति। सभी 20 प्रकरण और 298 श्लोक, हर श्लोक का सरल हिन्दी अर्थ। King Janak asks how to be free, and Ashtavakra answers.',
      genres: ['philosophy', 'mythology'],
      year: 1903,
      edition: 'After the edition of Babu Jalim Singh, 1903',
      licence: 'pd',
      source: scan('in.ernet.dli.2015.343211'),
      credit: 'The verses are ancient. The meanings are short ones in today’s Hindi, written for this library after the old commentary of Babu Jalim Singh (1903); they are not that commentary word for word.',
    },
  },
  {
    file: 'en-ashtavakra',
    book: {
      title: 'The Ashtavakra Gita',
      subtitle: 'अष्टावक्र गीता in English, with an introduction',
      authors: ['Ashtavakra', 'Lala Baijnath (translator)'],
      text: 'King Janak asks how knowledge, dispassion and freedom are won, and the sage Ashtavakra answers in short, fearless verses: you are not the body, you are the witness of all. All chapters, in the English of 1904.',
      genres: ['philosophy', 'mythology'],
      year: 1904,
      licence: 'pd',
      source: scan('ashtavakra-gita'),
      credit: 'Translated by Lala Baijnath, 1904. The long footnotes are left out and mistakes of the scan were corrected.',
    },
  },
  {
    file: 'hi-chanakya',
    book: {
      title: 'चाणक्य नीति',
      subtitle: 'Chanakya Niti: every shlok with its meaning in Hindi',
      authors: ['चाणक्य (Chanakya)', 'पण्डित मेहरचन्द शर्मा (editor)'],
      text: 'जीवन, मित्रता, विद्या, धन और राजनीति पर आचार्य चाणक्य के वचन: 17 अध्याय, संस्कृत श्लोक और हिन्दी अर्थ। Chanakya on friends, learning, money and rule, in Sanskrit and Hindi.',
      genres: ['philosophy', 'growth'],
      year: 1904,
      edition: 'चाणक्यनीतिदर्पण, Khemraj Shrikrishnadas, Mumbai, Samvat 1961',
      licence: 'pd',
      source: scan('ChanakyaNeetiDarpan1905KhemrajPublishers'),
      credit: 'Old texts speak of women and castes as people did long ago; those lines are history, not advice. One verse that insults a people (8.5) is left out and marked. Mistakes of the scan were corrected.',
    },
  },
  {
    file: 'en-chanakya',
    book: {
      title: 'Chanakya Niti',
      subtitle: 'चाणक्य नीति in English: maxims on life, friendship and rule',
      authors: ['Chanakya', 'K. Raghunathji (translator)'],
      text: 'Whom to trust, what to learn, how to keep money and when to stay silent: the maxims of Chanakya, adviser of Chandragupta Maurya, in seventeen short chapters.',
      genres: ['philosophy', 'growth'],
      year: 1890,
      edition: 'Family Printing Press, Bombay, about 1890',
      licence: 'pd',
      source: scan('dli.ministry.07088'),
      credit: 'Translated by K. Raghunathji, about 1890. Old texts speak of women and castes as people did long ago; those lines are history, not advice. Verse 8.5, which insults communities, and 16.12 and the end of 11.11, where the old translation is faulty, are left out and marked.',
    },
  },
]; // prettier-ignore

const list = JSON.parse(gunzipSync(readFileSync(join(own, 'library.json.gz'))).toString());
const ids = new Set();
const texts = {};
const before = {};
for (const [i, { file, book }] of BOOKS.entries()) {
  const lang = file.slice(0, 2);
  const id = `mg-${file}`;
  ids.add(id);
  const path = join(own, 'texts', `${lang}.json.br`);
  texts[lang] ??= existsSync(path) ? JSON.parse(brotliDecompressSync(readFileSync(path))) : {};
  before[lang] ??= JSON.stringify(texts[lang]);
  const parts = JSON.parse(readFileSync(join(from, `${file}.json`), 'utf8'));
  texts[lang][id] = parts.map(({ title, blocks }) => ({
    title,
    words: blocks.reduce((n, b) => n + b.s.join('').split(/\s+/).filter(Boolean).length, 0),
    blocks: blocks.map(({ t, s }) => ({ t, s })),
  }));
  const entry = { id, text: lang, featured: true, rank: i, book: { ...book, lang, age: 'general', country: 'IN' } }; // prettier-ignore
  const at = list.books.findIndex((b) => b.id === id);
  if (at < 0) list.books.push(entry);
  else list.books[at] = entry;
}
// A higher number tells a running app that there are books it has not seen.
list.version = 2;
writeFileSync(join(own, 'library.json.gz'), gzipSync(JSON.stringify(list), { level: 9 }));
for (const [lang, all] of Object.entries(texts)) {
  // Packing the Hindi books takes two minutes.
  if (JSON.stringify(all) === before[lang]) continue;
  const raw = Buffer.from(JSON.stringify(all));
  const params = { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_LGWIN]: 24, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length }; // prettier-ignore
  writeFileSync(join(own, 'texts', `${lang}.json.br`), brotliCompressSync(raw, { params }));
}
console.log(`${ids.size} books, ${list.books.length} in all`);
