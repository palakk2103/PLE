import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useLocation } from '../../router';
import { Text } from '../../kit/Text';
import { VendorShell } from '../layout/VendorShell';
import { Chips } from '../components/ui';
import { StoreSettings } from './StoreSettings';
import { GstSettings } from './GstSettings';
import { PaymentSettings } from './PaymentSettings';
import { ShippingSettings } from './ShippingSettings';
import { BusinessProfile } from './BusinessProfile';

const TABS = [
  { value: 'store', label: 'Store', component: StoreSettings },
  { value: 'gst', label: 'GST', component: GstSettings },
  { value: 'payment', label: 'Payment', component: PaymentSettings },
  { value: 'shipping', label: 'Shipping', component: ShippingSettings },
  { value: 'business', label: 'Business Profile', component: BusinessProfile },
];

/** The tab a /vendor/settings/<section> URL opens, as on the web. */
function tabFromPath(path) {
  if (path.includes('/gst')) return 'gst';
  if (path.includes('/payment')) return 'payment';
  if (path.includes('/shipping')) return 'shipping';
  if (path.includes('/business')) return 'business';
  return 'store';
}

/** Port of Vendor/pages/Settings: store, GST, payment, shipping and business profile tabs. */
export function VendorSettings() {
  const { pathname } = useLocation();
  const [tab, setTab] = useState(() => tabFromPath(pathname));
  useEffect(() => { setTab(tabFromPath(pathname)); }, [pathname]);
  const Active = (TABS.find((t) => t.value === tab) || TABS[0]).component;

  return (
    <VendorShell title="Settings" back>
      <View>
        <Text className="text-xl font-bold text-gray-900 dark:text-white">Settings</Text>
        <Text className="text-xs text-gray-500 dark:text-gray-400">Configure your vendor store settings</Text>
      </View>
      <Chips options={TABS} value={tab} onChange={setTab} />
      <View className="bg-white dark:bg-[#1A1A1A] rounded-xl p-4 border border-gray-200 dark:border-white/5">
        <Active />
      </View>
    </VendorShell>
  );
}

export default VendorSettings;
