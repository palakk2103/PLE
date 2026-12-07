import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FiArrowLeft, FiCheckCircle, FiEdit3, FiPackage, FiPaperclip, FiSend, FiShoppingCart, FiTrash2 } from 'react-icons/fi';
import toast from 'react-hot-toast';
import api from '../../../shared/utils/api';
import { formatPrice } from '../../../shared/utils/helpers';
import { MultiRfqList, MultiRfqDetail } from '../../../shared/components/multiRfq/MultiRfqViews';
import { useB2BAdminStore } from '../store/b2bAdminStore';

/** Multi-item RFQ pages of the B2B dashboard: list, RFQ cart (edit → review → submit) and detail/award. */

const CART = '/b2b-user/admin/rfq-cart';
const errMsg = (e) => e?.response?.data?.message || e?.message || 'Something went wrong';
const input = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#AE020B]';
const card = 'bg-white rounded-2xl border border-gray-200 shadow-sm';
const btnPrimary = 'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#7B0A0A] text-white text-sm font-bold hover:bg-[#AE020B] disabled:opacity-50 disabled:cursor-not-allowed';
const btnGhost = 'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-gray-300 bg-white text-gray-700 text-sm font-bold hover:bg-gray-50 disabled:opacity-50';

const useIsCompanyAdmin = () => {
  const { adminProfile } = useB2BAdminStore();
  return !(adminProfile?.isEmployee || adminProfile?.role === 'b2bEmployee');
};

export const B2BMultiRFQs = () => {
  const navigate = useNavigate();
  const [count, setCount] = useState(0);
  useEffect(() => { api.get(CART).then((r) => setCount(r.data?.count || 0)).catch(() => {}); }, []);
  return (
    <MultiRfqList
      role="company"
      detailBase="/b2b-dashboard/multi-rfqs"
      title="Multi-item RFQs"
      subtitle="One RFQ for several catalogue products. Each line goes only to its own seller; award lines to different sellers."
      headerActions={(
        <button className={btnPrimary} onClick={() => navigate('/b2b-dashboard/multi-rfqs/cart')} data-testid="open-rfq-cart">
          <FiShoppingCart /> RFQ cart{count ? ` (${count})` : ''}
        </button>
      )}
    />
  );
};

export const B2BMultiRFQDetail = () => {
  const { id } = useParams();
  const isAdmin = useIsCompanyAdmin();
  return <MultiRfqDetail role="company" id={id} backPath="/b2b-dashboard/multi-rfqs" canAward={isAdmin} poLink={() => '/b2b-dashboard/purchase-orders'} />;
};

/* ───────────────────────────── RFQ cart ───────────────────────────── */

