import { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';
import { cn } from '../utils/cn';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion';

/** Pulsing placeholder cards while a list loads (Tailwind's `animate-pulse`). */
export function SkeletonList({ rows = 3, className, withMedia = false }) {
  const pulse = useRef(new Animated.Value(1)).current;
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    if (reduced) return undefined;
    // animate-pulse: opacity 1 → 0.5 → 1 over 2s, ease-in-out.
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 0.5, duration: 1000, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 1000, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse, reduced]);

  return (
    <View className={cn('gap-3', className)} accessibilityLabel="Loading" accessibilityState={{ busy: true }}>
      {Array.from({ length: rows }).map((_, i) => (
        <Animated.View key={i} style={{ opacity: pulse }}>
          <View className="bg-white p-4 rounded-[20px] flex-row gap-4 border border-border-light">
            {withMedia ? <View className="w-16 h-16 bg-gray-100 rounded-2xl" /> : null}
            <View className="flex-1 gap-3 py-1">
              <View className="w-1/3 h-3.5 bg-gray-100 rounded" />
              <View className="w-2/3 h-4 bg-gray-100 rounded" />
              <View className="w-1/2 h-3.5 bg-gray-100 rounded" />
            </View>
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

export default SkeletonList;
