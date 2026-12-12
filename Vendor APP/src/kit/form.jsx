import { useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Controller } from 'react-hook-form';
import { Eye, EyeOff } from 'lucide-react-native';
import { useColorScheme } from 'nativewind';
import { cn } from '../utils/cn';
import { Text } from './Text';

/**
 * The storefront's form controls, natively. `FormInput` is the web's
 * `<label>` + icon + `<input {...register(name, rules)}>` + error line, bound
 * to react-hook-form through its Controller, so a page keeps its validation
 * rules exactly as written on the web.
 */

const INPUT = 'w-full rounded-xl border-2 bg-white dark:bg-zinc-950 text-gray-900 dark:text-white text-sm py-2.5';

/** A text input styled like the auth pages' (`rounded-xl border-2 …`). */
export function TextField({
  icon: Icon, error, secure = false, className, inputClassName, multiline, ...rest
}) {
  const [show, setShow] = useState(false);
  const [focused, setFocused] = useState(false);
  const { colorScheme } = useColorScheme();
  const dark = colorScheme === 'dark';
  return (
    <View className={cn('justify-center', className)}>
      {Icon ? (
        <View className="absolute left-3.5 z-10" pointerEvents="none" style={multiline ? { top: 14 } : null}>
          <Icon size={16} color={dark ? '#71717A' : '#9CA3AF'} />
        </View>
      ) : null}
      <TextInput
        placeholderTextColor={dark ? '#71717A' : '#9CA3AF'}
        secureTextEntry={secure && !show}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        onFocus={(e) => { setFocused(true); rest.onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); rest.onBlur?.(e); }}
        className={cn(
          INPUT,
          Icon ? 'pl-10' : 'pl-3.5',
          secure ? 'pr-11' : 'pr-3.5',
          error ? 'border-red-300' : focused ? 'border-[#AE020B]' : 'border-gray-200 dark:border-zinc-800',
          multiline && 'min-h-[96px]',
          inputClassName,
        )}
        {...rest}
      />
      {secure ? (
        <Pressable onPress={() => setShow((v) => !v)} hitSlop={10} className="absolute right-3.5" accessibilityLabel={show ? 'Hide password' : 'Show password'}>
          {show ? <EyeOff size={18} color="#9CA3AF" /> : <Eye size={18} color="#9CA3AF" />}
        </Pressable>
      ) : null}
    </View>
  );
}

/** Label + input + error, registered with react-hook-form. */
export function FormInput({
  control, name, rules, label, error, transform, className, ...input
}) {
  return (
    <View className={className}>
      {label ? <Text className="text-xs font-semibold text-gray-700 dark:text-zinc-300 mb-1.5">{label}</Text> : null}
      <Controller
        control={control}
        name={name}
        rules={rules}
        render={({ field: { onChange, onBlur, value } }) => (
          <TextField
            value={value == null ? '' : String(value)}
            onChangeText={(t) => onChange(transform ? transform(t) : t)}
            onBlur={onBlur}
            error={error}
            {...input}
          />
        )}
      />
      {error ? <Text className="mt-1 text-xs text-red-600 dark:text-red-400">{error.message || String(error)}</Text> : null}
    </View>
  );
}

/**
 * The 6-box code entry (web: six one-digit inputs with auto-advance, backspace
 * and paste). One hidden input holds the code, so paste and SMS autofill work.
 */
export function OtpInput({ value = '', onChange, length = 6, autoFocus = true, boxClassName }) {
  const ref = useRef(null);
  const digits = String(value).padEnd(length, ' ').slice(0, length).split('');
  return (
    <Pressable onPress={() => ref.current?.focus()} className="flex-row items-center justify-center gap-2">
      {digits.map((d, i) => {
        const active = i === Math.min(String(value).length, length - 1);
        return (
          <View
            // eslint-disable-next-line react/no-array-index-key
            key={i}
            className={cn(
              'w-11 h-12 rounded-lg border items-center justify-center bg-gray-50 dark:bg-zinc-900',
              active ? 'border-[#AE020B] border-2' : 'border-gray-200 dark:border-zinc-700',
              boxClassName,
            )}
          >
            <Text className="text-lg font-bold text-gray-900 dark:text-white">{d.trim()}</Text>
          </View>
        );
      })}
      <TextInput
        ref={ref}
        value={value}
        onChangeText={(t) => onChange(t.replace(/\D/g, '').slice(0, length))}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        maxLength={length}
        autoFocus={autoFocus}
        caretHidden
        style={{ position: 'absolute', opacity: 0, width: 1, height: 1 }}
      />
    </Pressable>
  );
}

