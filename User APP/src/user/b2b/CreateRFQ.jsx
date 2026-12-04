import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ArrowLeft, FileText, Inbox, Layers, UploadCloud, Check, Trash } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useLocation, useNavigate, useParams, useSearchParams } from '../../router';
import { Text } from '../../kit/Text';
import { Spinner } from '../../kit/Spinner';
import { TextField, Select, pickDocument, filePart } from '../../kit/form';
import { DateInput } from '../../kit/DateInput';
import api from '../../shared/utils/api';
import { useB2BAdminStore } from '../../modules/B2BAdmin/store/b2bAdminStore';
import { B2BShell } from './B2BShell';

const UNITS = ['pcs', 'kg', 'liters', 'meters', 'dozens', 'boxes', 'crates', 'packs', 'sets', 'tons'];
const FALLBACK_CATEGORIES = ['Electronics', 'Office Supplies', 'Industrial Hardware', 'Apparel & Clothing', 'Logistics Services'];
const Label = ({ children }) => <Text className="text-xs font-bold text-gray-700 dark:text-gray-300 mb-1.5">{children}</Text>;
const Section = ({ icon: Icon, title, children }) => (
  <View className="gap-4">
    <View className="flex-row items-center gap-2"><Icon size={14} color="#D71920" /><Text className="text-xs font-extrabold text-gray-400 uppercase tracking-wider">{title}</Text></View>
    {children}
  </View>
);

