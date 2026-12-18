import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import LinearGradient from 'react-native-linear-gradient';
import { X, Send, FileText, Calendar, Briefcase, DollarSign, Paperclip } from 'lucide-react-native';
import toast from 'react-hot-toast';
import api from '../../shared/utils/api';
import { unitLabel } from '../../shared/utils/helpers';
import { useAuthStore } from '../../shared/store/authStore';
import { useB2BAdminStore } from '../../modules/B2BAdmin/store/b2bAdminStore';
import { useBusinessBuyer } from '../../modules/UserApp/hooks/useBusinessBuyer';
import { Text } from '../../kit/Text';
import { DateInput } from '../../kit/DateInput';
import { TextField, Select, pickDocument, filePart } from '../../kit/form';

const Label = ({ icon: Icon, children, className = '' }) => (
  <View className={`flex-row items-center gap-1 mb-1.5 ${className}`}>
    {Icon ? <Icon size={13} color="#374151" /> : null}
    <Text className="text-xs font-bold text-gray-700 uppercase tracking-wider">{children}</Text>
  </View>
);

/**
 * Port of UserApp/components/B2B/B2BRequestQuoteModal.jsx: request a wholesale
 * quote for a listed product. The server routes it to the product's seller.
 * Unlisted items go through Source Now, exactly as on the web.
 */
