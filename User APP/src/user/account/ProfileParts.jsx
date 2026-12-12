import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import {
  X, CheckCircle, Shield, AlertTriangle, RefreshCw, Briefcase, Info, Copy, Check, CreditCard, Download,
  TrendingUp, Inbox, ChevronRight, MessageSquare, ArrowLeft, Eye, XCircle,
} from 'lucide-react-native';
import toast from 'react-hot-toast';
import api from '../../shared/utils/api';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Img } from '../../kit/web';
import { OtpInput } from '../../kit/form';
import { useCartStore } from '../../shared/store/useStore';
import { useBusinessBuyer } from '../../modules/UserApp/hooks/useBusinessBuyer';
import { getProductById } from '../../modules/UserApp/data/catalogData';
import { downloadAndShare } from '../../services/files';

/** shared/components/OTPVerificationModal: confirm a profile change (new email) with a 6-digit code. */
export function OTPVerificationModal({ isOpen, onClose, email, onVerify, onResend }) {
  const [otp, setOtp] = useState('');
  const [cooldown, setCooldown] = useState(30);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  useEffect(() => { if (isOpen) { setOtp(''); setError(''); setSuccess(false); setCooldown(30); } }, [isOpen]);
  useEffect(() => {
    if (!isOpen || cooldown <= 0) return undefined;
    const t = setInterval(() => setCooldown((c) => c - 1), 1000);
    return () => clearInterval(t);
  }, [cooldown, isOpen]);
  if (!isOpen) return null;

  const submit = async () => {
    if (otp.length < 6) { setError('Please enter all 6 digits.'); return; }
    setLoading(true);
    setError('');
    try {
      await onVerify(otp);
      setSuccess(true);
      setTimeout(onClose, 1500);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Verification failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };
  const resend = async () => {
    if (cooldown > 0) return;
    setError('');
    setLoading(true);
    try { await onResend(); setCooldown(30); setOtp(''); } catch (err) {
      setError(err.response?.data?.message || err.message || 'Resend failed. Please try again.');
    } finally { setLoading(false); }
  };
  const masked = email ? email.replace(/(.{3})(.*)(@.*)/, '$1***$3') : 'your registered email';

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View className="flex-1 bg-black/50 items-center justify-center p-4">
        <View className="bg-white w-full rounded-3xl p-6">
          <Pressable onPress={onClose} className="absolute top-4 right-4 p-1 z-10"><X size={20} color="#9CA3AF" /></Pressable>
          <View className="items-center">
            <View className={`w-16 h-16 rounded-full items-center justify-center mb-4 ${success ? 'bg-green-100' : 'bg-red-50'}`}>
              {success ? <CheckCircle size={32} color="#16A34A" /> : <Shield size={32} color="#AE020B" />}
            </View>
            <Text className="text-xl font-bold text-gray-900 mb-2">{success ? 'Identity Verified!' : 'Verify Your Identity'}</Text>
            <Text className="text-sm text-gray-500 text-center mb-4">
              {success ? 'Applying your profile changes...' : `For security, we sent a 6-digit verification code to ${masked}.`}
            </Text>
            {error ? (
              <View className="flex-row items-center gap-2 bg-red-50 px-3 py-2 rounded-lg mb-3"><AlertTriangle size={14} color="#DC2626" /><Text className="text-xs text-red-600 flex-1">{error}</Text></View>
            ) : null}
          </View>
          {!success ? (
            <View className="gap-4">
              <OtpInput value={otp} onChange={setOtp} />
              <Pressable onPress={submit} disabled={loading || otp.length < 6} className={`w-full py-3 rounded-xl bg-[#7B0A0A] items-center ${loading || otp.length < 6 ? 'opacity-50' : ''}`}>
                <Text className="text-white font-bold">{loading ? 'Verifying...' : 'Verify & Save'}</Text>
              </Pressable>
              <View className="flex-row items-center justify-center gap-2">
                <Text className="text-xs text-gray-500">Didn&apos;t receive code?</Text>
                <Pressable onPress={resend} disabled={cooldown > 0 || loading} className="flex-row items-center gap-1">
                  <RefreshCw size={12} color={cooldown > 0 ? '#9CA3AF' : '#7B0A0A'} />
                  <Text className={`text-xs font-bold ${cooldown > 0 ? 'text-gray-400' : 'text-[#7B0A0A]'}`}>{cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend Code'}</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const STRENGTH = [['Very Weak', 'bg-red-500', 'text-red-600'], ['Weak', 'bg-orange-500', 'text-orange-600'], ['Fair', 'bg-yellow-500', 'text-yellow-600'], ['Good', 'bg-blue-500', 'text-blue-600'], ['Strong', 'bg-green-500', 'text-green-600']];

/** Mobile/PasswordStrengthMeter */
export function PasswordStrengthMeter({ password }) {
  const score = useMemo(() => {
    if (!password) return 0;
    let s = 0;
    if (password.length >= 6) s += 1;
    if (password.length >= 8) s += 1;
    if (/[a-z]/.test(password) && /[A-Z]/.test(password)) s += 1;
    if (/\d/.test(password)) s += 1;
    if (/[^a-zA-Z\d]/.test(password)) s += 1;
    return Math.min(s, 4);
  }, [password]);
  if (!password) return null;
  const [label, bar, text] = STRENGTH[score];
  return (
    <View className="mt-2 flex-row items-center gap-2">
      <View className="flex-1 h-2 bg-gray-200 rounded-full overflow-hidden"><View className={`h-full rounded-full ${bar}`} style={{ width: `${(score / 4) * 100}%` }} /></View>
      <Text className={`text-xs font-semibold ${text}`}>{label}</Text>
    </View>
  );
}

/** offers/components/OfferCard */
export function OfferCard({ offer, onViewDetails }) {
  const [copied, setCopied] = useState(false);
  const icon = offer.offerType.includes('Bank') ? '🏦' : offer.offerType.includes('Cashback') ? '🎁' : offer.offerType.includes('Free Shipping') ? '🚚' : '🏷️';
  const copy = () => {
    if (!offer.couponCode) return;
    Clipboard.setString(offer.couponCode);
    setCopied(true);
    toast.success('Coupon code copied!');
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <View className="bg-white dark:bg-[#1A1310] border border-gray-100 dark:border-white/5 rounded-2xl p-4">
      <View className="flex-row items-start justify-between gap-3 mb-2">
        <View className="flex-row items-center gap-2">
          <Text className="text-xl">{icon}</Text>
          <View className="bg-[#C07A3D]/10 px-2 py-0.5 rounded-full"><Text className="text-[10px] font-black uppercase tracking-wider text-[#C07A3D]">{offer.offerType}</Text></View>
        </View>
        {onViewDetails ? <Pressable onPress={() => onViewDetails(offer)} className="p-1"><Info size={15} color="#8E7768" /></Pressable> : null}
      </View>
      <Text className="text-sm font-extrabold text-gray-800 dark:text-white">{offer.title}</Text>
      <Text className="text-xs text-gray-500 mt-1">{offer.subtitle}</Text>
      <View className="mt-4 pt-3 border-t border-dashed border-gray-100">
        {offer.couponCode ? (
          <View className="flex-row items-center justify-between bg-gray-50 p-2 rounded-xl border border-gray-100">
            <Text className="text-xs font-bold text-gray-700">{offer.couponCode}</Text>
            <Pressable onPress={copy} className="flex-row items-center gap-1 px-2 py-1 rounded-lg">
              {copied ? <Check size={12} color="#22C55E" /> : <Copy size={12} color="#C07A3D" />}
              <Text className={`text-[10px] font-bold ${copied ? 'text-green-500' : 'text-[#C07A3D]'}`}>{copied ? 'Copied' : 'Copy'}</Text>
            </Pressable>
          </View>
        ) : <Text className="text-[10px] text-gray-400 font-semibold italic">* Discount applied automatically</Text>}
      </View>
    </View>
  );
}

/** B2B/B2BBusinessBadge */
export function B2BBusinessBadge({ className = '' }) {
  const { isBusiness } = useBusinessBuyer();
  if (!isBusiness) return null;
  return (
    <View className={`flex-row items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 ${className}`}>
      <Briefcase size={13} color="#059669" />
      <Text className="text-xs font-black text-emerald-700">Business Account</Text>
    </View>
  );
}

const when = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '');

/**
 * B2B/B2BBusinessDashboard: the business buyer's panel on Profile (company
 * profile, repeat last order, latest GST invoice, open RFQs), all real data.
 */
export function B2BBusinessDashboard() {
  const navigate = useNavigate();
  const { isBusiness } = useBusinessBuyer();
  const addItem = useCartStore((s) => s.addItem);
  const [company, setCompany] = useState(null);
  const [lastOrder, setLastOrder] = useState(null);
  const [rfqs, setRfqs] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isBusiness) return undefined;
    let alive = true;
    const quiet = { skipErrorToast: true };
    Promise.allSettled([
      api.get('/b2b-user/admin/company', quiet),
      api.get('/user/orders', { ...quiet, params: { limit: 1 } }),
      api.get('/b2b-user/admin/rfq', quiet),
    ]).then(([c, o, r]) => {
      if (!alive) return;
      if (c.status === 'fulfilled') setCompany(c.value?.data || null);
      if (o.status === 'fulfilled') setLastOrder((o.value?.data?.orders || [])[0] || null);
      if (r.status === 'fulfilled') setRfqs(Array.isArray(r.value?.data) ? r.value.data : []);
      setLoaded(true);
    });
    return () => { alive = false; };
  }, [isBusiness]);

  if (!isBusiness) return null;

  const repeat = () => {
    if (!lastOrder) { toast.error('You have no previous order to repeat yet.'); return; }
    let added = 0;
    const skipped = [];
    (lastOrder.items || []).forEach((item) => {
      const pid = String(item.productId?._id || item.productId || '');
      const product = getProductById(pid);
      if (!pid || !product || product.isActive === false || product.stock === 'out_of_stock') { skipped.push(item.name); return; }
      const ok = addItem({
        id: pid, name: item.name || product.name, image: item.image || product.image, price: item.price,
        b2bBasePrice: Number(product.price) || item.price, quantity: Number(item.quantity) || 1,
        variant: item.variant && Object.keys(item.variant).length ? item.variant : undefined,
        stockQuantity: product.stockQuantity, vendorId: product.vendorId, vendorName: product.vendorName, unit: product.unit,
      });
      if (ok) added += 1; else skipped.push(item.name);
    });
    if (added) toast.success(`${added} item${added === 1 ? '' : 's'} from order ${lastOrder.orderId} added to your cart.`);
    if (skipped.length) toast.error(`Not available any more: ${skipped.join(', ')}`);
  };

  const invoice = async () => {
    if (!lastOrder) { toast.error('You have no orders with an invoice yet.'); return; }
    const id = lastOrder.orderId;
    setBusy(true);
    try {
      await downloadAndShare(`/user/orders/${id}/invoice/pdf`, `GST-Invoice-${id}.pdf`);
    } catch {
      toast.error(`The invoice for ${id} is not available yet. You can find all invoices under My Orders.`);
    } finally {
      setBusy(false);
    }
  };

  const open = rfqs.filter((r) => !['Completed', 'Rejected', 'Purchase Order Generated'].includes(r.status));
  return (
    <View className="gap-4">
      <View className="bg-white rounded-2xl p-5 border border-gray-100">
        <View className="flex-row items-center gap-2 mb-4"><Briefcase size={18} color="#7B0A0A" /><Text className="text-base font-extrabold text-gray-800">Business Profile</Text></View>
        {!loaded ? <Text className="text-sm text-gray-500">Loading…</Text> : !company ? (
          <Text className="text-sm text-gray-500">Company details could not be loaded right now.</Text>
        ) : (
          <View className="gap-3">
            {[['Company Name', company.companyName], ['GSTIN', company.gstNumber || 'Not GST registered'], ['Business Email', company.businessEmail], ['Account Status', company.verificationStatus]].map(([l, v]) => (
              <View key={l} className="flex-row justify-between gap-3"><Text className="text-xs text-gray-500">{l}</Text><Text className="text-xs font-bold text-gray-800 flex-1 text-right">{v}</Text></View>
            ))}
          </View>
        )}
        <View className="flex-row items-center justify-between mt-4 pt-4 border-t border-gray-100">
          <View className="flex-row items-center gap-2"><CreditCard size={15} color="#7B0A0A" /><Text className="text-sm font-bold text-gray-800">Business Wallet</Text></View>
          <Text onPress={() => navigate('/wallet')} className="text-xs font-bold text-[#7B0A0A]">Go to Wallet →</Text>
        </View>
        <View className="flex-row gap-2 mt-4">
          <Pressable onPress={repeat} disabled={!loaded} className="flex-1 flex-row items-center justify-center gap-1.5 py-2.5 rounded-xl bg-red-50 border border-red-100"><RefreshCw size={14} color="#7B0A0A" /><Text className="text-xs font-bold text-[#7B0A0A]">Repeat Last Order</Text></Pressable>
          <Pressable onPress={invoice} disabled={!loaded || busy} className={`flex-1 flex-row items-center justify-center gap-1.5 py-2.5 rounded-xl bg-gray-50 border border-gray-200 ${busy ? 'opacity-50' : ''}`}><Download size={14} color="#374151" /><Text className="text-xs font-bold text-gray-700">{busy ? 'Downloading…' : 'Latest Invoice'}</Text></Pressable>
        </View>
        {loaded && lastOrder ? <Text className="text-[11px] text-gray-500 mt-2">Latest order: {lastOrder.orderId} · {when(lastOrder.createdAt)}</Text> : null}
      </View>

      <View className="bg-white rounded-2xl p-5 border border-gray-100">
        <View className="flex-row items-center justify-between mb-3">
          <View className="flex-row items-center gap-2"><TrendingUp size={18} color="#7B0A0A" /><Text className="text-base font-extrabold text-gray-800">Open RFQs</Text></View>
          <Text className="text-xs font-bold text-gray-500">Total: {rfqs.length}</Text>
        </View>
        {open.length === 0 ? (
          <View className="items-center py-6"><Inbox size={28} color="#D1D5DB" /><Text className="text-sm text-gray-500 mt-2">{loaded ? 'No open RFQs.' : 'Loading…'}</Text></View>
        ) : open.slice(0, 5).map((r) => (
          <Pressable key={r._id} onPress={() => navigate(`/b2b-dashboard/rfqs/${r._id}`)} className="flex-row items-center justify-between py-2.5 border-b border-gray-50">
            <View className="flex-1">
              <Text numberOfLines={1} className="text-sm font-bold text-gray-800">{r.title || r.productId?.name || r.customProductName || r.rfqId}</Text>
              <Text className="text-[11px] text-gray-500">{r.rfqId} · Qty {r.quantity}</Text>
            </View>
            <View className="px-2 py-0.5 rounded-full bg-amber-50"><Text className="text-[10px] font-bold text-amber-700">{r.status}</Text></View>
          </Pressable>
        ))}
        <Pressable onPress={() => navigate('/b2b-dashboard/rfqs')} className="flex-row items-center justify-center gap-1 mt-3">
          <Text className="text-xs font-bold text-[#7B0A0A]">View all RFQs</Text><ChevronRight size={13} color="#7B0A0A" />
        </Pressable>
      </View>
    </View>
  );
}

const STATUS_TONE = {
  Submitted: 'bg-blue-50 text-blue-700', 'Under Review': 'bg-amber-50 text-amber-700', 'Need More Information': 'bg-purple-50 text-purple-700',
  'Seller Responded': 'bg-indigo-50 text-indigo-700', Resolved: 'bg-emerald-50 text-emerald-700', Closed: 'bg-gray-100 text-gray-700',
};
const PRIORITY_TONE = { High: 'bg-red-50 text-red-700', Medium: 'bg-amber-50 text-amber-700', Low: 'bg-blue-50 text-blue-700' };
const Pill = ({ tone = 'bg-gray-50 text-gray-700', children }) => {
  const [bg, fg] = tone.split(' ');
  return <View className={`px-2 py-0.5 rounded-full ${bg}`}><Text className={`text-[10px] font-bold ${fg}`}>{children}</Text></View>;
};

/** Enquiry/MyProductEnquiries: the customer's product questions and the sellers' answers. */
export function MyProductEnquiries() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  useEffect(() => {
    api.get('/user/enquiries')
      .then((res) => { if (res.success || res.statusCode === 200) setItems(res.data || []); })
      .catch(() => toast.error('Failed to fetch your enquiries.'))
      .finally(() => setLoading(false));
  }, []);

  if (selected) {
    return (
      <View className="bg-white rounded-2xl p-4 border border-gray-100 gap-4">
        <View className="flex-row items-center gap-3">
          <Pressable onPress={() => setSelected(null)} className="p-2 rounded-full bg-gray-50"><ArrowLeft size={18} color="#374151" /></Pressable>
          <View><Text className="text-base font-extrabold text-gray-800">Enquiry Details</Text><Text className="text-[11px] text-gray-500">{selected.id}</Text></View>
        </View>
        <View className="flex-row items-center gap-3 bg-gray-50 p-3 rounded-xl">
          <View className="w-14 h-14 rounded-lg bg-white overflow-hidden"><Img src={selected.productImage} resizeMode="contain" style={{ width: '100%', height: '100%' }} /></View>
          <View className="flex-1 gap-1"><Text className="font-bold text-gray-800 text-sm">{selected.productName}</Text><Pill tone={STATUS_TONE[selected.status]}>{selected.status}</Pill></View>
        </View>
        <View>
          <Text className="text-xs font-bold text-gray-400 uppercase mb-1.5">Question Details</Text>
          <View className="bg-gray-50 p-3 rounded-xl gap-1">
            <Text className="text-sm font-bold text-gray-800">Subject: {selected.subject}</Text>
            <Text className="text-sm text-gray-600">{selected.question}</Text>
            {selected.attachment ? <Text className="text-xs text-gray-500">📎 Attachment: {selected.attachment}</Text> : null}
          </View>
        </View>
        {selected.sellerResponse ? (
          <View>
            <Text className="text-xs font-bold text-gray-400 uppercase mb-1.5">Seller Response</Text>
            <View className="bg-emerald-50 p-3 rounded-xl"><Text className="text-sm text-emerald-800">{selected.sellerResponse}</Text></View>
          </View>
        ) : null}
        <View>
          <Text className="text-xs font-bold text-gray-400 uppercase mb-2">Status Timeline</Text>
          {(selected.timeline || []).map((t, i) => (
            // eslint-disable-next-line react/no-array-index-key
            <View key={i} className="flex-row gap-3 pb-3">
              <View className="items-center"><View className="w-2.5 h-2.5 rounded-full bg-[#7B0A0A] mt-1" />{i < selected.timeline.length - 1 ? <View className="w-px flex-1 bg-gray-200 mt-1" /> : null}</View>
              <View className="flex-1">
                <View className="flex-row justify-between"><Text className="text-xs font-bold text-gray-800">{t.status}</Text><Text className="text-[10px] text-gray-400">{new Date(t.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</Text></View>
                <Text className="text-xs text-gray-500">{t.note}</Text>
              </View>
            </View>
          ))}
        </View>
        {selected.status !== 'Closed' && selected.status !== 'Resolved' ? (
          <Pressable onPress={() => toast.error('Closing enquiry directly is not supported in this version.')} className="flex-row items-center justify-center gap-2 py-2.5 rounded-xl border border-red-200">
            <XCircle size={15} color="#DC2626" /><Text className="text-sm font-bold text-red-600">Close Enquiry</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  return (
    <View className="bg-white rounded-2xl p-4 border border-gray-100">
      <View className="flex-row items-center justify-between mb-4">
        <View className="flex-row items-center gap-2"><MessageSquare size={18} color="#7B0A0A" /><Text className="text-base font-extrabold text-gray-800">My Product Enquiries</Text></View>
        <Text className="text-xs font-bold text-gray-500">Total: {items.length}</Text>
      </View>
      {loading ? <Text className="text-center text-gray-500 py-8">Loading your enquiries...</Text> : items.length === 0 ? (
        <View className="items-center py-8">
          <MessageSquare size={36} color="#D1D5DB" />
          <Text className="font-bold text-gray-700 mt-2">No Product Enquiries found</Text>
          <Text className="text-xs text-gray-500 text-center mt-1">Ask questions about products using the &apos;Enquire Now&apos; button on product pages.</Text>
        </View>
      ) : (
        <View className="gap-3">
          {items.map((e) => (
            <View key={e.id} className="border border-gray-100 rounded-xl p-3 gap-2">
              <View className="flex-row flex-wrap items-center gap-1.5">
                <Text className="text-[10px] font-mono text-gray-400">{e.id}</Text>
                <Pill tone={STATUS_TONE[e.status]}>{e.status}</Pill>
                <Pill tone={PRIORITY_TONE[e.priority] || PRIORITY_TONE.Low}>{e.priority}</Pill>
              </View>
              <Text className="font-bold text-sm text-gray-800">{e.productName}</Text>
              <Text className="text-xs text-gray-500">Subject: {e.subject}</Text>
              <Text className="text-[11px] text-gray-400">Date: {new Date(e.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</Text>
              <Pressable onPress={() => setSelected(e)} className="self-start flex-row items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50">
                <Eye size={13} color="#7B0A0A" /><Text className="text-xs font-bold text-[#7B0A0A]">View Details</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}
