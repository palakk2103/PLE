import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { Inbox } from 'lucide-react-native';
import { cn } from '../utils/cn';
import { Text } from './Text';
import { colors } from '../theme/colors';
import { scrollIntoView, useScrollContainer } from './ScrollContext';

/** The "nothing here yet" card for partner lists. */
export function EmptyState({ icon: Icon = Inbox, title, text, action, className, compact = false }) {
  return (
    <View className={cn(
      'bg-white rounded-[20px] border border-border-light items-center',
      compact ? 'py-8 px-5' : 'py-12 px-6',
      className
    )}>
      <View className="w-14 h-14 rounded-full bg-bg-primary items-center justify-center mb-3">
        <Icon size={26} color={colors.textDisabled} />
      </View>
      {title ? <Text className="font-bold text-text-primary text-center">{title}</Text> : null}
      {text ? (
        <Text className={cn('text-sm text-text-secondary max-w-[280px] text-center leading-[22px]', title && 'mt-1')}>{text}</Text>
      ) : null}
      {action ? <View className="mt-4">{action}</View> : null}
    </View>
  );
}

/**
 * Inline error line (the red text screens show above a form).
 *
 * Forms save from the bottom bar, often scrolled far below where this sits, so
 * a new message brings itself into view — otherwise a failed save looked like
 * a button that did nothing.
 */
export function InlineError({ children, className }) {
  const ref = useRef(null);
  const shown = useRef('');
  const container = useScrollContainer();
  const text = typeof children === 'string' ? children : '';

  useEffect(() => {
    if (text && text !== shown.current) {
      // After layout, so the element has a position to scroll to.
      requestAnimationFrame(() => scrollIntoView(container, ref));
    }
    shown.current = text;
  });

  if (!children) return null;
  return (
    <View
      ref={ref}
      accessibilityRole="alert"
      className={cn('bg-error/5 border border-error/15 rounded-xl px-3 py-2.5', className)}
    >
      <Text className="text-sm font-semibold text-error">{children}</Text>
    </View>
  );
}

export default EmptyState;
