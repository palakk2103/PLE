import { useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { ChevronDown, Check, CalendarClock } from 'lucide-react-native';
import { cn } from '../utils/cn';
import { Text } from './Text';
import { BottomSheet } from './BottomSheet';
import { colors } from '../theme/colors';
import { scrollIntoView, useScrollContainer } from './ScrollContext';

/**
 * Single-column form parts — ports of the web kit's `Field.jsx`, with the same
 * value/onChange contract (`onChange` receives the value, not an event).
 *
 * Inputs are 48px tall with 16px text, as on the web.
 */

export const fieldClass =
  'w-full h-12 rounded-xl border border-border-light bg-white px-4 text-[16px] text-text-primary font-sans';
export const textareaClass =
  'w-full rounded-xl border border-border-light bg-white px-4 py-3 text-[16px] text-text-primary font-sans';
export const labelClass = 'text-xs font-bold text-text-secondary mb-1.5';

/** Focus state, plus bringing the field above the keyboard once it opens. */
function useFocusField() {
  const ref = useRef(null);
  const container = useScrollContainer();
  const [focused, setFocused] = useState(false);
  return {
    ref,
    focused,
    onFocus: () => {
      setFocused(true);
      setTimeout(() => scrollIntoView(container, ref), 350);
    },
    onBlur: () => setFocused(false),
  };
}

const KEYBOARD = { tel: 'phone-pad', numeric: 'number-pad', decimal: 'decimal-pad', email: 'email-address' };

export function FieldLabel({ children, className }) {
  if (!children) return null;
  return <Text className={cn(labelClass, className)}>{children}</Text>;
}

export function Hint({ children, className }) {
  if (!children) return null;
  return <Text className={cn('text-xs text-text-secondary mt-1.5', className)}>{children}</Text>;
}

/** Maps the web input props (`type`, `inputMode`, `disabled`) onto TextInput's. */
function inputProps({ type, inputMode, disabled, autoComplete, placeholder, maxLength, autoFocus, onSubmitEditing, autoCapitalize, autoCorrect }) {
  const keyboardType = KEYBOARD[inputMode] || (type === 'email' ? 'email-address' : 'default');
  const plain = type === 'email' || type === 'password' || inputMode === 'email';
  return {
    keyboardType,
    secureTextEntry: type === 'password',
    // A caller can override these: a visible password, a code typed in capitals.
    autoCapitalize: autoCapitalize ?? (plain ? 'none' : 'sentences'),
    autoCorrect: autoCorrect ?? !plain,
    editable: !disabled,
    autoComplete,
    placeholder,
    maxLength,
    autoFocus,
    onSubmitEditing,
    placeholderTextColor: colors.textDisabled,
  };
}

export function Input({
  label, hint, error, value, onChange, className, inputClassName, type = 'text', disabled, ...rest
}) {
  const { ref, focused, onFocus, onBlur } = useFocusField();
  return (
    <View className={className}>
      <FieldLabel>{label}</FieldLabel>
      <TextInput
        ref={ref}
        value={value ?? ''}
        onChangeText={(v) => onChange?.(v)}
        onFocus={onFocus}
        onBlur={onBlur}
        maxFontSizeMultiplier={1.3}
        className={cn(
          fieldClass,
          'py-0',
          focused && 'border-accent-teal',
          disabled && 'bg-bg-primary text-text-secondary',
          error && 'border-error',
          inputClassName
        )}
        style={{ textAlignVertical: 'center' }}
        {...inputProps({ type, disabled, ...rest })}
      />
      {error ? <Text className="text-xs text-error mt-1.5">{error}</Text> : <Hint>{hint}</Hint>}
    </View>
  );
}

export function Textarea({ label, hint, value, onChange, className, rows = 3, disabled, ...rest }) {
  const { ref, focused, onFocus, onBlur } = useFocusField();
  return (
    <View className={className}>
      <FieldLabel>{label}</FieldLabel>
      <TextInput
        ref={ref}
        multiline
        value={value ?? ''}
        onChangeText={(v) => onChange?.(v)}
        onFocus={onFocus}
        onBlur={onBlur}
        maxFontSizeMultiplier={1.3}
        className={cn(textareaClass, focused && 'border-accent-teal')}
        // 24px per row (16px text, web line-height 1.5) plus the 24px padding.
        style={{ minHeight: rows * 24 + 24, textAlignVertical: 'top' }}
        {...inputProps({ disabled, ...rest })}
      />
      <Hint>{hint}</Hint>
    </View>
  );
}

const optionOf = (o) => (typeof o === 'object' ? o : { value: o, label: o });

/**
 * A `<select>`: the field shows the chosen label, tapping it opens the
 * options as a sheet. `options` are strings or `{ value, label }`; `groups`
 * (`[{ label, options }]`) stands in for `<optgroup>`s.
 */
export function Select({
  label, hint, value, onChange, options, groups, className, selectClassName, disabled, sheetTitle,
}) {
  const [open, setOpen] = useState(false);
  const flat = [
    ...(options || []).map(optionOf),
    ...(groups || []).flatMap((g) => g.options.map(optionOf)),
  ];
  const current = flat.find((o) => String(o.value) === String(value ?? ''));

  const pick = (v) => {
    setOpen(false);
    onChange?.(v);
  };

  const renderOption = (o, i, first) => {
    const on = String(o.value) === String(value ?? '');
    return (
      <Pressable
        key={`${o.value}-${i}`}
        onPress={() => pick(o.value)}
        className={cn(
          'min-h-[52px] flex-row items-center gap-3 px-4 py-3 bg-white active:bg-bg-secondary',
          !first && 'border-t border-border-light'
        )}
      >
        <Text className={cn('flex-1 text-[15px]', on ? 'font-bold text-text-primary' : 'font-semibold text-text-primary')}>
          {o.label}
        </Text>
        {on ? <Check size={18} color={colors.accentTeal} strokeWidth={3} /> : null}
      </Pressable>
    );
  };

  return (
    <View className={className}>
      <FieldLabel>{label}</FieldLabel>
      <Pressable
        disabled={disabled}
        onPress={() => setOpen(true)}
        className={cn(fieldClass, 'flex-row items-center pr-10', disabled && 'bg-bg-primary opacity-60', selectClassName)}
      >
        <Text className="text-[16px] text-text-primary" numberOfLines={1}>{current?.label ?? ''}</Text>
        <View className="absolute right-3.5 top-0 bottom-0 justify-center" pointerEvents="none">
          <ChevronDown size={18} color={colors.textSecondary} />
        </View>
      </Pressable>
      <Hint>{hint}</Hint>

      <BottomSheet open={open} onClose={() => setOpen(false)} title={sheetTitle || label || 'Choose'} zIndex={90}>
        {options?.length ? (
          <View className="bg-bg-primary rounded-[20px] border border-border-light overflow-hidden">
            {options.map(optionOf).map((o, i) => renderOption(o, i, i === 0))}
          </View>
        ) : null}
        {(groups || []).filter((g) => g.options.length).map((g) => (
          <View key={g.label} className="mt-4">
            <Text className="text-xs font-bold uppercase tracking-[0.3px] text-text-secondary mb-2 px-1">{g.label}</Text>
            <View className="bg-bg-primary rounded-[20px] border border-border-light overflow-hidden">
              {g.options.map(optionOf).map((o, i) => renderOption(o, i, i === 0))}
            </View>
          </View>
        ))}
      </BottomSheet>
    </View>
  );
}

/* ── datetime-local ─────────────────────────────────────────────── */

const pad = (n) => String(n).padStart(2, '0');
const parseLocal = (v) => {
  // "YYYY-MM-DDTHH:mm" in local time, as the web input produces.
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(v || '');
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null;
};
const toLocalValue = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

/**
 * The web's `<input type="datetime-local">`: same "YYYY-MM-DDTHH:mm" value,
 * picked with the phone's date picker, then its time picker.
 */
export function DateTimeInput({ value, onChange, className }) {
  const current = parseLocal(value);

  const open = () => {
    const start = current || new Date();
    DateTimePickerAndroid.open({
      value: start,
      mode: 'date',
      onChange: (event, date) => {
        if (event.type !== 'set' || !date) return;
        DateTimePickerAndroid.open({
          value: start,
          mode: 'time',
          is24Hour: false,
          onChange: (ev2, time) => {
            if (ev2.type !== 'set' || !time) return;
            const d = new Date(date);
            d.setHours(time.getHours(), time.getMinutes(), 0, 0);
            onChange?.(toLocalValue(d));
          },
        });
      },
    });
  };

  return (
    <Pressable onPress={open} className={cn(fieldClass, 'flex-row items-center justify-between', className)}>
      <Text className={cn('text-[16px]', current ? 'text-text-primary' : 'text-text-disabled')}>
        {current
          ? current.toLocaleString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
          : 'dd/mm/yyyy, --:--'}
      </Text>
      <CalendarClock size={18} color={colors.textSecondary} />
    </Pressable>
  );
}

/** A labelled on/off row. `onChange` receives the new boolean. */
export function Toggle({ label, hint, checked, onChange, disabled, className }) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: !!checked, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => onChange?.(!checked)}
      className={cn('w-full min-h-[48px] flex-row items-center gap-3', disabled && 'opacity-50', className)}
    >
      <View className="flex-1 min-w-0">
        <Text className="text-sm font-semibold text-text-primary">{label}</Text>
        {hint ? <Text className="text-xs text-text-secondary mt-0.5">{hint}</Text> : null}
      </View>
      <View className={cn('relative w-12 h-7 rounded-full', checked ? 'bg-accent-teal' : 'bg-text-disabled')}>
        <View
          className={cn('absolute top-0.5 w-6 h-6 rounded-full bg-white', checked ? 'left-[22px]' : 'left-0.5')}
          style={{ elevation: 2, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 2, shadowOffset: { width: 0, height: 1 } }}
        />
      </View>
    </Pressable>
  );
}