/** Port of B2BAdmin/pages/CreateRFQ.jsx (/b2b-dashboard/rfqs/new and /rfqs/:id/edit). */
export function CreateRFQ() {
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const { adminProfile, fetchAdminProfile } = useB2BAdminStore();
  const isEmployee = adminProfile?.isEmployee || adminProfile?.role === 'b2bEmployee';
  const isEditing = !!id || searchParams.get('edit') === 'true' || /\/edit$/.test(location.pathname || '');

  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [isCustom, setIsCustom] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [f, setF] = useState({
    title: '', rfqNumber: 'RFQ-AUTO-GEN', category: '', priority: 'Medium', productId: '', customProductName: '', quantity: '', targetRate: '',
    unit: 'pcs', expectedDeliveryDate: '', specifications: '', qualityStandards: '', termsConditions: '', attachment: '', vendorId: '',
  });
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => { if (!adminProfile) fetchAdminProfile(); }, [adminProfile, fetchAdminProfile]);
  useEffect(() => {
    (async () => {
      try {
        const [cat, prod, ven] = await Promise.all([
          api.get('/categories/all'), api.get('/products'),
          api.get('/b2b-user/admin/vendors', { skipErrorToast: true }).catch(() => ({ data: [] })),
        ]);
        if (cat?.data) setCategories(cat.data);
        if (prod?.data) setProducts(prod.data.products || prod.data || []);
        if (ven?.data) setVendors(ven.data.vendors || ven.data || []);
      } catch { /* the form still works with fallbacks */ }
    })();
    if (id) {
      (async () => {
        try {
          const res = await api.get(`/b2b-user/admin/rfq/${id}`);
          const d = res?.data;
          if (!d) return;
          setIsCustom(!d.productId);
          setF((x) => ({
            ...x, title: d.title || '', rfqNumber: d.rfqId, category: d.category || '', priority: d.priority || 'Medium',
            productId: d.productId ? (d.productId._id || d.productId) : '', customProductName: d.productId ? '' : (d.customProductName || ''),
            quantity: String(d.quantity || ''), targetRate: String(d.targetPrice || ''), unit: d.unit || 'pcs',
            expectedDeliveryDate: d.expectedDeliveryDate ? d.expectedDeliveryDate.slice(0, 10) : '',
            specifications: d.requirementDetails || '', qualityStandards: d.qualityStandards || '', termsConditions: d.termsConditions || '', attachment: d.attachment || '',
          }));
        } catch { toast.error('Failed to load RFQ details for editing'); }
      })();
    }
  }, [id]);

  const upload = async () => {
    let file;
    try { file = await pickDocument(['*/*']); } catch { toast.error('Could not open the file.'); return; }
    if (!file) return;
    const fd = new FormData();
    fd.append('file', filePart(file));
    try {
      setUploading(true);
      const res = await api.post('/b2b-user/admin/rfq/upload', fd);
      if (res?.data?.url) { set('attachment')(res.data.url); toast.success('File uploaded successfully!'); }
      else toast.error('The file could not be uploaded. Please try again.');
    } catch { /* the API client shows the server's reason */ } finally { setUploading(false); }
  };

  // A Direct RFQ goes to the vendor as soon as it is created; it has no draft state.
  const isNewDirect = !id && isEmployee && isCustom && !!f.vendorId;
  const submit = async (status) => {
    if (isNewDirect && status === 'Draft') { toast.error('A Direct RFQ cannot be saved as a draft.'); return; }
    if (isCustom && !f.customProductName.trim()) { toast.error('Please specify a product name.'); return; }
    if (!isCustom && !f.productId) { toast.error('Please select a platform product.'); return; }
    if (!f.quantity || Number(f.quantity) <= 0) { toast.error('Please enter a valid quantity.'); return; }
    if (!f.targetRate || Number(f.targetRate) <= 0) { toast.error('Please enter a valid target rate per unit.'); return; }
    const payload = {
      title: f.title || f.customProductName || 'Procurement Request', category: f.category || 'General', priority: f.priority,
      productId: isCustom ? undefined : f.productId, customProductName: isCustom ? f.customProductName : undefined,
      quantity: Number(f.quantity), targetPrice: Number(f.targetRate), requirementDetails: f.specifications, qualityStandards: f.qualityStandards,
      termsConditions: f.termsConditions, expectedDeliveryDate: f.expectedDeliveryDate, attachment: f.attachment, status,
      vendorId: isNewDirect ? f.vendorId : undefined,
    };
    try {
      setSubmitting(true);
      let res;
      if (id) {
        res = await api.put(`/b2b-user/admin/rfq/${id}`, payload);
        if (status === 'Submitted' && res?.data?.status === 'Draft') res = await api.post(`/b2b-user/admin/rfq/${id}/submit`);
      } else if (isNewDirect) res = await api.post('/b2b-user/employee/direct-rfq', payload);
      else res = await api.post('/b2b-user/admin/rfq', payload);
      if (res.success || res.data) {
        const sentTo = isNewDirect ? 'Direct RFQ Sent to Vendor!' : (!isCustom ? 'RFQ sent to the product seller!' : 'RFQ Submitted to Super Admin!');
        toast.success(status === 'Submitted' ? sentTo : 'RFQ Draft Saved!');
        navigate('/b2b-dashboard/rfqs');
      }
    } catch { /* the API client shows the error */ } finally { setSubmitting(false); }
  };

  const customUnit = !UNITS.includes(f.unit) || f.unit === '';
  const categoryOptions = [{ value: '', label: 'Choose a Category' }, ...(categories.length ? categories.map((c) => ({ value: c.name, label: c.name })) : FALLBACK_CATEGORIES.map((c) => ({ value: c, label: c })))];

  return (
    <B2BShell>
      <View className="flex-row items-center justify-between">
        <Pressable onPress={() => navigate('/b2b-dashboard/rfqs')} className="flex-row items-center gap-2"><ArrowLeft size={15} color="#4B5563" /><Text className="text-sm font-semibold text-gray-600">Back to Sourcing Center</Text></Pressable>
        <Text className="text-xs font-mono font-bold text-gray-400">Ref ID: {f.rfqNumber}</Text>
      </View>
      <View className="bg-white dark:bg-[#121212] rounded-3xl border border-gray-100 dark:border-white/10 p-5 gap-6">
        <View>
          <Text className="text-xl font-black text-gray-900 dark:text-white tracking-tight">{isEditing ? 'Modify Request for Quotation' : 'Create New Request for Quotation'}</Text>
          <Text className="text-xs text-gray-500 mt-1">Fill in detailed specifications, delivery dates, and terms for bidding.</Text>
        </View>

        <Section icon={Layers} title="General Information">
          <View><Label>RFQ Title / Requirement Name *</Label><TextField value={f.title} onChangeText={set('title')} placeholder="e.g. Sourcing Bulk Cotton Uniforms for Logistics Team" /></View>
          <View><Label>Priority Level</Label><Select value={f.priority} onChange={set('priority')} options={[{ value: 'Low', label: 'Low Priority' }, { value: 'Medium', label: 'Medium Priority' }, { value: 'High', label: 'High Priority' }]} title="Priority" /></View>
          <View><Label>Category Selection *</Label><Select value={f.category} onChange={set('category')} options={categoryOptions} title="Category" /></View>
          {isEmployee && isCustom && !id ? (
            <View><Label>Target Vendor (Optional Direct RFQ)</Label><Select value={f.vendorId} onChange={set('vendorId')} options={[{ value: '', label: 'Open to all vendors (Standard RFQ)' }, ...vendors.map((v) => ({ value: v._id || v.id, label: `${v.storeName || v.name} (${v.email})` }))]} title="Target Vendor" /></View>
          ) : null}
        </Section>

        <View className="h-px bg-gray-100" />
        <Section icon={Inbox} title="Product / Sourcing Specifications">
          <View className="flex-row gap-1 p-1 bg-gray-100 rounded-xl">
            {[[true, 'Custom Sourcing Request'], [false, 'Source Existing Platform Product']].map(([v, l]) => (
              <Pressable key={l} onPress={() => setIsCustom(v)} className={`flex-1 px-3 py-2 rounded-lg ${isCustom === v ? 'bg-white' : ''}`}><Text className={`text-xs font-bold text-center ${isCustom === v ? 'text-gray-800' : 'text-gray-500'}`}>{l}</Text></Pressable>
            ))}
          </View>
          {isCustom
            ? <View><Label>Custom Product Name *</Label><TextField value={f.customProductName} onChangeText={set('customProductName')} placeholder="e.g. High Density EPS Packing Boxes" /></View>
            : <View><Label>Select Platform Product *</Label><Select value={f.productId} onChange={set('productId')} options={[{ value: '', label: 'Search/Choose Platform Catalog' }, ...products.map((p) => ({ value: p._id, label: `${p.name} (Price: Rs. ${p.price})` }))]} title="Platform product" /></View>}
          <View>
            <Label>Required Quantity *</Label>
            <View className="flex-row gap-2">
              <View className="flex-1"><TextField value={f.quantity} onChangeText={set('quantity')} keyboardType="number-pad" placeholder="100" /></View>
              <View style={{ width: 110 }}><Select value={customUnit ? 'custom' : f.unit} onChange={(v) => set('unit')(v === 'custom' ? '' : v)} options={[...UNITS, 'custom'].map((u) => ({ value: u, label: u === 'custom' ? 'Custom...' : u }))} title="Unit" /></View>
            </View>
            {customUnit ? <View className="mt-2"><TextField value={f.unit} onChangeText={set('unit')} placeholder="Specify Unit" /></View> : null}
          </View>
          <View><Label>Target Rate (per unit) ₹ *</Label><TextField value={f.targetRate} onChangeText={set('targetRate')} keyboardType="decimal-pad" placeholder="0.00" /></View>
          <View><Label>Expected Delivery Timeline</Label><DateInput value={f.expectedDeliveryDate} onChange={set('expectedDeliveryDate')} clearable /></View>
        </Section>

        <View className="h-px bg-gray-100" />
        <Section icon={FileText} title="Procurement Requirements">
          <View><Label>Technical Specifications & Details</Label><TextField value={f.specifications} onChangeText={set('specifications')} multiline numberOfLines={4} placeholder="List size constraints, core material grade specifications, color hex codes, packaging requirements..." /></View>
          <View><Label>Quality Standards & Certificates</Label><TextField value={f.qualityStandards} onChangeText={set('qualityStandards')} placeholder="e.g. ISO 9001 certified, RoHS Compliant, OEKO-TEX standard" /></View>
          <View><Label>Terms & Conditions</Label><TextField value={f.termsConditions} onChangeText={set('termsConditions')} placeholder="e.g. NET 30 Days payment timeline, inspection on arrival" /></View>
        </Section>

        <View className="h-px bg-gray-100" />
        <Section icon={UploadCloud} title="Document Attachments">
          <View className="border border-dashed border-gray-200 rounded-2xl p-5 items-center">
            <UploadCloud size={30} color="#D71920" />
            <Text className="text-xs font-bold text-gray-800 mt-2">Upload Technical Blueprints or CAD files</Text>
            <Text className="text-[10px] text-gray-400 mt-0.5">Formats supported: PDF, DOCX, ZIP, PNG, JPG (Max 5MB)</Text>
            <Pressable onPress={upload} disabled={uploading} className="mt-3 bg-[#D71920] px-4 py-2 rounded-lg flex-row items-center gap-2">{uploading ? <Spinner size={13} /> : null}<Text className="text-white text-xs font-bold">{uploading ? 'Uploading...' : 'Choose File'}</Text></Pressable>
            {f.attachment ? (
              <View className="mt-4 flex-row items-center gap-2 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 self-stretch">
                <Check size={14} color="#059669" /><Text className="flex-1 font-semibold text-[10px] text-emerald-800" numberOfLines={1}>{f.attachment}</Text>
                <Pressable onPress={() => set('attachment')('')} className="p-1" accessibilityLabel="Remove attachment"><Trash size={14} color="#DC2626" /></Pressable>
              </View>
            ) : null}
          </View>
        </Section>

        <View className="flex-row justify-end gap-2 pt-4 border-t border-gray-100 flex-wrap">
          <Pressable onPress={() => navigate('/b2b-dashboard/rfqs')} className="px-4 py-2.5 bg-gray-50 rounded-xl"><Text className="text-xs font-bold text-gray-600">Cancel</Text></Pressable>
          {!isNewDirect ? <Pressable onPress={() => submit('Draft')} disabled={submitting} className="px-4 py-2.5 border border-gray-200 rounded-xl"><Text className="text-xs font-bold text-gray-700">Save as Draft</Text></Pressable> : null}
          <Pressable onPress={() => submit('Submitted')} disabled={submitting} className={`px-5 py-2.5 bg-[#D71920] rounded-xl flex-row items-center gap-2 ${submitting ? 'opacity-60' : ''}`}>{submitting ? <Spinner size={12} /> : null}<Text className="text-white text-xs font-bold">Submit RFQ</Text></Pressable>
        </View>
      </View>
    </B2BShell>
  );
}

export default CreateRFQ;
