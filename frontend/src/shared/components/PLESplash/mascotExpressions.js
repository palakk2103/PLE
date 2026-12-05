import pleEstoreLogo from '../../../assets/splash/ple-estore-logo.png';
import pleMascotSheet from '../../../assets/splash/ple-mascot-sheet.jpeg';

export const DEFAULT_LOGO_SRC = pleEstoreLogo;

/**
 * Newly supplied label-free 1536x1024 mascot expression sheet.
 */
export const DEFAULT_MASCOT_SHEET_SRC = pleMascotSheet;

/**
 * Exact crop windows on the 1536x1024 label-free sheet isolating each of the
 * eight mascot expressions with uniform 350x354 framing and zero clipping.
 */
export const MASCOT_EXPRESSIONS = {
  happy: {
    id: 'happy',
    label: 'Happy',
    viewBox: '58 104 350 354',
  },
  confident: {
    id: 'confident',
    label: 'Confident',
    viewBox: '423 104 350 354',
  },
  cool: {
    id: 'cool',
    label: 'Cool',
    viewBox: '778 104 350 354',
  },
  thinking: {
    id: 'thinking',
    label: 'Thinking',
    viewBox: '1142 104 350 354',
  },
  excited: {
    id: 'excited',
    label: 'Excited',
    viewBox: '52 542 350 354',
  },
  wink: {
    id: 'wink',
    label: 'Wink',
    viewBox: '418 542 350 354',
  },
  surprised: {
    id: 'surprised',
    label: 'Surprised',
    viewBox: '774 542 350 354',
  },
  helpful: {
    id: 'helpful',
    label: 'Helpful',
    viewBox: '1132 542 350 354',
  },
};

export const DEFAULT_EXPRESSION_ORDER = [
  'happy',
  'confident',
  'cool',
  'thinking',
  'excited',
  'wink',
  'surprised',
  'helpful',
];

/**
 * Asymmetrical, non-circular anchor zones distributed across the entire screen:
 * corners, top/bottom/left/right edges, and intermediate interior spots.
 * Coordinates are percentage offsets from the exact screen center (0, 0).
 */
export const SCATTER_ANCHORS = [
  { x: -34, y: -33 }, // top-left corner
  { x: 10, y: -36 },  // near top edge (off-center right)
  { x: 35, y: -13 },  // right edge (upper-mid)
  { x: -17, y: -12 }, // intermediate upper-left
  { x: -35, y: 14 },  // left edge (lower-mid)
  { x: 19, y: 11 },   // intermediate lower-right
  { x: 33, y: 34 },   // bottom-right corner
  { x: -13, y: 36 },  // near bottom edge (off-center left)
];

/**
 * Generates an asymmetrical, randomized full-screen scatter layout for a run.
 * Every expression starts from a different zone across the screen and pulls
 * straight into the common center point (0, 0) with distance-tuned timing.
 */
export function generateScatteredLayout(count) {
  const pool = [...SCATTER_ANCHORS];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  return Array.from({ length: count }, (_, idx) => {
    const base = pool[idx % pool.length];
    const jitterX = (Math.random() - 0.5) * 5;
    const jitterY = (Math.random() - 0.5) * 5;
    const x = Number((base.x + jitterX).toFixed(2));
    const y = Number((base.y + jitterY).toFixed(2));
    const distance = Math.hypot(x, y); // ~18 to ~50

    // Outer items travel slightly longer and begin pulling slightly earlier
    // so all expressions converge into the center together.
    const normalizedDist = Math.min(1, Math.max(0, (distance - 18) / 34));
    const pullDurationMs = Math.round(460 + normalizedDist * 170);
    const pullDelayMs = Math.round((1 - normalizedDist) * 110);
    const appearDelayMs = Math.round(Math.random() * 140);
    const startScale = Number((0.92 + Math.random() * 0.16).toFixed(2));
    const rotDirection = x >= 0 ? -1 : 1;
    const endRotateDeg = Math.round(rotDirection * (12 + Math.random() * 14));

    return {
      x,
      y,
      appearDelayMs,
      pullDelayMs,
      pullDurationMs,
      startScale,
      endRotateDeg,
    };
  });
}

export const DEFAULT_TIMING = {
  initialWhiteMs: 140,
  scatterHoldMs: 520,
  pullWindowMs: 650,
  logoRevealHoldMs: 820,
  exitFadeMs: 320,
  /**
   * Hard upper limit so the splash never blocks indefinitely on slow/offline networks.
   */
  maxWaitMs: 2500,
};
