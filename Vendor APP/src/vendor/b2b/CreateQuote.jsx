import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { FileText, Calendar, CreditCard, Truck, MessageSquare, Paperclip, Upload, Trash2 } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate, useParams } from '../../router';
import { Text } from '../../kit/Text';
import { TextField, pickDocument, filePart } from '../../kit/form';
import { Spinner } from '../../kit/Spinner';
import { VendorShell } from '../layout/VendorShell';
import { Button, Empty } from '../components/ui';
import { formatPrice } from '../../shared/utils/helpers';
import api from '../../shared/utils/api';
import { useVendorB2BStore } from '../../modules/Vendor/store/vendorB2BStore';
import { box } from './shared';

const Label = ({ icon: Icon, children }) => (
  <View className="flex-row items-center gap-1 mb-1.5">{Icon ? <Icon size={12} color="#6B7280" /> : null}<Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">{children}</Text></View>
);
const H = ({ icon: Icon, children }) => <View className="flex-row items-center gap-1.5"><Icon size={15} color="#AE020B" /><Text className="text-sm font-bold text-gray-900 dark:text-white">{children}</Text></View>;

/** Port of Vendor/pages/b2b/B2BCreateQuote: the seller's quotation for an enquiry. */
export function VendorB2BCreateQuote() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { getEnquiryById, createQuote, settings, fetchEnquiries } = useVendorB2BStore();
  const [enquiry, setEnquiry] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [items, setItems] = useState([]);
  const [validityDays, setValidityDays] = useState(String(settings?.defaultQuoteValidity || 15));
  const [paymentTerms, setPaymentTerms] = useState(settings?.defaultPaymentTerms || 'Net 30 days');
  const [shippingTerms, setShippingTerms] = useState(settings?.defaultShippingTerms || 'FOB Origin');
  const [warranty, setWarranty] = useState('12 Months Manufacturer Warranty');
  const [taxDetails, setTaxDetails] = useState('18% GST extra');
  const [attachments, setAttachments] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      let data = getEnquiryById(id);
      if (!data) {
        await fetchEnquiries();
        data = getEnquiryById(id);
      }
      if (!active) return;
      if (data) {
        setEnquiry(data);
        // Each line starts at the buyer's target price and a 7-day delivery.
        setItems((data.products || []).map((p) => ({ name: p.name, sku: p.sku || '', qty: p.qty, unit: p.unit || 'pcs', targetPrice: p.targetPrice, offeredPrice: String(p.targetPrice ?? ''), deliveryDays: '7' })));
      }
      setLoading(false);
    })();
    return () => { active = false; };
  }, [id, getEnquiryById, fetchEnquiries]);

  const setItem = (i, k, v) => setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, [k]: v } : it)));
  const total = items.reduce((s, it) => s + (parseFloat(it.offeredPrice) || 0) * it.qty, 0);
  const days = parseInt(validityDays, 10) || 0;
  const expiry = new Date(Date.now() + days * 86400000);

  const upload = async () => {
    const file = await pickDocument();
    if (!file) return;
    try {
      setUploading(true);
      const form = new FormData();
      form.append('file', filePart(file));
      const res = await api.post('/vendor/rfq/upload', form, { headers: { 'Content-Type': 'multipart/form-data' } });
      const url = res?.data?.url || res?.url || '';
      if (url) {
        setAttachments((prev) => [...prev, url]);
        toast.success('Document uploaded successfully!');
      } else toast.error('Failed to retrieve uploaded file URL');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to upload document');
    } finally {
      setUploading(false);
    }
  };

  const submit = async () => {
    if (items.some((it) => !(parseFloat(it.offeredPrice) > 0))) return toast.error('Offered price must be greater than zero for all items');
    if (!(days >= 1)) return toast.error('Quote validity must be at least 1 day');
    if (![paymentTerms, shippingTerms, warranty, taxDetails].every((v) => v.trim())) return toast.error('Please fill in all quotation terms');
    setSubmitting(true);
    try {
      await createQuote(enquiry.id, {
        items: items.map((it) => ({ name: it.name, sku: it.sku, qty: it.qty, offeredPrice: parseFloat(it.offeredPrice) || 0, deliveryDays: parseInt(it.deliveryDays, 10) || 0 })),
        totalValue: total,
        validUntil: expiry.toISOString(),
        paymentTerms, shippingTerms, warranty, taxDetails, attachments,
        notes,
      });
      toast.success('Quote submitted successfully!');
      navigate(`/vendor/b2b-enquiries/${enquiry.id}`, { replace: true });
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to submit quotation');
    } finally {
      setSubmitting(false);
    }
    return null;
  };

  if (loading) return <VendorShell title="Create Quotation" back><View className="py-16 items-center"><Spinner size={24} color="#AE020B" /><Text className="text-xs text-gray-500 mt-2">Loading details for quote creation...</Text></View></VendorShell>;
  if (!enquiry) {
    return (
      <VendorShell title="Create Quotation" back>
        <Empty title="Enquiry not found"><View className="mt-3"><Button small tone="outline" label="Back to B2B Enquiries" onPress={() => navigate('/vendor/b2b-enquiries')} /></View></Empty>
      </VendorShell>
    );
  }

  return (
    <VendorShell title="Create Quotation" back>
      <Text className="text-xs text-gray-500">Preparing quote for Enquiry #{enquiry.enquiryNumber} ({enquiry.buyer.company})</Text>

      <View className={`${box} gap-3`}>
        <H icon={FileText}>Line Item Quotation Prices</H>
        {items.map((it, i) => (
          <View key={i} className={`gap-2 ${i ? 'pt-3 border-t border-gray-100 dark:border-white/5' : ''}`}>
            <View>
              <Text className="text-sm font-semibold text-gray-900 dark:text-white">{it.name}</Text>
              <Text className="text-[11px] text-gray-400">{it.sku} · {it.qty} {it.unit} · Target {formatPrice(it.targetPrice)}</Text>
            </View>
            <View className="flex-row gap-2">
              <View className="flex-1"><Label>Offered Unit Price (INR)</Label><TextField value={it.offeredPrice} onChangeText={(v) => setItem(i, 'offeredPrice', v)} keyboardType="decimal-pad" /></View>
              <View style={{ width: 120 }}><Label>Est. Delivery (Days)</Label><TextField value={it.deliveryDays} onChangeText={(v) => setItem(i, 'deliveryDays', v.replace(/\D/g, ''))} keyboardType="number-pad" /></View>
            </View>
            <Text className="text-xs text-right text-gray-600 dark:text-gray-400">Subtotal <Text className="text-xs font-bold text-gray-900 dark:text-white">{formatPrice((parseFloat(it.offeredPrice) || 0) * it.qty)}</Text></Text>
          </View>
        ))}
        <View className="flex-row justify-between items-center pt-2 border-t border-gray-200 dark:border-white/10">
          <Text className="text-xs font-semibold text-gray-600 dark:text-gray-400">Total Quotation Value (INR):</Text>
          <Text className="text-base font-extrabold text-[#AE020B]">{formatPrice(total)}</Text>
        </View>
      </View>

      <View className={`${box} gap-3`}>
        <H icon={Truck}>Quotation Terms</H>
        <View>
          <Label icon={Calendar}>Quote Validity (Days)</Label>
          <TextField value={validityDays} onChangeText={(v) => setValidityDays(v.replace(/\D/g, ''))} keyboardType="number-pad" />
          <Text className="text-[10px] text-gray-400 mt-1">Quote will automatically expire on {expiry.toLocaleDateString()}</Text>
        </View>
        <View><Label icon={CreditCard}>Payment Terms</Label><TextField value={paymentTerms} onChangeText={setPaymentTerms} placeholder="e.g. Net 30, 50% advance" /></View>
        <View><Label icon={Truck}>Shipping & Delivery Terms</Label><TextField value={shippingTerms} onChangeText={setShippingTerms} placeholder="e.g. FOB Origin, Free shipping" /></View>
        <View><Label icon={FileText}>Warranty Details</Label><TextField value={warranty} onChangeText={setWarranty} placeholder="e.g. 12 Months Manufacturer Warranty" /></View>
        <View><Label icon={FileText}>Tax & GST Details</Label><TextField value={taxDetails} onChangeText={setTaxDetails} placeholder="e.g. 18% GST extra / inclusive" /></View>
      </View>

      <View className={`${box} gap-3`}>
        <H icon={MessageSquare}>Remarks & Cover Letter</H>
        <Label>Special instructions or notes for the buyer</Label>
        <TextField value={notes} onChangeText={setNotes} multiline placeholder="Write clear, professional remarks about stock availability, warranties, certifications, packaging or discounts..." />
      </View>

      <View className={`${box} gap-3`}>
        <H icon={Paperclip}>Quotation Documents & Attachments</H>
        <Label>Upload Spec Sheet / Quotation PDF (Optional)</Label>
        <Pressable onPress={upload} disabled={uploading} className="self-start flex-row items-center gap-1.5 px-4 h-10 rounded-xl border border-gray-300 dark:border-white/20">
          {uploading ? <Spinner size={14} color="#AE020B" /> : <Upload size={14} color="#374151" />}<Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">{uploading ? 'Uploading...' : 'Upload Document'}</Text>
        </Pressable>
        {attachments.map((url, i) => (
          <View key={i} className="flex-row items-center gap-2 p-2.5 rounded-lg bg-gray-50 dark:bg-white/5">
            <Paperclip size={13} color="#6B7280" /><Text className="text-xs text-gray-700 dark:text-gray-300 flex-1" numberOfLines={1}>{url.split('/').pop()}</Text>
            <Pressable onPress={() => setAttachments((prev) => prev.filter((_, idx) => idx !== i))} hitSlop={8}><Trash2 size={15} color="#DC2626" /></Pressable>
          </View>
        ))}
      </View>

      <View className="flex-row gap-2">
        <Button className="flex-1" tone="outline" label="Cancel" onPress={() => navigate(-1)} />
        <Button className="flex-1" label={submitting ? 'Submitting…' : 'Submit Quotation'} disabled={submitting} onPress={submit} />
      </View>
    </VendorShell>
  );
}

export default VendorB2BCreateQuote;
