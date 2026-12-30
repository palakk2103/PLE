import { useEffect, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import toast from 'react-hot-toast';
import { VendorShell } from '../layout/VendorShell';
import { Text } from '../../kit/Text';
import { Spinner } from '../../kit/Spinner';
import api from '../../shared/utils/api';

export function B2cReturnsAndEvidence() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [orderId, setOrderId] = useState('');
  const [productId, setProductId] = useState('');
  const [zipFileUrl, setZipFileUrl] = useState('');
  const [disputeTargetId, setDisputeTargetId] = useState(null);
  const [disputeReason, setDisputeReason] = useState('');
  const [discrepancyDescription, setDiscrepancyDescription] = useState('');
  const [freshPhotoUrl, setFreshPhotoUrl] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await api.get('/vendor/b2c-returns');
      const data = res?.data?.data || res?.data || {};
      setRequests(data.requests || []);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to load B2C returns');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleUploadZip = async () => {
    if (!orderId.trim() || !productId.trim() || !zipFileUrl.trim()) {
      return toast.error('Order ID, Product ID, and ZIP URL are mandatory.');
    }
    try {
      await api.post(`/vendor/b2c-returns/orders/${orderId.trim()}/pre-dispatch-evidence`, {
        productId: productId.trim(),
        zipFileUrl: zipFileUrl.trim(),
      });
      toast.success('Pre-dispatch ZIP evidence saved.');
      setZipFileUrl('');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to save ZIP');
    }
  };

  const handleConfirmReceipt = async (requestId) => {
    try {
      await api.post(`/vendor/b2c-returns/${requestId}/confirm-receipt`, {});
      toast.success('32-hour dispute window activated.');
      await loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to confirm receipt');
    }
  };

  const handleSubmitDispute = async (requestId) => {
    if (!disputeReason.trim() || !discrepancyDescription.trim() || !freshPhotoUrl.trim()) {
      return toast.error('Reason, description, and fresh photo URL are mandatory.');
    }
    try {
      await api.post(`/vendor/b2c-returns/${requestId}/dispute`, {
        disputeReason: disputeReason.trim(),
        discrepancyDescription: discrepancyDescription.trim(),
        freshPhotos: [freshPhotoUrl.trim()],
      });
      toast.success('Seller dispute submitted.');
      setDisputeTargetId(null);
      setDisputeReason('');
      setDiscrepancyDescription('');
      setFreshPhotoUrl('');
      await loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to submit dispute');
    }
  };

  return (
    <VendorShell title="B2C Returns & 32h Disputes">
      <ScrollView className="flex-1 p-4 space-y-4">
        <View className="bg-white rounded-xl p-4 border border-slate-200 space-y-2">
          <Text className="text-sm font-bold text-slate-900">Pre-Dispatch ZIP Evidence</Text>
          <TextInput value={orderId} onChangeText={setOrderId} placeholder="Order ID" className="border border-slate-300 rounded px-3 py-2 text-xs" />
          <TextInput value={productId} onChangeText={setProductId} placeholder="Product ID" className="border border-slate-300 rounded px-3 py-2 text-xs" />
          <TextInput value={zipFileUrl} onChangeText={setZipFileUrl} placeholder="ZIP File URL" className="border border-slate-300 rounded px-3 py-2 text-xs" />
          <Pressable onPress={handleUploadZip} className="bg-indigo-600 rounded-lg py-2 items-center">
            <Text className="text-white text-xs font-semibold">Upload Pre-Dispatch ZIP</Text>
          </Pressable>
        </View>

        <View className="bg-white rounded-xl p-4 border border-slate-200 space-y-3">
          <Text className="text-sm font-bold text-slate-900">B2C Return Requests</Text>
          {loading ? (
            <Spinner />
          ) : requests.length === 0 ? (
            <Text className="text-xs text-slate-500">No B2C return requests yet.</Text>
          ) : (
            requests.map((req) => (
              <View key={req._id} className="border border-slate-200 rounded-lg p-3 space-y-2">
                <Text className="text-xs font-bold text-slate-900">
                  {req.requestId} — {req.productName} ({req.finalStatus})
                </Text>
                <Text className="text-xs text-slate-600">Reason: {req.reason}</Text>
                {['PLE_APPROVED', 'RETURN_IN_TRANSIT', 'SELLER_RECEIPT_PENDING'].includes(req.finalStatus) && (
                  <Pressable onPress={() => handleConfirmReceipt(req.requestId)} className="bg-emerald-600 rounded py-1.5 items-center">
                    <Text className="text-white text-xs font-semibold">Confirm Receipt (Start 32h Timer)</Text>
                  </Pressable>
                )}
                {req.finalStatus === 'SELLER_DISPUTE_WINDOW_ACTIVE' && req.sellerDisputeStatus === 'NOT_SUBMITTED' && (
                  <Pressable onPress={() => setDisputeTargetId(req.requestId)} className="bg-orange-600 rounded py-1.5 items-center">
                    <Text className="text-white text-xs font-semibold">Raise Dispute</Text>
                  </Pressable>
                )}
                {disputeTargetId === req.requestId && (
                  <View className="space-y-2 pt-2">
                    <TextInput value={disputeReason} onChangeText={setDisputeReason} placeholder="Dispute Reason" className="border border-orange-300 rounded px-2.5 py-1.5 text-xs" />
                    <TextInput value={discrepancyDescription} onChangeText={setDiscrepancyDescription} placeholder="Discrepancy Description" className="border border-orange-300 rounded px-2.5 py-1.5 text-xs" />
                    <TextInput value={freshPhotoUrl} onChangeText={setFreshPhotoUrl} placeholder="Fresh Photo URL (Mandatory)" className="border border-orange-300 rounded px-2.5 py-1.5 text-xs" />
                    <Pressable onPress={() => handleSubmitDispute(req.requestId)} className="bg-orange-600 rounded py-1.5 items-center">
                      <Text className="text-white text-xs font-semibold">Submit 32h Dispute</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </VendorShell>
  );
}

export default B2cReturnsAndEvidence;
