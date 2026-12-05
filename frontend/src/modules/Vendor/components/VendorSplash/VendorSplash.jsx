import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import PLEMascot from './VendorMascot.jsx';
import {
  buildBurstTrajectories,
  DEFAULT_EXPRESSION_ORDER,
  DEFAULT_MASCOT_SHEET_SRC,
  DEFAULT_TIMING,
  DEFAULT_VENDOR_LOGO_SRC,
} from './mascotExpressions.js';
import './VendorSplash.css';

/**
 * @typedef {Object} PLESplashTiming
 * @property {number} [openingMs]
 * @property {number} [clusterHoldMs]
 * @property {number} [burstToClearMs]
 * @property {number} [clearHoldMs]
 * @property {number} [logoRevealHoldMs]
 * @property {number} [exitFadeMs]
 * @property {number} [maxWaitMs]
 */

/**
 * @typedef {Object} PLESplashProps
 * @property {string} [logoSrc]
 * @property {string} [mascotSheetSrc]
 * @property {Record<string, string>} [mascotImages]
 * @property {string[]} [expressions]
 * @property {PLESplashTiming} [timing]
 * @property {boolean} [autoPlay]
 * @property {boolean} [fullscreen]
 * @property {boolean} [appReady]
 * @property {boolean} [dismissOnComplete]
 * @property {boolean} [showReplayButton]
 * @property {number} [replayKey]
 * @property {() => void} [onComplete]
 * @property {string} [className]
 */

/**
 * @typedef {{ replay: () => void }} PLESplashHandle
 */

/**
 * PLE E-Store Vendor Central — Outward Mascot Burst Splash Screen Component.
 *
 * 6-Stage Choreography:
 * 1. Initial Frame: Plain white background, no text, no extra graphics.
 * 2. Mascot Gathering: All 8 mascot expressions gather at the exact centre
 *    as a compact, slightly overlapping cluster.
 * 3. Outward Burst: All 8 mascot expressions burst outward along irregular,
 *    non-circular trajectories with varied speeds, distances, subtle rotations,
 *    and smooth acceleration followed by deceleration.
 * 4. Clear Screen: Expressions fade out / travel past viewport boundaries,
 *    leaving the screen completely clean and empty.
 * 5. Logo Reveal: Exact uploaded PLE E-Store Vendor Central logo emerges at
 *    centre with a subtle scale-up animation.
 * 6. End: Keeps the Vendor Central logo centred and holds the final frame
 *    (or dismisses cleanly when `dismissOnComplete` is true).
 *
 * @type {import('react').ForwardRefExoticComponent<PLESplashProps & import('react').RefAttributes<PLESplashHandle>>}
 */
