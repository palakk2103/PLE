import { useEffect, useMemo, useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { Inbox, TrendingUp, Clock, DollarSign, PieChart, ShoppingBag, Settings, MessageSquare, CreditCard, Truck, Bell, Save } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { TextField } from '../../kit/form';
import { Spinner } from '../../kit/Spinner';
import { VBarChart } from '../../kit/charts';
import { VendorShell } from '../layout/VendorShell';
import { formatPrice } from '../../shared/utils/helpers';
import { useVendorB2BStore } from '../../modules/Vendor/store/vendorB2BStore';
import { box } from './shared';

const H = ({ icon: Icon, children }) => <View className="flex-row items-center gap-1.5 mb-3"><Icon size={15} color="#C07A3D" /><Text className="text-sm font-bold text-gray-900 dark:text-white">{children}</Text></View>;

/** Port of Vendor/pages/b2b/B2BAnalytics. */
export function VendorB2BAnalytics() {
  const { analytics, fetchAnalytics } = useVendorB2BStore();
  const [loading, setLoading] = useState(true);

  useEffect(() => { fetchAnalytics().finally(() => setLoading(false)); }, [fetchAnalytics]);

  const statuses = useMemo(() => (!analytics ? [] : [
    ['New', analytics.newEnquiries, 'bg-blue-500'], ['Responded', analytics.respondedEnquiries, 'bg-indigo-500'], ['Quoted', analytics.quotedEnquiries, 'bg-amber-500'],
    ['Accepted', analytics.acceptedEnquiries, 'bg-green-500'], ['Rejected', analytics.rejectedEnquiries, 'bg-red-500'], ['Expired', analytics.expiredEnquiries, 'bg-gray-400'],
  ]), [analytics]);

  if (loading || !analytics) {
    return <VendorShell title="B2B Analytics">{loading ? <View className="py-16 items-center"><Spinner size={24} color="#C07A3D" /></View> : <Text className="text-sm text-gray-500 text-center py-10">Analytics are not available right now.</Text>}</VendorShell>;
  }

  const cards = [
    [DollarSign, 'Total Quote Value', formatPrice(analytics.totalQuoteValue), `Avg. quote value: ${formatPrice(analytics.avgQuoteValue)}`, '#16A34A'],
    [TrendingUp, 'Conversion Rate', `${analytics.conversionRate}%`, 'Enquiries quoted that got accepted', '#2563EB'],
    [Clock, 'Avg. Response Time', `${analytics.avgResponseTime} hrs`, 'Target SLA standard: < 24 hours', '#D97706'],
    [Inbox, 'Total Enquiries', String(analytics.totalEnquiries), 'Wholesale inquiries received', '#7C3AED'],
  ];
  const total = analytics.totalEnquiries || 0;

  return (
    <VendorShell title="B2B Analytics">
      <Text className="text-xs text-gray-500">Performance and quotation metrics for wholesale enquiries</Text>
      <View className="flex-row flex-wrap justify-between gap-y-3">
        {cards.map(([Icon, label, value, note, color]) => (
          <View key={label} style={{ width: '48.5%' }} className={`${box} gap-1`}>
            <Icon size={18} color={color} />
            <Text className="text-[11px] font-semibold text-gray-500">{label}</Text>
            <Text className="text-lg font-extrabold text-gray-900 dark:text-white" numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
            <Text className="text-[10px] text-gray-400">{note}</Text>
          </View>
        ))}
      </View>

      <View className={box}>
        <H icon={TrendingUp}>Monthly Enquiry Trend</H>
        <VBarChart data={analytics.monthlyTrend || []} valueKey="count" labelKey="month" colors={['#C07A3D']} />
      </View>

      <View className={box}>
        <H icon={PieChart}>RFQ Status Summary</H>
        <View className="gap-3">
          {statuses.map(([label, value, color]) => {
            const pct = total > 0 ? (value / total) * 100 : 0;
            return (
              <View key={label} className="gap-1">
                <View className="flex-row justify-between">
                  <View className="flex-row items-center gap-1.5"><View className={`w-2 h-2 rounded-full ${color}`} /><Text className="text-xs text-gray-700 dark:text-gray-300">{label}</Text></View>
                  <Text className="text-xs font-semibold text-gray-900 dark:text-white">{value || 0} ({pct.toFixed(0)}%)</Text>
                </View>
                <View className="h-2 rounded-full bg-gray-100 dark:bg-white/10 overflow-hidden"><View className={`h-2 rounded-full ${color}`} style={{ width: `${pct}%` }} /></View>
              </View>
            );
          })}
        </View>
      </View>

      <View className={box}>
        <H icon={ShoppingBag}>Top Demanded Products (RFQ volume)</H>
        {(analytics.topProductsByEnquiry || []).length ? analytics.topProductsByEnquiry.map((p, i) => (
          <View key={i} className={`py-2 flex-row items-center gap-2 ${i ? 'border-t border-gray-100 dark:border-white/5' : ''}`}>
            <View className="flex-1">
              <Text className="text-sm font-semibold text-gray-900 dark:text-white" numberOfLines={1}>{p.name}</Text>
              <Text className="text-[11px] text-gray-500">{p.count} times · {p.totalQty} units</Text>
            </View>
            <View className="px-2 py-0.5 rounded-full bg-orange-100"><Text className="text-[10px] font-bold text-orange-700">High Demand</Text></View>
          </View>
        )) : <Text className="text-xs text-gray-500">No RFQ demand yet.</Text>}
      </View>
    </VendorShell>
  );
}

const Toggle = ({ title, body, value, onChange }) => (
  <Pressable onPress={() => onChange(!value)} className="flex-row items-center gap-3 py-2.5">
    <View className="flex-1"><Text className="text-sm font-semibold text-gray-900 dark:text-white">{title}</Text>{body ? <Text className="text-[11px] text-gray-500 mt-0.5">{body}</Text> : null}</View>
    <Switch value={!!value} onValueChange={onChange} trackColor={{ true: '#D97706' }} />
  </Pressable>
);
const Label = ({ icon: Icon, children }) => <View className="flex-row items-center gap-1 mb-1.5">{Icon ? <Icon size={12} color="#6B7280" /> : null}<Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">{children}</Text></View>;

/** Port of Vendor/pages/b2b/B2BSettings. */
export function VendorB2BSettings() {
  const { settings, fetchSettings, updateSettings } = useVendorB2BStore();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(null);

  useEffect(() => { fetchSettings().finally(() => setLoading(false)); }, [fetchSettings]);
  useEffect(() => {
    if (!settings) return;
    setForm({
      autoResponse: settings.autoResponse || false,
      autoResponseMessage: settings.autoResponseMessage || '',
      defaultPaymentTerms: settings.defaultPaymentTerms || '',
      defaultShippingTerms: settings.defaultShippingTerms || '',
      minimumOrderValue: String(settings.minimumOrderValue || 50000),
      defaultQuoteValidity: String(settings.defaultQuoteValidity || 15),
      notifyOnNewEnquiry: settings.notifyOnNewEnquiry ?? true,
      notifyOnQuoteResponse: settings.notifyOnQuoteResponse ?? true,
      notifyOnEnquiryExpiring: settings.notifyOnEnquiryExpiring ?? true,
    });
  }, [settings]);

  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    if (!form.defaultPaymentTerms.trim() || !form.defaultShippingTerms.trim()) return toast.error('Please fill in the default payment and shipping terms');
    if (!(parseInt(form.defaultQuoteValidity, 10) >= 1)) return toast.error('Quotation validity must be at least 1 day');
    setSaving(true);
    try {
      await updateSettings({ ...form, minimumOrderValue: Number(form.minimumOrderValue) || 0, defaultQuoteValidity: parseInt(form.defaultQuoteValidity, 10) });
      toast.success('B2B settings updated successfully!');
    } catch {
      toast.error('Failed to update settings');
    } finally {
      setSaving(false);
    }
    return null;
  };

  if (loading || !form) return <VendorShell title="B2B Settings"><View className="py-16 items-center"><Spinner size={24} color="#D97706" /></View></VendorShell>;

  return (
    <VendorShell title="B2B Settings">
      <Text className="text-xs text-gray-500">Configure default values and notifications for the RFQ system</Text>

      <View className={`${box} gap-3`}>
        <H icon={Settings}>Core B2B Trading Configuration</H>
        <View>
          <Label>Minimum Order Value for RFQs (INR)</Label>
          <TextField value={form.minimumOrderValue} onChangeText={(v) => set('minimumOrderValue')(v.replace(/\D/g, ''))} keyboardType="number-pad" />
          <Text className="text-[10px] text-gray-400 mt-1">Buyers cannot request quotes for orders below this total estimated target price.</Text>
        </View>
        <View>
          <Label>Default Quotation Validity (Days)</Label>
          <TextField value={form.defaultQuoteValidity} onChangeText={(v) => set('defaultQuoteValidity')(v.replace(/\D/g, ''))} keyboardType="number-pad" />
          <Text className="text-[10px] text-gray-400 mt-1">Standard number of days a submitted quotation remains valid before automatic expiration.</Text>
        </View>
        <View><Label icon={CreditCard}>Default Payment Terms</Label><TextField value={form.defaultPaymentTerms} onChangeText={set('defaultPaymentTerms')} placeholder="e.g. Net 30, COD, 50% advance" /></View>
        <View><Label icon={Truck}>Default Shipping & Delivery Terms</Label><TextField value={form.defaultShippingTerms} onChangeText={set('defaultShippingTerms')} placeholder="e.g. FOB Origin, Free delivery" /></View>
      </View>

      <View className={`${box} gap-2`}>
        <View className="flex-row items-center justify-between">
          <View className="flex-row items-center gap-1.5"><MessageSquare size={15} color="#C07A3D" /><Text className="text-sm font-bold text-gray-900 dark:text-white">Automated Customer Responses</Text></View>
          <Switch value={form.autoResponse} onValueChange={set('autoResponse')} trackColor={{ true: '#D97706' }} />
        </View>
        <Label>Auto-Acknowledgment Message (Sent to buyer immediately upon RFQ)</Label>
        <TextField value={form.autoResponseMessage} onChangeText={set('autoResponseMessage')} multiline editable={form.autoResponse}
          placeholder="Thank you for submitting a Request For Quotation. We will review your product requirement list and submit a custom wholesale quotation shortly." />
        <Text className="text-[10px] text-gray-400">Provides reassurance to corporate buyers that their enquiry is actively being compiled.</Text>
      </View>

      <View className={box}>
        <H icon={Bell}>Wholesale Notification Settings</H>
        <Toggle title="New RFQ Inquiries" body="Get push updates and emails when new B2B inquiries are assigned to you." value={form.notifyOnNewEnquiry} onChange={set('notifyOnNewEnquiry')} />
        <Toggle title="Quote Approvals / Rejections" body="Get real-time updates when buyers accept or reject your quoted prices." value={form.notifyOnQuoteResponse} onChange={set('notifyOnQuoteResponse')} />
        <Toggle title="Quote Expiration Warnings" body="Get alert 48 hours before an outstanding quote validity is set to expire." value={form.notifyOnEnquiryExpiring} onChange={set('notifyOnEnquiryExpiring')} />
      </View>

      <Pressable onPress={save} disabled={saving} className={`h-12 rounded-xl bg-amber-600 flex-row items-center justify-center gap-2 ${saving ? 'opacity-60' : ''}`}>
        {saving ? <Spinner size={15} /> : <Save size={16} color="#FFFFFF" />}<Text className="font-bold text-white">Save B2B Configuration</Text>
      </Pressable>
    </VendorShell>
  );
}

export default VendorB2BAnalytics;
