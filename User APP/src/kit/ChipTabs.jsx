import { useEffect, useRef } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { cn } from '../utils/cn';
import { Text } from './Text';
import { useNavigate } from '../router';
import { colors } from '../theme/colors';

/**
 * 4+ in-tab choices as a horizontally scrolling chip row.
 * Same contract as SegmentedTabs: `to` navigates, `onSelect` switches state.
 * The active chip scrolls itself into view.
 */
export function ChipTabs({ items, activeKey, onSelect, className, replace = false }) {
  const navigate = useNavigate();
  const scrollRef = useRef(null);
  const layouts = useRef({});
  const width = useRef(0);

  const center = (animated = true) => {
    const l = layouts.current[activeKey];
    if (!l || !scrollRef.current) return;
    scrollRef.current.scrollTo({ x: Math.max(0, l.x + l.width / 2 - width.current / 2), animated });
  };

  useEffect(() => { center(); }, [activeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      onLayout={(e) => { width.current = e.nativeEvent.layout.width; }}
      className={cn('-mx-4', className)}
      contentContainerClassName="gap-2 px-4 pb-1"
      accessibilityRole="tablist"
    >
      {items.map((item) => {
        const active = item.key === activeKey;
        const Icon = item.icon;
        return (
          <Pressable
            key={item.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onLayout={(e) => {
              layouts.current[item.key] = e.nativeEvent.layout;
              if (active) center(false);
            }}
            onPress={() => (item.to ? navigate(item.to, { replace }) : onSelect?.(item.key))}
            className={cn(
              'min-h-[40px] px-4 rounded-full border flex-row items-center gap-1.5',
              active ? 'bg-text-primary border-text-primary' : 'bg-white border-border-light'
            )}
          >
            {Icon ? <Icon size={15} color={active ? '#FFFFFF' : colors.textSecondary} /> : null}
            <Text className={cn('text-sm font-semibold', active ? 'text-white' : 'text-text-secondary')}>{item.label}</Text>
            {item.badge ? (
              <View className={cn('min-w-[18px] h-[18px] px-1 rounded-full items-center justify-center', active ? 'bg-white' : 'bg-primary-main')}>
                <Text className={cn('text-[10px] font-black', active ? 'text-text-primary' : 'text-white')}>{item.badge}</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export default ChipTabs;
