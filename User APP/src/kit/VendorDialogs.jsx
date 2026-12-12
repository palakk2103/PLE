import { createContext, useCallback, useContext, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { AlertTriangle } from 'lucide-react-native';
import { cn } from '../utils/cn';
import { Text } from './Text';
import { BottomSheet } from './BottomSheet';
import { colors } from '../theme/colors';

/**
 * Promise-based `confirm` / `prompt` — ports of the web kit's
 * `dialogContext.js`, `VendorDialogs.jsx`, `ConfirmSheet.jsx` and
 * `ReasonSheet.jsx`.
 *
 *   if (!(await confirm(msg))) return;
 *   const reason = await prompt(msg);   // string ('' allowed), or null when cancelled
 */
export const DialogContext = createContext(null);

export function useConfirm() {
  const ctx = useContext(DialogContext);
  return ctx?.confirm || (() => Promise.resolve(false));
}

export function usePrompt() {
  const ctx = useContext(DialogContext);
  return ctx?.prompt || (() => Promise.resolve(null));
}

/** "Remove this? It can't be undone." → title "Remove this?", message the rest. */
function splitQuestion(text) {
  const s = String(text || '').trim();
  const q = s.indexOf('?');
  if (q > 0 && q < 90) {
    const rest = s.slice(q + 1).trim();
    return { title: s.slice(0, q + 1), message: rest || undefined };
  }
  return { title: 'Please confirm', message: s };
}

const normalise = (opts) => (typeof opts === 'string' ? splitQuestion(opts) : opts || {});

export function VendorDialogProvider({ children }) {
  const [confirmState, setConfirmState] = useState(null);
  const [promptState, setPromptState] = useState(null);
  const [promptKey, setPromptKey] = useState(0);
  const resolver = useRef(null);

  const confirm = useCallback((opts) => new Promise((resolve) => {
    resolver.current = resolve;
    setConfirmState(normalise(opts));
  }), []);

  const prompt = useCallback((opts) => new Promise((resolve) => {
    resolver.current = resolve;
    setPromptKey((k) => k + 1);
    setPromptState(normalise(opts));
  }), []);

  const settleConfirm = (answer) => {
    setConfirmState(null);
    resolver.current?.(answer);
    resolver.current = null;
  };

  const settlePrompt = (answer) => {
    setPromptState(null);
    resolver.current?.(answer);
    resolver.current = null;
  };

  return (
    <DialogContext.Provider value={{ confirm, prompt }}>
      {children}
      <ConfirmSheet
        open={!!confirmState}
        title={confirmState?.title}
        message={confirmState?.message}
        confirmLabel={confirmState?.confirmLabel}
        cancelLabel={confirmState?.cancelLabel}
        danger={confirmState?.danger}
        onConfirm={() => settleConfirm(true)}
        onCancel={() => settleConfirm(false)}
      />
      {/* Keyed per prompt so each one starts from its own default text. */}
      <ReasonSheet
        key={promptKey}
        open={!!promptState}
        title={promptState?.title}
        message={promptState?.message}
        placeholder={promptState?.placeholder}
        defaultValue={promptState?.defaultValue}
        submitLabel={promptState?.submitLabel}
        danger={promptState?.danger}
        multiline={promptState?.multiline !== false}
        onSubmit={(v) => settlePrompt(v)}
        onCancel={() => settlePrompt(null)}
      />
    </DialogContext.Provider>
  );
}

const sheetBtn = 'h-12 rounded-2xl items-center justify-center';

/** What `window.confirm` becomes: the question, a confirm button and Cancel. */
export function ConfirmSheet({
  open,
  title = 'Are you sure?',
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  onConfirm,
  onCancel,
}) {
  return (
    <BottomSheet open={open} onClose={onCancel} hideClose zIndex={95}>
      <View className="items-center pt-1">
        <View className={cn('w-14 h-14 rounded-full items-center justify-center mb-3', danger ? 'bg-error/10' : 'bg-primary-light/40')}>
          <AlertTriangle size={26} color={danger ? colors.error : colors.primaryMain} />
        </View>
        <Text className="text-lg font-bold text-text-primary text-center">{title}</Text>
        {message ? <Text className="mt-2 text-sm text-text-secondary leading-[22px] text-center">{message}</Text> : null}
      </View>
      <View className="mt-6 gap-2">
        <Pressable onPress={onConfirm} className={cn('w-full', sheetBtn, danger ? 'bg-error' : 'bg-primary-main')}>
          <Text className="text-white text-[15px] font-bold">{confirmLabel}</Text>
        </Pressable>
        <Pressable onPress={onCancel} className={cn('w-full bg-bg-secondary', sheetBtn)}>
          <Text className="text-text-primary text-[15px] font-bold">{cancelLabel}</Text>
        </Pressable>
      </View>
    </BottomSheet>
  );
}

/** What `window.prompt` becomes: the question over a textarea. */
export function ReasonSheet({
  open,
  title = 'Add a reason',
  message,
  placeholder = '',
  defaultValue = '',
  submitLabel = 'Submit',
  danger = false,
  multiline = true,
  onSubmit,
  onCancel,
}) {
  // The dialog host re-keys this per prompt, so each starts from its default.
  const [value, setValue] = useState(defaultValue || '');
  const [focused, setFocused] = useState(false);

  return (
    <BottomSheet
      open={open}
      onClose={onCancel}
      title={title}
      zIndex={95}
      footer={(
        <View className="flex-row gap-2">
          <Pressable onPress={onCancel} className={cn('flex-1 bg-bg-secondary', sheetBtn)}>
            <Text className="text-text-primary text-[15px] font-bold">Cancel</Text>
          </Pressable>
          <Pressable onPress={() => onSubmit?.(value)} className={cn('flex-1', sheetBtn, danger ? 'bg-error' : 'bg-primary-main')}>
            <Text className="text-white text-[15px] font-bold">{submitLabel}</Text>
          </Pressable>
        </View>
      )}
    >
      {message ? <Text className="text-sm text-text-secondary leading-[22px] mb-3">{message}</Text> : null}
      <TextInput
        autoFocus
        multiline={multiline}
        value={value}
        onChangeText={setValue}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder={placeholder}
        placeholderTextColor={colors.textDisabled}
        onSubmitEditing={multiline ? undefined : () => onSubmit?.(value)}
        className={cn(
          'w-full rounded-xl border border-border-light bg-white px-4 text-[16px] text-text-primary font-sans',
          multiline ? 'py-3' : 'h-12 py-0',
          focused && 'border-accent-teal'
        )}
        style={multiline ? { minHeight: 4 * 24 + 24, textAlignVertical: 'top' } : { textAlignVertical: 'center' }}
      />
    </BottomSheet>
  );
}

export default VendorDialogProvider;