const CartLine = ({ item, onSave, onRemove, onDraft, busy }) => {
  const [f, setF] = useState({ quantity: item.quantity, configuration: item.configuration || '', specifications: item.specifications || '', instructions: item.instructions || '' });
  const dirty = Number(f.quantity) !== item.quantity || f.configuration !== (item.configuration || '') || f.specifications !== (item.specifications || '') || f.instructions !== (item.instructions || '');
  // Tell the page about unsaved edits so "Review RFQ" can save them instead of silently using old values.
  useEffect(() => { onDraft?.(dirty ? { ...f, quantity: Number(f.quantity) } : null); }, [dirty, f]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={`border rounded-xl p-3 ${item.available ? 'border-gray-200' : 'border-red-300 bg-red-50'}`} data-testid="rfq-cart-line">
      <div className="flex items-start gap-3">
        {item.productImage ? <img src={item.productImage} alt="" className="w-14 h-14 rounded-lg object-cover border" /> : <div className="w-14 h-14 rounded-lg bg-gray-100 flex items-center justify-center"><FiPackage className="text-gray-400" /></div>}
        <div className="flex-1 min-w-0">
          <div className="font-bold text-gray-900">{item.productName}</div>
          <div className="text-xs text-gray-500">
            Seller: <b>{item.sellerName || '—'}</b>{item.categoryName ? ` · ${item.categoryName}` : ''}{item.price ? ` · list ${formatPrice(item.price)}` : ''}
          </div>
          {!item.available && <div className="text-xs font-bold text-red-700 mt-1">No longer available for RFQ. Remove it to continue.</div>}
        </div>
        <button onClick={onRemove} disabled={busy} className="p-2 text-gray-400 hover:text-red-600" aria-label={`Remove ${item.productName}`}><FiTrash2 /></button>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-2 mt-3">
        <label className="text-xs font-bold text-gray-600">Quantity
          <input type="number" min={1} value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} className={input} aria-label={`Quantity for ${item.productName}`} />
        </label>
        <label className="text-xs font-bold text-gray-600">Configuration
          <input value={f.configuration} maxLength={1000} onChange={(e) => setF({ ...f, configuration: e.target.value })} placeholder="Model, size, variant…" className={input} />
        </label>
        <label className="text-xs font-bold text-gray-600">Specifications
          <input value={f.specifications} maxLength={2000} onChange={(e) => setF({ ...f, specifications: e.target.value })} className={input} />
        </label>
        <label className="text-xs font-bold text-gray-600">Instructions
          <input value={f.instructions} maxLength={1000} onChange={(e) => setF({ ...f, instructions: e.target.value })} className={input} />
        </label>
      </div>
      {dirty && (
        <div className="flex justify-end mt-2">
          <button className={btnGhost} disabled={busy} onClick={() => onSave({ ...f, quantity: Number(f.quantity) })} data-testid="save-cart-line">Save line</button>
        </div>
      )}
    </div>
  );
};

