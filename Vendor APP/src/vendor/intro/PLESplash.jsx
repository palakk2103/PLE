import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, StyleSheet, useWindowDimensions, View } from 'react-native';
import BootSplash from 'react-native-bootsplash';

/**
 * The Vendor Central splash ("vendor-remix-animark" PLESplash), natively:
 *  1. a plain white screen,
 *  2. the eight mascot expressions gather at the centre as a compact,
 *     slightly overlapping cluster,
 *  3. they burst outward on irregular paths, turning, speeding up and then
 *     slowing down, and fade as they leave,
 *  4. the screen is empty for a moment,
 *  5. the PLE E-Store Vendor Central logo scales up in the centre,
 *  6. the whole layer fades into the app.
 * Same timings, trajectories and easing curves as the reference's CSS.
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
const LOGO = require('../../assets/splash/ple-vendor-central-logo.png');
const LOGO_RATIO = 1400 / 441;

const TIMING = {
  openingMs: 280,
  clusterHoldMs: 520,
  burstToClearMs: 1120,
  clearHoldMs: 140,
  logoRevealHoldMs: 820,
  exitFadeMs: 320,
  maxWaitMs: 3800,
};

/*
 * The reference's BURST_TRAJECTORIES: cluster offsets in mascot sizes, burst
 * targets as fractions of the screen, rotations, scales, durations, delays.
 */
const TRAJECTORIES = [
  { clusterX: -0.26, clusterY: -0.22, targetX: -0.5, targetY: -0.47, startRot: -7, endRot: -22, clusterScale: 0.74, peakScale: 1.08, endScale: 0.94, durationMs: 920, burstDelayMs: 0, gatherDelayMs: 0, zIndex: 8 },
  { clusterX: 0.3, clusterY: -0.06, targetX: 0.56, targetY: -0.06, startRot: 6, endRot: 18, clusterScale: 0.72, peakScale: 1.04, endScale: 0.9, durationMs: 820, burstDelayMs: 22, gatherDelayMs: 18, zIndex: 6 },
  { clusterX: 0.2, clusterY: -0.28, targetX: 0.42, targetY: -0.5, startRot: 8, endRot: 24, clusterScale: 0.7, peakScale: 1.1, endScale: 0.96, durationMs: 990, burstDelayMs: 14, gatherDelayMs: 8, zIndex: 5 },
  { clusterX: -0.26, clusterY: 0.24, targetX: -0.47, targetY: 0.48, startRot: -6, endRot: -20, clusterScale: 0.73, peakScale: 1.0, endScale: 0.88, durationMs: 1020, burstDelayMs: 36, gatherDelayMs: 26, zIndex: 4 },
  { clusterX: -0.07, clusterY: -0.15, targetX: -0.15, targetY: -0.33, startRot: -4, endRot: -12, clusterScale: 0.78, peakScale: 1.12, endScale: 0.98, durationMs: 780, burstDelayMs: 18, gatherDelayMs: 12, zIndex: 7 },
  { clusterX: -0.32, clusterY: 0.08, targetX: -0.57, targetY: 0.14, startRot: -9, endRot: -23, clusterScale: 0.71, peakScale: 1.02, endScale: 0.9, durationMs: 880, burstDelayMs: 28, gatherDelayMs: 22, zIndex: 3 },
  { clusterX: 0.26, clusterY: 0.25, targetX: 0.51, targetY: 0.45, startRot: 7, endRot: 21, clusterScale: 0.75, peakScale: 1.06, endScale: 0.92, durationMs: 950, burstDelayMs: 8, gatherDelayMs: 16, zIndex: 6 },
  { clusterX: 0.09, clusterY: 0.16, targetX: 0.18, targetY: 0.29, startRot: 5, endRot: 15, clusterScale: 0.76, peakScale: 0.98, endScale: 0.86, durationMs: 840, burstDelayMs: 44, gatherDelayMs: 32, zIndex: 5 },
];

const GATHER_EASE = Easing.bezier(0.22, 1, 0.36, 1);
const BURST_EASES = [Easing.bezier(0.32, 0, 0.67, 0), Easing.bezier(0.16, 1, 0.3, 1), Easing.bezier(0.25, 0.46, 0.45, 0.94)];
const LOGO_EASE = Easing.bezier(0.16, 1, 0.3, 1);

/** One CSS keyframe animation: each segment between keyframes runs with its own easing. */
function keyframes(value, stops, totalMs, eases, delay) {
  return Animated.sequence([
    Animated.delay(delay),
    ...stops.slice(1).map((stop, i) => Animated.timing(value, {
      toValue: stop,
      duration: Math.round((stop - stops[i]) * totalMs),
      easing: eases[i] || eases[0],
      useNativeDriver: true,
    })),
  ]);
}

