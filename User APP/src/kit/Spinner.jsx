import { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import { cn } from '../utils/cn';

/**
 * The web's `w-4 h-4 border-2 border-current border-t-transparent rounded-full
 * animate-spin` ring.
 */
export function Spinner({ size = 16, color = '#FFFFFF', className }) {
  const spin = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(spin, {
      toValue: 1, duration: 1000, easing: Easing.linear, useNativeDriver: true,
    }));
    loop.start();
    return () => loop.stop();
  }, [spin]);
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <Animated.View style={{ transform: [{ rotate }] }} className={className}>
      <View
        className={cn('rounded-full')}
        style={{
          width: size,
          height: size,
          borderWidth: 2,
          borderColor: color,
          borderTopColor: 'transparent',
        }}
      />
    </Animated.View>
  );
}

export default Spinner;

/** An icon turning forever — the web's `<Loader2 className="animate-spin" />`. */
export function SpinningIcon({ icon: Icon, size = 16, color }) {
  const spin = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(spin, {
      toValue: 1, duration: 1000, easing: Easing.linear, useNativeDriver: true,
    }));
    loop.start();
    return () => loop.stop();
  }, [spin]);
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <Animated.View style={{ transform: [{ rotate }] }}>
      <Icon size={size} color={color} />
    </Animated.View>
  );
}
