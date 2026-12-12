import { View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { cn } from '../../utils/cn';
import { Text } from '../../kit/Text';

/** Port of shared/components/Badge.jsx: the coloured status / condition pill. */
const VARIANTS = {
  flash: ['bg-primary-500', 'text-white'],
  discount: ['bg-discount-500', 'text-white'],
  sale: ['bg-accent-500', 'text-black'],
  warning: ['bg-orange-500', 'text-white'],
  error: ['bg-discount-500', 'text-white'],
  success: ['bg-success-500', 'text-white'],
  info: ['bg-primary-500', 'text-white'],
  pending: ['bg-yellow-500', 'text-white'],
  processing: ['bg-red-500', 'text-white'],
  shipped: ['bg-[#7B0A0A]', 'text-white'],
  out_for_delivery: ['bg-purple-600', 'text-white'],
  'out for delivery': ['bg-purple-600', 'text-white'],
  delivered: ['bg-success-500', 'text-white'],
  cancelled: ['bg-discount-500', 'text-white'],
  returned: ['bg-orange-500', 'text-white'],
  approved: ['bg-green-500', 'text-white'],
  rejected: ['bg-red-500', 'text-white'],
  completed: ['bg-success-500', 'text-white'],
  'return-pending': ['bg-yellow-500', 'text-white'],
  'return-approved': ['bg-green-500', 'text-white'],
  'return-rejected': ['bg-red-500', 'text-white'],
  'return-processing': ['bg-blue-500', 'text-white'],
  'return-completed': ['bg-success-500', 'text-white'],
  default: ['bg-gray-100 border border-gray-200', 'text-gray-700'],
  danger: ['bg-red-500', 'text-white'],
};
const GRADIENTS = {
  refurbished: ['#7B0A0A', '#AE020B'],
  renewed: ['#B91C1C', '#E11D48'],
  'open-box': ['#EF4444', '#7B0A0A'],
};

const Badge = ({ children, variant = 'flash', className = '', textClassName = '' }) => {
  const label = <Text className={cn('text-xs font-bold', (VARIANTS[variant] || VARIANTS.default)[1], textClassName)}>{children}</Text>;
  if (GRADIENTS[variant]) {
    return (
      <LinearGradient colors={GRADIENTS[variant]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} className={cn('px-3 py-1 rounded-md', className)} style={{ borderRadius: 6 }}>
        <Text className={cn('text-xs font-bold text-white', textClassName)}>{children}</Text>
      </LinearGradient>
    );
  }
  return <View className={cn('px-3 py-1 rounded-md self-start', (VARIANTS[variant] || VARIANTS.default)[0], className)}>{label}</View>;
};

export default Badge;
