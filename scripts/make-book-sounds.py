"""
The paper sounds of the e-book reader (docs/learning-hub.md -> The book in the hand): a page that
turns, a book that opens and one that closes. Made of filtered noise by this script, so nobody else
has rights in them. Needs numpy and ffmpeg.

    python3 scripts/make-book-sounds.py apps/web/public/sounds/book
"""
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import numpy as np

R=44100; rng=np.random.default_rng(7)
def band(n,lo,hi):
    f=np.fft.rfftfreq(n,1/R); x=np.fft.rfft(rng.standard_normal(n)); g=1/(1+(lo/np.maximum(f,1))**4)/(1+(f/hi)**4); y=np.fft.irfft(x*g,n); return y/np.abs(y).max()
def env(n,pts):
    t=np.linspace(0,1,n); return np.interp(t,[p[0] for p in pts],[p[1] for p in pts])**1.6
def page(d=.62):
    n=int(R*d); slow=np.abs(band(n,3,28)); slow/=slow.max()
    a=band(n,900,3200)*env(n,[(0,0),(.12,.55),(.45,.35),(.72,1),(.8,.5),(1,0)])*(.45+.55*slow)
    b=band(n,3500,9000)*env(n,[(0,0),(.3,.5),(.7,.8),(.76,.25),(1,0)])*(.25+.75*slow)
    c=np.zeros(n)
    for k in rng.integers(int(.1*n),int(.8*n),26): m=int(R*.004); c[k:k+m]+=band(m,1800,7000)*np.hanning(m)*rng.uniform(.15,.5)
    return .5*a+.28*b+.22*c
def thud(f,d,v):
    n=int(R*d); t=np.arange(n)/R; return v*(np.sin(2*np.pi*f*t*(1-.25*t))*np.exp(-t*26)+.35*band(n,120,700)*np.exp(-t*34))
def add(o,x,t,v=1):
    i=int(t*R); o[i:i+len(x)]+=v*x[:max(0,len(o)-i)]


def save(name, x, peak):
    x = x / np.abs(x).max() * peak
    with tempfile.NamedTemporaryFile(suffix=".wav") as f:
        w = wave.open(f.name, "wb")
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(R)
        w.writeframes((x * 32767).astype("<i2").tobytes())
        w.close()
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", f.name, "-map_metadata", "-1", "-b:a", "80k", str(OUT / f"{name}.mp3")], check=True)


OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)
op = np.zeros(int(R * 1.1))
add(op, thud(150, 0.25, 0.35), 0.02)
add(op, page(0.8), 0.12, 0.55)
add(op, thud(105, 0.3, 0.4), 0.85)
save("open", op, 0.6)
cl = np.zeros(int(R * 1.1))
add(cl, page(0.6), 0, 0.45)
add(cl, thud(82, 0.4, 1), 0.55)
save("close", cl, 0.6)
# Not the same sound every time.
for i, d in enumerate((0.62, 0.7, 0.56, 0.66), 1):
    save(f"page-{i}", page(d), 0.6)
