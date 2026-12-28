"""Plays the short tunes of the greeting cards and writes them as MP3 files.

Run `python3 scripts/build-card-tunes.py` (needs numpy and ffmpeg). Every sound is computed here, so there
is no recording to license. The melodies are either ours (music-box, utsav, raga, fanfare) or long in the
public domain (Happy Birthday, Canon in D, Ode to Joy, Jingle Bells, Auld Lang Syne, Brahms' Lullaby).
Notes are written as `C4+E4:1.5`, pitch and length in beats; `-` is a rest.
"""

import os
import subprocess
from pathlib import Path

import numpy as np

OUT = Path(__file__).resolve().parent.parent / 'apps/web/public/creative/music'
SR = 32000
N = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def f(n):
    if n == '-':
        return 0
    k = N[n[0]]
    i = 1
    while n[i] in '#b':
        k += 1 if n[i] == '#' else -1
        i += 1
    return 440 * 2 ** ((k + 12 * (int(n[i:]) + 1) - 69) / 12)


def tone(fr, d, kind):
    n = int(SR * d)
    t = np.arange(n) / SR
    if kind == 'bell':
        P = [(1, 1, 3.2), (2.76, 0.35, 6), (5.4, 0.12, 10), (2, 0.25, 4)]
    elif kind == 'pluck':
        P = [(k, 1 / k**1.15, 2.2 + 0.7 * k) for k in range(1, 11)]
    elif kind == 'brass':
        P = [(k, 1 / k, 1.4) for k in range(1, 9)]
    else:
        P = [(1, 1, 0.7), (2, 0.35, 0.8), (3, 0.12, 1), (1.003, 0.7, 0.7)]
    y = sum(a * np.sin(2 * np.pi * fr * m * t) * np.exp(-t * dc) for m, a, dc in P if fr * m < SR / 2)
    at = {'pad': 0.18, 'brass': 0.03}.get(kind, 0.004)
    return y * np.minimum(1, t / at) * np.minimum(1, (d - t) / 0.05)


def play(buf, notes, bpm, kind, vol, start=0, ring=1.6):
    at = start
    for w in notes.split():
        n, b = w.split(':')
        b = float(b)
        d = b * 60 / bpm
        for x in n.split('+'):
            fr = f(x)
            if fr:
                y = (
                    tone(
                        fr,
                        d * (1 if kind in ('pad', 'brass') else 1)
                        + (ring if kind in ('bell', 'pluck') else 0.15),
                        kind,
                    )
                    * vol
                )
                i = int(at * SR)
                e = min(len(buf), i + len(y))
                buf[i:e] += y[: e - i]
        at += d
    return at


def drum(buf, pat, bpm, step, start, end, vol):
    rng = np.random.default_rng(3)
    at = start
    i = 0
    while at < end:
        c = pat[i % len(pat)]
        if c != '.':
            n = int(SR * 0.28)
            t = np.arange(n) / SR
            y = {
                'o': np.sin(2 * np.pi * (62 + 40 * np.exp(-t * 30)) * t) * np.exp(-t * 13),
                'x': np.sin(2 * np.pi * (240 + 60 * np.exp(-t * 40)) * t) * np.exp(-t * 24) * 0.6,
                't': rng.standard_normal(n) * np.exp(-t * 60) * 0.25,
            }[c] * vol
            k = int(at * SR)
            e = min(len(buf), k + n)
            buf[k:e] += y[: e - k]
        at += step * 60 / bpm
        i += 1


T = {}


def tune(name, bpm, parts, dr=None):
    L = max(sum(float(w.split(':')[1]) for w in n.split()) for n, _, _ in parts) * 60 / bpm
    b = np.zeros(int(SR * (L + 2.5)))
    for n, k, v in parts:
        play(b, n, bpm, k, v)
    if dr:
        drum(b, dr[0], bpm, dr[1], 0, L, dr[2])
    # small room
    for d, g in ((0.031, 0.25), (0.047, 0.2), (0.083, 0.14), (0.127, 0.1)):
        k = int(d * SR)
        b[k:] += b[:-k] * g
    b /= np.abs(b).max() / 0.82
    b[-SR:] *= np.linspace(1, 0, SR)
    subprocess.run(
        [
            'ffmpeg',
            '-y',
            '-loglevel',
            'error',
            '-f',
            's16le',
            '-ar',
            str(SR),
            '-ac',
            '1',
            '-i',
            '-',
            '-b:a',
            '56k',
            str(OUT / f'{name}.mp3'),
        ],
        input=(b * 32767).astype('<i2').tobytes(),
        check=True,
    )
    print(name, round(len(b) / SR, 1), os.path.getsize(str(OUT / f'{name}.mp3')))


