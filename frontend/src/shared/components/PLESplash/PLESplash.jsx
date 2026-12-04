import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import PLEMascot from './PLEMascot.jsx';
import {
  DEFAULT_EXPRESSION_ORDER,
  DEFAULT_LOGO_SRC,
  DEFAULT_MASCOT_SHEET_SRC,
  DEFAULT_TIMING,
  generateScatteredLayout,
} from './mascotExpressions.js';
import './PLESplash.css';

/**
 * @typedef {Object} PLESplashTiming
 * @property {number} [initialWhiteMs]
 * @property {number} [scatterHoldMs]
 * @property {number} [pullWindowMs]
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
 * Unified PLE-branded Splash Screen Component.
 *
 * Animation flow:
 * 1. Starts on a plain white screen.
 * 2. Distributes all 8 mascot expressions at asymmetrical positions across the entire screen.
 * 3. Pulls every expression straight inward toward the exact central point with accelerating
 *    speed, shrinking scale, and subtle rotation until all converge and disappear.
 * 4. Reveals the original PLE E-Store logo with a smooth scale-up transition.
 *
 * @type {import('react').ForwardRefExoticComponent<PLESplashProps & import('react').RefAttributes<PLESplashHandle>>}
 */
const PLESplash = forwardRef(function PLESplash(
  {
    logoSrc = DEFAULT_LOGO_SRC,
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
  const [phase, setPhase] = useState(autoPlay ? 'white-start' : 'done');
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

  // Fresh asymmetrical full-screen positions generated on each launch/replay
  const scatterLayout = useMemo(
    () => generateScatteredLayout(expressionList.length),
    [expressionList.length, replayKey, internalRunId]
  );

  const replay = useCallback(() => {
    setInternalRunId((n) => n + 1);
  }, []);

  useImperativeHandle(ref, () => ({ replay }), [replay]);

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
        }, 450);
      }
      return () => {
        timers.forEach((id) => window.clearTimeout(id));
      };
    }

    const t = mergedTiming;
    let cursor = 0;

    // 1. Start on plain white screen
    setPhase('white-start');

    // 2. Appear scattered asymmetrically across the entire screen
    cursor += t.initialWhiteMs;
    schedule(() => {
      setPhase('scattered');
    }, cursor);

    // 3. Pull every expression directly into the common central point
    cursor += t.scatterHoldMs;
    schedule(() => {
      setPhase('pulling');
    }, cursor);

    // 4. Reveal the original PLE E-Store logo right as expressions vanish at center
    cursor += t.pullWindowMs;
    schedule(() => {
      setPhase('logo-reveal');
    }, cursor);

    // 5. Transition smoothly into the application (or hold final logo in standalone preview)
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

  // Preload logo and mascot sheet so WebView renders cleanly with zero flicker
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const sources = [logoSrc, mascotSheetSrc].filter(Boolean);
    const preloaded = sources.map((src) => {
      const img = new window.Image();
      img.src = src;
      return img;
    });
    return () => {
      preloaded.length = 0;
    };
  }, [logoSrc, mascotSheetSrc]);

  // Prevent background scroll while fullscreen splash is active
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

  // Exit immediately if appReady flips true while waiting between naturalExitAt and maxWaitMs
  useEffect(() => {
    if (appReady && waitingForAppRef.current && typeof beginExitRef.current === 'function') {
      beginExitRef.current();
    }
  }, [appReady]);

  if (phase === 'done') {
    return null;
  }

  const runToken = `${replayKey}-${internalRunId}`;
  const showMascots = phase === 'scattered' || phase === 'pulling';
  const showFinalLogo =
    phase === 'logo-reveal' || phase === 'complete' || phase === 'exiting';

  const rootClassName = [
    'ple-splash',
    fullscreen ? 'ple-splash--fullscreen' : 'ple-splash--contained',
    phase === 'exiting' ? 'ple-splash--exiting' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={rootClassName}
      role="status"
      aria-live="polite"
      aria-label="PLE Estore loading"
    >
      {/* Full-screen scattered mascots pulled straight toward one central gravity point */}
      {showMascots && (
        <div className="ple-splash__field" aria-hidden="true">
          {expressionList.map((expr, index) => {
            const point = scatterLayout[index];
            const individualSrc = mascotImages ? mascotImages[expr] : undefined;

            return (
              <div
                key={`node-${runToken}-${expr}-${index}`}
                className={`ple-splash__mascot-node ${
                  phase === 'pulling'
                    ? 'ple-splash__mascot-node--pull'
                    : 'ple-splash__mascot-node--appear'
                }`}
                style={{
                  '--start-x': point.x,
                  '--start-y': point.y,
                  '--start-scale': point.startScale,
                  '--end-rot': `${point.endRotateDeg}deg`,
                  '--appear-delay': `${point.appearDelayMs}ms`,
                  '--pull-delay': `${point.pullDelayMs}ms`,
                  '--pull-duration': `${point.pullDurationMs}ms`,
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

      {/* Original PLE E-Store logo revealed smoothly after central convergence */}
      {showFinalLogo && (
        <div key={`final-logo-${runToken}`} className="ple-splash__final-logo">
          {logoFailed ? (
            <span className="ple-splash__fallback">PLE ESTORE</span>
          ) : (
            <svg
              viewBox="106 245 1592 410"
              className="ple-splash__logo-svg"
              role="img"
              aria-label="PLE Estore"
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

      {showReplayButton && phase === 'complete' && (
        <button type="button" className="ple-splash__replay" onClick={replay}>
          Replay
        </button>
      )}
    </div>
  );
});

export default PLESplash;
