import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, StyleSheet, useWindowDimensions, View } from 'react-native';
import BootSplash from 'react-native-bootsplash';

/**
 * The web's PLESplash (shared/components/PLESplash), natively:
 *  1. a plain white screen,
 *  2. the eight mascot expressions appear scattered across it,
 *  3. each is pulled straight into the centre, shrinking and turning, and fades,
 *  4. the PLE E-Store logo scales up where they met,
 *  5. the whole layer fades into the app.
 * Same timings, layout generator and easing curves as the web's CSS.
 */

const MASCOTS = [
  require('../../assets/splash/mascot-happy.png'),
  require('../../assets/splash/mascot-confident.png'),
  require('../../assets/splash/mascot-cool.png'),
  require('../../assets/splash/mascot-thinking.png'),
  require('../../assets/splash/mascot-excited.png'),
  require('../../assets/splash/mascot-wink.png'),
  require('../../assets/splash/mascot-surprised.png'),
  require('../../assets/splash/mascot-helpful.png'),
];
const LOGO = require('../../assets/splash/ple-estore-logo.png');
const LOGO_RATIO = 1592 / 410;

const TIMING = {
  initialWhiteMs: 140,
  scatterHoldMs: 520,
  pullWindowMs: 650,
  logoRevealHoldMs: 820,
  exitFadeMs: 320,
  maxWaitMs: 2500,
};

/* Anchor zones as % offsets from the centre (web: SCATTER_ANCHORS). */
const ANCHORS = [
  { x: -34, y: -33 }, { x: 10, y: -36 }, { x: 35, y: -13 }, { x: -17, y: -12 },
  { x: -35, y: 14 }, { x: 19, y: 11 }, { x: 33, y: 34 }, { x: -13, y: 36 },
];

/** web: generateScatteredLayout */
function scatter(count) {
  const pool = [...ANCHORS];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return Array.from({ length: count }, (_, idx) => {
    const base = pool[idx % pool.length];
    const x = base.x + (Math.random() - 0.5) * 5;
    const y = base.y + (Math.random() - 0.5) * 5;
    const distance = Math.hypot(x, y);
    const n = Math.min(1, Math.max(0, (distance - 18) / 34));
    return {
      x,
      y,
      appearDelayMs: Math.round(Math.random() * 140),
      pullDelayMs: Math.round((1 - n) * 110),
      pullDurationMs: Math.round(460 + n * 170),
      startScale: 0.92 + Math.random() * 0.16,
      endRotateDeg: Math.round((x >= 0 ? -1 : 1) * (12 + Math.random() * 14)),
    };
  });
}

const APPEAR_EASE = Easing.bezier(0.22, 1, 0.36, 1);
const PULL_EASE = Easing.bezier(0.58, 0.04, 0.86, 0.28);