function Mascot({ source, t, size, spanX, spanY, bursting, cx, cy }) {
  const gather = useRef(new Animated.Value(0)).current;
  const burst = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    keyframes(gather, [0, 0.72, 1], 360, [GATHER_EASE], t.gatherDelayMs).start();
  }, [gather, t]);
  useEffect(() => {
    if (bursting) keyframes(burst, [0, 0.18, 0.62, 1], t.durationMs, BURST_EASES, t.burstDelayMs).start();
  }, [bursting, burst, t]);

  const midScale = t.clusterScale + (t.peakScale - t.clusterScale) * 0.48;
  const midRot = t.startRot + (t.endRot - t.startRot) * 0.32;
  const peakRot = t.startRot + (t.endRot - t.startRot) * 0.86;
  const clX = t.clusterX * size;
  const clY = t.clusterY * size;

  // Stage 2 (gather), then stage 3 (burst) continues from the cluster position.
  const a = bursting ? burst : gather;
  const style = bursting
    ? {
      opacity: burst.interpolate({ inputRange: [0, 0.62, 1], outputRange: [1, 1, 0] }),
      transform: [
        { translateX: burst.interpolate({ inputRange: [0, 0.18, 0.62, 1], outputRange: [clX, t.targetX * spanX * 0.28, t.targetX * spanX * 0.88, t.targetX * spanX] }) },
        { translateY: burst.interpolate({ inputRange: [0, 0.18, 0.62, 1], outputRange: [clY, t.targetY * spanY * 0.28, t.targetY * spanY * 0.88, t.targetY * spanY] }) },
        { scale: burst.interpolate({ inputRange: [0, 0.18, 0.62, 1], outputRange: [t.clusterScale, midScale, t.peakScale, t.endScale] }) },
        { rotate: burst.interpolate({ inputRange: [0, 0.18, 0.62, 1], outputRange: [`${t.startRot}deg`, `${midRot}deg`, `${peakRot}deg`, `${t.endRot}deg`] }) },
      ],
    }
    : {
      opacity: a.interpolate({ inputRange: [0, 0.72, 1], outputRange: [0, 1, 1] }),
      transform: [
        { translateX: a.interpolate({ inputRange: [0, 0.72, 1], outputRange: [0, clX * 1.12, clX] }) },
        { translateY: a.interpolate({ inputRange: [0, 0.72, 1], outputRange: [0, clY * 1.12, clY] }) },
        { scale: a.interpolate({ inputRange: [0, 0.72, 1], outputRange: [0.32, t.clusterScale * 1.06, t.clusterScale] }) },
        { rotate: a.interpolate({ inputRange: [0, 0.72, 1], outputRange: ['0deg', `${t.startRot}deg`, `${t.startRot}deg`] }) },
      ],
    };

  return (
    <Animated.Image
      source={source}
      resizeMode="contain"
      style={[{ position: 'absolute', left: cx - size / 2, top: cy - size / 2, width: size, height: size, zIndex: t.zIndex }, style]}
    />
  );
}

export function PLESplash({ appReady = true, onComplete }) {
  const { width, height } = useWindowDimensions();
  const [phase, setPhase] = useState('opening');
  const fade = useRef(new Animated.Value(1)).current;
  const logo = useRef(new Animated.Value(0)).current;
  const appReadyRef = useRef(appReady);
  appReadyRef.current = appReady;
  const waiting = useRef(false);
  const exitRef = useRef(null);

  // CSS: --mascot-size: clamp(60px, 15cqmin, 102px); burst span min(100cqw, 1240px) × min(100cqh, 860px)
  const size = Math.max(60, Math.min(102, Math.min(width, height) * 0.15));
  const spanX = Math.min(width, 1240);
  const spanY = Math.min(height, 860);
  // CSS: width: min(86cqw, 480px); max-height: 46cqh
  let logoWidth = Math.min(width * 0.86, 480);
  if (logoWidth / LOGO_RATIO > height * 0.46) logoWidth = height * 0.46 * LOGO_RATIO;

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
    const revealLogo = () => {
      setPhase('logo-reveal');
      Animated.timing(logo, { toValue: 1, duration: 560, easing: LOGO_EASE, useNativeDriver: true }).start();
    };

    // The system launch screen (the logo on white) hands over to this one.
    BootSplash.hide({ fade: false }).catch(() => {});

    AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (reduced) {
        setPhase('logo-reveal');
        logo.setValue(1);
        later(exit, 650);
        return;
      }
      let t = TIMING.openingMs;
      later(() => setPhase('cluster'), t);
      t += TIMING.clusterHoldMs;
      later(() => setPhase('burst'), t);
      t += TIMING.burstToClearMs;
      later(() => setPhase('clearing'), t);
      t += TIMING.clearHoldMs;
      later(revealLogo, t);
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

  const showMascots = phase === 'cluster' || phase === 'burst';
  return (
    <Animated.View
      pointerEvents="auto"
      style={[StyleSheet.absoluteFill, { backgroundColor: '#FFFFFF', opacity: fade, zIndex: 1000, elevation: 1000, overflow: 'hidden' }]}
      accessibilityLabel="PLE E-Store Vendor Central loading"
    >
      {showMascots ? TRAJECTORIES.map((t, i) => (
        <Mascot
          // eslint-disable-next-line react/no-array-index-key
          key={i}
          source={MASCOTS[i]}
          t={t}
          size={size}
          spanX={spanX}
          spanY={spanY}
          cx={width / 2}
          cy={height / 2}
          bursting={phase === 'burst'}
        />
      )) : null}
      {phase === 'logo-reveal' ? (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          <Animated.View style={{ opacity: logo, transform: [{ scale: logo.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }) }] }}>
            <Image source={LOGO} resizeMode="contain" style={{ width: logoWidth, height: logoWidth / LOGO_RATIO }} />
          </Animated.View>
        </View>
      ) : null}
    </Animated.View>
  );
}

export default PLESplash;
