import { useState } from 'react';
import { Pressable, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Calendar, X } from 'lucide-react-native';
import { Text } from './Text';
import { cn } from '../utils/cn';

const pad = (n) => String(n).padStart(2, '0');
const parse = (v) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v || '');
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
};
const toValue = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * The web's `<input type="date">`: value "YYYY-MM-DD" (or ''), picked with the
 * phone's calendar. `min` / `max` are "YYYY-MM-DD" too. `clearable` adds an ✕.
 * `face` replaces the default field look (it is wrapped in the pressable).
 */
export function DateInput({ value, onChange, min, max, placeholder = 'Pick a date', className, textClassName, clearable = false, disabled, face }) {
  const [open, setOpen] = useState(false);
  const d = parse(value);
  return (
    <View>
      {face ? (
        <Pressable disabled={disabled} onPress={() => setOpen(true)} className={className}>{face}</Pressable>
      ) : (
      <Pressable
        disabled={disabled}
        onPress={() => setOpen(true)}
        className={cn('flex-row items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5', disabled && 'opacity-50', className)}
      >
        <Calendar size={15} color="#8C8682" />
        <Text className={cn('flex-1 text-sm font-semibold', d ? 'text-slate-800' : 'text-slate-400', textClassName)}>
          {d ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : placeholder}
        </Text>
        {clearable && d ? (
          <Pressable onPress={() => onChange('')} hitSlop={8} accessibilityLabel="Clear date"><X size={14} color="#8C8682" /></Pressable>
        ) : null}
      </Pressable>
      )}
      {open ? (
        <DateTimePicker
          value={d || parse(max) || new Date()}
          mode="date"
          minimumDate={parse(min) || undefined}
          maximumDate={parse(max) || undefined}
          onChange={(e, picked) => {
            setOpen(false);
            if (e.type === 'set' && picked) onChange(toValue(picked));
          }}
        />
      ) : null}
    </View>
  );
}

export default DateInput;
