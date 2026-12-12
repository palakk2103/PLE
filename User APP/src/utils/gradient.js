/**
 * The colours of a web Tailwind gradient class string, in order, for
 * LinearGradient: 'from-[#80C1BF] via-[#E4EFE5] to-[#AE020B]' → ['#80C1BF', '#E4EFE5', '#AE020B'].
 * Banner rows from the admin CMS store their background this way.
 * `/70`-style opacity suffixes become an alpha channel.
 */
export function gradientColors(cls, fallback = ['#9FD1CF', '#BFE0DF']) {
  const stops = [...String(cls || '').matchAll(/(?:from|via|to)-\[(#[0-9a-fA-F]{3,8})\](?:\/(\d{1,3}))?/g)]
    .map(([, hex, alpha]) => (alpha ? withAlpha(hex, Number(alpha) / 100) : hex));
  if (stops.length === 1) return [stops[0], stops[0]];
  return stops.length ? stops : fallback;
}

/** A solid `bg-[#hex]` class's colour, or `fallback`. */
export function bgColor(cls, fallback = '#AE020B') {
  return String(cls || '').match(/bg-\[(#[0-9a-fA-F]{3,8})\]/)?.[1] || fallback;
}

/** A `text-[#hex]` class's colour, or `fallback`. */
export function textColor(cls, fallback = '#212121') {
  return String(cls || '').match(/text-\[(#[0-9a-fA-F]{3,8})\]/)?.[1] || fallback;
}

function withAlpha(hex, a) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, '0');
  return `#${h.slice(0, 6)}${n}`;
}
