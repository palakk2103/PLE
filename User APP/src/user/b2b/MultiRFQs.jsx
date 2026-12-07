import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { CheckCircle, Layers, Package, Paperclip, Send, ShoppingBag, Trash2 } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate, useParams } from '../../router';
import { Text } from '../../kit/Text';
import { TextField, pickDocument, filePart } from '../../kit/form';
import { Spinner } from '../../kit/Spinner';
import api from '../../shared/utils/api';
import { formatPrice } from '../../shared/utils/helpers';
import { useB2BAdminStore } from '../../modules/B2BAdmin/store/b2bAdminStore';
import { MultiRfqListView, MultiRfqDetailView } from '../../shared/components/multiRfq/MultiRfqViews';
import { B2BShell, CompanyLogo } from './B2BShell';
import { CompanyPoSelector } from '../shop/CheckoutParts';

/** Multi-item RFQs in the B2B dashboard (port of B2BAdmin/pages/MultiRFQs.jsx): list, RFQ cart, detail/award. */

const CART = '/b2b-user/admin/rfq-cart';
const errMsg = (e) => e?.response?.data?.message || e?.message || 'Something went wrong';
const Label = ({ children }) => <Text className="text-[11px] uppercase font-bold text-gray-400">{children}</Text>;
const Card = ({ children }) => <View className="bg-white dark:bg-zinc-900 rounded-2xl border border-gray-100 dark:border-zinc-800 p-4 gap-3">{children}</View>;
const Btn = ({ onPress, disabled, children, icon: Icon, ghost }) => (
  <Pressable onPress={onPress} disabled={disabled} className={`flex-row items-center justify-center gap-2 px-4 py-3 rounded-xl ${ghost ? 'border border-gray-300 bg-white dark:bg-zinc-900' : 'bg-[#7B0A0A]'} ${disabled ? 'opacity-50' : ''}`}>
    {Icon ? <Icon size={15} color={ghost ? '#374151' : '#FFFFFF'} /> : null}
    <Text className={`text-sm font-bold ${ghost ? 'text-gray-700 dark:text-gray-200' : 'text-white'}`}>{children}</Text>
  </Pressable>
);

const useIsCompanyAdmin = () => {
  const adminProfile = useB2BAdminStore((s) => s.adminProfile);
  return !(adminProfile?.isEmployee || adminProfile?.role === 'b2bEmployee');
};

export function B2BMultiRFQs() {
  const navigate = useNavigate();
  const [count, setCount] = useState(0);
  useEffect(() => { api.get(CART).then((r) => setCount(r?.data?.count || 0)).catch(() => {}); }, []);
  return (
    <B2BShell>
      <View className="gap-1">
        <View className="flex-row items-center gap-2"><CompanyLogo size={32} rounded={8} /><Text className="text-2xl font-black text-gray-900 dark:text-white tracking-tight">Multi-item RFQs</Text></View>
        <Text className="text-sm text-gray-500">One RFQ for several catalogue products. Each line goes only to its own seller; award lines to different sellers.</Text>
      </View>
      <Btn icon={ShoppingBag} onPress={() => navigate('/b2b-dashboard/multi-rfqs/cart')}>{`RFQ cart${count ? ` (${count})` : ''}`}</Btn>
      <MultiRfqListView role="company" onOpen={(id) => navigate(`/b2b-dashboard/multi-rfqs/${id}`)} />
    </B2BShell>
  );
}

export function B2BMultiRFQDetail() {
  const { id } = useParams();
  const isAdmin = useIsCompanyAdmin();
  return <B2BShell><MultiRfqDetailView role="company" id={id} canAward={isAdmin} renderCompanyPo={(props) => <CompanyPoSelector productIds={[]} {...props} />} /></B2BShell>;
}

/* ───────────────────────────── RFQ cart ───────────────────────────── */