function Mascot({ source, point, size, width, height, phase }) {
  const appear = useRef(new Animated.Value(0)).current;
  const pull = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (phase === 'scattered') {
      Animated.timing(appear, {
        toValue: 1, duration: 320, delay: point.appearDelayMs, easing: APPEAR_EASE, useNativeDriver: true,
      }).start();
    } else if (phase === 'pulling') {
      Animated.timing(pull, {
        toValue: 1, duration: point.pullDurationMs, delay: point.pullDelayMs, easing: PULL_EASE, useNativeDriver: true,
      }).start();
    }
  }, [phase, appear, pull, point]);

  const dx = (point.x / 100) * width;
  const dy = (point.y / 100) * height;
  const style = {
    position: 'absolute',
    left: width / 2 - size / 2,
    top: height / 2 - size / 2,
    width: size,
    height: size,
    opacity: Animated.multiply(appear, pull.interpolate({ inputRange: [0, 0.78, 1], outputRange: [1, 0.92, 0] })),
    transform: [
      { translateX: pull.interpolate({ inputRange: [0, 1], outputRange: [dx, 0] }) },
      { translateY: pull.interpolate({ inputRange: [0, 1], outputRange: [dy, 0] }) },
      {
        scale: Animated.multiply(
          appear.interpolate({ inputRange: [0, 1], outputRange: [point.startScale * 0.82, point.startScale] }),
          pull.interpolate({ inputRange: [0, 1], outputRange: [1, 0.16 / point.startScale] }),
        ),
      },
      { rotate: pull.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${point.endRotateDeg}deg`] }) },
    ],
  };
  return <Animated.Image source={source} resizeMode="contain" style={style} />;
}

export function PLESplash({ appReady = true, onComplete }) {
  const { width, height } = useWindowDimensions();
  const [phase, setPhase] = useState('white-start');
  const fade = useRef(new Animated.Value(1)).current;
  const logo = useRef(new Animated.Value(0)).current;
  const layout = useMemo(() => scatter(MASCOTS.length), []);
  const appReadyRef = useRef(appReady);
  appReadyRef.current = appReady;
  const waiting = useRef(false);
  const exitRef = useRef(null);

  // web: --mascot-size: clamp(50px, 14cqmin, 88px)
  const size = Math.max(50, Math.min(88, Math.min(width, height) * 0.14));
  // web: width: min(76vw, 68dvh, 340px)
  const logoWidth = Math.min(width * 0.76, height * 0.68, 340);

  useEffect(() => {
    const timers = [];
    let exited = false;
    const later = (fn, ms) => timers.push(setTimeout(fn, ms));
    const exit = () => {
      if (exited) return;
      exited = true;
      waiting.current = false;
      Animated.timing(fade, { toValue: 0, duration: TIMING.exitFadeMs, useNativeDriver: true }).start(() => onComplete?.());
    };
    exitRef.current = exit;

    // The system launch screen (logo on white) hands over to this one.
    BootSplash.hide({ fade: false }).catch(() => {});

    AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (reduced) {
        setPhase('logo-reveal');
        logo.setValue(1);
        later(exit, 650);
        return;
      }
      let t = TIMING.initialWhiteMs;
      later(() => setPhase('scattered'), t);
      t += TIMING.scatterHoldMs;
      later(() => setPhase('pulling'), t);
      t += TIMING.pullWindowMs;
      later(() => {
        setPhase('logo-reveal');
        Animated.timing(logo, { toValue: 1, duration: 460, easing: APPEAR_EASE, useNativeDriver: true }).start();
      }, t);
      const naturalExit = t + TIMING.logoRevealHoldMs;
      later(() => {
        if (appReadyRef.current) exit();
        else waiting.current = true;
      }, naturalExit);
      // Never block longer than this on a slow start.
      later(exit, Math.max(TIMING.maxWaitMs, naturalExit));
    });
    return () => timers.forEach(clearTimeout);
  }, [fade, logo, onComplete]);

  // The app became ready while the logo was holding: go now.
  useEffect(() => {
    if (appReady && waiting.current) exitRef.current?.();
  }, [appReady]);

  const showMascots = phase === 'scattered' || phase === 'pulling';
  return (
    <Animated.View
      pointerEvents="auto"
      style={[StyleSheet.absoluteFill, { backgroundColor: '#FFFFFF', opacity: fade, zIndex: 1000, elevation: 1000 }]}
      accessibilityLabel="PLE Estore loading"
    >
      {showMascots ? layout.map((p, i) => (
        <Mascot
          // eslint-disable-next-line react/no-array-index-key
          key={i}
          source={MASCOTS[i]}
          point={p}
          size={size}
          width={width}
          height={height}
          phase={phase}
        />
      )) : null}
      {phase === 'logo-reveal' ? (
        <View style={StyleSheet.absoluteFill} className="items-center justify-center">
          <Animated.View style={{ opacity: logo, transform: [{ scale: logo.interpolate({ inputRange: [0, 1], outputRange: [0.78, 1] }) }] }}>
            <Image source={LOGO} resizeMode="contain" style={{ width: logoWidth, height: logoWidth / LOGO_RATIO }} />
          </Animated.View>
        </View>
      ) : null}
    </Animated.View>
  );
}

export default PLESplash;
