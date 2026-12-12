import { ScrollView, View } from 'react-native';
import { Text } from '../../kit/Text';
import { VBarChart, SplitBar } from '../../kit/charts';

/**
 * The web dashboards' recharts, in plain Views: a time series as bars that
 * scroll sideways when there are many points, and the order-status pie as a
 * split bar with a legend.
 */

export const shortMoney = (v) => (v >= 100000 ? `₹${(v / 100000).toFixed(1)}L` : v >= 1000 ? `₹${(v / 1000).toFixed(1)}k` : `₹${Math.round(v)}`);

export function SeriesChart({ data, valueKey, color, format = (v) => String(v), height = 130 }) {
  if (!data?.length) return <Text className="text-xs text-gray-400 text-center py-8">No data for this period</Text>;
  const width = Math.max(300, data.length * 34);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <View style={{ width }}>
        <VBarChart data={data} valueKey={valueKey} labelKey="dateLabel" colors={[color]} height={height} format={format} />
      </View>
    </ScrollView>
  );
}

const STATUS_COLORS = { pending: '#F59E0B', processing: '#3B82F6', shipped: '#8B5CF6', delivered: '#10B981', cancelled: '#EF4444', canceled: '#EF4444', returned: '#F97316' };
const label = (s) => String(s || '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export function StatusSplit({ data }) {
  const rows = (data || []).map((d) => ({ name: label(d.status), value: d.count, color: STATUS_COLORS[d.status] || '#6B7280' })).filter((d) => d.value > 0);
  if (!rows.length) return <Text className="text-xs text-gray-400 text-center py-4">No orders in this period</Text>;
  const total = rows.reduce((s, d) => s + d.value, 0);
  return (
    <View className="gap-3">
      <SplitBar data={rows} colors={rows.map((r) => r.color)} />
      <View className="flex-row flex-wrap gap-x-4 gap-y-1.5">
        {rows.map((r) => (
          <View key={r.name} className="flex-row items-center gap-1.5">
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: r.color }} />
            <Text className="text-xs text-gray-600 dark:text-gray-300">{r.name}: <Text className="font-bold">{r.value}</Text> ({((r.value / total) * 100).toFixed(1)}%)</Text>
          </View>
        ))}
      </View>
    </View>
  );
}
