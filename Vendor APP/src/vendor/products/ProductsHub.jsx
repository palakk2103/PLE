import { Pressable, View } from 'react-native';
import { Package, Plus, UploadCloud, RefreshCw } from 'lucide-react-native';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { VendorShell } from '../layout/VendorShell';

const ITEMS = [
  { path: '/vendor/products/manage-products', label: 'Manage Products', description: 'View and manage your products', icon: Package, box: 'bg-blue-50 dark:bg-blue-950/30', iconBox: 'bg-blue-600' },
  { path: '/vendor/products/add-product', label: 'Add Product', description: 'Create a new product', icon: Plus, box: 'bg-green-50 dark:bg-green-950/30', iconBox: 'bg-green-600' },
  { path: '/vendor/products/bulk-upload', label: 'Bulk Upload Products', description: 'Bulk upload products via Grid/Excel', icon: UploadCloud, box: 'bg-amber-50 dark:bg-amber-950/30', iconBox: 'bg-amber-600' },
  { path: '/vendor/products/add-product?condition=refurbished', label: 'Add Refurbished Product', description: 'Add refurbished, renewed, or open-box product', icon: RefreshCw, box: 'bg-purple-50 dark:bg-purple-950/30', iconBox: 'bg-purple-600' },
];

/** Port of Vendor/pages/Products: the four product actions as tiles. */
export function VendorProducts() {
  const navigate = useNavigate();
  return (
    <VendorShell title="Products">
      <View>
        <Text className="text-2xl font-bold text-gray-900 dark:text-white">Products</Text>
        <Text className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">Manage your product catalog</Text>
      </View>
      <View className="flex-row flex-wrap justify-between gap-y-3">
        {ITEMS.map((item) => (
          <Pressable
            key={item.path}
            onPress={() => navigate(item.path)}
            style={{ width: '48.5%' }}
            className={`items-center p-4 rounded-2xl border border-gray-100 dark:border-white/5 ${item.box}`}
          >
            <View className={`w-14 h-14 rounded-2xl items-center justify-center mb-3 ${item.iconBox}`}>
              <item.icon size={26} color="#FFFFFF" strokeWidth={2.5} />
            </View>
            <Text className="text-[13px] font-bold text-gray-900 dark:text-white text-center">{item.label}</Text>
            <Text className="text-[11px] text-gray-500 dark:text-gray-400 text-center mt-1">{item.description}</Text>
          </Pressable>
        ))}
      </View>
    </VendorShell>
  );
}

export default VendorProducts;
