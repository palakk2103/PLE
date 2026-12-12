import { Pressable, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { cn } from '../utils/cn';
import { Text } from './Text';
import { StatusBadge } from './StatusBadge';
import { colors } from '../theme/colors';
import { cardShadow } from './shadow';

/**
 * A table row, rebuilt as a card: the key column as the title, status as a
 * badge, a few key columns as a 2-column meta grid, and actions in a footer.
 *
 * `onClick` makes the body tappable; the footer never triggers it, so its
 * buttons keep their own handlers.
 */
export function ListCard({
  title,
  subtitle,
  status,
  statusLabel,
  badge,
  amount,
  amountHint,
  leading,
  meta,
  children,
  footer,
  onClick,
  chevron,
  className,
  highlight,
}) {
  const hasMeta = Array.isArray(meta) && meta.filter(Boolean).length > 0;

  const body = (
    <View className="flex-row items-start gap-3">
      {leading ? <View>{leading}</View> : null}
      <View className="min-w-0 flex-1">
        <View className="flex-row items-start justify-between gap-2">
          <View className="min-w-0 flex-1">
            {title ? <Text className="text-[15px] font-bold text-text-primary">{title}</Text> : null}
            {subtitle ? <Text className="text-xs text-text-secondary mt-0.5">{subtitle}</Text> : null}
          </View>
          <View className="items-end gap-1">
            {badge ?? (status ? <StatusBadge status={status} label={statusLabel} /> : null)}
            {amount != null ? <Text className="text-[15px] font-black text-text-primary">{amount}</Text> : null}
            {amountHint ? <Text className="text-[10px] text-text-secondary">{amountHint}</Text> : null}
          </View>
        </View>

        {hasMeta ? <MetaGrid items={meta.filter(Boolean)} /> : null}

        {children ? <View className="mt-3">{children}</View> : null}
      </View>
      {(chevron ?? !!onClick) && !footer ? (
        <View className="self-center">
          <ChevronRight size={18} color={colors.textDisabled} />
        </View>
      ) : null}
    </View>
  );

  return (
    <View
      className={cn(
        'bg-white rounded-[20px] border overflow-hidden',
        highlight ? 'border-primary-main/40' : 'border-border-light',
        className
      )}
      style={cardShadow}
    >
      {onClick ? (
        <Pressable onPress={onClick} className="w-full p-4 active:bg-bg-primary">{body}</Pressable>
      ) : (
        <View className="w-full p-4">{body}</View>
      )}

      {footer ? (
        <View className="px-4 pb-4 pt-3 border-t border-border-light flex-row flex-wrap gap-2">
          {footer}
        </View>
      ) : null}
    </View>
  );
}

/** The 2-column meta grid; `full` items span both columns. */
function MetaGrid({ items }) {
  const rows = [];
  let pending = null;
  items.forEach((m) => {
    if (m.full) {
      if (pending) { rows.push([pending]); pending = null; }
      rows.push([m]);
    } else if (pending) {
      rows.push([pending, m]);
      pending = null;
    } else {
      pending = m;
    }
  });
  if (pending) rows.push([pending]);

  return (
    <View className="mt-3 gap-y-2">
      {rows.map((row, i) => (
        <View key={i} className="flex-row gap-x-3">
          {row.map((m) => (
            <View key={m.label} className="min-w-0 w-0 flex-1">
              <Text className="text-[10px] font-bold uppercase tracking-[0.25px] text-text-secondary">{m.label}</Text>
              {typeof m.value === 'string' || typeof m.value === 'number' || m.value == null ? (
                <Text className="text-[13px] font-semibold text-text-primary mt-0.5">{m.value ?? '—'}</Text>
              ) : (
                <View className="mt-0.5">{m.value}</View>
              )}
            </View>
          ))}
          {row.length === 1 && !row[0].full ? <View className="w-0 flex-1" /> : null}
        </View>
      ))}
    </View>
  );
}

const CARD_TONES = {
  neutral: ['bg-bg-secondary', 'text-text-primary', colors.textPrimary],
  primary: ['bg-primary-main', 'text-white', '#FFFFFF'],
  teal: ['bg-accent-teal', 'text-white', '#FFFFFF'],
  danger: ['bg-error/10', 'text-error', colors.error],
  outline: ['bg-white border border-border-light', 'text-text-primary', colors.textPrimary],
};

/** A small secondary action button for card footers (at least 44px tall). */
export function CardAction({ children, onClick, disabled, tone = 'neutral', icon: Icon, className }) {
  const [box, ink, iconColor] = CARD_TONES[tone] || CARD_TONES.neutral;
  return (
    <Pressable
      onPress={onClick}
      disabled={disabled}
      className={cn(
        'min-h-[44px] px-4 rounded-xl flex-row items-center justify-center gap-1.5 active:opacity-90',
        box,
        disabled && 'opacity-50',
        className
      )}
    >
      {Icon ? <Icon size={16} color={iconColor} /> : null}
      <Text className={cn('text-[13px] font-bold', ink)}>{children}</Text>
    </Pressable>
  );
}

export default ListCard;
