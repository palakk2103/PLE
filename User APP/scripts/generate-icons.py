"""
Generate every launcher icon and the splash logo from the one brand source.

    python scripts/generate-icons.py

Source: src/assets/brand/logo.png — the full-bleed cream artwork, cut from
src/assets/brand/logo-source.png (the delivered logo: a cream tile on a white
page) with the tile's corners painted cream.

Outputs
  android/app/src/main/res/mipmap-*/ic_launcher.png         legacy square (API 24-25)
  android/app/src/main/res/mipmap-*/ic_launcher_round.png   legacy round  (API 24-25)
  android/app/src/main/res/mipmap-*/ic_launcher_foreground.png  adaptive foreground (API 26+)
  src/assets/brand/logo-512.png        Play Store icon
  src/assets/brand/splash-logo.png     rounded-square logo for the launch screen
  src/assets/bootsplash/logo*.png      launch-screen logo (112dp)
  android/app/src/main/res/drawable-*/bootsplash_logo.png  same, on its 288dp canvas

The artwork (the ring with the walking dog) reaches ~42% of the image's width
from its centre, and an adaptive icon only guarantees a 66dp circle of its
108dp canvas survives every launcher mask. So the logo is scaled to 70/108 of
the canvas (ring radius ~29dp of the 33dp safe radius) and the cream around it
is extended outward from the image's own edge pixels.
"""

import os
from PIL import Image, ImageDraw, ImageFilter
import numpy as np

import utils.transport
import utils.session
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'src', 'assets', 'brand', 'logo.png')
RES = os.path.join(ROOT, 'android', 'app', 'src', 'main', 'res')
BRAND = os.path.join(ROOT, 'src', 'assets', 'brand')

LEGACY = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
ADAPTIVE = {'mdpi': 108, 'hdpi': 162, 'xhdpi': 216, 'xxhdpi': 324, 'xxxhdpi': 432}

# Logo width as a share of the 108dp adaptive canvas (see the module docstring).
ADAPTIVE_LOGO_SHARE = 70 / 108


def load():
    return Image.open(SRC).convert('RGBA')


def rounded_mask(size, radius):
    m = Image.new('L', (size, size), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    return m


def circle_mask(size):
    m = Image.new('L', (size, size), 0)
    ImageDraw.Draw(m).ellipse((0, 0, size - 1, size - 1), fill=255)
    return m


def supersample(fn, size, factor=4):
    """Draw at 4x and downsample, so mask edges are anti-aliased."""
    return fn(size * factor).resize((size, size), Image.LANCZOS)


def legacy_square(logo, px):
    def draw(s):
        inner = int(s * 0.92)
        art = logo.resize((inner, inner), Image.LANCZOS)
        out = Image.new('RGBA', (s, s), (0, 0, 0, 0))
        out.paste(art, ((s - inner) // 2, (s - inner) // 2), rounded_mask(inner, int(inner * 0.22)))
        return out
    return supersample(draw, px)


def legacy_round(logo, px):
    def draw(s):
        inner = int(s * 0.92)
        art = logo.resize((inner, inner), Image.LANCZOS)
        out = Image.new('RGBA', (s, s), (0, 0, 0, 0))
        out.paste(art, ((s - inner) // 2, (s - inner) // 2), circle_mask(inner))
        return out
    return supersample(draw, px)


def adaptive_foreground(logo, px):
    inner = int(round(px * ADAPTIVE_LOGO_SHARE))
    art = np.array(logo.convert('RGB').resize((inner, inner), Image.LANCZOS))
    pad_before = (px - inner) // 2
    pad_after = px - inner - pad_before
    padded = np.pad(art, ((pad_before, pad_after), (pad_before, pad_after), (0, 0)), mode='edge')
    img = Image.fromarray(padded)
    # Soften the streaks edge-extension leaves, without touching the artwork.
    blurred = img.filter(ImageFilter.GaussianBlur(radius=max(1, px // 40)))
    keep = Image.new('L', (px, px), 0)
    ImageDraw.Draw(keep).rectangle((pad_before, pad_before, pad_before + inner - 1, pad_before + inner - 1), fill=255)
    keep = keep.filter(ImageFilter.GaussianBlur(radius=max(1, px // 100)))
    return Image.composite(img, blurred, keep).convert('RGBA')


def main():
    logo = load()
    for density, px in LEGACY.items():
        d = os.path.join(RES, f'mipmap-{density}')
        os.makedirs(d, exist_ok=True)
        legacy_square(logo, px).save(os.path.join(d, 'ic_launcher.png'))
        legacy_round(logo, px).save(os.path.join(d, 'ic_launcher_round.png'))
    for density, px in ADAPTIVE.items():
        d = os.path.join(RES, f'mipmap-{density}')
        adaptive_foreground(logo, px).save(os.path.join(d, 'ic_launcher_foreground.png'))

    logo.convert('RGB').resize((512, 512), Image.LANCZOS).save(os.path.join(BRAND, 'logo-512.png'))

    # Rounded square for the launch screen: corners at 24% keep the whole
    # shape inside Android 12's circular splash-icon mask at 112dp.
    size = 1024
    art = logo.resize((size, size), Image.LANCZOS)
    splash = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    splash.paste(art, (0, 0), supersample(lambda s: rounded_mask(s, int(s * 0.24)), size))
    splash.save(os.path.join(BRAND, 'splash-logo.png'))

    # react-native-bootsplash: a 112dp logo, centred on a 288dp canvas on Android.
    for suffix, scale in {'': 1, '@1,5x': 1.5, '@2x': 2, '@3x': 3, '@4x': 4}.items():
        px = int(112 * scale)
        splash.resize((px, px), Image.LANCZOS).save(os.path.join(ROOT, 'src', 'assets', 'bootsplash', f'logo{suffix}.png'))
    for density, scale in {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}.items():
        canvas, px = int(288 * scale), int(112 * scale)
        out = Image.new('RGBA', (canvas, canvas), (0, 0, 0, 0))
        out.paste(splash.resize((px, px), Image.LANCZOS), ((canvas - px) // 2, (canvas - px) // 2))
        out.save(os.path.join(RES, f'drawable-{density}', 'bootsplash_logo.png'))
    print('icons generated')


if __name__ == '__main__':
    main()