export const B2BMultiRFQCart = () => {
  const navigate = useNavigate();
  const { companyProfile, adminProfile } = useB2BAdminStore();
  const [cart, setCart] = useState(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState('edit');
  const [uploading, setUploading] = useState(false);
  const submissionKey = useRef(`mrfq-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
  const [form, setForm] = useState({
    title: '', contactName: '', contactEmail: '', contactPhone: '',
    address: '', city: '', state: '', zipCode: '', requiredBy: '',
    paymentPreference: '', commonInstructions: '', attachments: [], packageVendorIds: [],
  });

  const load = useCallback(async () => {
    try {
      const r = await api.get(CART);
      setCart(r.data);
    } catch (e) {
      toast.error(errMsg(e));
      setCart({ items: [], count: 0 });
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    // Prefill contact and delivery from the company profile; the user can change any of it.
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
  }, [companyProfile, adminProfile]);

  const run = async (fn) => {
    setBusy(true);
    try {
      const r = await fn();
      setCart(r.data);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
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
    for (const it of items) {
      const k = it.sellerName || 'Unknown';
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(it);
    }
    return [...m.entries()];
  }, [items]);

  const upload = async (file) => {
    if (!file) return;
    if (form.attachments.length >= 10) return toast.error('At most 10 documents.');
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const r = await api.post('/b2b-user/admin/rfq/upload', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      const url = r.data?.url;
      if (url) setForm((f) => ({ ...f, attachments: [...f.attachments, { url, name: file.name }] }));
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setUploading(false);
    }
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
    if (form.requiredBy && form.requiredBy < new Date().toISOString().slice(0, 10)) return toast.error('The required delivery date is in the past.');
    if (!(await saveDrafts())) return;
    setStep('review');
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
      toast.success(r.message || 'RFQ submitted');
      navigate(`/b2b-dashboard/multi-rfqs/${r.data._id}`, { replace: true });
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  if (!cart) return <div className="p-10 text-center text-gray-500">Loading…</div>;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <div className="p-4 md:p-6 max-w-5xl mx-auto space-y-5" data-testid="rfq-cart-page">
      <div className="flex items-center gap-3">
        <Link to="/b2b-dashboard/multi-rfqs" className="p-2 rounded-lg hover:bg-gray-100" aria-label="Back"><FiArrowLeft /></Link>
        <div>
          <h1 className="text-xl md:text-2xl font-extrabold text-gray-900">{step === 'review' ? 'Review your RFQ' : 'RFQ cart'}</h1>
          <p className="text-sm text-gray-500">{step === 'review' ? 'Check everything once more. Each line is sent only to its own seller.' : 'Add products from the catalogue with “Add to RFQ cart”, set each line’s requirements, then submit them as one RFQ.'}</p>
        </div>
      </div>

      {step === 'edit' && (
        <>
          <section className={`${card} p-4 space-y-3`}>
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-gray-900">Products ({items.length})</h2>
              {items.length > 0 && <button className="text-xs font-bold text-red-700 hover:underline" disabled={busy} onClick={() => window.confirm('Remove every product from the RFQ cart?') && run(() => api.delete(CART))}>Clear cart</button>}
            </div>
            {!items.length && (
              <div className="text-center py-8 text-gray-500 text-sm">
                <FiShoppingCart className="mx-auto text-3xl text-gray-300 mb-2" />
                Your RFQ cart is empty. Open a product in the catalogue and choose <b>Add to RFQ cart</b>.
              </div>
            )}
            {items.map((it) => (
              <CartLine
                key={`${it.productId}-${it.quantity}-${it.configuration || ''}-${it.specifications || ''}-${it.instructions || ''}`}
                item={it} busy={busy}
                onDraft={(d) => { if (d) drafts.current[it.productId] = d; else delete drafts.current[it.productId]; }}
                onSave={(body) => run(() => api.put(`${CART}/items/${it.productId}`, body))}
                onRemove={() => run(() => api.delete(`${CART}/items/${it.productId}`))}
              />
            ))}
          </section>

          {items.length > 0 && (
            <section className={`${card} p-4`}>
              <h2 className="font-bold text-gray-900 mb-3">RFQ details</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <label className="md:col-span-2 text-xs font-bold text-gray-600">RFQ title *
                  <input value={form.title} onChange={set('title')} maxLength={200} placeholder="e.g. New plant – electrical package" className={input} data-testid="mrfq-title" />
                </label>
                <label className="text-xs font-bold text-gray-600">Contact name<input value={form.contactName} onChange={set('contactName')} className={input} /></label>
                <label className="text-xs font-bold text-gray-600">Contact phone<input value={form.contactPhone} onChange={set('contactPhone')} className={input} /></label>
                <label className="md:col-span-2 text-xs font-bold text-gray-600">Contact email<input value={form.contactEmail} onChange={set('contactEmail')} className={input} /></label>
                <label className="md:col-span-2 text-xs font-bold text-gray-600">Delivery address *<input value={form.address} onChange={set('address')} className={input} data-testid="mrfq-address" /></label>
                <label className="text-xs font-bold text-gray-600">City *<input value={form.city} onChange={set('city')} className={input} data-testid="mrfq-city" /></label>
                <label className="text-xs font-bold text-gray-600">State *<input value={form.state} onChange={set('state')} className={input} data-testid="mrfq-state" /></label>
                <label className="text-xs font-bold text-gray-600">PIN code *<input value={form.zipCode} onChange={set('zipCode')} className={input} data-testid="mrfq-zip" /></label>
                <label className="text-xs font-bold text-gray-600">Required delivery date
                  <input type="date" value={form.requiredBy} min={new Date().toISOString().slice(0, 10)} onChange={set('requiredBy')} className={input} />
                </label>
                <label className="md:col-span-2 text-xs font-bold text-gray-600">Payment preference<input value={form.paymentPreference} onChange={set('paymentPreference')} maxLength={300} placeholder="e.g. 30 days credit, bank transfer" className={input} /></label>
                <label className="md:col-span-2 text-xs font-bold text-gray-600">Instructions for all sellers
                  <textarea rows={3} value={form.commonInstructions} onChange={set('commonInstructions')} maxLength={3000} className={input} />
                </label>
              </div>

              <div className="mt-4">
                <div className="text-xs font-bold text-gray-600 mb-1">Documents (drawings, BOQ, specifications)</div>
                <div className="flex flex-wrap gap-2 items-center">
                  {form.attachments.map((a, i) => (
                    <span key={a.url} className="text-xs bg-gray-100 rounded-lg px-2 py-1 inline-flex items-center gap-1">
                      <FiPaperclip /> {a.name}
                      <button className="text-red-600 ml-1" onClick={() => setForm({ ...form, attachments: form.attachments.filter((_, j) => j !== i) })} aria-label={`Remove ${a.name}`}>×</button>
                    </span>
                  ))}
                  <label className={`${btnGhost} cursor-pointer text-xs py-1.5`}>
                    <FiPaperclip /> {uploading ? 'Uploading…' : 'Attach file'}
                    <input type="file" className="hidden" disabled={uploading} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
                  </label>
                </div>
              </div>

              {vendors.length > 1 && (
                <div className="mt-4 p-3 rounded-xl bg-amber-50 border border-amber-200">
                  <div className="text-sm font-bold text-amber-900">Complete-package quotation (optional)</div>
                  <p className="text-xs text-amber-900 mb-2">By default each seller sees and quotes only its own products. Tick a seller below to also let it see every line (without other sellers’ names) and quote the complete package.</p>
                  {vendors.map(([id, name]) => (
                    <label key={id} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={form.packageVendorIds.includes(id)}
                        onChange={(e) => setForm({ ...form, packageVendorIds: e.target.checked ? [...form.packageVendorIds, id] : form.packageVendorIds.filter((v) => v !== id) })} />
                      {name}
                    </label>
                  ))}
                </div>
              )}

              <div className="flex justify-end mt-4">
                <button className={btnPrimary} onClick={review} disabled={busy} data-testid="review-rfq"><FiCheckCircle /> Review RFQ</button>
              </div>
            </section>
          )}
        </>
      )}

      {step === 'review' && (
        <section className={`${card} p-4 space-y-4`} data-testid="rfq-review">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
            <div><span className="text-gray-500">Title:</span> <b>{form.title}</b></div>
            <div><span className="text-gray-500">Contact:</span> {[form.contactName, form.contactPhone, form.contactEmail].filter(Boolean).join(' · ')}</div>
            <div className="md:col-span-2"><span className="text-gray-500">Deliver to:</span> {[form.address, form.city, form.state, form.zipCode].join(', ')}{form.requiredBy ? ` · by ${new Date(form.requiredBy).toLocaleDateString('en-IN')}` : ''}</div>
            {form.paymentPreference && <div><span className="text-gray-500">Payment:</span> {form.paymentPreference}</div>}
            {form.attachments.length > 0 && <div><span className="text-gray-500">Documents:</span> {form.attachments.map((a) => a.name).join(', ')}</div>}
            {form.commonInstructions && <div className="md:col-span-2"><span className="text-gray-500">Instructions:</span> {form.commonInstructions}</div>}
          </div>
          {bySeller.map(([seller, list]) => (
            <div key={seller} className="border border-gray-200 rounded-xl">
              <div className="px-3 py-2 bg-gray-50 rounded-t-xl text-sm font-bold flex justify-between">
                <span>{seller}</span>
                <span className="text-xs font-normal text-gray-500">
                  receives {list.length} line(s){list[0]?.vendorId && form.packageVendorIds.includes(String(list[0].vendorId)) ? ' + may quote the complete package' : ''}
                </span>
              </div>
              {list.map((it) => (
                <div key={it.productId} className="px-3 py-2 border-t border-gray-100 text-sm flex flex-wrap justify-between gap-2">
                  <span className="font-semibold">{it.productName}</span>
                  <span className="text-gray-600">Qty {it.quantity}{it.configuration ? ` · ${it.configuration}` : ''}{it.specifications ? ` · ${it.specifications}` : ''}</span>
                </div>
              ))}
            </div>
          ))}
          <div className="flex flex-wrap justify-between gap-2">
            <button className={btnGhost} onClick={() => setStep('edit')} disabled={busy}><FiEdit3 /> Back to edit</button>
            <button className={btnPrimary} onClick={submit} disabled={busy} data-testid="submit-multi-rfq"><FiSend /> {busy ? 'Submitting…' : `Submit RFQ (${items.length} lines)`}</button>
          </div>
        </section>
      )}
    </div>
  );
};
