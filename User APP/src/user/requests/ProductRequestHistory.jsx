import { useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { ArrowLeft, Plus, Inbox, ChevronRight, Calendar, Clock } from 'lucide-react-native';
import { useLocation, useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, Img } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import { Select } from '../../kit/form';
import api from '../../shared/utils/api';

const STATUS_OPTIONS = [
  ['All', 'All Statuses'], ['Submitted', 'Submitted'], ['Vendor Window Open', 'Vendor Window Open'], ['Vendor Accepted', 'Vendor Accepted'],
  ['Quotation Submitted', 'Quotation Received'], ['Quotation Approved', 'Quotation Approved'], ['Under Review', 'Under Review'],
  ['Vendor Sourcing', 'Vendor Sourcing'], ['Final Proposal', 'Proposal Ready'], ['Customer Approved', 'Awaiting Seller Confirmation'], ['Transaction Confirmed', 'Deal Confirmed'], ['Disputed', 'Disputed'], ['Confirmed', 'Confirmed'], ['Completed', 'Completed'],
  ['Rejected', 'Rejected'], ['Vendor Window Expired', 'Window Expired'], ['Cancelled', 'Cancelled'],
].map(([value, label]) => ({ value, label }));
const TYPE_OPTIONS = [{ value: 'All', label: 'All Types' }, { value: 'GENERAL', label: 'General Requests' }, { value: 'SHOP_SPECIFIC', label: 'Shop Requests' }];
export const REQUEST_STATUS_STYLE = {
  Submitted: ['bg-blue-50 border-blue-200', 'text-blue-700'],
  'Under Review': ['bg-yellow-50 border-yellow-200', 'text-yellow-700'],
  'Vendor Sourcing': ['bg-purple-50 border-purple-200', 'text-purple-700'],
  'Vendor Window Open': ['bg-orange-50 border-orange-200', 'text-orange-700'],
  'Vendor Accepted': ['bg-blue-50 border-blue-200', 'text-blue-700'],
  'Quotation Submitted': ['bg-indigo-50 border-indigo-200', 'text-indigo-700'],
  'Quotation Approved': ['bg-emerald-50 border-emerald-200', 'text-emerald-700'],
  'Final Proposal': ['bg-indigo-50 border-indigo-200', 'text-indigo-700'],
  Confirmed: ['bg-emerald-50 border-emerald-200', 'text-emerald-700'],
  'Customer Approved': ['bg-amber-50 border-amber-200', 'text-amber-700'],
  'Transaction Confirmed': ['bg-emerald-50 border-emerald-200', 'text-emerald-700'],
  Disputed: ['bg-red-50 border-red-200', 'text-red-700'],
  Accepted: ['bg-green-50 border-green-200', 'text-green-700'],
  Completed: ['bg-emerald-50 border-emerald-200', 'text-emerald-700'],
  Rejected: ['bg-red-50 border-red-200', 'text-red-700'],
  'Vendor Window Expired': ['bg-red-50 border-red-200', 'text-red-700'],
  'Fulfillment Window Expired': ['bg-red-50 border-red-200', 'text-red-700'],
};

/** Port of UserApp/pages/ProductRequestHistory.jsx (also mounted under /b2b-dashboard/product-requests). */
export function ProductRequestHistory() {
  const navigate = useNavigate();
  const location = useLocation();
  const isB2B = String(location.pathname || '').startsWith('/b2b-dashboard');
  const base = isB2B ? '/b2b-dashboard/product-requests' : '/product-requests';
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [status, setStatus] = useState('All');
  const [type, setType] = useState('All');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const fetchRequests = async () => {
    try {
      const params = { page, limit: 10 };
      if (status !== 'All') params.status = status;
      if (type !== 'All') params.type = type;
      const response = await api.get('/user/product-requests', { params });
      if (response.success || response.statusCode === 200) {
        const payload = response.data;
        const raw = Array.isArray(payload) ? payload : (payload?.requests || []);
        setRequests(raw.map((r) => ({ ...r, id: r.requestId, date: r.createdAt })));
        setTotalPages(payload?.pagination?.pages || 1);
      }
    } catch { /* list stays */ } finally { setLoading(false); }
  };
  useEffect(() => { setLoading(true); fetchRequests(); }, [status, type, page]); // eslint-disable-line react-hooks/exhaustive-deps
  const refresh = async () => { setRefreshing(true); await fetchRequests(); setRefreshing(false); };

  const switchToRfqs = () => {
    const b2bToken = sessionStorage.getItem('b2bAdminToken') || localStorage.getItem('b2bAdminToken');
    navigate(isB2B || b2bToken ? '/b2b-dashboard/rfqs' : '/rfqs');
  };

  const renderItem = ({ item: req }) => {
    const [box, text] = REQUEST_STATUS_STYLE[req.status] || ['bg-gray-50 border-gray-200', 'text-gray-700'];
    return (
      <Pressable onPress={() => navigate(`${base}/${req.id}`)} className="bg-white dark:bg-zinc-900 rounded-2xl p-4 border border-gray-100 dark:border-zinc-800 mb-3 flex-row items-center gap-3">
        {req.image ? (
          <View className="w-16 h-16 rounded-xl overflow-hidden bg-gray-50"><Img src={req.image} className="w-full h-full" /></View>
        ) : (
          <View className="w-16 h-16 rounded-xl bg-indigo-50 items-center justify-center border border-indigo-100"><Text className="text-indigo-600 font-black text-xl">{req.productName?.charAt(0).toUpperCase() || 'P'}</Text></View>
        )}
        <View className="flex-1">
          <View className="flex-row items-center gap-2 flex-wrap mb-1">
            <Text className="text-xs text-gray-400 font-mono">{req.id}</Text>
            <View className={`px-2 py-0.5 rounded-full border ${box}`}><Text className={`text-[10px] uppercase tracking-wider font-extrabold ${text}`}>{req.status}</Text></View>
          </View>
          <Text className="font-extrabold text-gray-800 dark:text-white text-base" numberOfLines={1}>{req.productName}</Text>
          {req.requestType === 'SHOP_SPECIFIC' && req.targetEntityId ? (
            <View className="mt-1 self-start bg-gray-50 border border-gray-100 rounded-lg px-2 py-0.5"><Text className="text-[10px] font-bold text-indigo-700">Shop: {req.targetEntityId.storeName || req.targetEntityId.name}</Text></View>
          ) : null}
          <View className="flex-row items-center gap-3 mt-1 flex-wrap">
            <View className="flex-row items-center gap-1"><Calendar size={11} color="#6B7280" /><Text className="text-xs text-gray-500">{new Date(req.date).toLocaleDateString()}</Text></View>
            <View className="flex-row items-center gap-1"><Clock size={11} color="#6B7280" /><Text className="text-xs text-gray-500">Qty: {req.quantity}</Text></View>
            <Text className="text-xs text-gray-500">Budget: ₹{req.expectedBudget}</Text>
          </View>
        </View>
        <ChevronRight size={20} color="#9CA3AF" />
      </Pressable>
    );
  };

  return (
    <Screen className="bg-gray-50 dark:bg-black" top={!isB2B}>
      <FlatList
        data={loading ? [] : requests}
        keyExtractor={(r) => String(r.id)}
        renderItem={renderItem}
        contentContainerStyle={{ padding: 16, paddingBottom: 48 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={['#4F46E5']} />}
        ListHeaderComponent={(
          <View className="mb-5 gap-4">
            <View className="flex-row items-center gap-3">
              {!isB2B ? <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full bg-white border border-gray-200"><ArrowLeft size={20} color="#374151" /></Pressable> : null}
              <View className="flex-1">
                <Text className="text-2xl font-black text-gray-800 dark:text-white">Product Sourcing Requests</Text>
                <Text className="text-xs text-gray-500">Track and manage custom or bulk product requests</Text>
              </View>
            </View>
            <View className="flex-row gap-2">
              <Pressable onPress={switchToRfqs} className="flex-1 items-center px-3.5 py-2.5 bg-amber-50 border border-amber-200 rounded-xl"><Text className="text-amber-700 font-bold text-xs">Switch to RFQs →</Text></Pressable>
              <Pressable onPress={() => navigate(`${base}/new`)} className="flex-1 flex-row items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 rounded-xl"><Plus size={16} color="#FFFFFF" /><Text className="text-white font-bold text-xs">New Request</Text></Pressable>
            </View>
            <View className="bg-white dark:bg-zinc-900 p-3 rounded-2xl border border-gray-100 gap-3">
              <View className="flex-row items-center gap-2"><Text className="text-xs font-bold text-gray-500 uppercase tracking-wider w-14">Status:</Text><View className="flex-1"><Select value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={STATUS_OPTIONS} title="Status" /></View></View>
              <View className="flex-row items-center gap-2"><Text className="text-xs font-bold text-gray-500 uppercase tracking-wider w-14">Type:</Text><View className="flex-1"><Select value={type} onChange={(v) => { setType(v); setPage(1); }} options={TYPE_OPTIONS} title="Type" /></View></View>
            </View>
          </View>
        )}
        ListEmptyComponent={loading ? (
          <View className="items-center py-20"><Spinner size={32} color="#4F46E5" /><Text className="text-gray-500 font-semibold mt-4">Loading requests...</Text></View>
        ) : (
          <View className="bg-white dark:bg-zinc-900 rounded-3xl p-10 border border-gray-100 items-center">
            <Inbox size={56} color="#D1D5DB" />
            <Text className="text-lg font-bold text-gray-800 dark:text-white mt-4">No requests found</Text>
            <Text className="text-sm text-gray-500 mt-1 mb-6 text-center">You haven&apos;t requested any custom or unavailable products yet.</Text>
            <Pressable onPress={() => navigate(`${base}/new`)} className="px-6 py-2.5 bg-indigo-600 rounded-xl"><Text className="text-white font-bold text-sm">Create Request</Text></Pressable>
          </View>
        )}
        ListFooterComponent={!loading && totalPages > 1 ? (
          <View className="flex-row items-center justify-center gap-2 mt-6">
            <Pressable disabled={page === 1} onPress={() => setPage((p) => Math.max(1, p - 1))} className={`px-3 py-1.5 bg-white border border-gray-200 rounded-xl ${page === 1 ? 'opacity-50' : ''}`}><Text className="text-xs font-bold text-gray-700">Previous</Text></Pressable>
            <Text className="text-xs font-semibold text-gray-600">Page {page} of {totalPages}</Text>
            <Pressable disabled={page === totalPages} onPress={() => setPage((p) => Math.min(totalPages, p + 1))} className={`px-3 py-1.5 bg-white border border-gray-200 rounded-xl ${page === totalPages ? 'opacity-50' : ''}`}><Text className="text-xs font-bold text-gray-700">Next</Text></Pressable>
          </View>
        ) : null}
      />
    </Screen>
  );
}

export default ProductRequestHistory;
