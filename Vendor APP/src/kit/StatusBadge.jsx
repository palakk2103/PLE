import { View } from 'react-native';
import { cn } from '../utils/cn';
import { Text } from './Text';
import { statusTone } from './statusTone';

/**
 * The status pill every partner module uses, built on the semantic tokens.
 * Pass a raw `status` (tone looked up in statusTone.js) or an explicit
 * `tone` + `label`.
 */
const TONES = {
  success: ['bg-success/10 border-success/20', 'text-success'],
  warning: ['bg-warning/10 border-warning/25', 'text-warning'],
  error: ['bg-error/10 border-error/20', 'text-error'],
  info: ['bg-accent-teal/10 border-accent-teal/25', 'text-[#7B0A0A]'],
  primary: ['bg-primary-main/10 border-primary-main/20', 'text-primary-dark'],
  neutral: ['bg-bg-secondary border-border-light', 'text-text-secondary'],
};

export function StatusBadge({ status, label, tone, className, size = 'sm' }) {
  if (!status && !label) return null;
  const t = tone || statusTone(status);
  const text = label ?? String(status).replace(/_/g, ' ');
  const [box, ink] = TONES[t] || TONES.neutral;
  return (
    <View
      className={cn(
        'flex-row items-center self-start border rounded-full',
        size === 'xs' ? 'px-1.5 py-0.5' : 'px-2 py-0.5',
        box,
        className
      )}
    >
      <Text
        numberOfLines={1}
        className={cn('font-bold uppercase tracking-[0.25px]', size === 'xs' ? 'text-[9px]' : 'text-[10px]', ink)}
      >
        {text}
      </Text>
    </View>
  );
}

export default StatusBadge;