/** A labelled checkbox row with a 44px target. `onChange` receives the boolean. */
export function Checkbox({ label, hint, checked, onChange, disabled, className }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: !!checked, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => onChange?.(!checked)}
      className={cn('w-full min-h-[44px] flex-row items-start gap-3 py-2', disabled && 'opacity-50', className)}
    >
      <View className={cn(
        'mt-0.5 w-6 h-6 rounded-lg border-2 items-center justify-center',
        checked ? 'bg-accent-teal border-accent-teal' : 'bg-white border-border-light'
      )}>
        {checked ? <Check size={15} strokeWidth={3} color="#FFFFFF" /> : null}
      </View>
      <View className="flex-1 min-w-0">
        <Text className="text-sm font-semibold text-text-primary">{label}</Text>
        {hint ? <Text className="text-xs text-text-secondary mt-0.5">{hint}</Text> : null}
      </View>
    </Pressable>
  );
}

/** Multi-select chips. `value` is an array; `onChange` receives the new array. */
export function ChipPicker({ label, hint, options, value, onChange, className }) {
  return (
    <View className={className}>
      <FieldLabel>{label}</FieldLabel>
      {hint ? <Text className="text-xs text-text-secondary -mt-0.5 mb-2">{hint}</Text> : null}
      <View className="flex-row flex-wrap gap-2">
        {options.map((o) => {
          const opt = optionOf(o);
          const on = (value || []).includes(opt.value);
          return (
            <Pressable
              key={opt.value}
              onPress={() => onChange(on ? value.filter((x) => x !== opt.value) : [...(value || []), opt.value])}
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

/** Two small fields side by side (start/end, min/max) — the only pairing allowed. */
export function FieldPair({ children, className }) {
  const items = Array.isArray(children) ? children.filter(Boolean) : [children];
  return (
    <View className={cn('flex-row gap-3', className)}>
      {items.map((child, i) => <View key={i} className="flex-1 min-w-0">{child}</View>)}
    </View>
  );
}