function CartLine({ item, busy, onSave, onRemove, onDraft }) {
  const [f, setF] = useState({ quantity: String(item.quantity), configuration: item.configuration || '', specifications: item.specifications || '', instructions: item.instructions || '' });
  const dirty = Number(f.quantity) !== item.quantity || f.configuration !== (item.configuration || '') || f.specifications !== (item.specifications || '') || f.instructions !== (item.instructions || '');
  // Tell the page about unsaved edits so "Review RFQ" can save them instead of silently using old values.
  useEffect(() => { onDraft?.(dirty ? { ...f, quantity: Number(f.quantity) } : null); }, [dirty, f]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View className={`border rounded-xl p-3 gap-2 ${item.available ? 'border-gray-200 dark:border-zinc-800' : 'border-red-300 bg-red-50'}`}>
      <View className="flex-row items-start gap-2">
        <Package size={18} color="#9CA3AF" />
        <View className="flex-1">
          <Text className="font-bold text-gray-900 dark:text-white">{item.productName}</Text>
          <Text className="text-xs text-gray-500">Seller: {item.sellerName || '—'}{item.price ? ` · list ${formatPrice(item.price)}` : ''}</Text>
          {!item.available ? <Text className="text-xs font-bold text-red-700">No longer available for RFQ. Remove it to continue.</Text> : null}
        </View>
        <Pressable onPress={onRemove} disabled={busy} accessibilityLabel={`Remove ${item.productName}`} className="p-1"><Trash2 size={18} color="#DC2626" /></Pressable>
      </View>
      <View><Label>Quantity</Label><TextField value={f.quantity} keyboardType="number-pad" onChangeText={(t) => setF({ ...f, quantity: t.replace(/[^0-9]/g, '') })} /></View>
      <View><Label>Configuration</Label><TextField value={f.configuration} onChangeText={(t) => setF({ ...f, configuration: t })} placeholder="Model, size, variant…" /></View>
      <View><Label>Specifications</Label><TextField value={f.specifications} onChangeText={(t) => setF({ ...f, specifications: t })} multiline /></View>
      <View><Label>Instructions</Label><TextField value={f.instructions} onChangeText={(t) => setF({ ...f, instructions: t })} /></View>
      {dirty ? <Btn ghost disabled={busy} onPress={() => onSave({ ...f, quantity: Number(f.quantity) })}>Save line</Btn> : null}
    </View>
  );
}

