import { useId } from 'react';
import { View } from 'react-native';
import Svg, { Defs, RadialGradient, Stop, Ellipse } from 'react-native-svg';

/**
 * The web's decorative `rounded-full blur-[100px] opacity-15` blobs: a colour
 * that fades out to nothing at its edge. React Native has no CSS blur, so the
 * same soft glow is drawn as an SVG radial gradient.
 *
 *   <Glow color="#AE020B" opacity={0.15} style={{ top: '-10%', left: '-10%', width: '60%', height: '40%' }} />
 */
export function Glow({ color, opacity = 0.15, style }) {
  const id = useId().replace(/:/g, '');
  return (
    <View pointerEvents="none" style={[{ position: 'absolute' }, style]}>
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={color} stopOpacity={opacity} />
            <Stop offset="0.55" stopColor={color} stopOpacity={opacity * 0.6} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx="50%" cy="50%" rx="50%" ry="50%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

export default Glow;
