import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { cn } from '../utils/cn';
import { Text } from './Text';
import { colors } from '../theme/colors';
import { cardShadow } from './shadow';

/**
 * Dashboard numbers. `StatGrid` is the 2-column grid; `StatScroller` is the
 * horizontally scrolling row for when there are more than four.
 *
 *   tiles: [{ label, value, icon, hint, onClick, tone }]
 */
const TONE_ICON = {
  neutral: ['bg-bg-secondary', colors.textSecondary],
  primary: ['bg-primary-light/40', colors.primaryMain],
  teal: ['bg-accent-teal/15', colors.tealDeep],
  success: ['bg-success/10', colors.success],
  warning: ['bg-warning/10', colors.warning],
  error: ['bg-error/10', colors.error],
};

export function StatTile({ label, value, icon: Icon, hint, onClick, tone = 'neutral', className, style }) {
  const [chip, ink] = TONE_ICON[tone] || TONE_ICON.neutral;
  const inner = (
    <>
      {Icon ? (
        <View className={cn('w-9 h-9 rounded-xl items-center justify-center mb-3', chip)}>
          <Icon size={18} color={ink} />
        </View>
      ) : null}
      <Text className="text-[22px] leading-[22px] font-black text-text-primary" numberOfLines={1}>{String(value ?? 0)}</Text>
      <Text className="text-xs font-semibold text-text-secondary mt-1.5">{label}</Text>
      {hint ? <Text className="text-[11px] text-text-secondary/80 mt-1">{hint}</Text> : null}
    </>
  );
  const cls = cn('bg-white rounded-[20px] border border-border-light p-4 min-w-0', className);
  return onClick ? (
    <Pressable onPress={onClick} className={cn(cls, 'active:scale-[0.98]')} style={[cardShadow, style]}>{inner}</Pressable>
  ) : (
    <View className={cls} style={[cardShadow, style]}>{inner}</View>
  );
}

export function StatGrid({ tiles = [], className }) {
  const list = tiles.filter(Boolean);
  const rows = [];
  for (let i = 0; i < list.length; i += 2) rows.push(list.slice(i, i + 2));
  return (
    <View className={cn('gap-3', className)}>
      {rows.map((row, i) => (
        <View key={i} className="flex-row gap-3">
          {row.map((t) => <StatTile key={t.key || t.label} {...t} className={cn('flex-1 w-0', t.className)} />)}
          {row.length === 1 ? <View className="flex-1 w-0" /> : null}
        </View>
      ))}
    </View>
  );
}

/**
 * Tiles at 42% of the content width (min 140), scrolling sideways edge to
 * edge — the web's `w-[42%]` inside a `-mx-4 px-4` scroller.
 */
export function StatScroller({ tiles = [], className }) {
  const { width } = useWindowDimensions();
  const tileWidth = Math.max(140, Math.round((width - 32) * 0.42));
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      className={cn('-mx-4', className)}
      contentContainerClassName="px-4 pb-1 gap-3"
    >
      {tiles.filter(Boolean).map((t) => (
        <StatTile key={t.key || t.label} {...t} className={t.className} style={{ width: tileWidth }} />
      ))}
    </ScrollView>
  );
}

export default StatTile;
