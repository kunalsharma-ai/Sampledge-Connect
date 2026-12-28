#!/usr/bin/env python3
"""Builds the emoji library (docs/creative-studio.md → Emoji sources and licences).

Input: a folder holding these npm packages, each unpacked in its own folder:
  emojibase/   emojibase-data            (MIT)  names and search words
  3d/          @lobehub/fluent-emoji-3d  (MIT)  Microsoft Fluent Emoji, 3D pictures
  anim-1..4/   @lobehub/fluent-emoji-anim-N (MIT) Microsoft Fluent Emoji, animated 3D

Output:
  apps/web/public/creative/emoji/3d/<key>.webp      copied unchanged
  apps/web/public/creative/emoji/anim/<key>.webp    only files that really move, made smaller
  packages/contracts/src/emoji-library-data.ts      the searchable list

Run: pip install pillow; python3 -I scripts/build-emoji-library.py <folder>
"""
import io, json, os, shutil, sys
from concurrent.futures import ProcessPoolExecutor
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'apps/web/public/creative/emoji')
TONES = ['1f3fb', '1f3fc', '1f3fd', '1f3fe', '1f3ff']
# Face in clouds: its picture is a solid square, not a cut-out like the others.
SKIP = {'1f636-200d-1f32b'}
SIZE, STEP, QUALITY = 128, 2, 45


def key(hexcode):
    return '-'.join(p for p in hexcode.lower().split('-') if p != 'fe0f')


def shrink(job):
    src, dest = job
    im = Image.open(src)
    frames, times = [], []
    for i in range(im.n_frames):
        im.seek(i)
        im.load()
        ms = im.info.get('duration', 33)
        if i % STEP == 0:
            frames.append(im.convert('RGBA').resize((SIZE, SIZE), Image.LANCZOS))
            times.append(ms)
        else:
            times[-1] += ms
    out = io.BytesIO()
    frames[0].save(out, 'WEBP', save_all=True, append_images=frames[1:], duration=times,
                   loop=0, quality=QUALITY, method=4, alpha_quality=50)
    with open(dest, 'wb') as f:
        f.write(out.getvalue())


# Which picker category each Unicode subgroup belongs to.
SUB = {
    'heart': 'hearts', 'emotion': 'smileys', 'family': 'people',
    'hotel': 'travel', 'time': 'objects', 'sky-weather': 'weather',
    'event': 'celebrations', 'award-medal': 'activities', 'phone': 'tech', 'computer': 'tech',
    'light-video': 'tech', 'book-paper': 'education', 'writing': 'education', 'money': 'finance',
    'mail': 'business', 'office': 'business', 'science': 'education', 'medical': 'health',
}
GROUP = {0: 'smileys', 1: 'people', 3: 'nature', 4: 'food', 5: 'travel', 6: 'activities',
         7: 'objects', 8: 'symbols', 9: 'flags'}
# Extra categories that gather emoji from all over; an emoji may be in several.
ALSO = {
    'love': '🥰😍😘😗😚😙💋💌💘💝💖💗💓💞💕❤️❤️‍🔥🫶🌹💐💍💒👩‍❤️‍👨👨‍❤️‍👨👩‍❤️‍👩💑💏👩‍❤️‍💋‍👨🫂😻🥂🍫🕯️🌙✨💃🕺👰🤵🧸🍓🎁🤗☺️😽🌷',
    'hearts': '🫀💑💏👩‍❤️‍👨👨‍❤️‍👨👩‍❤️‍👩🫶😍🥰😻👫👭👬👪🫂🤝💍♥️🏩💒',
    'celebrations': '🥳🎂🍰🧁🍾🥂🍻🎇🎆🪅🪩🎵🎶💃🕺👯🎺🥁🎤🙌👏🤩💐🏆🎖️🥇🎪🍬🍭🌟💫🔥💯',
    'business': '👔🤝💼🧑‍💼👨‍💼👩‍💼🏢🏦🏭🏗️📞☎️💻🖥️🖨️📠🗣️👥✅☑️🎯🚀💡⏰⏳🏆🥇⚖️🔗🔑🪪🧾💰💳🌐☕',
    'tech': '🤖👾🧑‍💻👨‍💻👩‍💻🎮🕹️🛰️📡🚀🧬🌐🔌🔋📶🛜📳📴🔒🔐🔗⚙️🆔💬🗨️📧📨🧑‍🚀🛸🎧🎙️📻',
    'education': '🎓🏫🧑‍🎓👨‍🎓👩‍🎓🧑‍🏫👨‍🏫👩‍🏫🎒🧮📐📏📎🔤🔡🔠🔢💡🧠🏆🌍🗺️🧭🤓🎨🎼🔍🔎🧑‍🔬👨‍🔬👩‍🔬',
    'health': '🏥🚑🧑‍⚕️👨‍⚕️👩‍⚕️⚕️😷🤒🤕🤢🤮🤧🫀🫁🧠🦷🦴👂👁️🦻🦾🦿🦠🧬🔬🌡️🧘🧘‍♂️🧘‍♀️🏃🏋️🚴🏊🥗🍎🥦💧😴🛌♿🧴🧼🪥🚭🦽🦼🩼❤️‍🩹',
    'finance': '🏦🏧💲💱📈📉📊💼🧾🤑🏢🧮💎🐂🐻🔐🏠🎯⚖️🤝📑🗃️',
    'weather': '🍁🍂🍃🌸🌻🌷🌱🌴🏖️🏝️🍉⛱️🧣🧤🧥⛸️🎿🏂🛷🌾🌼🍦🥶🥵🎐🌪️🌅🌄',
    'occasions': '🎂🥳🎉🎊🎈🎁🎄🎅🤶🧑‍🎄🦌☃️⛄❄️🎃👻🕸️🦇🧙🪔🕯️🎆🎇🧨🏮🧧🐉🌙⭐🕌🐑🕎🕍✡️🐣🐰🥚⛪✝️🦃🥧🌽🍂💘💝🌹🍫👩‍👧👩‍👦👨‍👧👨‍👦👪🎓👰🤵💍💒👶🍼🏠🌍🌱🧘🇮🇳🐘🦚🪈🥁🎨🌈💐🪷🌾🪁🎏🎎🎍🎋🎐🎑☘️🍀🏳️‍🌈🥂🍾🏆🎗️🪅💀🌼🛕🕉️🙏',
}
CATS = ['smileys', 'people', 'love', 'hearts', 'nature', 'food', 'travel', 'activities',
        'celebrations', 'objects', 'business', 'tech', 'education', 'health', 'finance',
        'weather', 'flags', 'symbols', 'occasions']


