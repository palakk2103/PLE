"""
Play Store phone screenshots for TailCircle Walker.

    python scripts/store-screenshots.py <raw_dir> <out_dir>

Each raw device capture (1080x2412 — taller than Play's 2:1 limit) is framed
on a 1080x1920 teal card with a caption above it, in the app's teal and Plus
Jakarta Sans. SHOTS lists raw file name -> (headline, sub-line), in store order.
"""
import os
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT = os.path.join(ROOT, 'android', 'app', 'src', 'main', 'res', 'font')
font = lambda name, size: ImageFont.truetype(os.path.join(FONT, f'plus_jakarta_sans_{name}.ttf'), size)

SHOTS = [
    ('home.png', 'Your day of walks', 'Walks appear the moment they are assigned'),
    ('detail.png', 'Everything for pickup', 'Dogs, address, directions and a tap to call'),
    ('start.png', 'Start with the code', "The pet parent's code proves the handover"),
    ('live.png', 'Live GPS route', 'Recorded even with the phone in your pocket'),
    ('report.png', 'A report for every walk', 'Route, distance and time for the pet parent'),
    ('history.png', 'Your walk history', 'Every walk you have done, day by day'),
    ('profile.png', 'Your totals', 'Walks, kilometres and hours walked'),
    ('login.png', 'Sign in with your number', 'Your partner adds you. No sign-up needed'),
]

W, H = 1080, 1920
TOP = 400          # caption band
PHONE_H = H - TOP + 40   # the screen runs off the bottom edge a little
RADIUS = 56
STATUS_BAR = 100  # px at 1080 wide


def background():
    y = np.linspace(0, 1, H)[:, None]
    x = np.linspace(0, 1, W)[None, :]
    t = np.clip(0.35 * x + 0.65 * y, 0, 1)[..., None]
    bg = (np.array([0x6B, 0xB3, 0xAF]) * (1 - t) + np.array([0x2F, 0x5E, 0x5C]) * t).astype('uint8')
    img = Image.fromarray(np.broadcast_to(bg, (H, W, 3)).copy()).convert('RGBA')
    rings = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(rings)
    for r, a in [(520, 26), (400, 20), (280, 14)]:
        d.ellipse((W - 120 - r, 140 - r, W - 120 + r, 140 + r), outline=(255, 255, 255, a), width=3)
    img.alpha_composite(rings)
    return img


def wrap(draw, text, fnt, width):
    words, lines, cur = text.split(), [], ''
    for w in words:
        test = f'{cur} {w}'.strip()
        if draw.textlength(test, font=fnt) <= width:
            cur = test
        else:
            lines.append(cur)
            cur = w
    lines.append(cur)
    return lines


def frame(raw_path, title, sub, out_path):
    img = background()
    d = ImageDraw.Draw(img)
    f_title, f_sub = font('extrabold', 76), font('medium', 38)
    y = 120
    for line in wrap(d, title, f_title, W - 140):
        d.text((W // 2, y), line, font=f_title, fill='white', anchor='mt')
        y += 90
    y += 10
    for line in wrap(d, sub, f_sub, W - 180):
        d.text((W // 2, y), line, font=f_sub, fill=(255, 255, 255, 225), anchor='mt')
        y += 52

    shot = Image.open(raw_path).convert('RGB')
    # Drop the status bar strip; the app bar starts the screen.
    shot = shot.crop((0, STATUS_BAR, shot.width, shot.height))
    scale = PHONE_H / shot.height
    sw, sh = int(shot.width * scale), PHONE_H
    shot = shot.resize((sw, sh), Image.LANCZOS)
    x0, y0 = (W - sw) // 2, max(TOP, y + 40)

    # Soft shadow, then the screen with rounded top corners in a thin dark bezel.
    shadow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle((x0 - 14, y0 - 4, x0 + sw + 14, y0 + sh + 60), RADIUS + 14, fill=(0, 0, 0, 110))
    img.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(28)))
    ImageDraw.Draw(img).rounded_rectangle((x0 - 12, y0 - 12, x0 + sw + 12, y0 + sh + 60), RADIUS + 12, fill=(28, 36, 36, 255))
    mask = Image.new('L', (sw * 2, sh * 2), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, sw * 2 - 1, sh * 2 + RADIUS * 4), RADIUS * 2, fill=255)
    img.paste(shot, (x0, y0), mask.resize((sw, sh), Image.LANCZOS))

    img.convert('RGB').save(out_path, optimize=True)


if __name__ == '__main__':
    raw, out = sys.argv[1], sys.argv[2]
    os.makedirs(out, exist_ok=True)
    n = 0
    for name, title, sub in SHOTS:
        p = os.path.join(raw, name)
        if not os.path.exists(p):
            print('skip', name)
            continue
        n += 1
        frame(p, title, sub, os.path.join(out, f'{n}-{os.path.splitext(name)[0]}.png'))
        print('wrote', f'{n}-{name}')
