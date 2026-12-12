import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { Text } from '../../kit/Text';
import { formatPrice } from '../../shared/utils/helpers';

/** Port of B2BAdmin/components/purchases/purchaseUi.jsx (+ the tab bar and card rows the B2B tables become). */
export const money = (n) => formatPrice(n);
export const fmtDate = (d, withTime = false) => {
  if (!d) return '—';
  const date = new Date(d);
  return withTime
    ? date.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};
const ACRONYMS = { cod: 'COD', upi: 'UPI', gst: 'GST' };
export const humanize = (s) => String(s || '—').replace(/_/g, ' ').replace(/\b\w+/g, (w) => ACRONYMS[w.toLowerCase()] || w.charAt(0).toUpperCase() + w.slice(1));

const TONES = {
  green: ['bg-green-50 border-green-200', 'text-green-700'], red: ['bg-red-50 border-red-200', 'text-red-700'],
  amber: ['bg-amber-50 border-amber-200', 'text-amber-700'], blue: ['bg-blue-50 border-blue-200', 'text-blue-700'],
  purple: ['bg-purple-50 border-purple-200', 'text-purple-700'], gray: ['bg-gray-50 border-gray-200', 'text-gray-600'],
};
const STATUS_TONE = {
  delivered: 'green', paid: 'green', success: 'green', captured: 'green', completed: 'green', processed: 'green', refund_processed: 'green', approved: 'green', active: 'green', credit: 'green',
  cancelled: 'red', failed: 'red', rejected: 'red', claim_rejected: 'red', inactive: 'red', debit: 'red',
  pending: 'amber', authorized: 'amber', return_initiated: 'amber',
  processing: 'blue', shipped: 'blue', out_for_delivery: 'blue', in_transit: 'blue', qc_center: 'blue',
  refunded: 'purple', returned: 'purple',
};
export function StatusPill({ value, tone, label }) {
  const [box, text] = TONES[tone || STATUS_TONE[String(value).toLowerCase()] || 'gray'];
  return <View className={`self-start px-2 py-0.5 rounded-md border ${box}`}><Text className={`text-xs font-semibold ${text}`}>{label ?? humanize(value)}</Text></View>;
}
export function StatCard({ label, value, hint, icon: Icon, accent = 'text-gray-900' }) {
  return (
    <View style={{ width: '48%' }} className="bg-white dark:bg-[#121212] rounded-xl border border-gray-100 dark:border-white/10 p-4">
      <View className="flex-row items-center justify-between gap-2"><Text className="text-xs font-medium text-gray-500 uppercase tracking-wide flex-1" numberOfLines={1}>{label}</Text>{Icon ? <Icon size={14} color="#9CA3AF" /> : null}</View>
      <Text className={`mt-2 text-xl font-bold ${accent} dark:text-white`} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      {hint ? <Text className="mt-0.5 text-xs text-gray-500" numberOfLines={1}>{hint}</Text> : null}
    </View>
  );
}
export const StatGrid = ({ children }) => <View className="flex-row flex-wrap gap-3">{children}</View>;
export function Pager({ page, pages, total, onChange }) {
  if (!pages || pages <= 1) return total ? <Text className="text-xs text-gray-500 px-4 py-3">{total} record{total === 1 ? '' : 's'}</Text> : null;
  return (
    <View className="flex-row items-center justify-between px-4 py-3 border-t border-gray-100">
      <Text className="text-sm text-gray-500">Page {page} of {pages} · {total} records</Text>
      <View className="flex-row gap-2">
        <Pressable disabled={page <= 1} onPress={() => onChange(page - 1)} className={`px-3 py-1 rounded-lg border border-gray-200 ${page <= 1 ? 'opacity-40' : ''}`}><Text className="text-sm text-gray-700">Prev</Text></Pressable>
        <Pressable disabled={page >= pages} onPress={() => onChange(page + 1)} className={`px-3 py-1 rounded-lg border border-gray-200 ${page >= pages ? 'opacity-40' : ''}`}><Text className="text-sm text-gray-700">Next</Text></Pressable>
      </View>
    </View>
  );
}
export function Tabs({ tabs, value, onChange }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} className="border-b border-gray-100" contentContainerStyle={{ gap: 4, padding: 8 }}>
      {tabs.map((t) => (
        <Pressable key={t.label} onPress={() => onChange(t.value)} className={`px-3 py-1.5 rounded-lg ${value === t.value ? 'bg-[#D71920]' : ''}`}>
          <Text className={`text-sm font-medium ${value === t.value ? 'text-white' : 'text-gray-600'}`}>{t.label}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}
export const Card = ({ children, className = '' }) => <View className={`bg-white dark:bg-[#121212] rounded-xl border border-gray-100 dark:border-white/10 ${className}`}>{children}</View>;
export const Empty = ({ children }) => <View className="px-4 py-10 items-center">{typeof children === 'string' ? <Text className="text-sm text-gray-500 text-center">{children}</Text> : children}</View>;
export const PageTitle = ({ title, sub }) => (
  <View>
    <Text className="text-2xl font-bold text-gray-900 dark:text-white">{title}</Text>
    {sub ? <Text className="text-sm text-gray-600 dark:text-gray-400 mt-0.5">{sub}</Text> : null}
  </View>
);
export const Input = (props) => <TextInput placeholderTextColor="#9CA3AF" {...props} className={`px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white text-gray-800 ${props.className || ''}`} />;

/** Admin/utils/adminHelpers generateCSV, offered through the share sheet. */
export async function shareCsv(rows, headers, filename) {
  const { shareTextFile } = require('../../services/files');
  const head = headers.map((h) => `"${h.label}"`).join(',');
  const body = rows.map((row) => headers.map((h) => `"${String(h.accessor(row)).replace(/"/g, '""')}"`).join(','));
  await shareTextFile([head, ...body].join('\n'), `${filename}_${new Date().toISOString().split('T')[0]}.csv`);
}