def main(src):
    load = lambda p: json.load(open(os.path.join(src, p), encoding='utf-8'))
    data = load('emojibase/package/en/data.json')
    subs = {s['order']: s['key'] for s in load('emojibase/package/en/messages.json')['subgroups']}
    pics = {}
    d3 = os.path.join(src, '3d/package/assets')
    for f in os.listdir(d3):
        if key(f[:-5]) not in SKIP:
            pics[key(f[:-5])] = os.path.join(d3, f)
    moving = {}
    for n in '1234':
        d = os.path.join(src, f'anim-{n}/package/assets')
        for f in os.listdir(d):
            if any(t in f for t in TONES):
                continue
            with open(os.path.join(d, f), 'rb') as fh:
                # A still picture is never called animated.
                if fh.read().count(b'ANMF') > 1 and key(f[:-5]) not in SKIP:
                    moving[key(f[:-5])] = os.path.join(d, f)

    by_char = {}
    e_version = {x['emoji']: x['version'] for x in data}
    rows = []
    for e in sorted((x for x in data if x.get('group') not in (None, 2)), key=lambda x: x['order']):
        sub = subs.get(e['subgroup'], '')
        cats = [SUB.get(sub, GROUP[e['group']])]
        if sub == 'country-flag' or sub == 'subdivision-flag':
            cats = ['flags']
        row = {'c': e['emoji'], 'k': key(e['hexcode']), 'n': e['label'], 't': e.get('tags', []), 'g': cats}
        skins = e.get('skins') or []
        base = [s for s in skins if not isinstance(s.get('tone'), list)]
        mixed = [s for s in skins if isinstance(s.get('tone'), list) and len(set(s['tone'])) > 1]
        row['s'] = [s['emoji'] for s in sorted(base, key=lambda s: s['tone'])]
        row['x'] = [s['emoji'] for s in mixed]
        row['skinkeys'] = [key(s['hexcode']) for s in skins]
        rows.append(row)
        by_char[e['emoji'].replace('\ufe0f', '')] = row
    names = sorted(by_char, key=len, reverse=True)
    for cat, text in ALSO.items():
        text = text.replace('\ufe0f', '')
        while text:
            hit = next((n for n in names if text.startswith(n)), None)
            if not hit:
                raise SystemExit(f'{cat}: unknown emoji at {text[:4]!r}')
            if cat not in by_char[hit]['g']:
                by_char[hit]['g'].append(cat)
            text = text[len(hit):]

    for sub in ('3d', 'anim'):
        shutil.rmtree(os.path.join(OUT, sub), ignore_errors=True)
        os.makedirs(os.path.join(OUT, sub))
    jobs, lines, counts = [], [], {'emoji': 0, 'skins': 0, '3d': 0, 'anim': 0}
    for r in rows:
        three, anim = r['k'] in pics, r['k'] in moving
        counts['emoji'] += 1
        counts['skins'] += len(r['skinkeys'])
        for k in [r['k'], *r['skinkeys']]:
            if k in pics:
                counts['3d'] += 1
                shutil.copyfile(pics[k], os.path.join(OUT, '3d', k + '.webp'))
        if anim:
            counts['anim'] += 1
            jobs.append((moving[r['k']], os.path.join(OUT, 'anim', r['k'] + '.webp')))
        words = ' '.join(dict.fromkeys(w for w in ' '.join(r['t']).lower().split()))
        # 4 = recent (Unicode 14 or newer): older phones and computers may not draw it.
        flags = (1 if three else 0) + (2 if anim else 0) + (4 if e_version[r['c']] >= 14 else 0)
        cats = ''.join(chr(97 + CATS.index(c)) for c in r['g'])
        lines.append('|'.join([r['c'], r['n'].replace('|', ' '), words.replace('|', ' '), cats, str(flags),
                               ' '.join(r['s']), ' '.join(r['x'])]).rstrip('|'))
    with ProcessPoolExecutor() as pool:
        list(pool.map(shrink, jobs, chunksize=8))
    out = os.path.join(ROOT, 'packages/contracts/src/emoji-library-data.ts')
    with open(out, 'w', encoding='utf-8') as f:
        f.write('/* Made by scripts/build-emoji-library.py from emojibase-data (MIT). Do not edit by hand. */\n'
                '/** One emoji per line: emoji|name|words|categories (a = first)|1 3D + 2 animated + 4 recent|skin tones|mixed tones. */\n'
                'export const EMOJI_LIBRARY_DATA = `' + '\n'.join(lines).replace('`', "'").replace('\\', '') + '`;\n')
    print(counts, 'data', os.path.getsize(out))


if __name__ == '__main__':
    main(sys.argv[1])
