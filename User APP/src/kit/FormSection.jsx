import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { ChevronDown } from 'lucide-react-native';
import { cn } from '../utils/cn';
import { Text } from './Text';
import { colors } from '../theme/colors';
import { cardShadow } from './shadow';

/**
 * A white card holding one group of a long form. `collapsible` sections start
 * open unless `defaultOpen={false}`; collapsing only hides — the fields stay
 * mounted, so one Save still sends everything.
 */
export function FormSection({
  title,
  description,
  icon: Icon,
  action,
  children,
  collapsible = false,
  defaultOpen = true,
  className,
  bodyClassName,
}) {
  const [open, setOpen] = useState(defaultOpen);

  const head = (
    <>
      {Icon ? (
        <View className="w-9 h-9 rounded-xl bg-accent-teal/10 items-center justify-center">
          <Icon size={18} color={colors.tealDeep} />
        </View>
      ) : null}
      <View className="flex-1 min-w-0">
        {title ? <Text className="text-[15px] font-bold text-text-primary">{title}</Text> : null}
        {description ? <Text className="text-xs text-text-secondary mt-0.5">{description}</Text> : null}
      </View>
      {action ? <View>{action}</View> : null}
      {collapsible ? (
        <View className="mt-1" style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
          <ChevronDown size={20} color={colors.textSecondary} />
        </View>
      ) : null}
    </>
  );
  const headCls = cn('w-full flex-row items-start gap-3 p-4', (!collapsible || open) && 'pb-0');

  return (
    <View className={cn('bg-white rounded-[20px] border border-border-light', className)} style={cardShadow}>
      {(title || description) ? (
        collapsible
          ? <Pressable onPress={() => setOpen((o) => !o)} className={headCls}>{head}</Pressable>
          : <View className={headCls}>{head}</View>
      ) : null}
      <View className={cn('p-4 gap-4', !open && 'hidden', bodyClassName)}>{children}</View>
    </View>
  );
}

/** "SECTION LABEL" above a group of cards. */
export function SectionLabel({ children, className, action }) {
  return (
    <View className={cn('flex-row items-center justify-between gap-2 mb-2 px-1', className)}>
      <Text className="text-xs font-bold uppercase tracking-[0.3px] text-text-secondary">{children}</Text>
      {action}
    </View>
  );
}

/** Screen-level heading row: title, blurb and an optional action button. */
export function ScreenHeader({ title, subtitle, action, className }) {
  return (
    <View className={cn('flex-row items-start justify-between gap-3', className)}>
      <View className="min-w-0 flex-1">
        {title ? <Text className="text-lg font-bold text-text-primary">{title}</Text> : null}
        {subtitle ? <Text className="text-xs text-text-secondary mt-1">{subtitle}</Text> : null}
      </View>
      {action ? <View>{action}</View> : null}
    </View>
  );
}

export default FormSection;
