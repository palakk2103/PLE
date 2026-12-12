import { Text as RNText } from 'react-native';
import { cn } from '../utils/cn';

/**
 * Text with the web's body defaults (Plus Jakarta Sans, text-primary).
 *
 * React Native text does not inherit font or colour from its parent the way
 * HTML does, so every label in the app goes through this instead of RN's
 * `Text`. A className passed in overrides the defaults, as it would in CSS.
 *
 * Font scaling is capped: large system font sizes still enlarge the text, but
 * not so far that fixed-height controls (48px inputs, 80px nav) overflow.
 */
export function Text({ className, ...rest }) {
  return <RNText maxFontSizeMultiplier={1.3} className={cn('text-text-primary', className)} {...rest} />;
}

export default Text;