const PLESplash = forwardRef(function PLESplash(
  {
    logoSrc = DEFAULT_VENDOR_LOGO_SRC,
    mascotSheetSrc = DEFAULT_MASCOT_SHEET_SRC,
    mascotImages,
    expressions = DEFAULT_EXPRESSION_ORDER,
    timing,
    autoPlay = true,
    fullscreen = true,
    appReady = true,
    dismissOnComplete = true,
    showReplayButton = false,
    replayKey = 0,
    onComplete,
    className = '',
  },
  ref
) {
  const [internalRunId, setInternalRunId] = useState(0);
  const [phase, setPhase] = useState(autoPlay ? 'opening' : 'done');
  const [logoFailed, setLogoFailed] = useState(false);

  const appReadyRef = useRef(appReady);
  appReadyRef.current = appReady;

  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const waitingForAppRef = useRef(false);
  const beginExitRef = useRef(null);

  const mergedTiming = useMemo(
    () => ({ ...DEFAULT_TIMING, ...(timing || {}) }),
    [timing]
  );

  const expressionList = useMemo(
    () =>
      Array.isArray(expressions) && expressions.length > 0
        ? expressions
        : DEFAULT_EXPRESSION_ORDER,
    [expressions]
  );

  const runSeed = internalRunId + replayKey;

  const trajectories = useMemo(
    () => buildBurstTrajectories(expressionList.length, runSeed),
    [expressionList.length, runSeed]
  );

  const replay = useCallback(() => {
    setInternalRunId((n) => n + 1);
  }, []);

  useImperativeHandle(ref, () => ({ replay }), [replay]);

  useEffect(() => {
    setLogoFailed(false);
  }, [logoSrc]);

  useEffect(() => {
    if (!autoPlay && internalRunId === 0 && replayKey === 0) {
      return undefined;
    }

    const timers = [];
    let exited = false;
    waitingForAppRef.current = false;

    const schedule = (fn, delay) => {
      const id = window.setTimeout(fn, delay);
      timers.push(id);
      return id;
    };

    const beginExit = () => {
      if (exited) return;
      exited = true;
      waitingForAppRef.current = false;
      setPhase('exiting');
      schedule(() => {
        setPhase('done');
        if (typeof onCompleteRef.current === 'function') {
          onCompleteRef.current();
        }
      }, mergedTiming.exitFadeMs);
    };

    beginExitRef.current = beginExit;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      setPhase('logo-reveal');
      if (dismissOnComplete) {
        schedule(beginExit, 650);
      } else {
        schedule(() => {
          setPhase('complete');
          if (typeof onCompleteRef.current === 'function') {
            onCompleteRef.current();
          }
        }, 400);
      }
      return () => {
        timers.forEach((id) => window.clearTimeout(id));
      };
    }

    const t = mergedTiming;
    let cursor = 0;

    // Stage 1: Plain white opening frame
    setPhase('opening');

    // Stage 2: Mascot gathering into compact overlapping cluster at exact centre
    cursor += t.openingMs;
    schedule(() => {
      setPhase('cluster');
    }, cursor);

    // Stage 3: Outward burst along irregular trajectories
    cursor += t.clusterHoldMs;
    schedule(() => {
      setPhase('burst');
    }, cursor);

    // Stage 4: Clear the screen completely after mascots scatter & fade out
    cursor += t.burstToClearMs;
    schedule(() => {
      setPhase('clearing');
    }, cursor);

    // Stage 5: Subtle scale-up reveal of the exact PLE E-Store Vendor Central logo
    cursor += t.clearHoldMs;
    schedule(() => {
      setPhase('logo-reveal');
    }, cursor);

    // Stage 6: Hold final centred Vendor Central logo (or dismiss into host app)
    const naturalExitAt = cursor + t.logoRevealHoldMs;
    if (dismissOnComplete) {
      schedule(() => {
        if (appReadyRef.current) {
          beginExit();
        } else {
          waitingForAppRef.current = true;
          const remaining = Math.max(0, t.maxWaitMs - naturalExitAt);
          schedule(beginExit, remaining);
        }
      }, naturalExitAt);

      schedule(beginExit, Math.max(t.maxWaitMs, naturalExitAt));
    } else {
      schedule(() => {
        setPhase('complete');
        if (typeof onCompleteRef.current === 'function') {
          onCompleteRef.current();
        }
      }, naturalExitAt);
    }

    return () => {
      waitingForAppRef.current = false;
      beginExitRef.current = null;
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [autoPlay, dismissOnComplete, internalRunId, mergedTiming, replayKey]);

  // Preload Vendor Central logo and mascot sheet so the burst plays with zero flicker
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const extraMascots = mascotImages ? Object.values(mascotImages) : [];
    const sources = [logoSrc, mascotSheetSrc, ...extraMascots].filter(Boolean);
    const preloaded = sources.map((src) => {
      const img = new window.Image();
      img.src = src;
      return img;
    });
    return () => {
      preloaded.length = 0;
    };
  }, [logoSrc, mascotSheetSrc, mascotImages]);

  // Prevent background page scroll / rubber-banding inside mobile WebView while splash is active
  useEffect(() => {
    if (!fullscreen || phase === 'done' || typeof document === 'undefined') {
      return undefined;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [fullscreen, phase]);

  // If appReady becomes true while holding between naturalExitAt and maxWaitMs, exit right away
  useEffect(() => {
    if (
      appReady &&
      waitingForAppRef.current &&
      typeof beginExitRef.current === 'function'
    ) {
      beginExitRef.current();
    }
  }, [appReady]);

  if (phase === 'done') {
    return null;
  }

  const runToken = `${replayKey}-${internalRunId}`;
  // Unmount burst nodes once Stage 4 ('clearing') completes so the screen is clean and empty before logo reveal
  const showMascotBurst = phase === 'cluster' || phase === 'burst';
  const isBursting = phase === 'burst';
  const showFinalLogo =
    phase === 'logo-reveal' || phase === 'complete' || phase === 'exiting';

  const rootClassName = [
    'ple-vsplash',
    fullscreen ? 'ple-vsplash--fullscreen' : 'ple-vsplash--contained',
    phase === 'exiting' ? 'ple-vsplash--exiting' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={rootClassName}
      role="status"
      aria-live="polite"
      aria-label="PLE E-Store Vendor Central loading"
    >
      <div className="ple-vsplash__stage">
        {/* Stage 2: Compact central cluster -> outward Mascot Burst */}
        {showMascotBurst && (
          <div className="ple-vsplash__burst-layer" aria-hidden="true">
            {expressionList.map((expr, index) => {
              const traj = trajectories[index];
              const individualSrc = mascotImages ? mascotImages[expr] : undefined;
              const midScale = Number(
                (
                  traj.clusterScale +
                  (traj.peakScale - traj.clusterScale) * 0.48
                ).toFixed(3)
              );
              const midRot = Number(
                (
                  traj.startRot +
                  (traj.endRot - traj.startRot) * 0.32
                ).toFixed(1)
              );
              const peakRot = Number(
                (
                  traj.startRot +
                  (traj.endRot - traj.startRot) * 0.86
                ).toFixed(1)
              );

              return (
                <div
                  key={`burst-${runToken}-${expr}-${index}`}
                  className={`ple-vsplash__mascot-node ${
                    isBursting
                      ? 'ple-vsplash__mascot-node--burst'
                      : 'ple-vsplash__mascot-node--cluster'
                  }`}
                  style={{
                    zIndex: traj.zIndex,
                    '--cluster-x': traj.clusterX,
                    '--cluster-y': traj.clusterY,
                    '--target-x': traj.targetX,
                    '--target-y': traj.targetY,
                    '--start-rot': `${traj.startRot}deg`,
                    '--mid-rot': `${midRot}deg`,
                    '--peak-rot': `${peakRot}deg`,
                    '--end-rot': `${traj.endRot}deg`,
                    '--cluster-scale': traj.clusterScale,
                    '--mid-scale': midScale,
                    '--peak-scale': traj.peakScale,
                    '--end-scale': traj.endScale,
                    '--gather-delay': `${traj.gatherDelayMs}ms`,
                    '--burst-delay': `${traj.burstDelayMs}ms`,
                    '--burst-duration': `${traj.durationMs}ms`,
                  }}
                >
                  <PLEMascot
                    expression={expr}
                    sheetSrc={mascotSheetSrc}
                    individualSrc={individualSrc}
                  />
                </div>
              );
            })}
          </div>
        )}

        {/* Stages 3 & 4: Clean scale-up reveal & hold of exact Vendor Central logo */}
        {showFinalLogo && (
          <div
            key={`vendor-logo-${runToken}`}
            className="ple-vsplash__final-logo"
          >
            {logoFailed ? (
              <span className="ple-vsplash__fallback">
                PLE ESTORE VENDOR CENTRAL
              </span>
            ) : (
              // Cropped to the logo artwork so the image's off-white margins
              // don't show as a faint box (artwork size/position unchanged).
              <svg
                viewBox="127 238 1553 487"
                className="ple-vsplash__vendor-logo"
                role="img"
                aria-label="PLE E-Store Vendor Central"
                preserveAspectRatio="xMidYMid meet"
              >
                <image
                  href={logoSrc}
                  x="0"
                  y="0"
                  width="1774"
                  height="887"
                  preserveAspectRatio="none"
                  onError={() => setLogoFailed(true)}
                />
              </svg>
            )}
          </div>
        )}
      </div>

      {showReplayButton && phase === 'complete' && (
        <button
          type="button"
          className="ple-vsplash__replay"
          onClick={replay}
          aria-label="Replay splash animation"
        >
          Replay
        </button>
      )}
    </div>
  );
});

export default PLESplash;