export function B2BRequestQuoteModal({ isOpen, onClose, product }) {
  const { businessProfile, getWholesaleSpecs } = useBusinessBuyer();
  const { user } = useAuthStore();
  const { adminProfile } = useB2BAdminStore();
  const activeUser = adminProfile || user;
  const isEmployee = activeUser?.role === 'b2bEmployee' || activeUser?.role === 'employee' || activeUser?.isEmployee;
  const isAdmin = activeUser?.role === 'b2bAdmin';
  const specs = product ? getWholesaleSpecs(product.id, product.price) : { moq: 1, tiers: [] };

  const [quantity, setQuantity] = useState(product ? specs.moq : 1);
  const [targetPrice, setTargetPrice] = useState(product ? Math.round(specs.tiers[2]?.price || product.price * 0.6) : 100);
  const [businessName, setBusinessName] = useState(businessProfile?.companyName || '');
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState('');
  const [budgetRange, setBudgetRange] = useState('');
  const [notes, setNotes] = useState('');
  const [attachment, setAttachment] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [category] = useState(product ? (product.categoryName || product.category || 'General') : '');
  const pickAttachment = async () => {
    try {
      const f = await pickDocument(['application/pdf', 'image/*']);
      if (f) setAttachment(f);
    } catch { /* ignore */ }
  };

  const handleSubmit = async () => {
    if (product && quantity < specs.moq) {
      toast.error(`Quantity cannot be lower than MOQ (${specs.moq} ${unitLabel(product.unit, true)})`);
      return;
    }
    if (!businessName.trim()) { toast.error('Please enter business name'); return; }
    setIsSubmitting(true);
    try {
      let attachmentUrl = '';
      if (attachment) {
        const form = new FormData();
        form.append('file', filePart(attachment));
        const up = await api.post('/user/rfq/upload?private=1', form);
        attachmentUrl = up.data?.url || up.url || '';
      }
      const common = {
        productId: product.id || product._id,
        quantity,
        targetPrice,
        requirementDetails: notes,
        expectedDeliveryDate: expectedDeliveryDate || undefined,
        attachment: attachmentUrl,
      };
      if (isEmployee) {
        await api.post('/b2b-user/employee/direct-rfq', { ...common, category });
      } else if (isAdmin) {
        await api.post('/b2b-user/admin/rfq', { ...common, status: 'Submitted' });
      } else {
        await api.post('/user/rfq', common);
      }
      toast.success('Wholesale quote request (RFQ) sent successfully!');
      onClose();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to submit RFQ');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen || !product) return null;
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View className="flex-1 bg-black/50 justify-center p-4">
        <View className="bg-white rounded-2xl overflow-hidden" style={{ maxHeight: '90%' }}>
          <LinearGradient colors={['#AE020B', '#7B0A0A']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ paddingHorizontal: 24, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View className="flex-row items-center gap-2">
              <FileText size={20} color="#FEE2E2" />
              <Text className="font-bold text-lg text-white">Request Wholesale Quote</Text>
            </View>
            <Pressable onPress={onClose} className="p-1.5 rounded-lg"><X size={20} color="#FEE2E2" /></Pressable>
          </LinearGradient>
          <KeyboardAwareScrollView bottomOffset={20} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 24, gap: 16 }}>
              <View className="bg-gray-50 p-3 rounded-xl border border-gray-100 gap-3">
                <View>
                  <Text className="text-[10px] text-gray-500 font-bold uppercase tracking-wider mb-1">Product</Text>
                  <Text numberOfLines={1} className="font-bold text-gray-900">{product.name}</Text>
                  <Text className="text-xs text-gray-500 mt-0.5">
                    Retail Price: ₹{product.price} / {unitLabel(product.unit)} | B2B MOQ: {specs.moq} {unitLabel(product.unit, true)}
                  </Text>
                </View>
                {isEmployee ? (
                  <View>
                    <Text className="text-[10px] text-gray-500 font-bold uppercase tracking-wider mb-1">Category (Prefilled)</Text>
                    <View className="bg-gray-100 border border-gray-200 rounded-xl px-3 py-1.5"><Text className="text-sm font-bold text-gray-500">{category}</Text></View>
                  </View>
                ) : null}
              </View>

            <View className="flex-row gap-4">
              <View className="flex-1">
                <Label>RFQ Quantity</Label>
                <TextField value={String(quantity)} onChangeText={(t) => setQuantity(parseInt(t, 10) || 0)} keyboardType="number-pad" />
              </View>
              <View className="flex-1">
                <Label>Target Price (₹)</Label>
                <TextField value={String(targetPrice)} onChangeText={(t) => setTargetPrice(parseInt(t, 10) || 0)} keyboardType="number-pad" />
              </View>
            </View>
            <View>
              <Label icon={Briefcase}>Business Name</Label>
              <TextField value={businessName} onChangeText={setBusinessName} placeholder="Your business name" />
            </View>
            <View className="flex-row gap-4">
              <View className="flex-1">
                <Label icon={Calendar}>Expected Date</Label>
                <DateInput value={expectedDeliveryDate} onChange={setExpectedDeliveryDate} min={new Date().toISOString().slice(0, 10)} className="border-2 border-gray-200 rounded-xl px-3 py-3" />
              </View>
              <View className="flex-1">
                <Label icon={DollarSign}>Budget Range</Label>
                <Select value={budgetRange} onChange={setBudgetRange} placeholder="Select Range" options={['₹10k - ₹50k', '₹50k - ₹2L', '₹2L - ₹10L', '₹10L+']} />
              </View>
            </View>
            <View>
              <Label>Requirement Notes</Label>
              <TextField multiline value={notes} onChangeText={setNotes} placeholder="Specify packaging requirements, branding requests, custom sizes, or delivery dates..." />
            </View>
            <View>
              <Label icon={Paperclip}>Upload Attachment (Optional)</Label>
              <Pressable onPress={pickAttachment} className="border-2 border-dashed border-gray-300 rounded-xl px-3 py-3">
                <Text numberOfLines={1} className="text-sm text-gray-600">{attachment ? attachment.name : 'Choose a PDF or image'}</Text>
              </Pressable>
            </View>
            <View className="pt-2 flex-row items-center justify-end gap-3">
              <Pressable onPress={onClose} className="px-4 py-2.5 rounded-xl border border-gray-300"><Text className="text-sm font-semibold text-gray-700">Cancel</Text></Pressable>
              <Pressable onPress={handleSubmit} disabled={isSubmitting} className={`px-5 py-2.5 rounded-xl bg-[#AE020B] flex-row items-center gap-2 ${isSubmitting ? 'opacity-50' : ''}`}>
                {isSubmitting ? null : <Send size={14} color="#FFFFFF" />}
                <Text className="text-white text-sm font-semibold">{isSubmitting ? 'Sending RFQ...' : 'Submit RFQ'}</Text>
              </Pressable>
            </View>
          </KeyboardAwareScrollView>
        </View>
      </View>
    </Modal>
  );
}

export default B2BRequestQuoteModal;
