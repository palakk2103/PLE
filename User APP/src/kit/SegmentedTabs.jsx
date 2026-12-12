import { Pressable, View } from 'react-native';
import { cn } from '../utils/cn';
import { Text } from './Text';
import { useNavigate } from '../router';
import { colors } from '../theme/colors';
import { cardShadow } from './shadow';

/**
 * 2–3 in-tab choices (the segmented control).
 *
 * Items either navigate (`to`) or switch local state (`onSelect`).
 *
 *   items: [{ key, label, icon, to }]
 */
export function SegmentedTabs({ items, activeKey, onSelect, className, replace = false }) {
  const navigate = useNavigate();
  return (
    <View
      accessibilityRole="tablist"
      className={cn('bg-gray-100/80 p-1 rounded-[24px] flex-row items-center w-full border border-gray-200/40', className)}
      style={cardShadow}
    >
      {items.map((item) => {
        const active = item.key === activeKey;
        const Icon = item.icon;
        const ink = active ? colors.tealTab : colors.slate500;
        return (
          <Pressable
            key={item.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => (item.to ? navigate(item.to, { replace }) : onSelect?.(item.key))}
            className={cn(
              'flex-1 min-w-0 min-h-[40px] py-2 px-2 rounded-[20px] flex-row items-center justify-center gap-1.5',
              active ? 'bg-white' : ''
            )}
            style={active ? activeShadow : undefined}
          >
            {Icon ? <Icon size={15} strokeWidth={2.5} color={ink} /> : null}
            <Text numberOfLines={1} className={cn('font-bold text-[13px]', active ? 'text-[#AE020B]' : 'text-slate-500')}>
              {item.label}
            </Text>
            {item.badge ? (
              <View className="ml-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-primary-main items-center justify-center">
                <Text className="text-white text-[10px] font-black">{item.badge}</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/* `shadow-[0_3px_12px_rgba(0,0,0,0.06)]` on the active segment. */
const activeShadow = {
  shadowColor: '#000',
  shadowOpacity: 0.06,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 3 },
  elevation: 2,
};

export default SegmentedTabs;
