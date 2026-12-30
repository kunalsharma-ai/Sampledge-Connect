import sys, os, time; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import importlib
from kit import *
import o1; O = dict(o1.O)
for n in ('o2', 'o3', 'o4', 'o5'):
    O.update(importlib.import_module(n).O)
def main(out, px, samples, names, threads=0):
    os.makedirs(out, exist_ok=True)
    for n in names or O:
        try:
            start()
            if threads: bpy.context.scene.render.threads_mode = 'FIXED'; bpy.context.scene.render.threads = threads
            t = time.time(); O[n](); shoot(f'{out}/{n}.png', px, samples); print('OK', n, round(time.time() - t, 1), flush=True)
        except Exception as e: print('BAD', n, repr(e)[:300], flush=True)
if __name__ == '__main__':
    a = sys.argv; main(a[1], int(a[2]), int(a[3]), a[4].split(',') if len(a) > 4 and a[4] else None, int(a[5]) if len(a) > 5 else 0)
