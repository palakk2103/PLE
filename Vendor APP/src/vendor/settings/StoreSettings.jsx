import { useEffect, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { Upload, Trash2, CheckCircle, MapPin, Save, Shield } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { TextField, Select } from '../../kit/form';
import { Spinner } from '../../kit/Spinner';
import { Chips } from '../components/ui';
import { OtpSheet } from '../components/OtpSheet';
import api from '../../shared/utils/api';
import { uploadVendorImage } from '../../modules/Vendor/services/vendorService';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { INDIAN_STATES, addressChanged, addressError, addressFields, addressPayload, savedAddress } from '../../modules/Vendor/utils/storeAddress';
import { pickImageFiles } from '../../services/imagePick';

const DEFAULT_THEME = { primaryColor: '#7B0A0A', accentColor: '#F59E0B' };
const HEX = /^#[0-9a-fA-F]{6}$/;

function L({ children }) {
  return <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">{children}</Text>;
}

function ColorField({ label, value, onChange }) {
  return (
    <View className="flex-1">
      <L>{label}</L>
      <View className="flex-row items-center gap-2">
        <View style={{ width: 36, height: 36, borderRadius: 8, backgroundColor: HEX.test(value) ? value : '#000000' }} className="border border-gray-300" />
        <View className="flex-1"><TextField value={value} onChangeText={(v) => onChange(v.toUpperCase())} maxLength={7} autoCapitalize="characters" /></View>
      </View>
    </View>
  );
}

function ImageField({ label, hint, value, onChange, wide }) {
  const [busy, setBusy] = useState(false);
  const pick = async () => {
    const [file] = await pickImageFiles({ tooBig: () => 'Image must be under 5 MB.' });
    if (!file) return;
    setBusy(true);
    try {
      const res = await uploadVendorImage(file, 'vendors/store');
      const url = res?.data?.url;
      if (!url) throw new Error('no url');
      onChange(url);
    } catch {
      toast.error('Could not upload the image. Please try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <View>
      <L>{label}</L>
      <Text className="text-[11px] text-gray-500 mb-2">{hint}</Text>
      <View className="flex-row items-center gap-3">
        <View style={{ width: wide ? 120 : 64, height: 64, borderRadius: 10 }} className="bg-gray-100 dark:bg-white/10 overflow-hidden items-center justify-center">
          {value ? <Image source={{ uri: value }} style={{ width: wide ? 120 : 64, height: 64 }} resizeMode="cover" /> : null}
        </View>
        <Pressable onPress={pick} disabled={busy} className="flex-row items-center gap-1.5 px-3 h-9 rounded-lg border border-gray-300 dark:border-white/20">
          {busy ? <Spinner size={13} color="#374151" /> : <Upload size={13} color="#374151" />}
          <Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">{busy ? 'Uploading…' : value ? 'Change' : 'Upload'}</Text>
        </Pressable>
        {value ? <Pressable onPress={() => onChange('')} disabled={busy} className="flex-row items-center gap-1 px-2 h-9"><Trash2 size={13} color="#DC2626" /><Text className="text-xs text-red-600">Remove</Text></Pressable> : null}
      </View>
    </View>
  );
}

/** Port of Vendor/components/settings/StoreAppearance: what customers see on the seller page. */
function StoreAppearance({ managed }) {
  const navigate = useNavigate();
  const [loaded, setLoaded] = useState(null);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  const hydrate = (d) => {
    setLoaded(d);
    setForm({
      storeLogo: d.storeLogo || '', bannerUrl: d.public?.bannerUrl || '', tagline: d.public?.tagline || '', about: d.public?.about || '',
      businessHours: d.public?.businessHours || '', primaryColor: d.public?.theme?.primaryColor || DEFAULT_THEME.primaryColor, accentColor: d.public?.theme?.accentColor || DEFAULT_THEME.accentColor,
    });
  };

  useEffect(() => {
    if (managed) return undefined;
    let alive = true;
    api.get('/vendor/store-profile').then((res) => { if (alive) hydrate(res?.data ?? res); }).catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, [managed]);

  if (managed) return <Text className="text-sm text-gray-600 dark:text-gray-300">Your storefront is set up by the Shop Administrator.</Text>;
  if (error) return <Text className="text-sm text-red-600">Could not load your storefront settings.</Text>;
  if (!form) return <Text className="text-sm text-gray-500">Loading storefront settings…</Text>;

  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const colorsOk = HEX.test(form.primaryColor) && HEX.test(form.accentColor);
  const business = loaded.public?.business || {};

  const save = async () => {
    if (!colorsOk) return toast.error('Colours must look like #7B0A0A.');
    setSaving(true);
    try {
      const res = await api.put('/vendor/store-profile', {
        storeLogo: form.storeLogo, bannerUrl: form.bannerUrl, tagline: form.tagline, about: form.about, businessHours: form.businessHours,
        theme: { primaryColor: form.primaryColor, accentColor: form.accentColor },
      });
      hydrate(res?.data ?? res);
      toast.success('Storefront saved. Customers see it now.');
    } catch { /* api.js shows the server's message */ } finally {
      setSaving(false);
    }
    return null;
  };

  return (
    <View className="gap-4">
      <ImageField label="Store logo" hint="Square image, shown on the Best Sellers list and your page." value={form.storeLogo} onChange={set('storeLogo')} />
      <ImageField label="Store banner" hint="Wide image at the top of your page (about 1200 × 400)." value={form.bannerUrl} onChange={set('bannerUrl')} wide />
      <View className="flex-row gap-3">
        <ColorField label="Theme colour" value={form.primaryColor} onChange={set('primaryColor')} />
        <ColorField label="Accent colour" value={form.accentColor} onChange={set('accentColor')} />
      </View>
      <View><L>Tagline ({form.tagline.length}/100)</L><TextField value={form.tagline} onChangeText={(v) => set('tagline')(v.slice(0, 100))} placeholder="Genuine electronics since 2010" /></View>
      <View>
        <L>About your business ({form.about.length}/1500)</L>
        <TextField multiline value={form.about} onChangeText={(v) => set('about')(v.slice(0, 1500))} placeholder="What you sell, warranty, delivery promise…" />
        <Text className="text-[11px] text-gray-400 mt-1">Phone numbers, emails and links are not allowed here. Customers reach you through chat.</Text>
      </View>
      <View><L>Business hours</L><TextField value={form.businessHours} onChangeText={(v) => set('businessHours')(v.slice(0, 100))} placeholder="Mon-Sat 10AM-7PM" /></View>
      <View className="p-3 rounded-xl bg-gray-50 dark:bg-white/5 gap-1">
        <Text className="text-xs font-bold text-gray-700 dark:text-gray-200">Business details shown to customers</Text>
        <Text className="text-xs text-gray-600 dark:text-gray-300">Name: {business.businessName || business.ownerName || '—'}</Text>
        <View className="flex-row items-center gap-1"><Text className="text-xs text-gray-600 dark:text-gray-300">GST: {business.gstNumber || '—'}</Text>{business.gstVerified ? <CheckCircle size={12} color="#16A34A" /> : null}</View>
        <View className="flex-row items-center gap-1"><MapPin size={12} color="#6B7280" /><Text className="text-xs text-gray-600 dark:text-gray-300 flex-1">{business.address?.text || 'No address yet'}</Text></View>
        <Text className="text-[11px] text-gray-500">These come from your verified business profile. To change them, update your <Text onPress={() => navigate('/vendor/settings/business')} className="font-bold text-[#AE020B]">Business Profile</Text>.</Text>
      </View>
      {/* Storefront preview card */}
      <View className="rounded-xl overflow-hidden border border-gray-200 dark:border-white/10">
        <View style={{ height: 70, backgroundColor: HEX.test(form.primaryColor) ? form.primaryColor : DEFAULT_THEME.primaryColor }}>
          {form.bannerUrl ? <Image source={{ uri: form.bannerUrl }} style={{ width: '100%', height: 70 }} /> : null}
        </View>
        <View className="p-3 flex-row items-center gap-3 bg-white dark:bg-[#1A1A1A]">
          <View style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: HEX.test(form.accentColor) ? form.accentColor : DEFAULT_THEME.accentColor }} className="overflow-hidden bg-gray-100">
            {form.storeLogo ? <Image source={{ uri: form.storeLogo }} style={{ width: 40, height: 40 }} /> : null}
          </View>
          <View className="flex-1"><Text className="font-bold text-gray-900 dark:text-white">{loaded.storeName}</Text>{form.tagline ? <Text className="text-xs text-gray-500" numberOfLines={1}>{form.tagline}</Text> : null}</View>
        </View>
      </View>
      <Pressable onPress={save} disabled={saving || !colorsOk} className={`h-12 rounded-xl bg-[#AE020B] flex-row items-center justify-center gap-2 ${saving || !colorsOk ? 'opacity-60' : ''}`}>
        {saving ? <Spinner size={15} /> : <Save size={16} color="#FFFFFF" />}<Text className="font-bold text-white">{saving ? 'Saving…' : 'Save storefront'}</Text>
      </Pressable>
    </View>
  );
}

const SECTIONS = [{ value: 'storefront', label: 'Storefront' }, { value: 'identity', label: 'Store Identity' }, { value: 'contact', label: 'Contact Info' }, { value: 'social', label: 'Social Media' }];
const TIMEZONES = [{ value: 'UTC', label: 'UTC' }, { value: 'America/New_York', label: 'Eastern Time' }, { value: 'America/Chicago', label: 'Central Time' }, { value: 'America/Denver', label: 'Mountain Time' }, { value: 'America/Los_Angeles', label: 'Pacific Time' }, { value: 'Asia/Kolkata', label: 'IST (India)' }];
const CURRENCIES = [{ value: 'INR', label: 'INR (₹)' }, { value: 'USD', label: 'USD ($)' }, { value: 'EUR', label: 'EUR (€)' }, { value: 'GBP', label: 'GBP (£)' }];

const STATE_OPTIONS = [{ value: '', label: 'Select state' }, ...INDIAN_STATES.map((s) => ({ value: s, label: s }))];

/** Port of Vendor/pages/settings/StoreSettings. */
export function StoreSettings() {
  const { vendor, updateProfile, verifyProfileOTP, resendProfileOTP } = useVendorAuthStore();
  const managed = vendor?.role === 'managed_vendor';
  const [section, setSection] = useState('storefront');
  const [form, setForm] = useState({});
  const [pendingId, setPendingId] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!vendor) return;
    setForm({
      storeName: vendor.storeName || '', storeLogo: vendor.storeLogo || '', storeDescription: vendor.storeDescription || '',
      email: vendor.email || '', phone: vendor.phone || '',
      ...addressFields(savedAddress(vendor)),
      businessHours: vendor.businessHours || 'Mon-Fri 9AM-6PM', timezone: vendor.timezone || 'UTC', currency: vendor.currency || 'INR',
      socialMedia: vendor.socialMedia || { facebook: '', instagram: '', twitter: '', linkedin: '' },
    });
  }, [vendor]);

  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const setSocial = (k) => (v) => setForm((f) => ({ ...f, socialMedia: { ...f.socialMedia, [k]: v } }));

  const save = async () => {
    if (!vendor) return;
    // Checked only when edited, so an old address does not block saving other settings
    const editedAddress = addressChanged(form, savedAddress(vendor));
    const problem = editedAddress ? addressError(form) : '';
    if (problem) return toast.error(problem);
    const phone = String(form.phone || '').trim();
    if (phone !== String(vendor.phone || '').trim() && !/^\d{10}$/.test(phone)) return toast.error('Contact phone must be 10 digits.');
    setSaving(true);
    try {
      const res = await updateProfile({ storeName: form.storeName, storeLogo: form.storeLogo, storeDescription: form.storeDescription, phone: form.phone, ...(editedAddress && { address: addressPayload(form) }) });
      if (res?.pendingUpdateId) {
        setPendingId(res.pendingUpdateId);
        toast.success('We emailed you a code. Enter it to save your changes.');
      } else {
        toast.success('Store settings saved successfully');
      }
    } catch { /* api.js shows the error */ } finally {
      setSaving(false);
    }
    return null;
  };

  if (!vendor) return <Text className="text-sm text-gray-500">Loading vendor information...</Text>;

  return (
    <View className="gap-4">
      <View>
        <Text className="text-lg font-bold text-gray-900 dark:text-white">Store Settings</Text>
        <Text className="text-xs text-gray-500">Configure your store identity and information</Text>
      </View>
      <Chips options={SECTIONS} value={section} onChange={setSection} />
      {section === 'storefront' ? <StoreAppearance managed={managed} /> : (
        <View className="gap-3.5">
          {managed ? (
            <View className="p-3 rounded-xl bg-blue-50 border border-blue-200 flex-row gap-2">
              <Shield size={16} color="#2563EB" />
              <View className="flex-1"><Text className="text-xs font-bold text-blue-900">Managed Store Notice</Text><Text className="text-xs text-blue-800">Your store settings and identity are managed by the Shop Administrator. Editing is disabled for managed accounts.</Text></View>
            </View>
          ) : null}
          {section === 'identity' ? (
            <>
              <View><L>Store Name *</L><TextField value={form.storeName || ''} onChangeText={set('storeName')} editable={!managed} /></View>
              <View><L>Store Logo URL</L><TextField value={form.storeLogo || ''} onChangeText={set('storeLogo')} editable={!managed} placeholder="data/logos/logo.png" autoCapitalize="none" /></View>
              <View><L>Store Description</L><TextField multiline value={form.storeDescription || ''} onChangeText={set('storeDescription')} editable={!managed} placeholder="Brief description of your store" /></View>
              <View className="flex-row gap-2">
                <View className="flex-1"><L>Timezone</L><Select value={form.timezone || 'UTC'} onChange={set('timezone')} options={TIMEZONES} title="Timezone" disabled={managed} /></View>
                <View className="flex-1"><L>Currency</L><Select value={form.currency || 'INR'} onChange={set('currency')} options={CURRENCIES} title="Currency" disabled={managed} /></View>
              </View>
            </>
          ) : null}
          {section === 'contact' ? (
            <>
              <View><L>Contact Email *</L><TextField value={form.email || ''} onChangeText={set('email')} editable={false} keyboardType="email-address" /></View>
              <View><L>Contact Phone *</L><TextField value={form.phone || ''} onChangeText={set('phone')} editable={!managed} keyboardType="phone-pad" /></View>
              <View>
                <Text className="text-sm font-bold text-gray-800 dark:text-gray-100">Pickup address</Text>
                <Text className="text-xs text-gray-500">The courier collects your parcels from this address.</Text>
              </View>
              <View><L>Address line 1 (shop / house no., road) *</L><TextField value={form.street || ''} onChangeText={set('street')} editable={!managed} maxLength={80} placeholder="12 Commercial Street" /></View>
              <View><L>Address line 2 / landmark</L><TextField value={form.street2 || ''} onChangeText={set('street2')} editable={!managed} maxLength={80} placeholder="Near City Mall (optional)" /></View>
              <View><L>City *</L><TextField value={form.city || ''} onChangeText={set('city')} editable={!managed} maxLength={60} placeholder="Mumbai" /></View>
              <View><L>State *</L><Select value={form.state || ''} onChange={set('state')} options={STATE_OPTIONS} title="State" disabled={managed} /></View>
              <View className="flex-row gap-2">
                <View className="flex-1"><L>PIN code *</L><TextField value={form.zipCode || ''} onChangeText={set('zipCode')} editable={!managed} maxLength={6} keyboardType="number-pad" placeholder="400001" /></View>
                <View className="flex-1"><L>Country</L><TextField value="India" editable={false} /></View>
              </View>
              <View><L>Business Hours</L><TextField value={form.businessHours || ''} onChangeText={set('businessHours')} editable={!managed} placeholder="Mon-Fri 9AM-6PM" /></View>
            </>
          ) : null}
          {section === 'social' ? (
            <>
              {['facebook', 'instagram', 'twitter', 'linkedin'].map((k) => (
                <View key={k}><L>{k[0].toUpperCase() + k.slice(1)}</L><TextField value={form.socialMedia?.[k] || ''} onChangeText={setSocial(k)} editable={!managed} placeholder={`https://${k}.com/yourpage`} autoCapitalize="none" keyboardType="url" /></View>
              ))}
            </>
          ) : null}
          {!managed ? (
            <Pressable onPress={save} disabled={saving} className={`h-12 rounded-xl bg-[#AE020B] flex-row items-center justify-center gap-2 ${saving ? 'opacity-60' : ''}`}>
              {saving ? <Spinner size={15} /> : <Save size={16} color="#FFFFFF" />}<Text className="font-bold text-white">Save Settings</Text>
            </Pressable>
          ) : null}
        </View>
      )}
      <OtpSheet
        open={!!pendingId}
        onClose={() => setPendingId(null)}
        email={vendor?.email}
        onVerify={async (otp) => { await verifyProfileOTP(pendingId, otp); setPendingId(null); toast.success('Store settings saved successfully'); }}
        onResend={() => resendProfileOTP(pendingId)}
      />
    </View>
  );
}

export default StoreSettings;
