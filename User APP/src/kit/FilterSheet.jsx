import { Pressable, View } from 'react-native';
import { cn } from '../utils/cn';
import { Text } from './Text';
import { BottomSheet } from './BottomSheet';

/**
 * A screen's existing filters, moved into a sheet. The filter controls are the
 * screen's own (same state, same handlers) passed as children; this only adds
 * the sheet, a Done button and an optional Reset.
 */
export function FilterSheet({ open, onClose, title = 'Filters', onReset, children }) {
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={title}
      footer={(
        <View className="flex-row gap-2">
          {onReset ? (
            <Pressable onPress={onReset} className="flex-1 h-12 rounded-2xl bg-bg-secondary items-center justify-center">
              <Text className="text-text-primary text-[15px] font-bold">Reset</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={onClose} className="flex-1 h-12 rounded-2xl bg-primary-main items-center justify-center">
            <Text className="text-white text-[15px] font-bold">Done</Text>
          </Pressable>
        </View>
      )}
    >
      <View className="gap-4 pb-2">{children}</View>
    </BottomSheet>
  );
}

/**
 * Pill options for a filter inside a FilterSheet.
 *
 * Single choice by default (`value` is a scalar). Pass `multi` to let several be
 * picked at once: `value` is then an array and `onChange` receives the next
 * array. An option with an empty value ("All") is the clear-all pill.
 */
export function FilterOptions({ label, options, value, onChange, multi = false }) {
  const selected = multi ? (Array.isArray(value) ? value : []) : value;

  const handle = (optValue) => {
    if (!multi) return onChange(optValue);
    if (optValue === '') return onChange([]); // the "All" pill clears the set
    const has = selected.includes(optValue);
    return onChange(has ? selected.filter((v) => v !== optValue) : [...selected, optValue]);
  };

  return (
    <View>
      {label ? <Text className="text-xs font-bold text-text-secondary mb-2">{label}</Text> : null}
      <View className="flex-row flex-wrap gap-2">
        {options.map((o) => {
          const opt = typeof o === 'object' ? o : { value: o, label: o };
          const on = multi
            ? (opt.value === '' ? selected.length === 0 : selected.includes(opt.value))
            : value === opt.value;
          return (
            <Pressable
              key={String(opt.value)}
              onPress={() => handle(opt.value)}
              className={cn(
                'min-h-[40px] px-4 rounded-full border justify-center',
                on ? 'bg-accent-teal border-accent-teal' : 'bg-white border-border-light'
              )}
            >
              <Text className={cn('text-sm font-bold', on ? 'text-white' : 'text-text-secondary')}>{opt.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default FilterSheet;