export function B2BMultiRFQCart() {
  const navigate = useNavigate();
  const adminProfile = useB2BAdminStore((s) => s.adminProfile);
  const companyProfile = useB2BAdminStore((s) => s.companyProfile);
  const [cart, setCart] = useState(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [step, setStep] = useState('edit');
  const submissionKey = useRef(`mrfq-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
  const [form, setForm] = useState({ title: '', contactName: '', contactEmail: '', contactPhone: '', address: '', city: '', state: '', zipCode: '', requiredBy: '', paymentPreference: '', commonInstructions: '', attachments: [], packageVendorIds: [] });

  const load = useCallback(async () => {
    try { const r = await api.get(CART); setCart(r.data); } catch (e) { toast.error(errMsg(e)); setCart({ items: [], count: 0 }); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    setForm((f) => ({
      ...f,
      contactName: f.contactName || adminProfile?.name || '',
      contactEmail: f.contactEmail || adminProfile?.email || companyProfile?.businessEmail || '',
      contactPhone: f.contactPhone || adminProfile?.phone || companyProfile?.businessPhone || '',
      address: f.address || companyProfile?.companyAddress || '',
      city: f.city || companyProfile?.addressDetails?.city || '',
      state: f.state || companyProfile?.addressDetails?.state || '',
      zipCode: f.zipCode || companyProfile?.addressDetails?.pincode || '',
    }));
  }, [adminProfile, companyProfile]);

  const run = async (fn) => {
    setBusy(true);
    try { const r = await fn(); setCart(r.data); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const drafts = useRef({});
  const items = cart?.items || [];
  const vendors = useMemo(() => {
    const m = new Map();
    for (const it of items) if (it.sellerType === 'vendor' && it.vendorId) m.set(String(it.vendorId), it.sellerName);
    return [...m.entries()];
  }, [items]);
  const bySeller = useMemo(() => {
    const m = new Map();
    for (const it of items) { const k = it.sellerName || 'Unknown'; if (!m.has(k)) m.set(k, []); m.get(k).push(it); }
    return [...m.entries()];
  }, [items]);
  const set = (k) => (t) => setForm((f) => ({ ...f, [k]: t }));

  const upload = async () => {
    if (form.attachments.length >= 10) { toast.error('At most 10 documents.'); return; }
    let file;
    try { file = await pickDocument(['*/*']); } catch { toast.error('Could not open the file.'); return; }
    if (!file) return;
    const fd = new FormData();
    fd.append('file', filePart(file));
    try {
      setUploading(true);
      const res = await api.post('/b2b-user/admin/rfq/upload', fd);
      if (res?.data?.url) setForm((f) => ({ ...f, attachments: [...f.attachments, { url: res.data.url, name: file.name || 'Document' }] }));
    } catch { /* the API client shows the server's reason */ } finally { setUploading(false); }
  };

  // Saves line edits the buyer typed but did not "Save line" for. Returns false if one is invalid or fails.
  const saveDrafts = async () => {
    const pending = Object.entries(drafts.current);
    if (!pending.length) return true;
    const bad = pending.find(([, d]) => !Number.isInteger(d.quantity) || d.quantity < 1);
    if (bad) { toast.error('Each quantity must be a whole number of at least 1.'); return false; }
    setBusy(true);
    try {
      let last = null;
      for (const [productId, d] of pending) last = await api.put(`${CART}/items/${productId}`, d);
      drafts.current = {};
      if (last) setCart(last.data);
      return true;
    } catch (e) {
      toast.error(errMsg(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const review = async () => {
    if (!items.length) return toast.error('Your RFQ cart is empty.');
    if (items.some((i) => !i.available)) return toast.error('Remove the products that are no longer available.');
    if (!form.title.trim()) return toast.error('Give the RFQ a title.');
    if (!form.address.trim() || !form.city.trim() || !form.state.trim() || !form.zipCode.trim()) return toast.error('Enter the delivery address, city, state and PIN code.');
    if (form.requiredBy && !/^\d{4}-\d{2}-\d{2}$/.test(form.requiredBy)) return toast.error('Required date must be YYYY-MM-DD.');
    if (form.requiredBy && form.requiredBy < new Date().toISOString().slice(0, 10)) return toast.error('The required delivery date is in the past.');
    if (!(await saveDrafts())) return;
    return setStep('review');
  };

  const submit = async () => {
    setBusy(true);
    try {
      const r = await api.post('/b2b-user/admin/multi-rfq', {
        title: form.title,
        contact: { name: form.contactName, email: form.contactEmail, phone: form.contactPhone },
        delivery: { address: form.address, city: form.city, state: form.state, zipCode: form.zipCode, requiredBy: form.requiredBy || undefined },
        paymentPreference: form.paymentPreference || undefined,
        commonInstructions: form.commonInstructions || undefined,
        attachments: form.attachments.map((a) => a.url),
        packageVendorIds: form.packageVendorIds,
        submissionKey: submissionKey.current,
      });
      toast.success(r?.message || 'RFQ submitted');
      navigate(`/b2b-dashboard/multi-rfqs/${r.data._id}`, { replace: true });
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  if (!cart) return <B2BShell><View className="py-16 items-center"><Spinner size={24} color="#AE020B" /></View></B2BShell>;

  return (
    <B2BShell>
      <View className="gap-1">
        <Text className="text-2xl font-black text-gray-900 dark:text-white tracking-tight">{step === 'review' ? 'Review your RFQ' : 'RFQ cart'}</Text>
        <Text className="text-sm text-gray-500">{step === 'review' ? 'Check everything once more. Each line is sent only to its own seller.' : 'Add products with the RFQ cart button on a product page, set each line’s requirements, then submit them as one RFQ.'}</Text>
      </View>

      {step === 'edit' ? (
        <>
          <Card>
            <View className="flex-row justify-between items-center">
              <Text className="font-bold text-gray-900 dark:text-white">Products ({items.length})</Text>
              {items.length ? <Pressable disabled={busy} onPress={() => run(() => api.delete(CART))}><Text className="text-xs font-bold text-red-700">Clear cart</Text></Pressable> : null}
            </View>
            {!items.length ? (
              <View className="items-center py-8 gap-2"><Layers size={32} color="#D1D5DB" /><Text className="text-sm text-gray-500 text-center">Your RFQ cart is empty. Open a product and tap the RFQ cart button next to “Request RFQ”.</Text></View>
            ) : items.map((it) => (
              <CartLine
                key={`${it.productId}-${it.quantity}-${it.configuration || ''}-${it.specifications || ''}-${it.instructions || ''}`}
                item={it} busy={busy}
                onDraft={(d) => { if (d) drafts.current[it.productId] = d; else delete drafts.current[it.productId]; }}
                onSave={(body) => run(() => api.put(`${CART}/items/${it.productId}`, body))}
                onRemove={() => run(() => api.delete(`${CART}/items/${it.productId}`))}
              />
            ))}
          </Card>

          {items.length ? (
            <Card>
              <Text className="font-bold text-gray-900 dark:text-white">RFQ details</Text>
              <View><Label>RFQ title *</Label><TextField value={form.title} onChangeText={set('title')} placeholder="e.g. New plant – electrical package" /></View>
              <View><Label>Contact name</Label><TextField value={form.contactName} onChangeText={set('contactName')} /></View>
              <View className="flex-row gap-2">
                <View className="flex-1"><Label>Phone</Label><TextField value={form.contactPhone} onChangeText={set('contactPhone')} keyboardType="phone-pad" /></View>
                <View className="flex-1"><Label>Email</Label><TextField value={form.contactEmail} onChangeText={set('contactEmail')} keyboardType="email-address" autoCapitalize="none" /></View>
              </View>
              <View><Label>Delivery address *</Label><TextField value={form.address} onChangeText={set('address')} /></View>
              <View className="flex-row gap-2">
                <View className="flex-1"><Label>City *</Label><TextField value={form.city} onChangeText={set('city')} /></View>
                <View className="flex-1"><Label>State *</Label><TextField value={form.state} onChangeText={set('state')} /></View>
              </View>
              <View className="flex-row gap-2">
                <View className="flex-1"><Label>PIN code *</Label><TextField value={form.zipCode} onChangeText={set('zipCode')} keyboardType="number-pad" /></View>
                <View className="flex-1"><Label>Required by</Label><TextField value={form.requiredBy} onChangeText={set('requiredBy')} placeholder="YYYY-MM-DD" /></View>
              </View>
              <View><Label>Payment preference</Label><TextField value={form.paymentPreference} onChangeText={set('paymentPreference')} placeholder="e.g. 30 days credit" /></View>
              <View><Label>Instructions for all sellers</Label><TextField value={form.commonInstructions} onChangeText={set('commonInstructions')} multiline /></View>
              <View className="gap-2">
                <Label>Documents</Label>
                {form.attachments.map((a, i) => (
                  <View key={a.url} className="flex-row items-center gap-2">
                    <Paperclip size={13} color="#6B7280" /><Text className="text-xs text-gray-700 flex-1">{a.name}</Text>
                    <Pressable onPress={() => setForm((f) => ({ ...f, attachments: f.attachments.filter((_, j) => j !== i) }))}><Text className="text-xs font-bold text-red-700">Remove</Text></Pressable>
                  </View>
                ))}
                <Btn ghost icon={Paperclip} disabled={uploading} onPress={upload}>{uploading ? 'Uploading…' : 'Attach file'}</Btn>
              </View>
              {vendors.length > 1 ? (
                <View className="bg-amber-50 border border-amber-200 rounded-xl p-3 gap-2">
                  <Text className="text-sm font-bold text-amber-900">Complete-package quotation (optional)</Text>
                  <Text className="text-xs text-amber-900">Each seller sees only its own products. Tick a seller to also let it see every line (without other sellers’ names) and quote the complete package.</Text>
                  {vendors.map(([vid, name]) => {
                    const on = form.packageVendorIds.includes(vid);
                    return (
                      <Pressable key={vid} onPress={() => setForm((f) => ({ ...f, packageVendorIds: on ? f.packageVendorIds.filter((v) => v !== vid) : [...f.packageVendorIds, vid] }))} className="flex-row items-center gap-2">
                        <View className={`w-5 h-5 rounded border-2 items-center justify-center ${on ? 'bg-[#7B0A0A] border-[#7B0A0A]' : 'border-gray-400'}`}>{on ? <CheckCircle size={12} color="#FFFFFF" /> : null}</View>
                        <Text className="text-sm text-gray-800">{name}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
              <Btn icon={CheckCircle} disabled={busy} onPress={review}>Review RFQ</Btn>
            </Card>
          ) : null}
        </>
      ) : (
        <Card>
          <Text className="text-sm text-gray-800 dark:text-gray-100"><Text className="font-bold">{form.title}</Text></Text>
          <Text className="text-xs text-gray-600 dark:text-gray-300">Contact: {[form.contactName, form.contactPhone, form.contactEmail].filter(Boolean).join(' · ')}</Text>
          <Text className="text-xs text-gray-600 dark:text-gray-300">Deliver to: {[form.address, form.city, form.state, form.zipCode].join(', ')}{form.requiredBy ? ` · by ${form.requiredBy}` : ''}</Text>
          {form.paymentPreference ? <Text className="text-xs text-gray-600 dark:text-gray-300">Payment: {form.paymentPreference}</Text> : null}
          {form.attachments.length ? <Text className="text-xs text-gray-600 dark:text-gray-300">Documents: {form.attachments.map((a) => a.name).join(', ')}</Text> : null}
          {bySeller.map(([seller, list]) => (
            <View key={seller} className="border border-gray-200 dark:border-zinc-800 rounded-xl">
              <View className="px-3 py-2 bg-gray-50 dark:bg-zinc-800 rounded-t-xl">
                <Text className="text-sm font-bold text-gray-900 dark:text-white">{seller}</Text>
                <Text className="text-[11px] text-gray-500">receives {list.length} line(s){list[0]?.vendorId && form.packageVendorIds.includes(String(list[0].vendorId)) ? ' + may quote the complete package' : ''}</Text>
              </View>
              {list.map((it) => (
                <View key={it.productId} className="px-3 py-2 border-t border-gray-100 dark:border-zinc-800">
                  <Text className="text-sm font-semibold text-gray-900 dark:text-white">{it.productName}</Text>
                  <Text className="text-xs text-gray-600 dark:text-gray-300">Qty {it.quantity}{it.configuration ? ` · ${it.configuration}` : ''}{it.specifications ? ` · ${it.specifications}` : ''}</Text>
                </View>
              ))}
            </View>
          ))}
          <View className="flex-row gap-2">
            <View className="flex-1"><Btn ghost disabled={busy} onPress={() => setStep('edit')}>Back to edit</Btn></View>
            <View className="flex-1"><Btn icon={Send} disabled={busy} onPress={submit}>{busy ? 'Submitting…' : `Submit (${items.length} lines)`}</Btn></View>
          </View>
        </Card>
      )}
    </B2BShell>
  );
}

export default B2BMultiRFQs;
