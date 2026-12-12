import { useEffect, useMemo } from 'react';
import { Pressable, View } from 'react-native';
import { FileText, Calendar, CreditCard, Truck, MessageSquare, CheckCircle, XCircle, ExternalLink, Shield, Paperclip } from 'lucide-react-native';
import { Linking } from 'react-native';
import { useNavigate, useParams } from '../../router';
import { Text } from '../../kit/Text';
import { Spinner } from '../../kit/Spinner';
import { VendorShell } from '../layout/VendorShell';
import { Button, Empty } from '../components/ui';
import { formatPrice } from '../../shared/utils/helpers';
import { getDownloadUrl } from '../../shared/utils/documentUrl';
import { useVendorB2BStore } from '../../modules/Vendor/store/vendorB2BStore';
import { Tag, box } from './shared';

const outcomeTag = { accepted: ['', 'bg-green-100', 'text-green-700'], rejected: ['', 'bg-red-100', 'text-red-700'], pending: ['', 'bg-amber-100', 'text-amber-700'] };
const H = ({ icon: Icon, children }) => <View className="flex-row items-center gap-1.5 mb-2"><Icon size={15} color="#AE020B" /><Text className="text-sm font-bold text-gray-900 dark:text-white">{children}</Text></View>;
const KV = ({ k, v, icon: Icon }) => (
  <View className="py-1.5">
    <Text className="text-[10px] font-bold uppercase text-gray-400">{k}</Text>
    <View className="flex-row items-center gap-1.5 mt-0.5">{Icon ? <Icon size={13} color="#6B7280" /> : null}<Text className="text-sm text-gray-800 dark:text-gray-200 flex-1">{v}</Text></View>
  </View>
);

