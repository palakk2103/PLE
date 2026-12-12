import { useEffect, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { CheckCircle, XCircle, Clock, ShoppingBag, Shield, AlertCircle, X, ExternalLink, Lock, Tag, Plus } from 'lucide-react-native';
import { Text } from '../../kit/Text';
import { BottomSheet } from '../../kit/BottomSheet';
import { Select, TextField } from '../../kit/form';
import api from '../utils/api';

const inr = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const STATUS = {
  pending_customer_confirmation: ['Awaiting Confirmation', Clock, 'bg-amber-500/15 border-amber-500/30', 'text-amber-400', '#FBBF24'],
  accepted: ['Confirmed & Agreed', CheckCircle, 'bg-emerald-500/15 border-emerald-500/30', 'text-emerald-400', '#34D399'],
  rejected: ['Declined', XCircle, 'bg-rose-500/15 border-rose-500/30', 'text-rose-400', '#FB7185'],
  cancelled: ['Cancelled', XCircle, 'bg-zinc-500/15 border-zinc-500/30', 'text-zinc-400', '#A1A1AA'],
  superseded: ['Revised (Superseded)', Tag, 'bg-purple-500/15 border-purple-500/30', 'text-purple-400', '#C084FC'],
  converted_to_order: ['Order Placed', ShoppingBag, 'bg-blue-500/15 border-blue-500/30', 'text-blue-400', '#60A5FA'],
};
const Line = ({ label, value, valueClass = 'text-zinc-300', labelClass = 'text-zinc-400' }) => (
  <View className="flex-row justify-between"><Text className={`text-xs ${labelClass}`}>{label}</Text><Text className={`text-xs ${valueClass}`}>{value}</Text></View>
);

const FieldLabel = ({ children }) => <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">{children}</Text>;

/**
 * The seller's "Propose Transaction Amount" form. The offer must be tied to a
 * real catalogue product, otherwise the buyer cannot check it out; GST comes
 * from the product's rate on the server, shown here as a preview.
 */
function ProposeSheet({ open, onClose, proposal, defaultVariant, onPropose, isSubmitting }) {
  const [products, setProducts] = useState([]);
  const [f, setF] = useState({});
  const set = (k) => (v) => setF((prev) => ({ ...prev, [k]: v }));

  useEffect(() => {
    if (!open) return undefined;
    setF(proposal ? {
      productId: proposal.productId || '', name: proposal.productName || '', variant: proposal.productVariant || '', qty: String(proposal.quantity || 1),
      unitPrice: String(proposal.unitPrice || ''), discount: proposal.discount ? String(proposal.discount) : '', delivery: proposal.deliveryCharge ? String(proposal.deliveryCharge) : '', notes: proposal.notes || '',
    } : { productId: '', name: '', variant: defaultVariant || '', qty: '1', unitPrice: '', discount: '', delivery: '', notes: '' });
    let cancelled = false;
    api.get('/vendor/products?limit=100').then((res) => {
      const body = res?.data?.data ?? res?.data ?? res;
      if (!cancelled) setProducts(Array.isArray(body) ? body : body?.products || []);
    }).catch(() => { if (!cancelled) setProducts([]); });
    return () => { cancelled = true; };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const subtotal = Math.round(Number(f.qty || 1) * Number(f.unitPrice || 0) * 100) / 100;
  const picked = products.find((pr) => String(pr._id || pr.id) === String(f.productId));
  const gstRate = Number.isFinite(Number(picked?.gstRate ?? picked?.taxRate)) ? Number(picked?.gstRate ?? picked?.taxRate) : 18;
  const discountTooHigh = Number(f.discount || 0) > subtotal;
  const tax = discountTooHigh ? 0 : Math.round((subtotal - Number(f.discount || 0)) * gstRate) / 100;
  const total = Math.round((subtotal - Number(f.discount || 0) + tax + Number(f.delivery || 0)) * 100) / 100;
  const valid = f.productId && (f.name || '').trim() && Number(f.unitPrice) > 0 && !discountTooHigh && total > 0;

  const pickProduct = (id) => {
    const p = products.find((pr) => String(pr._id || pr.id) === String(id));
    setF((prev) => ({ ...prev, productId: id, name: p?.name || prev.name, unitPrice: !prev.unitPrice && p?.price ? String(p.price) : prev.unitPrice }));
  };

  const submit = () => {
    if (!valid) return;
    onPropose?.({
      productId: f.productId,
      productName: f.name.trim(),
      productVariant: (f.variant || '').trim(),
      quantity: Math.max(1, parseInt(f.qty, 10) || 1),
      unitPrice: Math.max(0, parseFloat(f.unitPrice) || 0),
      discount: Math.max(0, parseFloat(f.discount) || 0),
      deliveryCharge: Math.max(0, parseFloat(f.delivery) || 0),
      notes: (f.notes || '').trim(),
    });
    onClose();
  };

  const half = { width: '48.5%' };
  return (
    <BottomSheet open={open} onClose={onClose} title="Propose Transaction Amount" fullScreen>
      <View className="gap-3.5">
        <View>
          <FieldLabel>Product from your catalogue *</FieldLabel>
          <Select value={f.productId || ''} onChange={pickProduct} title="Product from your catalogue" placeholder="Select the product this offer is for…"
            options={products.map((pr) => ({ value: String(pr._id || pr.id), label: pr.name }))} />
          <Text className="text-[10px] text-gray-400 mt-1">The buyer pays through the platform at exactly the amount you agree here.</Text>
        </View>
        <View className="flex-row justify-between">
          <View style={half}><FieldLabel>Variant / SKU (Optional)</FieldLabel><TextField value={f.variant} onChangeText={set('variant')} placeholder="e.g. Size M, Navy" /></View>
          <View style={half}><FieldLabel>Quantity *</FieldLabel><TextField value={f.qty} onChangeText={(v) => set('qty')(v.replace(/\D/g, ''))} keyboardType="number-pad" /></View>
        </View>
        <View className="flex-row justify-between">
          <View style={half}><FieldLabel>Unit Price (₹) *</FieldLabel><TextField value={f.unitPrice} onChangeText={set('unitPrice')} keyboardType="decimal-pad" placeholder="0.00" /></View>
          <View style={half}><FieldLabel>Discount (₹)</FieldLabel><TextField value={f.discount} onChangeText={set('discount')} keyboardType="decimal-pad" placeholder="0.00" /></View>
        </View>
        <View className="flex-row justify-between">
          <View style={half}>
            <FieldLabel>GST ({gstRate}%)</FieldLabel>
            <View className="h-12 px-3 rounded-xl bg-gray-100 dark:bg-white/5 justify-center"><Text className="text-sm text-gray-700 dark:text-gray-300">₹{inr(tax)}</Text></View>
            <Text className="text-[10px] text-gray-400 mt-1">Auto-calculated from the product's GST rate.</Text>
          </View>
          <View style={half}><FieldLabel>Delivery Charge (₹)</FieldLabel><TextField value={f.delivery} onChangeText={set('delivery')} keyboardType="decimal-pad" placeholder="0.00" /></View>
        </View>
        <View><FieldLabel>Special Notes / Inclusions (Optional)</FieldLabel><TextField value={f.notes} onChangeText={set('notes')} placeholder="e.g. Includes premium gift packaging" /></View>
        {discountTooHigh ? <Text className="text-xs text-red-600">Discount cannot be more than the product amount (₹{subtotal.toLocaleString('en-IN')}).</Text> : null}
        <View className="flex-row items-center justify-between p-3 rounded-xl bg-amber-50 border border-amber-200">
          <Text className="text-xs font-bold text-amber-900">Calculated Final Amount:</Text>
          <Text className="text-base font-extrabold text-amber-700">₹{inr(Math.max(0, total))}</Text>
        </View>
        <View className="flex-row gap-2 pt-1">
          <Pressable onPress={onClose} className="flex-1 py-3 rounded-xl border border-gray-200 items-center"><Text className="text-sm font-semibold text-gray-700 dark:text-gray-200">Cancel</Text></Pressable>
          <Pressable onPress={submit} disabled={isSubmitting || !valid} className={`flex-1 py-3 rounded-xl bg-[#AE020B] items-center ${isSubmitting || !valid ? 'opacity-50' : ''}`}><Text className="text-sm font-bold text-white">Send Proposal</Text></Pressable>
        </View>
      </View>
    </BottomSheet>
  );
}

/**
 * Port of shared/components/TransactionBox.jsx: the agreed price for a chat.
 * Buyer side: accept, decline or check out. Seller side (isVendor): propose,
 * revise or cancel.
 */
export default function TransactionBox({ proposal, isVendor = false, defaultVariant = '', onPropose, onCancel, onAccept, onDecline, onCheckout, isSubmitting = false, onCloseMobile }) {
  const [showPropose, setShowPropose] = useState(false);
  const [showDecline, setShowDecline] = useState(false);
  const [declineReason, setDeclineReason] = useState('');
  const badge = proposal ? STATUS[proposal.status] : null;
  const BadgeIcon = badge?.[1];

  const confirmDecline = () => {
    onDecline?.(declineReason.trim() || 'Declined by customer');
    setShowDecline(false);
    setDeclineReason('');
  };

  return (
    <View className="bg-[#14161F] border border-zinc-800 rounded-2xl overflow-hidden">
      <View className="px-4 py-3 bg-[#1C1F2B] border-b border-zinc-800 flex-row items-center justify-between gap-2">
        <View className="flex-row items-center gap-2">
          <View className="w-8 h-8 rounded-lg bg-red-950/60 border border-red-800/40 items-center justify-center"><Shield size={14} color="#F87171" /></View>
          <View>
            <Text className="text-xs font-bold uppercase tracking-wider text-zinc-300">Transaction Box</Text>
            <Text className="text-[10px] text-zinc-400">Official In-Chat Order Agreement</Text>
          </View>
        </View>
        {onCloseMobile ? <Pressable onPress={onCloseMobile} className="p-1.5 rounded-lg" accessibilityLabel="Close Panel"><X size={16} color="#A1A1AA" /></Pressable> : null}
      </View>

      <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ padding: 16, gap: 16 }}>
        {proposal ? (
          <>
            <View className="bg-[#181B26] p-3 rounded-xl border border-zinc-800/80 gap-2">
              <View className="flex-row items-center justify-between gap-2">
                <Text className="text-[11px] font-mono text-zinc-400">Ref: <Text className="text-[11px] font-bold text-zinc-200">{proposal.proposalReference}</Text></Text>
                {proposal.version > 1 ? <View className="px-1.5 py-0.5 rounded bg-zinc-800"><Text className="text-[10px] text-zinc-300">v{proposal.version}</Text></View> : null}
              </View>
              {badge ? (
                <View className={`self-start flex-row items-center gap-1 px-2.5 py-0.5 rounded-full border ${badge[2]}`}>
                  <BadgeIcon size={11} color={badge[4]} /><Text className={`text-[11px] font-semibold ${badge[3]}`}>{badge[0]}</Text>
                </View>
              ) : null}
            </View>

            <View className="bg-[#181B26] p-3 rounded-xl border border-zinc-800/80 gap-2">
              <View className="flex-row items-start justify-between gap-2">
                <View className="flex-1">
                  <Text className="text-sm font-bold text-white" numberOfLines={1}>{proposal.productName}</Text>
                  {proposal.productVariant ? <Text className="text-[11px] text-zinc-400 mt-0.5">Variant: <Text className="text-[11px] text-zinc-300">{proposal.productVariant}</Text></Text> : null}
                </View>
                <View className="items-end">
                  <Text className="text-xs font-bold text-white">₹{inr(proposal.unitPrice)}</Text>
                  <Text className="text-[10px] text-zinc-400">per unit</Text>
                </View>
              </View>
              <View className="pt-1 border-t border-zinc-800"><Line label="Quantity:" value={`${proposal.quantity} unit(s)`} valueClass="font-semibold text-zinc-200" /></View>
            </View>

            <View className="bg-[#181B26] p-3 rounded-xl border border-zinc-800/80 gap-1.5">
              <Line label="Agreed Subtotal:" value={`₹${inr(proposal.agreedAmount)}`} valueClass="font-medium text-zinc-200" />
              {proposal.discount > 0 ? <Line label="Special Discount:" value={`-₹${inr(proposal.discount)}`} labelClass="text-emerald-400" valueClass="text-emerald-400" /> : null}
              {proposal.tax > 0 ? <Line label={`GST${proposal.gstRate != null ? ` (${proposal.gstRate}%)` : ' / Taxes'}:`} value={`+₹${inr(proposal.tax)}`} /> : null}
              {proposal.deliveryCharge > 0 ? <Line label="Delivery Charges:" value={`+₹${inr(proposal.deliveryCharge)}`} /> : null}
              <View className="pt-2 border-t border-zinc-800 flex-row justify-between items-center">
                <Text className="font-bold text-white text-xs">Agreed Total:</Text>
                <Text className="text-base font-extrabold text-amber-400">₹{inr(proposal.finalAmount)}</Text>
              </View>
            </View>

            {proposal.notes ? (
              <View className="bg-[#181B26]/60 p-2.5 rounded-xl border border-zinc-800/50">
                <Text className="font-semibold text-zinc-300 text-xs mb-0.5">Agreement Note:</Text>
                <Text className="italic text-xs text-zinc-400 leading-relaxed">{proposal.notes}</Text>
              </View>
            ) : null}
            {proposal.status === 'rejected' && proposal.rejectionReason ? (
              <View className="p-2.5 bg-rose-950/30 border border-rose-800/40 rounded-xl">
                <Text className="font-bold text-[10px] uppercase tracking-wider text-rose-400">Declined Reason:</Text>
                <Text className="mt-0.5 text-xs text-rose-300">{proposal.rejectionReason}</Text>
              </View>
            ) : null}
            <View className="px-1 gap-0.5">
              <Text className="text-[10px] text-zinc-400">Proposed: {new Date(proposal.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
              {proposal.status === 'accepted' ? <Text className="text-[10px] text-emerald-400/90 font-medium">Confirmed by buyer at {new Date(proposal.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text> : null}
            </View>
          </>
        ) : (
          <View className="py-8 px-4 items-center gap-3">
            <View className="w-12 h-12 rounded-2xl bg-zinc-800/70 border border-zinc-700/50 items-center justify-center"><ShoppingBag size={20} color="#A1A1AA" /></View>
            <Text className="text-xs font-bold uppercase tracking-wider text-zinc-200">No Active Proposal</Text>
            <Text className="text-[11px] text-zinc-400 text-center leading-relaxed">{isVendor ? 'Agree on custom pricing with the buyer and register an official proposal here.' : 'Discuss product requirements with the store. The seller will register an agreed proposal here.'}</Text>
          </View>
        )}
      </ScrollView>

      <View className="p-3 bg-[#181B26] border-t border-zinc-800 gap-2">
        {isVendor ? (
          proposal?.status === 'pending_customer_confirmation' ? (
            <View className="flex-row gap-2">
              <Pressable onPress={() => onCancel?.(proposal._id)} disabled={isSubmitting} className="flex-1 py-2.5 px-3 rounded-xl border border-rose-800/80 items-center"><Text className="text-xs font-semibold text-rose-400">Cancel Proposal</Text></Pressable>
              <Pressable onPress={() => setShowPropose(true)} disabled={isSubmitting} className={`flex-1 py-2.5 px-3 rounded-xl bg-amber-500 items-center ${isSubmitting ? 'opacity-50' : ''}`}><Text className="text-xs font-bold text-zinc-900">Edit / Revise</Text></Pressable>
            </View>
          ) : (
            <Pressable onPress={() => setShowPropose(true)} disabled={isSubmitting} className={`py-2.5 px-4 rounded-xl bg-amber-500 flex-row items-center justify-center gap-1.5 ${isSubmitting ? 'opacity-50' : ''}`}>
              <Plus size={14} color="#18181B" /><Text className="text-xs font-bold text-zinc-900">{proposal ? 'Propose New Revision' : 'Propose Price & Amount'}</Text>
            </Pressable>
          )
        ) : null}
        {!isVendor && proposal?.status === 'pending_customer_confirmation' ? (
          <View className="flex-row gap-2">
            <Pressable onPress={() => setShowDecline(true)} disabled={isSubmitting} className="flex-1 py-2.5 px-3 rounded-xl border border-rose-800/80 flex-row items-center justify-center gap-1.5">
              <XCircle size={14} color="#FB7185" /><Text className="text-xs font-semibold text-rose-400">Decline</Text>
            </Pressable>
            <Pressable onPress={() => onAccept?.(proposal._id)} disabled={isSubmitting} className={`flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 flex-row items-center justify-center gap-1.5 ${isSubmitting ? 'opacity-50' : ''}`}>
              <CheckCircle size={14} color="#FFFFFF" /><Text className="text-xs font-bold text-white">Accept Amount</Text>
            </Pressable>
          </View>
        ) : null}
        {!isVendor && proposal?.status === 'accepted' ? (
          <View className="gap-2">
            <Pressable onPress={() => onCheckout?.(proposal)} disabled={isSubmitting} className={`py-2.5 px-4 rounded-xl bg-emerald-600 flex-row items-center justify-center gap-2 ${isSubmitting ? 'opacity-50' : ''}`}>
              <ExternalLink size={14} color="#FFFFFF" /><Text className="text-xs font-bold text-white">Proceed to Official Checkout</Text>
            </Pressable>
            <View className="flex-row items-center justify-center gap-1"><Lock size={10} color="#34D399" /><Text className="text-[10px] text-zinc-400">Platform Protected Payment Gateway</Text></View>
          </View>
        ) : null}
        <View className="flex-row items-center justify-center gap-1 pt-1">
          <Shield size={10} color="#A1A1AA" /><Text className="text-[10px] text-zinc-400">Official transaction recorded for buyer & seller safety.</Text>
        </View>
      </View>

      {isVendor ? <ProposeSheet open={showPropose} onClose={() => setShowPropose(false)} proposal={proposal} defaultVariant={defaultVariant} onPropose={onPropose} isSubmitting={isSubmitting} /> : null}

      <BottomSheet open={showDecline} onClose={() => setShowDecline(false)} title="Decline Proposed Amount">
        <View className="gap-3">
          <View className="flex-row items-center gap-2"><AlertCircle size={16} color="#F43F5E" /><Text className="text-xs font-semibold text-gray-700">Reason for declining (Optional)</Text></View>
          <TextInput value={declineReason} onChangeText={setDeclineReason} multiline numberOfLines={3} textAlignVertical="top"
            placeholder="e.g. Price is higher than expected, requested ₹1200 instead..." placeholderTextColor="#9CA3AF"
            className="border border-gray-200 rounded-xl p-2.5 text-xs text-gray-800 min-h-[80px]" />
          <View className="flex-row gap-2 pt-2">
            <Pressable onPress={() => setShowDecline(false)} className="flex-1 py-2.5 rounded-xl border border-gray-200 items-center"><Text className="text-xs font-semibold text-gray-700">Back</Text></Pressable>
            <Pressable onPress={confirmDecline} disabled={isSubmitting} className="flex-1 py-2.5 rounded-xl bg-rose-600 items-center"><Text className="text-xs font-bold text-white">Confirm Decline</Text></Pressable>
          </View>
        </View>
      </BottomSheet>
    </View>
  );
}
