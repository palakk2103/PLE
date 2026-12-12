import { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, View, useWindowDimensions } from 'react-native';

const COLORS = ['#facc15', '#7B0A0A', '#80C1BF', '#f97316', '#22c55e', '#AE020B'];

/**
 * A short confetti burst from both bottom corners — the web's canvas-confetti
 * on the reward and success screens, drawn with plain Animated views.
 */
export function Confetti({ count = 36, duration = 1800, delay = 250 }) {
  const { width, height } = useWindowDimensions();
  const progress = useRef(new Animated.Value(0)).current;
  const pieces = useMemo(() => Array.from({ length: count }, (_, i) => {
    const left = i % 2 === 0;
    return {
      color: COLORS[i % COLORS.length],
      startX: left ? 0 : width,
      dx: (left ? 1 : -1) * (width * (0.25 + Math.random() * 0.55)),
      peak: height * (0.35 + Math.random() * 0.35),
      size: 6 + Math.random() * 6,
      spin: (Math.random() > 0.5 ? 1 : -1) * (360 + Math.random() * 540),
    };
  }), [count, width, height]);

  useEffect(() => {
    Animated.timing(progress, { toValue: 1, duration, delay, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [progress, duration, delay]);

  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 99 }}>
      {pieces.map((p, i) => (
        <Animated.View
          key={i}
          style={{
            position: 'absolute',
            left: p.startX,
            top: height * 0.75,
            width: p.size,
            height: p.size * 0.6,
            borderRadius: 1,
            backgroundColor: p.color,
            opacity: progress.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] }),
            transform: [
              { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, p.dx] }) },
              { translateY: progress.interpolate({ inputRange: [0, 0.45, 1], outputRange: [0, -p.peak, -p.peak * 0.35] }) },
              { rotate: progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${p.spin}deg`] }) },
            ],
          }}
        />
      ))}
    </View>
  );
}

export default Confetti;
