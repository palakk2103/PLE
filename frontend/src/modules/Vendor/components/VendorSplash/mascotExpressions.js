/**
 * Exact uploaded PLE E-Store Vendor Central logo asset (1774x887).
 * Used unmodified for the final brand reveal.
 */
import pleVendorCentralLogo from '../../../../assets/splash/ple-vendor-central-logo.png';
import pleMascotSheetVendor from '../../../../assets/splash/ple-mascot-sheet-vendor.png';

export const DEFAULT_VENDOR_LOGO_SRC = pleVendorCentralLogo;

/**
 * Default logo source exported for backwards-compatible imports.
 */
export const DEFAULT_LOGO_SRC = DEFAULT_VENDOR_LOGO_SRC;

/**
 * Supplied 1536x1024 mascot expression sheet containing all 8 mascot expressions.
 */
export const DEFAULT_MASCOT_SHEET_SRC = pleMascotSheetVendor;

/**
 * Pixel-verified crop windows on the supplied 1536x1024 mascot sheet isolating
 * each of the 8 mascot expressions with uniform 350x336 framing, zero clipping,
 * and zero neighbor overlap.
 */
export const MASCOT_EXPRESSIONS = {
  happy: {
    id: 'happy',
    label: 'Happy',
    viewBox: '59 104 350 336',
  },
  confident: {
    id: 'confident',
    label: 'Confident',
    viewBox: '421 104 350 336',
  },
  cool: {
    id: 'cool',
    label: 'Cool',
    viewBox: '778 104 350 336',
  },
  thinking: {
    id: 'thinking',
    label: 'Thinking',
    viewBox: '1142 104 350 336',
  },
  excited: {
    id: 'excited',
    label: 'Excited',
    viewBox: '53 542 350 336',
  },
  wink: {
    id: 'wink',
    label: 'Wink',
    viewBox: '418 542 350 336',
  },
  surprised: {
    id: 'surprised',
    label: 'Surprised',
    viewBox: '773 542 350 336',
  },
  helpful: {
    id: 'helpful',
    label: 'Helpful',
    viewBox: '1131 542 350 336',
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
 * Irregular, non-circular outward scatter profiles for the Vendor Central
 * outward mascot burst choreography.
 *
 * Each entry defines:
 * - clusterX / clusterY: compact overlapping offset (in mascot-size multiples) at screen centre
 * - targetX / targetY: scatter destination as a fraction of the responsive burst span
 *   (mixing corners, screen edges, and varied mid-screen positions)
 * - startRot / endRot: subtle rotation during flight (degrees)
 * - clusterScale / peakScale / endScale: subtle uniform scale curve keeping mascots recognisable
 * - durationMs / burstDelayMs / gatherDelayMs: varied speeds and micro-staggers
 * - zIndex: clean depth layering inside the compact central cluster
 */
export const BURST_TRAJECTORIES = [
  {
    // Upper-left corner — sweeping corner trajectory
    clusterX: -0.26,
    clusterY: -0.22,
    targetX: -0.5,
    targetY: -0.47,
    startRot: -7,
    endRot: -22,
    clusterScale: 0.74,
    peakScale: 1.08,
    endScale: 0.94,
    durationMs: 920,
    burstDelayMs: 0,
    gatherDelayMs: 0,
    zIndex: 8,
  },
  {
    // Far right edge — brisk horizontal-biased exit
    clusterX: 0.3,
    clusterY: -0.06,
    targetX: 0.56,
    targetY: -0.06,
    startRot: 6,
    endRot: 18,
    clusterScale: 0.72,
    peakScale: 1.04,
    endScale: 0.9,
    durationMs: 820,
    burstDelayMs: 22,
    gatherDelayMs: 18,
    zIndex: 6,
  },
  {
    // Upper-right corner — high diagonal arc
    clusterX: 0.2,
    clusterY: -0.28,
    targetX: 0.42,
    targetY: -0.5,
    startRot: 8,
    endRot: 24,
    clusterScale: 0.7,
    peakScale: 1.1,
    endScale: 0.96,
    durationMs: 990,
    burstDelayMs: 14,
    gatherDelayMs: 8,
    zIndex: 5,
  },
  {
    // Lower-left corner — deeper sweeping diagonal
    clusterX: -0.26,
    clusterY: 0.24,
    targetX: -0.47,
    targetY: 0.48,
    startRot: -6,
    endRot: -20,
    clusterScale: 0.73,
    peakScale: 1.0,
    endScale: 0.88,
    durationMs: 1020,
    burstDelayMs: 36,
    gatherDelayMs: 26,
    zIndex: 4,
  },
  {
    // Upper-mid left — shorter varied mid-screen scatter
    clusterX: -0.07,
    clusterY: -0.15,
    targetX: -0.15,
    targetY: -0.33,
    startRot: -4,
    endRot: -12,
    clusterScale: 0.78,
    peakScale: 1.12,
    endScale: 0.98,
    durationMs: 780,
    burstDelayMs: 18,
    gatherDelayMs: 12,
    zIndex: 7,
  },
  {
    // Far left edge — sweeping edge exit
    clusterX: -0.32,
    clusterY: 0.08,
    targetX: -0.57,
    targetY: 0.14,
    startRot: -9,
    endRot: -23,
    clusterScale: 0.71,
    peakScale: 1.02,
    endScale: 0.9,
    durationMs: 880,
    burstDelayMs: 28,
    gatherDelayMs: 22,
    zIndex: 3,
  },
  {
    // Lower-right corner — strong corner release
    clusterX: 0.26,
    clusterY: 0.25,
    targetX: 0.51,
    targetY: 0.45,
    startRot: 7,
    endRot: 21,
    clusterScale: 0.75,
    peakScale: 1.06,
    endScale: 0.92,
    durationMs: 950,
    burstDelayMs: 8,
    gatherDelayMs: 16,
    zIndex: 6,
  },
  {
    // Lower-mid right — closer asymmetric screen position
    clusterX: 0.09,
    clusterY: 0.16,
    targetX: 0.18,
    targetY: 0.29,
    startRot: 5,
    endRot: 15,
    clusterScale: 0.76,
    peakScale: 0.98,
    endScale: 0.86,
    durationMs: 840,
    burstDelayMs: 44,
    gatherDelayMs: 32,
    zIndex: 5,
  },
];

/**
 * Deterministic PRNG (Mulberry32) so each replay produces fresh, organic
 * scatter variation while staying well-distributed and never circular.
 */
function createSeededRng(seed) {
  let state = (seed + 0x6d2b79f5) >>> 0;
  return () => {
    state = Math.imul(state ^ (state >>> 15), state | 1);
    state ^= state + Math.imul(state ^ (state >>> 7), state | 61);
    return ((state ^ (state >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Produces per-expression burst trajectory parameters for a given run seed.
 * On seed 0, returns the curated irregular layout; on replays, shuffles slot
 * assignments and introduces subtle organic jitter to distances, speeds, and angles.
 */
export function buildBurstTrajectories(count, seed = 0) {
  const baseCount = BURST_TRAJECTORIES.length;
  const indices = Array.from({ length: count }, (_, i) => i % baseCount);

  if (seed === 0) {
    return indices.map((slotIndex) => BURST_TRAJECTORIES[slotIndex]);
  }

  const rand = createSeededRng(seed * 7919 + 101);
  // Fisher-Yates shuffle so different expressions fly into different regions on replay
  for (let i = indices.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = indices[i];
    indices[i] = indices[j];
    indices[j] = tmp;
  }

  return indices.map((slotIndex) => {
    const base = BURST_TRAJECTORIES[slotIndex];
    const jitterX = (rand() - 0.5) * 0.09;
    const jitterY = (rand() - 0.5) * 0.09;
    const jitterRot = Math.round((rand() - 0.5) * 8);
    const jitterDuration = Math.round((rand() - 0.5) * 110);
    const jitterDelay = Math.round(rand() * 20);

    return {
      ...base,
      targetX: Number((base.targetX + jitterX).toFixed(3)),
      targetY: Number((base.targetY + jitterY).toFixed(3)),
      endRot: base.endRot + jitterRot,
      durationMs: Math.min(1040, Math.max(760, base.durationMs + jitterDuration)),
      burstDelayMs: Math.min(50, Math.max(0, base.burstDelayMs + jitterDelay - 10)),
    };
  });
}

export const DEFAULT_TIMING = {
  /** Stage 1: Initial plain white frame */
  openingMs: 280,
  /** Stage 2: Mascot gathering into compact overlapping central cluster */
  clusterHoldMs: 520,
  /** Stage 3 -> Stage 4: Outward burst until all expressions fade/clear off-screen */
  burstToClearMs: 1120,
  /** Stage 4 -> Stage 5: Brief clean, empty white frame before logo emerges */
  clearHoldMs: 140,
  /** Stage 5 -> Stage 6: Hold duration for revealed Vendor Central logo */
  logoRevealHoldMs: 820,
  /** Optional smooth fade-out when dismissOnComplete is true */
  exitFadeMs: 320,
  /** Hard upper limit so the splash never blocks indefinitely on slow/offline networks */
  maxWaitMs: 3800,
};
