import { createContext, useContext, useEffect, useId } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cn } from '../utils/cn';
import { Text } from './Text';
import { Spinner } from './Spinner';
import { Portal } from './Portal';
import { VendorShellContext } from './VendorShellContext';
import { colors } from '../theme/colors';
import { buttonShadow } from './shadow';

/**
 * The bar docked to the bottom of a form or detail screen, holding its
 * primary action (Save, Next, Confirm). While it shows, the bottom nav hides
 * and the content pads itself so nothing sits underneath the bar.
 *
 * `aboveNav` keeps the nav on a tab-root screen and docks the bar on top of it.
 *
 * Portalled into the shell's bottom slot, outside the scrolling content.
 */
export function StickyActionBar({ children, className, note, aboveNav = false }) {
  const shell = useContext(VendorShellContext);
  const id = useId();
  const insets = useSafeAreaInsets();

  const register = shell?.registerSticky;
  const unregister = shell?.unregisterSticky;

  useEffect(() => {
    if (!register) return undefined;
    register(id, 0, aboveNav);
    return () => unregister(id);
  }, [register, unregister, id, aboveNav]);

  const bar = (
    <View
      onLayout={(e) => register?.(id, Math.round(e.nativeEvent.layout.height), aboveNav)}
      className={cn('bg-white/95 border-t border-border-light px-4 pt-3', className)}
      style={[
        { paddingBottom: shell?.navShown ? 12 : 12 + insets.bottom },
        topShadow,
      ]}
    >
      {note ? (
        <View className="mb-2 items-center">
          {typeof note === 'string' ? <Text className="text-xs text-text-secondary text-center">{note}</Text> : note}
        </View>
      ) : null}
      <ButtonRow>{children}</ButtonRow>
    </View>
  );

  return shell ? <Portal host="shell-bottom">{bar}</Portal> : bar;
}

/* `shadow-[0_-4px_15px_rgba(0,0,0,0.05)]` */
const topShadow = {
  shadowColor: '#000',
  shadowOpacity: 0.05,
  shadowRadius: 15,
  shadowOffset: { width: 0, height: -4 },
  elevation: 12,
};

const TONES = {
  primary: ['bg-primary-main', 'text-white', '#FFFFFF', colors.primaryMain],
  teal: ['bg-accent-teal', 'text-white', '#FFFFFF', colors.accentTeal],
  dark: ['bg-text-primary', 'text-white', '#FFFFFF', null],
  danger: ['bg-error', 'text-white', '#FFFFFF', null],
  soft: ['bg-bg-secondary', 'text-text-primary', colors.textPrimary, null],
  outline: ['bg-white border border-border-light', 'text-text-primary', colors.textPrimary, null],
};

/*
 * On the web PrimaryButton is `flex-1 inline-flex`: inside a flex row (the
 * sticky bar, a sheet's button pair) it takes an equal share; anywhere else
 * `flex-1` does nothing and the button shrinks to its label. Rows that should
 * share space wrap their buttons in `<ButtonRow>`.
 */
const RowContext = createContext(false);

export function ButtonRow({ children, className }) {
  return (
    <RowContext.Provider value>
      <View className={cn('flex-row gap-2 items-center', className)}>{children}</View>
    </RowContext.Provider>
  );
}

/** The full-width primary button that usually fills the bar. */
export function PrimaryButton({ children, className, tone = 'primary', icon: Icon, loading, disabled, onClick, onPress }) {
  const [box, ink, iconColor, glow] = TONES[tone] || TONES.primary;
  const inRow = useContext(RowContext);
  return (
    <Pressable
      onPress={onClick || onPress}
      disabled={disabled}
      className={cn(
        inRow ? 'flex-1 min-w-0' : 'self-start',
        'h-12 px-3 rounded-2xl flex-row items-center justify-center gap-2 active:opacity-90',
        box,
        disabled && 'opacity-50',
        className
      )}
      style={glow && !disabled ? buttonShadow(glow) : undefined}
    >
      {loading ? <Spinner size={16} color={iconColor} /> : Icon ? <Icon size={18} color={iconColor} /> : null}
      {/* One line, always: in a shared bar a label that wrapped ran into its
          neighbours. It shrinks a little before it would ever overflow. */}
      {typeof children === 'string' ? (
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} className={cn('text-[15px] font-bold shrink', ink)}>{children}</Text>
      ) : children}
    </Pressable>
  );
}

export default StickyActionBar;