export default FormInput;

/* ── <select> ─────────────────────────────────────────────────────────── */

/**
 * The web's `<select>`: a field that opens a bottom sheet of options.
 * `options` is a list of strings or `{ value, label }`.
 */
export function Select({ value, onChange, options = [], placeholder = 'Select', error, className, title, disabled }) {
  const [open, setOpen] = useState(false);
  const opts = options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o));
  const selected = opts.find((o) => String(o.value) === String(value));
  const { BottomSheet } = require('./BottomSheet');
  const { ChevronDown, Check: CheckIcon } = require('lucide-react-native');
  return (
    <>
      <Pressable
        disabled={disabled}
        onPress={() => setOpen(true)}
        className={cn(
          'w-full flex-row items-center justify-between rounded-xl border-2 bg-white dark:bg-zinc-950 px-3.5 py-3',
          error ? 'border-red-400' : 'border-gray-200 dark:border-zinc-800',
          disabled && 'opacity-60',
          className,
        )}
      >
        <Text numberOfLines={1} className={cn('flex-1 text-sm', selected ? 'text-gray-900 dark:text-white' : 'text-gray-400')}>
          {selected ? selected.label : placeholder}
        </Text>
        <ChevronDown size={16} color="#9CA3AF" />
      </Pressable>
      <BottomSheet open={open} onClose={() => setOpen(false)} title={title || placeholder}>
        <View className="bg-white dark:bg-zinc-900 rounded-2xl border border-gray-100 dark:border-zinc-800 overflow-hidden">
          {opts.map((o, i) => {
            const on = String(o.value) === String(value);
            return (
              <Pressable
                key={String(o.value)}
                onPress={() => { setOpen(false); onChange?.(o.value); }}
                className={cn('flex-row items-center justify-between px-4 py-3.5 active:bg-gray-50', i > 0 && 'border-t border-gray-100 dark:border-zinc-800')}
              >
                <Text className={cn('text-sm flex-1', on ? 'font-bold text-[#AE020B]' : 'text-gray-800 dark:text-zinc-200')}>{o.label}</Text>
                {on ? <CheckIcon size={16} color="#AE020B" /> : null}
              </Pressable>
            );
          })}
        </View>
      </BottomSheet>
    </>
  );
}

/** A bordered radio choice (`<label><input type="radio"> …</label>`). */
export function RadioChip({ label, checked, onPress, className }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: !!checked }}
      className={cn(
        'flex-row items-center gap-2 px-3 py-2 rounded-xl border-2',
        checked ? 'border-[#AE020B] bg-red-50/40 dark:bg-red-950/20' : 'border-gray-200 dark:border-zinc-800',
        className,
      )}
    >
      <View className={cn('w-4 h-4 rounded-full border-2 items-center justify-center', checked ? 'border-[#AE020B]' : 'border-gray-400')}>
        {checked ? <View className="w-2 h-2 rounded-full bg-[#AE020B]" /> : null}
      </View>
      <Text className="text-xs text-gray-800 dark:text-zinc-200">{label}</Text>
    </Pressable>
  );
}

/* ── <input type="file"> ──────────────────────────────────────────────── */

/**
 * Pick a document with the system picker. Resolves to
 * `{ uri, name, type, size }` (what FormData takes in React Native), or null
 * when the user backs out. `types` are MIME types.
 */
export async function pickDocument(types = ['application/pdf', 'image/jpeg', 'image/png']) {
  const { pick, keepLocalCopy, errorCodes, isErrorWithCode } = require('@react-native-documents/picker');
  try {
    const [file] = await pick({ type: types, allowMultiSelection: false });
    if (!file) return null;
    // A content:// URI from a cloud provider may not be readable later; copy it.
    let uri = file.uri;
    try {
      const [copy] = await keepLocalCopy({ files: [{ uri: file.uri, fileName: file.name || 'document' }], destination: 'cachesDirectory' });
      if (copy?.status === 'success') uri = copy.localUri;
    } catch { /* use the original URI */ }
    return { uri, name: file.name || 'document', type: file.type || 'application/octet-stream', size: file.size || 0 };
  } catch (err) {
    if (isErrorWithCode?.(err) && err.code === errorCodes.OPERATION_CANCELED) return null;
    throw err;
  }
}

/** The file as a FormData part (RN's `{ uri, name, type }`). */
export function filePart(file) {
  return { uri: file.uri, name: file.name, type: file.type };
}
