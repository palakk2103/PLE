import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Search, SlidersHorizontal, X } from 'lucide-react-native';
import { cn } from '../utils/cn';
import { Text } from './Text';
import { colors } from '../theme/colors';

/**
 * The screen's search box plus an optional filter button. `onChange` receives
 * the value.
 */
export function SearchBar({ value, onChange, placeholder = 'Search', onFilter, filterCount = 0, className, disabled }) {
  const [focused, setFocused] = useState(false);
  return (
    <View className={cn('flex-row gap-2', className)}>
      <View className="relative flex-1 min-w-0 justify-center">
        <View className="absolute left-4 z-10" pointerEvents="none">
          <Search size={18} color={colors.textSecondary} />
        </View>
        <TextInput
          value={value ?? ''}
          editable={!disabled}
          onChangeText={(v) => onChange?.(v)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={placeholder}
          placeholderTextColor={colors.textDisabled}
          returnKeyType="search"
          autoCorrect={false}
          maxFontSizeMultiplier={1.3}
          numberOfLines={1}
          className={cn(
            'w-full h-12 rounded-2xl border border-border-light bg-white pl-11 pr-10 py-0 text-[16px] text-text-primary font-sans',
            focused && 'border-accent-teal',
            disabled && 'opacity-60'
          )}
          style={{ textAlignVertical: 'center' }}
        />
        {value ? (
          <Pressable
            accessibilityLabel="Clear search"
            onPress={() => onChange?.('')}
            className="absolute right-1 w-10 h-10 rounded-full items-center justify-center"
          >
            <X size={16} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>
      {onFilter ? (
        <Pressable
          onPress={onFilter}
          accessibilityLabel="Filters"
          className="relative h-12 px-3.5 rounded-2xl border border-border-light bg-white flex-row items-center gap-1.5"
        >
          <SlidersHorizontal size={18} color={colors.textPrimary} />
          <Text className="text-[13px] font-bold">Filter</Text>
          {filterCount > 0 ? (
            <View className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-primary-main items-center justify-center">
              <Text className="text-white text-[10px] font-black">{filterCount}</Text>
            </View>
          ) : null}
        </Pressable>
      ) : null}
    </View>
  );
}

export default SearchBar;
