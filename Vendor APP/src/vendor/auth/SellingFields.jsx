import { Pressable, View } from 'react-native';
import { Text } from '../../kit/Text';
import { TextField } from '../../kit/form';

/** Native counterpart of the web's registration/SellingFields. */
export function SellingFields({ categories, value, onChange, brands, onBrands }) {
  const selected = String(value || '').split('\n').filter(Boolean);
  const toggle = (name) => onChange(
    (selected.includes(name) ? selected.filter((n) => n !== name) : [...selected, name]).join('\n'),
  );
  return (
    <>
      {categories.length > 0 ? (
        <View>
          <Text className="text-xs font-semibold text-gray-700 dark:text-zinc-300 mb-1.5">
            Product categories you sell<Text className="text-red-500"> *</Text>
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {categories.map((name) => {
              const on = selected.includes(name);
              return (
                <Pressable key={name} onPress={() => toggle(name)} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
                  className={`px-3 py-2 rounded-xl border-2 ${on ? 'border-[#AE020B] bg-red-50' : 'border-gray-200 dark:border-zinc-700'}`}>
                  <Text className={`text-xs font-semibold ${on ? 'text-[#AE020B]' : 'text-gray-600 dark:text-zinc-300'}`}>{name}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
      <View>
        <Text className="text-xs font-semibold text-gray-700 dark:text-zinc-300 mb-1.5">Brands you sell (Optional)</Text>
        <TextField value={brands} onChangeText={onBrands} placeholder="e.g. Samsung, boAt, Prestige" maxLength={500} />
        <Text className="text-[11px] text-gray-500 mt-1">Separate brands with commas.</Text>
      </View>
    </>
  );
}

export default SellingFields;
