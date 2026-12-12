import { Image, Pressable, StatusBar, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check } from 'lucide-react-native';
import { useColorScheme } from 'nativewind';
import { cn } from '../utils/cn';
import { Text } from './Text';
import { IMAGE_BASE_URL } from '../config';

/**
 * Small native stand-ins for the web elements the storefront pages are built
 * from, so a page ports with its classNames intact:
 *
 *   <Screen>       the page (min-h-screen) under the status bar
 *   <Checkbox>     <input type="checkbox">
 *   <Img>          <img src> for API image paths, full URLs or bundled assets
 *   <Btn>          <button> with a text label
 */

/** The page: fills the screen, padded below the status bar (edge-to-edge app). */
export function Screen({ className, children, top = true, bottom = false, style }) {
  const insets = useSafeAreaInsets();
  const { colorScheme } = useColorScheme();
  return (
    <View
      className={cn('flex-1 bg-white dark:bg-zinc-950', className)}
      style={[{ paddingTop: top ? insets.top : 0, paddingBottom: bottom ? insets.bottom : 0 }, style]}
    >
      <StatusBar barStyle={colorScheme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor="transparent" translucent />
      {children}
    </View>
  );
}

/** A full URL for an image the API returned (absolute, `/uploads/…` or a bare path). */
export function imageUri(src) {
  if (!src || typeof src !== 'string') return null;
  if (/^(https?:|data:|file:|content:)/i.test(src)) return src;
  return `${IMAGE_BASE_URL}${src.startsWith('/') ? '' : '/'}${src}`;
}

/** `<img>`: `src` may be an API path / URL string or a bundled `require()`. */
export function Img({ src, className, style, resizeMode = 'cover', fallback = null, ...rest }) {
  if (!src) return fallback;
  const source = typeof src === 'number' ? src : { uri: imageUri(src) };
  if (!source.uri && typeof src !== 'number') return fallback;
  return <Image source={source} resizeMode={resizeMode} className={className} style={style} {...rest} />;
}

/** `<input type="checkbox">` in the brand colour. */
export function Checkbox({ checked, onChange, size = 16, color = '#AE020B', className, accessibilityLabel }) {
  return (
    <Pressable
      onPress={() => onChange?.(!checked)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: !!checked }}
      accessibilityLabel={accessibilityLabel}
      hitSlop={10}
      style={{ width: size, height: size, borderRadius: 4, borderWidth: 1.5, borderColor: checked ? color : '#9CA3AF', backgroundColor: checked ? color : 'transparent' }}
      className={cn('items-center justify-center', className)}
    >
      {checked ? <Check size={size - 4} color="#FFFFFF" strokeWidth={3} /> : null}
    </Pressable>
  );
}

/** `<button>` with a text label (and optional icons around it). */
export function Btn({ onPress, disabled, className, textClassName, children, left, right, ...rest }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      className={cn('flex-row items-center justify-center active:opacity-80', disabled && 'opacity-50', className)}
      {...rest}
    >
      {left}
      {typeof children === 'string' ? <Text className={textClassName}>{children}</Text> : children}
      {right}
    </Pressable>
  );
}

/** A horizontal rule (`<hr>` / `border-t` divider). */
export function Hr({ className }) {
  return <View className={cn('h-px bg-gray-200 dark:bg-zinc-800', className)} />;
}

export default Screen;
