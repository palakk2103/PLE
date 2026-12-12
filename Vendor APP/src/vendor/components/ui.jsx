import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '../../kit/Text';
import { Img } from '../../kit/web';
import { formatPrice } from '../../shared/utils/helpers';

/**
 * Small pieces shared by the vendor screens. NativeWind needs whole class
 * names, so colour variants are spelled out per tone instead of built from
 * strings.
 */

export const money = (v) => formatPrice(Number(v) || 0);

export const fmtDate = (v, opts) => {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-IN', opts || { day: 'numeric', month: 'short', year: 'numeric' });
};

export const fmtDateTime = (v) => {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

export const humanize = (s) => String(s || '').replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

/** White card with an optional title row. */
export function Card({ title, subtitle, action, onAction, children, className = '' }) {
  return (
    <View className={`bg-white dark:bg-[#1A1A1A] rounded-xl p-4 border border-gray-200 dark:border-white/5 ${className}`}>
      {title ? (
        <View className="flex-row items-start justify-between mb-3 gap-2">
          <View className="flex-1 min-w-0">
            <Text className="text-[15px] font-bold text-gray-800 dark:text-white">{title}</Text>
            {subtitle ? <Text className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{subtitle}</Text> : null}
          </View>
          {action ? (
            <Pressable onPress={onAction} hitSlop={8}>
              <Text className="text-xs font-semibold text-[#AE020B]">{action}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

const TONES = {
  green: { box: 'bg-green-100 dark:bg-green-900/40', text: 'text-green-700 dark:text-green-300' },
  yellow: { box: 'bg-yellow-100 dark:bg-yellow-900/40', text: 'text-yellow-700 dark:text-yellow-300' },
  blue: { box: 'bg-blue-100 dark:bg-blue-900/40', text: 'text-blue-700 dark:text-blue-300' },
  red: { box: 'bg-red-100 dark:bg-red-900/40', text: 'text-red-700 dark:text-red-300' },
  gray: { box: 'bg-gray-100 dark:bg-white/10', text: 'text-gray-700 dark:text-gray-300' },
  purple: { box: 'bg-purple-100 dark:bg-purple-900/40', text: 'text-purple-700 dark:text-purple-300' },
  orange: { box: 'bg-orange-100 dark:bg-orange-900/40', text: 'text-orange-700 dark:text-orange-300' },
  indigo: { box: 'bg-indigo-100 dark:bg-indigo-900/40', text: 'text-indigo-700 dark:text-indigo-300' },
};

/** Which tone an order / payment / request status reads as. */
export function statusTone(status) {
  const s = String(status || '').toLowerCase();
  if (['delivered', 'completed', 'approved', 'active', 'paid', 'success', 'resolved', 'accepted', 'in_stock', 'credited', 'settled'].includes(s)) return 'green';
  if (['pending', 'awaiting', 'requested', 'low_stock', 'on_hold', 'under_review', 'open'].includes(s)) return 'yellow';
  if (['cancelled', 'canceled', 'rejected', 'failed', 'refunded', 'out_of_stock', 'closed', 'debited', 'expired'].includes(s)) return 'red';
  if (['shipped', 'in_transit', 'out_for_delivery'].includes(s)) return 'purple';
  if (['processing', 'confirmed', 'packed', 'ready_to_ship', 'in_progress', 'quoted'].includes(s)) return 'blue';
  return 'gray';
}

export function Pill({ label, tone, className = '' }) {
  const t = TONES[tone || statusTone(label)] || TONES.gray;
  return (
    <View className={`px-2 py-0.5 rounded-full self-start ${t.box} ${className}`}>
      <Text className={`text-[10px] font-bold ${t.text}`}>{humanize(label)}</Text>
    </View>
  );
}

/** Horizontally scrolling chip filter (status tabs etc.). */
export function Chips({ options, value, onChange, className = '' }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 pr-2" className={className}>
      {options.map((o) => {
        const v = typeof o === 'string' ? o : o.value;
        const label = typeof o === 'string' ? humanize(o) : o.label;
        const active = v === value;
        return (
          <Pressable
            key={v}
            onPress={() => onChange(v)}
            className={`px-3.5 h-8 rounded-full items-center justify-center border ${active ? 'bg-[#AE020B] border-[#AE020B]' : 'bg-white dark:bg-[#1A1A1A] border-gray-200 dark:border-white/10'}`}
          >
            <Text className={`text-xs font-semibold ${active ? 'text-white' : 'text-gray-700 dark:text-gray-300'}`}>{label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Product thumbnail with a neutral fallback. */
export function Thumb({ src, size = 44, rounded = 8 }) {
  return (
    <View style={{ width: size, height: size, borderRadius: rounded }} className="bg-gray-100 dark:bg-white/10 overflow-hidden">
      {src ? <Img src={src} style={{ width: size, height: size }} /> : null}
    </View>
  );
}

export function Empty({ title = 'Nothing here yet', body, children }) {
  return (
    <View className="items-center py-10 px-6">
      <Text className="text-sm font-bold text-gray-700 dark:text-gray-200 text-center">{title}</Text>
      {body ? <Text className="text-xs text-gray-500 dark:text-gray-400 text-center mt-1">{body}</Text> : null}
      {children}
    </View>
  );
}

/** Primary button. */
export function Button({ label, onPress, disabled, tone = 'primary', icon: Icon, className = '', small }) {
  const box = {
    primary: 'bg-[#AE020B]',
    green: 'bg-green-600',
    red: 'bg-red-600',
    purple: 'bg-purple-600',
    amber: 'bg-amber-600',
    gray: 'bg-gray-100 dark:bg-white/10',
    outline: 'bg-white dark:bg-transparent border border-gray-300 dark:border-white/20',
  }[tone];
  const text = tone === 'gray' || tone === 'outline' ? 'text-gray-800 dark:text-gray-100' : 'text-white';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      className={`${small ? 'h-9 px-3' : 'h-11 px-4'} rounded-xl flex-row items-center justify-center gap-2 ${box} ${disabled ? 'opacity-50' : ''} ${className}`}
      accessibilityRole="button"
    >
      {Icon ? <Icon size={small ? 14 : 16} color={tone === 'gray' || tone === 'outline' ? '#374151' : '#FFFFFF'} /> : null}
      <Text className={`font-bold ${small ? 'text-xs' : 'text-sm'} ${text}`}>{label}</Text>
    </Pressable>
  );
}

/** The web's ExportButton: the rows as a CSV file, through the share sheet. */
export async function shareCsv(rows, headers, filename) {
  const { shareTextFile } = require('../../services/files');
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = headers.map((h) => cell(h.label)).join(',');
  const body = rows.map((row) => headers.map((h) => cell(h.accessor(row))).join(','));
  await shareTextFile([head, ...body].join('\n'), `${filename}_${new Date().toISOString().split('T')[0]}.csv`);
}

/** Previous / Page x of y / Next, for server-paginated lists. */
export function Pager({ page, pages, onChange, note }) {
  if (!pages || pages <= 1) return note ? <Text className="text-[11px] text-gray-400 text-center">{note}</Text> : null;
  return (
    <View className="gap-1.5 items-center py-2">
      {note ? <Text className="text-[11px] text-gray-400">{note}</Text> : null}
      <View className="flex-row items-center gap-3">
        <Pressable disabled={page <= 1} onPress={() => onChange(page - 1)} className={`px-4 h-9 rounded-lg border border-gray-300 dark:border-white/20 justify-center ${page <= 1 ? 'opacity-40' : ''}`}>
          <Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">Previous</Text>
        </Pressable>
        <Text className="text-xs text-gray-500">Page {page} / {pages}</Text>
        <Pressable disabled={page >= pages} onPress={() => onChange(page + 1)} className={`px-4 h-9 rounded-lg border border-gray-300 dark:border-white/20 justify-center ${page >= pages ? 'opacity-40' : ''}`}>
          <Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">Next</Text>
        </Pressable>
      </View>
    </View>
  );
}
