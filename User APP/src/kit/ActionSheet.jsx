import { Pressable, View } from 'react-native';
import { cn } from '../utils/cn';
import { Text } from './Text';
import { BottomSheet } from './BottomSheet';
import { colors } from '../theme/colors';

/**
 * A list of actions plus Cancel — what a kebab or dropdown menu becomes on a
 * phone. Each action closes the sheet, then runs its own handler unchanged.
 *
 *   actions: [{ label, icon, onClick, danger, disabled, hint }]
 */
export function ActionSheet({ open, onClose, title, subtitle, actions = [] }) {
  return (
    <BottomSheet open={open} onClose={onClose} title={title} subtitle={subtitle} hideClose>
      <View className="bg-bg-primary rounded-[20px] border border-border-light overflow-hidden">
        {actions.filter(Boolean).map((a, i) => {
          const Icon = a.icon;
          return (
            <Pressable
              key={a.key || a.label}
              disabled={a.disabled}
              onPress={(e) => { onClose?.(); (a.onPress || a.onClick)?.(e); }}
              className={cn(
                'w-full min-h-[52px] flex-row items-center gap-3 px-4 py-3 bg-white active:bg-bg-secondary',
                i > 0 && 'border-t border-border-light',
                a.disabled && 'opacity-40'
              )}
            >
              {Icon ? <Icon size={20} color={a.danger ? colors.error : colors.textSecondary} /> : null}
              <View className="flex-1 min-w-0">
                <Text className={cn('text-[15px] font-semibold', a.danger ? 'text-error' : 'text-text-primary')}>{a.label}</Text>
                {a.hint ? <Text className="text-xs text-text-secondary mt-0.5">{a.hint}</Text> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      <Pressable onPress={onClose} className="mt-3 w-full h-12 rounded-2xl bg-bg-secondary items-center justify-center">
        <Text className="text-text-primary text-[15px] font-bold">Cancel</Text>
      </Pressable>
    </BottomSheet>
  );
}

export default ActionSheet;
