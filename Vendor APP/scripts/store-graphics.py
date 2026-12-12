"""
Play Store listing graphics for TailCircle Walker.

    python scripts/store-graphics.py <out_dir>

Writes app-icon-512.png (32-bit PNG, Play applies its own mask) and
feature-graphic-1024x500.png from src/assets/brand/logo.png, in the app's
teal and Plus Jakarta Sans.
"""
import os
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT = os.path.join(ROOT, 'android', 'app', 'src', 'main', 'res', 'font')
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'store-graphics')
os.makedirs(OUT, exist_ok=True)
logo = Image.open(os.path.join(ROOT, 'src', 'assets', 'brand', 'logo.png')).convert('RGBA')
font = lambda name, size: ImageFont.truetype(os.path.join(FONT, f'plus_jakarta_sans_{name}.ttf'), size)

logo.convert('RGB').resize((512, 512), Image.LANCZOS).save(os.path.join(OUT, 'app-icon-512.png'))

W, H = 1024, 500
y = np.linspace(0, 1, H)[:, None]
x = np.linspace(0, 1, W)[None, :]
t = np.clip(0.55 * x + 0.45 * y, 0, 1)[..., None]
bg = (np.array([0x6B, 0xB3, 0xAF]) * (1 - t) + np.array([0x2F, 0x5E, 0x5C]) * t).astype('uint8')
img = Image.fromarray(bg).convert('RGBA')

layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
d = ImageDraw.Draw(layer)
for r, a in [(330, 40), (250, 30), (170, 22)]:
    d.ellipse((790 - r, 250 - r, 790 + r, 250 + r), outline=(255, 255, 255, a), width=3)
img.alpha_composite(layer)

size = 300
tile = logo.resize((size, size), Image.LANCZOS)
mask = Image.new('L', (size * 4, size * 4), 0)
ImageDraw.Draw(mask).rounded_rectangle((0, 0, size * 4 - 1, size * 4 - 1), radius=int(size * 4 * 0.22), fill=255)
mask = mask.resize((size, size), Image.LANCZOS)
shadow = Image.new('RGBA', (size + 80, size + 80), (0, 0, 0, 0))
ImageDraw.Draw(shadow).rounded_rectangle((40, 52, 40 + size, 52 + size), radius=66, fill=(10, 30, 30, 110))
img.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(18)), (600, 60))
img.paste(tile, (640, 100), mask)

d = ImageDraw.Draw(img)
d.text((64, 140), 'TailCircle', font=font('extrabold', 64), fill='white')
d.text((64, 212), 'Walker', font=font('extrabold', 64), fill=(255, 214, 204))
semi = font('semibold', 26)
d.text((66, 310), 'Walks, start codes & live GPS routes', font=semi, fill='white')
d.text((66, 348), 'for dog walkers on TailCircle.', font=semi, fill='white')

pill = font('semibold', 21)
labels = ['Start code', 'GPS route', 'Waste photos']
pills = Image.new('RGBA', (W, H), (0, 0, 0, 0))
pd = ImageDraw.Draw(pills)
x0 = 66
spots = []
for label in labels:
    tw = pd.textlength(label, font=pill)
    pd.rounded_rectangle((x0, 410, x0 + tw + 36, 450), radius=20, fill=(255, 255, 255, 40), outline=(255, 255, 255, 110), width=2)
    spots.append((x0 + 18, label))
    x0 += tw + 36 + 14
img.alpha_composite(pills)
d = ImageDraw.Draw(img)
for xx, label in spots:
    d.text((xx, 418), label, font=pill, fill='white')

img.convert('RGB').save(os.path.join(OUT, 'feature-graphic-1024x500.png'))
print('store graphics written to', OUT)
