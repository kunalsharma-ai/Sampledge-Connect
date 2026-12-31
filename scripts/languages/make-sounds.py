#!/usr/bin/env python3
"""Writes how every word and sentence of the prepared courses sounds: IPA, and a rough help in
Devanagari and in English letters (docs/language-universe.md, "Prepared courses").

  pip install espeakng-loader phonemizer-fork
  python3 scripts/languages/make-sounds.py

eSpeak NG only tells the sounds; nothing of it is shipped. A person checks the result in MADP.
"""
import json
import re
from pathlib import Path

import espeakng_loader
from phonemizer.backend import EspeakBackend
from phonemizer.backend.espeak.wrapper import EspeakWrapper

HERE = Path(__file__).resolve().parents[2] / 'apps/api/src/learning/languages/prepared/a1'
LANGS = ['en', 'hi', 'fr', 'es']
VOICE = {'en': 'en-gb', 'hi': 'hi', 'fr': 'fr-fr', 'es': 'es'}

# eSpeak reads these two as English words.
RESPELL = {'fr': {'dos': 'dô', 'week-end': 'ouiquende'}}
# Longest first. Each sound: in Devanagari (consonant, or vowel as (alone, after a consonant)), in English letters.
V = lambda alone, sign, latin: ((alone, sign), latin)
C = lambda deva, latin: (deva, latin)
SOUNDS = {
    'en': {
        'tʃ': C('च', 'ch'), 'dʒ': C('ज', 'j'), 'θ': C('थ', 'th'), 'ð': C('द', 'th'), 'ʃ': C('श', 'sh'), 'ʒ': C('झ़', 'zh'),
        'ŋ': C('ङ', 'ng'), 'p': C('प', 'p'), 'b': C('ब', 'b'), 't': C('ट', 't'), 'd': C('ड', 'd'), 'k': C('क', 'k'), 'ɡ': C('ग', 'g'),
        'f': C('फ़', 'f'), 'v': C('व', 'v'), 's': C('स', 's'), 'z': C('ज़', 'z'), 'h': C('ह', 'h'), 'm': C('म', 'm'), 'n': C('न', 'n'),
        'l': C('ल', 'l'), 'ɫ': C('ल', 'l'), 'ɹ': C('र', 'r'), 'r': C('र', 'r'), 'j': C('य', 'y'), 'w': C('व', 'w'), 'ʔ': C('ट', 't'),
        'aɪə': V('आयर', 'ायर', 'ire'), 'aʊə': V('आवर', 'ावर', 'our'), 'eɪ': V('ए', 'े', 'ay'), 'aɪ': V('आइ', 'ाइ', 'eye'), 'ɔɪ': V('ऑय', 'ॉय', 'oy'),
        'əʊ': V('ओ', 'ो', 'oh'), 'aʊ': V('आउ', 'ाउ', 'ow'), 'iə': V('इअ', 'िअ', 'eer'), 'eə': V('एअ', 'ेअ', 'air'), 'ʊə': V('उअ', 'ुअ', 'oor'),
        'iː': V('ई', 'ी', 'ee'), 'uː': V('ऊ', 'ू', 'oo'), 'ɔː': V('ऑ', 'ॉ', 'aw'), 'ɑː': V('आ', 'ा', 'ah'), 'ɜː': V('अर्', 'र्', 'ur'),
        'ɪ': V('इ', 'ि', 'i'), 'i': V('ई', 'ी', 'ee'), 'e': V('ए', 'े', 'e'), 'ɛ': V('ए', 'े', 'e'), 'a': V('ऐ', 'ै', 'a'), 'æ': V('ऐ', 'ै', 'a'),
        'ʌ': V('अ', '', 'u'), 'ɐ': V('अ', '', 'u'), 'ɒ': V('ऑ', 'ॉ', 'o'), 'ɔ': V('ऑ', 'ॉ', 'o'), 'ʊ': V('उ', 'ु', 'uu'), 'u': V('ऊ', 'ू', 'oo'), 'ə': V('अ', '', 'uh'),
        'o': V('ओ', 'ो', 'oh'),
    },
    'fr': {
        'ɑ̃': V('आँ', 'ाँ', 'ahn'), 'ɔ̃': V('ओं', 'ों', 'ohn'), 'ɛ̃': V('ऐं', 'ैं', 'an'), 'œ̃': V('अं', 'ं', 'uhn'),
        'ʃ': C('श', 'sh'), 'ʒ': C('झ़', 'zh'), 'ɲ': C('न्य', 'ny'), 'ʁ': C('र', 'r'), 'r': C('र', 'r'), 'p': C('प', 'p'), 'b': C('ब', 'b'),
        't': C('त', 't'), 'd': C('द', 'd'), 'k': C('क', 'k'), 'ɡ': C('ग', 'g'), 'f': C('फ़', 'f'), 'v': C('व', 'v'), 's': C('स', 's'),
        'z': C('ज़', 'z'), 'm': C('म', 'm'), 'n': C('न', 'n'), 'ŋ': C('ङ', 'ng'), 'l': C('ल', 'l'), 'j': C('य', 'y'), 'w': C('व', 'w'), 'ɥ': C('व', 'w'),
        'i': V('ई', 'ी', 'ee'), 'e': V('ए', 'े', 'ay'), 'ɛ': V('ऐ', 'ै', 'eh'), 'a': V('आ', 'ा', 'ah'), 'ɑ': V('आ', 'ा', 'ah'),
        'ɔ': V('ऑ', 'ॉ', 'o'), 'o': V('ओ', 'ो', 'oh'), 'u': V('ऊ', 'ू', 'oo'), 'y': V('यू', '्यू', 'ew'), 'ø': V('अ', 'अ', 'uh'),
        'œ': V('अ', 'अ', 'uh'), 'ə': V('अ', '', 'uh'),
    },
    'es': {
        'tʃ': C('च', 'ch'), 'rr': C('र्र', 'rr'), 'r': C('र्र', 'rr'), 'ɾ': C('र', 'r'), 'θ': C('थ', 'th'), 'ð': C('द', 'd'), 'β': C('ब', 'b'),
        'ɣ': C('ग', 'g'), 'x': C('ख़', 'h'), 'ʎ': C('य', 'y'), 'ʝ': C('य', 'y'), 'ɟ': C('य', 'y'), 'ɲ': C('न्य', 'ny'), 'ŋ': C('न', 'n'),
        'p': C('प', 'p'), 'b': C('ब', 'b'), 't': C('त', 't'), 'd': C('द', 'd'), 'k': C('क', 'k'), 'ɡ': C('ग', 'g'), 'f': C('फ़', 'f'),
        's': C('स', 's'), 'm': C('म', 'm'), 'n': C('न', 'n'), 'l': C('ल', 'l'), 'j': C('य', 'y'), 'w': C('व', 'w'), 'z': C('स', 's'), 'v': C('ब', 'b'),
        'i': V('ई', 'ी', 'ee'), 'e': V('ए', 'े', 'eh'), 'ɛ': V('ए', 'े', 'eh'), 'a': V('आ', 'ा', 'ah'), 'o': V('ओ', 'ो', 'oh'), 'ɔ': V('ओ', 'ो', 'oh'), 'u': V('ऊ', 'ू', 'oo'), 'ɪ': V('इ', 'ि', 'ee'), 'ʊ': V('उ', 'ु', 'oo'),
    },
}