hb = "G4:.75 G4:.25 A4:1 G4:1 C5:1 B4:2 G4:.75 G4:.25 A4:1 G4:1 D5:1 C5:2 G4:.75 G4:.25 G5:1 E5:1 C5:1 B4:1 A4:1 F5:.75 F5:.25 E5:1 C5:1 D5:1 C5:3"
hbb = "-:1 C3+E3+G3:3 G2+D3+F3:3 G2+D3+F3:3 C3+E3+G3:3 C3+E3+G3:3 F3+A3+C4:3 C3+E3:2 G2+F3:1 C3+E3+G3:3"
tune('birthday', 112, [(hb + ' ' + hb, 'bell', 0.5), (hbb + ' ' + hbb, 'pluck', 0.22)])
tune(
    'music-box',
    92,
    [
        (
            "E5:.5 G5:.5 C6:1 B5:.5 G5:.5 A5:1 F5:.5 A5:.5 D6:1 C6:.5 A5:.5 G5:1 E5:.5 G5:.5 E6:1 D6:.5 C6:.5 A5:1 G5:.5 B5:.5 D6:.5 B5:.5 C6:2 "
            * 2,
            'bell',
            0.45,
        ),
        (
            "C4:.5 G4:.5 E4:.5 G4:.5 C4:.5 A4:.5 F4:.5 A4:.5 D4:.5 A4:.5 F4:.5 A4:.5 G3:.5 D4:.5 B3:.5 D4:.5 C4:.5 G4:.5 E4:.5 G4:.5 F4:.5 A4:.5 C4:.5 A4:.5 G3:.5 D4:.5 F4:.5 D4:.5 C4:.5 G4:.5 C4:1 "
            * 2,
            'bell',
            0.2,
        ),
    ],
)
cb = "D3+F#3+A3:2 A2+E3+A3:2 B2+F#3+D3:2 F#2+C#3+A3:2 G2+D3+B3:2 D3+F#3+A3:2 G2+D3+B3:2 A2+E3+C#3:2 "
tune(
    'canon',
    76,
    [
        (cb * 3, 'pad', 0.16),
        (
            "F#5:2 E5:2 D5:2 C#5:2 B4:2 A4:2 B4:2 C#5:2 D5:1 F#5:1 A5:1 G5:1 F#5:1 D5:1 F#5:1 E5:1 D5:1 B4:1 D5:1 A5:1 G5:1 B5:1 A5:1 G5:1 F#5:.5 D5:.5 E5:.5 C#5:.5 E5:.5 A5:.5 G5:.5 E5:.5 D5:.5 F#5:.5 B5:.5 A5:.5 F#5:.5 A5:.5 C#6:.5 A5:.5 B5:.5 G5:.5 D5:.5 G5:.5 F#5:.5 A5:.5 D6:.5 A5:.5 B5:.5 G5:.5 B5:.5 D6:.5 C#6:.5 A5:.5 E5:.5 A5:.5",
            'pluck',
            0.42,
        ),
    ],
)
j = "E4:1 E4:1 F4:1 G4:1 G4:1 F4:1 E4:1 D4:1 C4:1 C4:1 D4:1 E4:1 {} "
A = j.format("E4:1.5 D4:.5 D4:2")
B = j.format("D4:1.5 C4:.5 C4:2")
up = lambda s: ' '.join(w.replace('5:', '6:').replace('4:', '5:') if ':' in w else w for w in s.split()) + ' '
tune(
    'joy',
    132,
    [
        (
            up(A)
            + up(B)
            + up("D4:1 D4:1 E4:1 C4:1 D4:1 E4:.5 F4:.5 E4:1 C4:1 D4:1 E4:.5 F4:.5 E4:1 D4:1 C4:1 D4:1 G4:2")
            + up(B),
            'bell',
            0.45,
        ),
        (
            "C3+E3+G3:4 G2+D3+B3:4 C3+E3+G3:4 G2+D3+B3:4 C3+E3+G3:4 G2+D3+B3:4 C3+E3+G3:4 G2+B2+D3:2 C3+E3+G3:2 G2+D3+B3:4 G2+D3+B3:4 G2+D3+B3:4 G2+D3+B3:4 C3+E3+G3:4 G2+D3+B3:4 C3+E3+G3:4 G2+B2+D3:2 C3+E3+G3:2",
            'pluck',
            0.25,
        ),
    ],
)
jb = "E5:1 E5:1 E5:2 E5:1 E5:1 E5:2 E5:1 G5:1 C5:1.5 D5:.5 E5:4 F5:1 F5:1 F5:1.5 F5:.5 F5:1 E5:1 E5:1 E5:.5 E5:.5 "
tune(
    'jingle',
    184,
    [
        (jb + "E5:1 D5:1 D5:1 E5:1 D5:2 G5:2 " + jb + "G5:1 G5:1 F5:1 D5:1 C5:4", 'bell', 0.45),
        (
            (
                "C4+E4:1 G4:1 " * 8
                + "F4+A4:1 C4:1 " * 2
                + "C4+E4:1 G4:1 " * 2
                + "D4+F#4:1 A4:1 " * 2
                + "G3+B3:1 D4:1 " * 2
            )
            + (
                "C4+E4:1 G4:1 " * 8
                + "F4+A4:1 C4:1 " * 2
                + "C4+E4:1 G4:1 " * 2
                + "G3+B3:1 D4:1 " * 2
                + "C4+E4:4"
            ),
            'pluck',
            0.2,
        ),
    ],
    ("t.t.", 0.5, 0.5),
)
au = "C5:1 F5:1.5 F5:.5 F5:1 A5:1 G5:1.5 F5:.5 G5:1 A5:1 F5:1.5 F5:.5 A5:1 C6:1 D6:3 D6:1 C6:1.5 A5:.5 A5:1 F5:1 G5:1.5 F5:.5 G5:1 A5:1 F5:1.5 D5:.5 D5:1 C5:1 F5:3"
tune(
    'auld',
    96,
    [
        (au, 'bell', 0.45),
        (
            "-:1 F3+A3+C4:4 C3+E3+Bb3:4 F3+A3+C4:4 Bb2+D3+F3:4 F3+A3+C4:4 C3+E3+Bb3:4 Bb2+D3+F3:2 C3+E3+G3:2 F3+A3+C4:3",
            'pad',
            0.14,
        ),
    ],
)
tune(
    'utsav',
    116,
    [
        (
            (
                "C5:.5 D5:.5 E5:.5 G5:.5 A5:1 G5:.5 E5:.5 D5:.5 E5:.5 G5:.5 E5:.5 D5:.5 C5:.5 D5:1 E5:.5 G5:.5 A5:.5 C6:.5 A5:.5 G5:.5 E5:1 D5:.5 E5:.5 D5:.5 C5:.5 C5:2 "
            )
            + (
                "C6:1 A5:.5 G5:.5 A5:1 G5:.5 E5:.5 G5:.5 A5:.5 G5:.5 E5:.5 D5:2 E5:.5 G5:.5 A5:.5 C6:.5 A5:.5 G5:.5 E5:1 D5:.5 E5:.5 D5:.5 C5:.5 C5:2 "
            ),
            'pluck',
            0.42,
        ),
        ("C3+G3:4 " * 8, 'pad', 0.12),
    ],
    ("o.xtoxx.o.xtox.x", 0.25, 1.0),
)
tune(
    'raga',
    66,
    [
        (
            "C5:1 D5:.5 E5:1.5 F#5:1 G5:2 F#5:.5 G5:.5 A5:1 G5:1 E5:2 D5:.5 E5:.5 F#5:1 E5:1 D5:1 B4:1 D5:1 C5:2 E5:1 G5:1 B5:1 C6:2 B5:.5 A5:.5 G5:1 F#5:.5 E5:.5 D5:2 C5:2",
            'pluck',
            0.45,
        ),
        ("C3:1 G3:1 C4:1 C4:1 " * 9, 'pluck', 0.15),
        ("C3+G3:12 " * 3, 'pad', 0.08),
    ],
)
bl = "E5:.5 E5:.5 G5:2 E5:.5 E5:.5 G5:2 E5:.5 G5:.5 C6:1 B5:1.5 A5:.5 A5:1 G5:1 D5:.5 E5:.5 F5:1 D5:1 D5:.5 E5:.5 F5:2 D5:.5 F5:.5 B5:.5 A5:.5 G5:1 B5:1 C6:3"
tune(
    'lullaby',
    84,
    [
        (bl, 'bell', 0.4),
        (
            "-:1 C4+E4+G4:3 C4+E4+G4:3 C4+E4+G4:3 C4+E4+G4:3 G3+B3+F4:3 G3+B3+F4:3 G3+B3+F4:3 C4+E4+G4:3",
            'pad',
            0.1,
        ),
    ],
)
tune(
    'fanfare',
    126,
    [
        (
            "G4+C5:.5 G4+C5:.25 G4+C5:.25 C5+E5:1 G4+C5:.5 C5+E5:.5 E5+G5:2 F5+A5:.5 E5+G5:.5 D5+F5:.5 C5+E5:.5 B4+D5:2 G4+C5:.5 G4+C5:.25 G4+C5:.25 C5+E5:1 E5+G5:1 G5+C6:2 F5+A5:1 G5+B5:1 G5+C6:3",
            'brass',
            0.3,
        ),
        ("C3+G3:4 C3+G3:2 F3+A3:2 G2+D3:2 C3+G3:4 F3:1 G3:1 C3+G3:3", 'pad', 0.2),
    ],
    ("o.t.x.t.", 0.25, 0.7),
)
