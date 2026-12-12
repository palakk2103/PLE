import { useMemo, useRef, useState } from 'react';
import { PanResponder, View } from 'react-native';

/**
 * A one-value slider (web: `<input type="range">`). Integer steps of `step`
 * between `min` and `max`; drag or tap the track.
 */
export function RangeSlider({ min = 0, max = 100, step = 1, value, onChange, color = '#AE020B', trackColor = '#E5E7EB' }) {
  const [width, setWidth] = useState(0);
  const latest = useRef({ width, min, max, step, onChange });
  latest.current = { width, min, max, step, onChange };

  const pick = (x) => {
    const { width: w, min: lo, max: hi, step: st, onChange: cb } = latest.current;
    if (!w) return;
    const ratio = Math.min(1, Math.max(0, x / w));
    const v = Math.round((lo + ratio * (hi - lo)) / st) * st;
    cb?.(Math.min(hi, Math.max(lo, v)));
  };

  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => pick(e.nativeEvent.locationX),
    onPanResponderMove: (e) => pick(e.nativeEvent.locationX),
  }), []); // eslint-disable-line react-hooks/exhaustive-deps

  const ratio = max > min ? (Number(value) - min) / (max - min) : 0;
  const left = Math.max(0, Math.min(1, ratio)) * width;

  return (
    <View
      {...responder.panHandlers}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessibilityRole="adjustable"
      accessibilityValue={{ min, max, now: Number(value) }}
      style={{ height: 28, justifyContent: 'center' }}
    >
      <View pointerEvents="none" style={{ height: 8, borderRadius: 8, backgroundColor: trackColor }}>
        <View style={{ width: left, height: 8, borderRadius: 8, backgroundColor: color }} />
      </View>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute', left: left - 11, width: 22, height: 22, borderRadius: 11,
          backgroundColor: '#fff', borderWidth: 3, borderColor: color, elevation: 3,
        }}
      />
    </View>
  );
}

export default RangeSlider;
