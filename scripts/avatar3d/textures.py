"""Textures: grey 'dye' versions that take any colour, strand normals for hair, WebP output."""
import numpy as np
from PIL import Image, ImageFilter
from scipy.ndimage import gaussian_filter, uniform_filter  # noqa: F401 (used by build.py)


def load(path, size=1024):
    im = Image.open(path)
    im = im.convert('RGBA' if im.mode in ('P', 'RGBA', 'LA') else 'RGB')
    if max(im.size) > size:
        im = im.resize((size, size * im.height // im.width), Image.LANCZOS)
    return im


def fill_transparent(im, rounds=6):
    """Spreads colour under transparent texels, so edges do not pick up the background."""
    a = np.asarray(im, np.float32)
    rgb, al = a[..., :3], a[..., 3:] / 255
    acc, w = rgb * al, al.copy()
    out, got = rgb.copy(), al > 0.6
    for k in range(rounds):
        r = 2**k
        blur = lambda x: np.asarray(
            Image.fromarray((x.clip(0, 255)).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32
        )
        c = blur(acc)
        ww = blur(np.repeat(w * 255, 3, 2))[..., :1] / 255
        est = c / np.maximum(ww, 1e-3)
        take = ~got & (ww > 0.02)
        out = np.where(take, est, out)
        got |= take
    return Image.fromarray(np.dstack([out.clip(0, 255), a[..., 3:]]).astype(np.uint8))


def grey(im, contrast=1.0, detail=1.6, blur=14, mean=0.62, flatten=0.55):
    """Brightness only: folds and weave stay, dye differences flatten. Returns image, linear mean."""
    a = np.asarray(im, np.float32) / 255
    al = a[..., 3] if a.shape[2] == 4 else np.ones(a.shape[:2], np.float32)
    lum = a[..., :3] @ np.array([0.3, 0.59, 0.11], np.float32)
    solid = al > 0.5
    lum = np.where(al > 0.02, lum, np.median(lum[solid]))
    # Work in log light, where a colour is an offset and shading is a slope.
    g = np.log(np.maximum(lum, 0.015))
    lo = uniform_filter(g, blur * 2 + 1)
    base = np.median(g[solid])
    out = np.exp(((lo - base) * flatten + (g - lo) * detail) * contrast)
    out = np.clip(out * mean / np.median(out[solid]), 0, 1)
    avg = float((out[solid] ** 2.2).mean())
    rgb = np.repeat((out * 255).astype(np.uint8)[..., None], 3, 2)
    if a.shape[2] == 4:
        rgb = np.dstack([rgb, (al * 255).astype(np.uint8)])
    return Image.fromarray(rgb), avg


def normal_from(im, strength=2.0, blur=0.6):
    a = np.asarray(im.convert('L').filter(ImageFilter.GaussianBlur(blur)), np.float32) / 255
    dx = (np.roll(a, -1, 1) - np.roll(a, 1, 1)) * strength
    dy = (np.roll(a, -1, 0) - np.roll(a, 1, 0)) * strength
    n = np.dstack([-dx, dy, np.ones_like(a)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return Image.fromarray(((n * 0.5 + 0.5) * 255).astype(np.uint8))


def save(im, path, quality=82):
    im.save(path, 'WEBP', quality=quality, method=6, alpha_quality=80)
