import { View } from 'react-native';
import { Text } from './Text';

/**
 * Small chart pieces for the dashboards, in plain Views (the web uses
 * recharts, which needs the DOM). Values are labelled on the bars, which also
 * stands in for the web's hover tooltips.
 */
export function VBarChart({ data = [], valueKey, labelKey = 'name', colors = ['#D71920'], height = 180, format = (v) => String(v), sub }) {
  const max = Math.max(1, ...data.map((d) => Number(d[valueKey]) || 0));
  return (
    <View style={{ height: height + 44 }} className="flex-row items-end gap-2">
      {data.map((d, i) => {
        const v = Number(d[valueKey]) || 0;
        return (
          <View key={`${d[labelKey]}-${i}`} className="flex-1 items-center">
            <Text className="text-[9px] font-bold text-gray-600 mb-1" numberOfLines={1}>{format(v)}</Text>
            <View style={{ height: Math.max(2, (v / max) * height), backgroundColor: colors[i % colors.length], width: '70%', borderTopLeftRadius: 6, borderTopRightRadius: 6, opacity: 0.88 }} />
            <Text className="text-[10px] text-gray-400 mt-1" numberOfLines={1}>{d[labelKey]}</Text>
            {sub ? <Text className="text-[9px] text-indigo-500" numberOfLines={1}>{sub(d)}</Text> : null}
          </View>
        );
      })}
    </View>
  );
}

export function HBarChart({ data = [], valueKey, labelKey = 'name', color = '#C07A3D', format = (v) => String(v) }) {
  const max = Math.max(1, ...data.map((d) => Number(d[valueKey]) || 0));
  return (
    <View className="gap-3">
      {data.map((d, i) => {
        const v = Number(d[valueKey]) || 0;
        return (
          <View key={`${d[labelKey]}-${i}`} className="gap-1">
            <View className="flex-row justify-between"><Text className="text-xs text-gray-600 flex-1" numberOfLines={1}>{d[labelKey]}</Text><Text className="text-xs font-bold text-gray-900">{format(v)}</Text></View>
            <View className="h-3 bg-gray-100 rounded-full overflow-hidden"><View style={{ width: `${(v / max) * 100}%`, backgroundColor: color, height: '100%', borderRadius: 999 }} /></View>
          </View>
        );
      })}
    </View>
  );
}

/** A single stacked bar for a status split (the web's donut). */
export function SplitBar({ data = [], colors }) {
  const total = data.reduce((s, d) => s + (Number(d.value) || 0), 0) || 1;
  return (
    <View className="h-4 rounded-full overflow-hidden flex-row bg-gray-100">
      {data.map((d, i) => <View key={`${d.name}-${i}`} style={{ flex: (Number(d.value) || 0) / total, backgroundColor: colors[i % colors.length] }} />)}
    </View>
  );
}