LITTLE = {'tə': 'टु', 'ðə': 'द', 'ɐ': 'अ', 'ɐn': 'ऐन', 'fə': 'फ़ॉर', 'ɒvðə': 'ऑफ़ द', 'ɪnðə': 'इन द', 'ɒv': 'ऑफ़'}


def spell(lang: str, ipa: str) -> tuple[str, str]:
    """One IPA word in Devanagari and in English letters."""
    if lang == 'en' and ipa in LITTLE:
        return LITTLE[ipa], ''
    table = SOUNDS[lang]
    order = sorted(table, key=len, reverse=True)
    deva, latin, after = '', '', False
    i = 0
    while i < len(ipa):
        s = next((k for k in order if ipa.startswith(k, i)), None)
        if s is None:  # stress, length, tie bars
            if ipa[i] not in 'ˈˌːˑ-.̩̃͡ʰ':
                raise SystemExit(f'{lang}: no letter for {ipa[i]!r} in {ipa!r}')
            i += 1
            continue
        i += len(s)
        d, l = table[s]
        if isinstance(d, tuple):
            deva += d[1] if after else d[0]
            after = False
            latin += l
        else:
            deva += ('्' if after else '') + d
            after = True
            latin += l
    if lang == 'en' and ipa.endswith('ə') and after is False and deva and '\u0915' <= deva[-1] <= '\u0939':
        deva += 'ा'  # sister, water
    return deva.removesuffix('्'), latin


