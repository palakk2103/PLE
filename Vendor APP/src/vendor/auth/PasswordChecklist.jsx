import { View } from 'react-native';
import { Check, Circle } from 'lucide-react-native';
import { Text } from '../../kit/Text';
import { passwordChecks } from './vendorPasswordRules';

export function PasswordChecklist({ value }) {
  return (
    <View className="mt-2 gap-1">
      {passwordChecks(value).map((c) => (
        <View key={c.label} className="flex-row items-center gap-1.5">
          {c.ok ? <Check size={12} color="#15803D" /> : <Circle size={8} color="#9CA3AF" />}
          <Text className={`text-[11px] ${c.ok ? 'text-green-700' : 'text-gray-500'}`}>{c.label}</Text>
        </View>
      ))}
    </View>
  );
}

export default PasswordChecklist;
