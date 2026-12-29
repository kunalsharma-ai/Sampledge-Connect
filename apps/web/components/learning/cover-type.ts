import type { LearnFace } from '@sampledge/contracts';

/**
 * Letters on a cover (docs/learning-hub.md → Covers). Every line is broken here, from the real
 * widths of our fonts, so a title is never cut off, squeezed or laid over the picture, on any
 * screen. Sizes are hundredths of the cover's width.
 */

/** Thousandths of the letter size, for the signs from space to tilde. Made from the font files. */
const WIDTHS: Record<LearnFace, readonly number[]> = {
  classic: [
    233, 288, 369, 620, 574, 728, 898, 209, 318, 318, 481, 574, 271, 481, 270, 368, 645, 383, 523,
    488, 528, 459, 561, 455, 561, 553, 290, 296, 602, 635, 602, 508, 884, 667, 672, 705, 776, 634,
    592, 735, 800, 376, 364, 714, 611, 927, 722, 793, 641, 793, 692, 584, 668, 689, 668, 968, 691,
    623, 602, 322, 368, 322, 529, 591, 296, 518, 586, 496, 598, 504, 352, 553, 608, 315, 297, 585,
    311, 905, 614, 565, 600, 585, 467, 462, 352, 606, 508, 787, 536, 519, 474, 333, 253, 333, 668,
  ],
  elegant: [
    234, 263, 302, 526, 422, 574, 716, 150, 309, 309, 448, 398, 222, 323, 207, 351, 477, 332, 402,
    394, 456, 409, 465, 429, 489, 465, 207, 232, 407, 468, 407, 339, 729, 716, 595, 681, 705, 552,
    522, 731, 764, 342, 339, 655, 545, 857, 735, 766, 553, 766, 698, 515, 643, 703, 660, 911, 647,
    619, 605, 274, 351, 274, 392, 398, 213, 421, 516, 425, 510, 418, 305, 451, 509, 263, 263, 491,
    268, 777, 526, 489, 513, 502, 379, 337, 336, 505, 440, 685, 440, 427, 405, 289, 168, 283, 443,
  ],
  roman: [
    250, 269, 363, 575, 558, 740, 807, 200, 423, 423, 388, 481, 231, 380, 222, 426, 653, 393, 617,
    563, 619, 554, 630, 545, 603, 630, 222, 231, 493, 481, 481, 462, 990, 717, 674, 780, 828, 632,
    596, 836, 862, 387, 385, 757, 617, 953, 865, 879, 656, 883, 747, 578, 667, 821, 728, 971, 729,
    702, 661, 417, 426, 417, 553, 500, 537, 644, 604, 683, 748, 564, 535, 730, 751, 352, 341, 673,
    549, 863, 779, 777, 586, 767, 658, 515, 599, 705, 637, 870, 650, 636, 607, 380, 257, 380, 494,
  ],
  bold: [
    250, 247, 340, 524, 486, 982, 578, 161, 329, 314, 418, 442, 227, 320, 232, 411, 543, 384, 506,
    506, 515, 502, 531, 428, 516, 530, 261, 270, 393, 436, 393, 483, 940, 538, 574, 553, 573, 438,
    425, 572, 600, 290, 339, 552, 433, 695, 554, 576, 552, 576, 583, 505, 438, 578, 522, 704, 508,
    490, 430, 334, 411, 321, 469, 363, 301, 449, 493, 456, 490, 460, 313, 489, 495, 257, 261, 493,
    264, 737, 493, 471, 492, 491, 370, 413, 342, 490, 413, 595, 431, 436, 382, 358, 257, 367, 474,
  ],
  modern: [
    190, 286, 456, 662, 603, 685, 691, 250, 310, 310, 490, 563, 283, 462, 300, 384, 666, 378, 564,
    559, 609, 560, 573, 527, 562, 573, 290, 280, 563, 563, 563, 499, 756, 729, 641, 689, 754, 615,
    590, 785, 730, 293, 532, 705, 561, 858, 738, 806, 628, 819, 652, 583, 639, 702, 713, 1002, 715,
    687, 608, 349, 384, 349, 466, 505, 323, 595, 595, 496, 595, 548, 436, 584, 572, 261, 273, 546,
    261, 873, 572, 576, 595, 595, 444, 458, 399, 539, 537, 785, 536, 534, 481, 342, 300, 342, 563,
  ],
  playful: [
    241, 242, 378, 730, 450, 794, 702, 189, 364, 364, 477, 506, 224, 411, 217, 498, 572, 383, 577,
    572, 549, 501, 526, 533, 547, 526, 225, 218, 560, 452, 560, 481, 839, 709, 619, 643, 667, 610,
    619, 715, 662, 232, 536, 595, 565, 814, 683, 725, 597, 792, 611, 546, 648, 688, 727, 953, 691,
    638, 590, 330, 500, 330, 496, 783, 410, 563, 563, 505, 565, 537, 405, 552, 554, 242, 236, 504,
    301, 803, 563, 559, 552, 551, 423, 458, 411, 560, 564, 746, 523, 559, 540, 361, 206, 361, 555,
  ],
};