CONS = dict(zip('कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसह', 'k kh g gh n ch chh j jh n t th d dh n t th d dh n p ph b bh m y r l v sh sh s h'.split()))
NUKTA = {'क': 'q', 'ख': 'kh', 'ग': 'g', 'ज': 'z', 'ड': 'r', 'ढ': 'rh', 'फ': 'f'}
SIGN = dict(zip('ािीुूृेैोौॉॅ', 'aa i ee u oo ri e ai o au o e'.split()))
ALONE = dict(zip('अआइईउऊऋएऐओऔऑ', 'a aa i ee u oo ri e ai o au o'.split()))


def roman(word: str) -> str:
    """Hindi in English letters. The silent short a is left away at the end and between syllables."""
    import unicodedata
    units: list[list[str]] = []  # [consonant, vowel, nasal]; vowel '?' = the short a nobody writes
    for ch in unicodedata.normalize('NFD', word):
        if ch in CONS:
            units.append([CONS[ch], '?', '', ch])
        elif ch == '\u093c':
            units[-1][0] = NUKTA.get(units[-1][3], units[-1][0])
        elif ch == '्':
            units[-1][1] = ''
        elif ch in SIGN:
            units[-1][1] = SIGN[ch]
        elif ch in ALONE:
            units.append(['', ALONE[ch], '', ch])
        elif ch in 'ंँ':
            units[-1][2] = 'n'
        elif ch == 'ः':
            units[-1][2] = 'h'
    n = len(units)
    if n > 1 and units[-1][1] == '?' and not units[-1][2]:
        units[-1][1] = ''
    for k in range(n - 2, 0, -1):  # from the end: VC_CV loses its a
        u = units[k]
        if u[1] == '?' and not u[2] and units[k - 1][1] and units[k + 1][0] and units[k + 1][1] and units[k + 1][1] != '':
            u[1] = ''
    return ''.join(c + ('a' if v == '?' else v) + x for c, v, x, _ in units)


def rows() -> dict[str, list[str]]:
    out = {l: [] for l in LANGS}
    for f in sorted(HERE.glob('unit*.ts')):
        for line in f.read_text().splitlines():
            if re.match(r'[ws] ', line):
                for l, c in zip(LANGS, line.split(' | ')[1:], strict=True):
                    out[l].append(re.sub(r':(m|f|mf)$', '', c.split(' ~ ')[0].strip()))
    return {l: list(dict.fromkeys(t)) for l, t in out.items()}


def main() -> None:
    EspeakWrapper.set_library(espeakng_loader.get_library_path())
    EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
    out = []
    for lang, texts in rows().items():
        b = EspeakBackend(VOICE[lang], with_stress=True, preserve_punctuation=False, language_switch='remove-flags')
        plain = [re.sub(r'\s+', ' ', re.sub(r'[«»“”…।]', ' ', t)).strip() for t in texts]
        spoken = [re.sub(r'[\w-]+', lambda w: RESPELL.get(lang, {}).get(w[0], w[0]), t) for t in plain]
        ipas = b.phonemize(spoken, strip=True)
        out.append(f'  {lang}: {{\n')
        for text, clean, ipa in zip(texts, plain, ipas, strict=True):
            ipa = re.sub(r'\s+', ' ', ipa.replace('- ', ' ').replace('-', '')).strip()
            if lang == 'hi':
                ipa = ipa.replace('r.h', 'ɽʱ').replace('r.', 'ɽ').replace('.', '')
                deva, latin = '', ' '.join(filter(None, (roman(w) for w in re.sub(r'[-,!?“”]', ' ', clean).split())))
            else:
                deva, latin = (' '.join(x) for x in zip(*(spell(lang, w) for w in ipa.split())))
            if lang == 'en':
                latin = ''
            out.append(f'    {json.dumps(text, ensure_ascii=False)}: {json.dumps([ipa, deva, latin], ensure_ascii=False)},\n')
        out.append('  },\n')
    (HERE / 'sounds.ts').write_text(
        '/** Made by scripts/languages/make-sounds.py: IPA, in Devanagari, in English letters. */\n'
        '// prettier-ignore\n'
        'export const SOUNDS: Record<string, Record<string, [string, string, string]>> = {\n' + ''.join(out) + '};\n'
    )


if __name__ == '__main__':
    main()
