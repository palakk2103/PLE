import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import LinearGradient from 'react-native-linear-gradient';
import { X, CheckCircle, Send, FileText, Calendar, Briefcase, DollarSign, Paperclip, Search } from 'lucide-react-native';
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
 * quote for a product (or a custom item). Company admins post a company RFQ,
 * employees a direct RFQ to a vendor, other buyers a consumer RFQ, exactly as
 * on the web.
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
  const [customProductName, setCustomProductName] = useState('');
  const [businessName, setBusinessName] = useState(businessProfile?.companyName || '');
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState('');
  const [budgetRange, setBudgetRange] = useState('');
  const [notes, setNotes] = useState('');
  const [attachment, setAttachment] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [vendors, setVendors] = useState([]);
  const [selectedVendorId, setSelectedVendorId] = useState('');
  const [category, setCategory] = useState(product ? (product.categoryName || product.category || 'General') : '');
  const [vendorSearch, setVendorSearch] = useState('');

  useEffect(() => {
    if (!isEmployee || !isOpen) return;
    api.get('/b2b-user/admin/vendors')
      .then((res) => setVendors(res.data?.data?.vendors || res.data?.vendors || []))
      .catch(() => {});
  }, [isEmployee, isOpen]);

  const filteredVendors = useMemo(() => {
    let result = vendors;
    if (category) {
      result = result.filter((v) => Array.isArray(v.categories) && v.categories.some((c) => String(c).toLowerCase() === String(category).toLowerCase()));
    }
    if (vendorSearch) {
      const q = vendorSearch.toLowerCase();
      result = result.filter((v) => v.name?.toLowerCase().includes(q) || v.email?.toLowerCase().includes(q) || v.storeName?.toLowerCase().includes(q));
    }
    return result;
  }, [vendors, category, vendorSearch]);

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
    if (!product && !customProductName.trim()) { toast.error('Please enter the custom product details'); return; }
    if (!businessName.trim()) { toast.error('Please enter business name'); return; }
    setIsSubmitting(true);
    try {
      let attachmentUrl = '';
      if (attachment) {
        const form = new FormData();
        form.append('file', filePart(attachment));
        const up = await api.post('/user/rfq/upload', form);
        attachmentUrl = up.data?.url || up.url || '';
      }
      const common = {
        productId: product ? (product.id || product._id) : undefined,
        customProductName: product ? undefined : customProductName,
        quantity,
        targetPrice,
        requirementDetails: notes,
        expectedDeliveryDate: expectedDeliveryDate || undefined,
        attachment: attachmentUrl,
      };
      if (isEmployee) {
        if (!product && !selectedVendorId) {
          toast.error('Please select a vendor');
          setIsSubmitting(false);
          return;
        }
        await api.post('/b2b-user/employee/direct-rfq', { ...common, vendorId: product ? undefined : selectedVendorId, category });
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

  if (!isOpen) return null;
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
            {product ? (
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
            ) : (
              <View className="gap-4">
                <View>
                  <Label>Requested Custom Product Details / Specifications</Label>
                  <TextField value={customProductName} onChangeText={setCustomProductName} placeholder="e.g. Organic Cotton T-Shirts, Custom Sizes" />
                </View>
                {isEmployee ? (
                  <View>
                    <Label>RFQ Category</Label>
                    <Select value={category} onChange={(v) => { setCategory(v); setSelectedVendorId(''); }} placeholder="Select Category"
                      options={['Electronics', 'Fashion', 'Home & Garden', 'Health & Beauty', 'Industrial', 'General']} />
                  </View>
                ) : null}
              </View>
            )}

            {isEmployee && !product ? (
              <View className="p-4 bg-red-50/50 rounded-xl border border-red-100">
                <Text className="text-xs font-bold text-[#AE020B] mb-2 uppercase tracking-wider">Select Target Vendor</Text>
                <TextField icon={Search} value={vendorSearch} onChangeText={setVendorSearch} placeholder="Search vendors by name or email..." className="mb-3" />
                <ScrollView nestedScrollEnabled style={{ height: 130 }} contentContainerStyle={{ gap: 8 }}>
                  {filteredVendors.length === 0 ? (
                    <View className="py-4 bg-white rounded-lg border border-gray-100"><Text className="text-center text-sm text-gray-500">No matching vendors found for this category or search.</Text></View>
                  ) : filteredVendors.map((v) => (
                    <Pressable key={v._id} onPress={() => setSelectedVendorId(v._id)}
                      className={`p-3 rounded-lg border flex-row items-center justify-between ${selectedVendorId === v._id ? 'border-red-500 bg-red-50' : 'border-gray-200 bg-white'}`}>
                      <View className="flex-1">
                        <Text className="font-bold text-sm text-gray-900">{v.name || v.storeName}</Text>
                        <Text className="text-xs text-gray-500">{v.email}</Text>
                      </View>
                      {selectedVendorId === v._id ? <CheckCircle size={20} color="#EF4444" /> : null}
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            ) : null}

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