/** Port of Vendor/pages/b2b/B2BQuoteDetail: one quotation the seller sent. */
export function VendorB2BQuoteDetail() {
  const { id, quoteId } = useParams();
  const navigate = useNavigate();
  const { enquiries, fetchEnquiries, isLoading } = useVendorB2BStore();

  // On a direct link the store is still empty, so load it.
  useEffect(() => { if (id && !enquiries.some((e) => e.id === id)) fetchEnquiries(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const enquiry = useMemo(() => enquiries.find((e) => e.id === id) || null, [enquiries, id]);
  const quote = useMemo(() => enquiry?.quotes?.find((q) => q.id === quoteId) || null, [enquiry, quoteId]);

  if (isLoading && !quote) return <VendorShell title="Quotation" back><View className="py-16 items-center"><Spinner size={24} color="#AE020B" /><Text className="text-xs text-gray-500 mt-2">Loading quotation details...</Text></View></VendorShell>;
  if (!enquiry || !quote) {
    return (
      <VendorShell title="Quotation" back>
        <Empty title="Quote not found"><View className="mt-3"><Button small tone="outline" label="Back to Enquiry" onPress={() => navigate(`/vendor/b2b-enquiries/${id}`)} /></View></Empty>
      </VendorShell>
    );
  }

  const daysLeft = Math.max(0, Math.ceil((new Date(quote.validUntil) - new Date()) / 86400000));
  const b = enquiry.buyer;

  return (
    <VendorShell title={`Quotation #${String(quote.id).slice(-8)}`} back>
      <View className={`${box} gap-2`}>
        <View className="flex-row items-start justify-between gap-2">
          <Text className="text-xs font-mono text-gray-500 flex-1" numberOfLines={1}>#{quote.id}</Text>
          <Tag map={outcomeTag} value={quote.outcome} label={quote.statusLabel} />
        </View>
        <Pressable onPress={() => navigate(`/vendor/b2b-enquiries/${enquiry.id}`)} className="flex-row items-center gap-1">
          <Text className="text-xs text-gray-500">Linked Enquiry:</Text><Text className="text-xs font-bold text-blue-600">#{enquiry.enquiryNumber}</Text><ExternalLink size={11} color="#2563EB" />
        </Pressable>
        <Text className="text-xs text-gray-500">Company: {b.company}</Text>
        <Text className="text-[11px] text-gray-400">Created on: {new Date(quote.createdAt).toLocaleString()}</Text>
      </View>

      <View className={box}>
        <H icon={FileText}>Quotation Pricing Details</H>
        {quote.items.map((it, i) => (
          <View key={i} className={`py-2 gap-1 ${i ? 'border-t border-gray-100 dark:border-white/5' : ''}`}>
            <Text className="text-sm font-semibold text-gray-900 dark:text-white">{it.name}</Text>
            <Text className="text-[11px] text-gray-400">{it.sku}</Text>
            <View className="flex-row justify-between">
              <Text className="text-xs text-gray-600 dark:text-gray-400">{it.qty} pcs × {formatPrice(it.offeredPrice)} · {it.deliveryDays} Days</Text>
              <Text className="text-xs font-bold text-gray-900 dark:text-white">{formatPrice(it.offeredPrice * it.qty)}</Text>
            </View>
          </View>
        ))}
        <View className="flex-row justify-between pt-2 mt-1 border-t border-gray-200 dark:border-white/10">
          <Text className="text-xs font-semibold text-gray-600 dark:text-gray-400">Total Quotation Value:</Text>
          <Text className="text-base font-extrabold text-[#AE020B]">{formatPrice(quote.totalValue)}</Text>
        </View>
      </View>

      <View className={box}>
        <H icon={Truck}>Quotation Terms</H>
        <KV k="Valid Until" icon={Calendar} v={`${new Date(quote.validUntil).toLocaleDateString()} (${daysLeft} days remaining)`} />
        <KV k="Payment Terms" icon={CreditCard} v={quote.paymentTerms} />
        <KV k="Shipping & Delivery" icon={Truck} v={quote.shippingTerms} />
        {quote.warranty ? <KV k="Warranty" icon={Shield} v={quote.warranty} /> : null}
        {quote.taxDetails ? <KV k="Tax & GST" icon={FileText} v={quote.taxDetails} /> : null}
      </View>

      <View className={box}>
        <H icon={MessageSquare}>Remarks & Cover Letter</H>
        <Text className="text-sm text-gray-700 dark:text-gray-300 leading-5">{quote.notes || 'No custom remarks attached to this quotation.'}</Text>
        {(quote.attachments || []).map((url, i) => (
          <Pressable key={i} onPress={() => Linking.openURL(getDownloadUrl(url))} className="flex-row items-center gap-1.5 mt-2"><Paperclip size={13} color="#2563EB" /><Text className="text-xs font-semibold text-blue-600 flex-1" numberOfLines={1}>{String(url).split('/').pop()}</Text></Pressable>
        ))}
      </View>

      {quote.outcome !== 'pending' ? (
        <View className={`${box} items-center gap-1.5`}>
          <Text className="self-start text-sm font-bold text-gray-900 dark:text-white mb-1">Buyer Feedback</Text>
          {quote.outcome === 'accepted' ? (
            <>
              <CheckCircle size={30} color="#16A34A" />
              <Text className="text-sm font-bold text-green-700">Quotation Approved!</Text>
              <Text className="text-xs text-gray-600 dark:text-gray-400 text-center">The buyer approved this quotation and the order has been placed.</Text>
            </>
          ) : (
            <>
              <XCircle size={30} color="#DC2626" />
              <Text className="text-sm font-bold text-red-700">Quotation Rejected</Text>
              {quote.rejectionReason ? <Text className="text-xs text-gray-600 dark:text-gray-400 text-center"><Text className="text-xs font-bold">Reason: </Text>{quote.rejectionReason}</Text> : null}
            </>
          )}
        </View>
      ) : null}

      <View className={box}>
        <Text className="text-sm font-bold text-gray-900 dark:text-white mb-1">Buyer Summary</Text>
        <KV k="Buyer Name" v={b.name} />
        <KV k="Company" v={b.company} />
        <KV k="Business Type" v={b.businessType || 'Retailer'} />
        <KV k="GSTIN" v={b.gstNumber || 'N/A'} />
        <KV k="Verification Status" v={b.verificationStatus === 'Approved' || b.verified !== false ? 'Verified Business ✅' : 'Verification Pending ⏳'} />
        <KV k="Shipping Destination" v={b.address || 'Not shared'} />
      </View>
    </VendorShell>
  );
}

export default VendorB2BQuoteDetail;
