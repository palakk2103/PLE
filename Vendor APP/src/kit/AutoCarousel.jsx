import { useEffect, useRef, useState } from 'react';
import { FlatList } from 'react-native';

/**
 * A horizontal, snapping rail that advances by itself — Home's banner and
 * offer carousels. The web repeats the set five times and jumps back to give
 * an endless loop; here the rail steps through the items and wraps to the
 * first. Touching it pauses the auto-advance until the finger lifts.
 *
 *   <AutoCarousel data={banners} itemWidth={w} gap={16} interval={1800} renderItem={…} />
 */
export function AutoCarousel({
  data, itemWidth, gap = 16, interval = 1800, paddingHorizontal = 16, renderItem, keyExtractor, style,
}) {
  const ref = useRef(null);
  const index = useRef(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused || data.length < 2) return undefined;
    const t = setInterval(() => {
      index.current = (index.current + 1) % data.length;
      ref.current?.scrollToOffset({ offset: index.current * (itemWidth + gap), animated: true });
    }, interval);
    return () => clearInterval(t);
  }, [paused, data.length, itemWidth, gap, interval]);

  return (
    <FlatList
      ref={ref}
      horizontal
      data={data}
      style={style}
      keyExtractor={keyExtractor || ((item, i) => `${item.id ?? i}-${i}`)}
      renderItem={renderItem}
      showsHorizontalScrollIndicator={false}
      snapToInterval={itemWidth + gap}
      decelerationRate="fast"
      contentContainerStyle={{ paddingHorizontal, gap, paddingBottom: 8 }}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
      onMomentumScrollEnd={(e) => {
        index.current = Math.round(e.nativeEvent.contentOffset.x / (itemWidth + gap));
      }}
    />
  );
}

export default AutoCarousel;