const LINE: Record<LearnFace, number> = { classic: 1.12, elegant: 1, roman: 1.14, bold: 1.2, modern: 1.08, playful: 1.06 }; // prettier-ignore
/** Looks as big as the others at the same size. */
const LOUD: Record<LearnFace, number> = { classic: 1, elegant: 1.16, roman: 0.94, bold: 1.08, modern: 1, playful: 1.02 }; // prettier-ignore

/** Signs that stand above or below their letter, in every script, and joiners. */
const MARK = /[\p{Mn}\p{Cf}]/u;
function widthOf(face: LearnFace, text: string): number {
  let n = 0;
  for (const x of text.normalize('NFC')) {
    // An accent takes no room of its own.
    const c = x < '\u2000' ? x.normalize('NFD')[0]! : x;
    const code = c.codePointAt(0)!;
    if (code >= 32 && code < 127) n += WIDTHS[face][code - 32]!;
    // Accents stand on their letter; signs of other scripts come from the device's own fonts.
    else if (MARK.test(c)) continue;
    else if (code >= 0x2e80) n += 1050;
    else if (code >= 0x590 && code < 0x700) n += 560;
    else n += 760;
  }
  return n / 1000;
}
function breakLines(
  face: LearnFace,
  words: string[],
  size: number,
  width: number,
  gap: string,
): string[] | null {
  // prettier-ignore
  const out: string[] = [];
  let line = '';
  for (const w of words) {
    if (widthOf(face, w) * size > width) return null;
    const next = line ? `${line}${gap}${w}` : w;
    if (widthOf(face, next) * size <= width) line = next;
    else {
      out.push(line);
      line = w;
    }
  }
  if (line) out.push(line);
  return out;
}
const cjk = /[\u2e80-\u9fff]/;
const tight = /[\u0e00-\u0eff\u2e80-\u9fff]/;
/** Scripts written without spaces: Chinese and Japanese break anywhere, Thai between its words. */
function wordsOf(text: string): string[] {
  if (cjk.test(text)) return [...text.replace(/\s+/g, ' ')];
  if (/[\u0e00-\u0eff]/.test(text) && 'Segmenter' in Intl)
    return [...new Intl.Segmenter('th', { granularity: 'word' }).segment(text)].map(
      (x) => x.segment,
    );
  return text.split(/\s+/).filter(Boolean);
}

export interface Fitted {
  lines: string[];
  size: number;
  /** Height of one line. */
  step: number;
}
/** The biggest letters with which the text fits a box, without a word alone on the last line. */
export function fit(
  face: LearnFace,
  text: string,
  width: number,
  height: number,
  most: number,
  least = 5.6,
): Fitted {
  // prettier-ignore
  const words = wordsOf(text);
  const gap = tight.test(text) ? '' : ' ';
  for (let size = most * LOUD[face]; size >= least; size -= 0.4) {
    const step = size * LINE[face];
    const lines = breakLines(face, words, size, width, gap);
    if (!lines || lines.length * step > height) continue;
    // A narrower box gives lines of nearly the same length, which looks set by hand.
    let best = lines;
    for (let w = width * 0.95; w > width * 0.5; w -= width * 0.05) {
      const l = breakLines(face, words, size, w, gap);
      if (!l || l.length > lines.length) break;
      best = l;
    }
    return { lines: best.map((l) => l.trim()), size, step };
  }
  // Too long for this box: it ends at a word. The full title stands under every cover.
  const step = least * LINE[face];
  const all = breakLines(face, words.map((w) => (widthOf(face, w) * least > width ? `${w.slice(0, Math.floor(width / least))}…` : w)), least, width, gap) ?? []; // prettier-ignore
  const lines = all.slice(0, Math.max(1, Math.floor(height / step)));
  if (lines.length < all.length) lines[lines.length - 1] = `${gap ? lines.at(-1)!.split(' ').slice(0, -1).join(' ') : lines.at(-1)!.slice(0, -1)} …`; // prettier-ignore
  return { lines, size: least, step };
}
/** What stands on the cover: the title without its subtitle. */
export function coverTitle(title: string): string {
  const t = title.split(/\s*[:;(]\s*|\s+[—–-]\s+|, or[,;]? /)[0]!.trim();
  return t.length < 3 ? title : t;
}
