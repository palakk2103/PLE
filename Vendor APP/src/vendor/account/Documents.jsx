import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, RefreshControl, View } from 'react-native';
import { File, Upload, Eye, RefreshCw, Trash2, Globe, Check } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { TextField, Select, filePart, pickDocument } from '../../kit/form';
import { DateInput } from '../../kit/DateInput';
import { Spinner } from '../../kit/Spinner';
import { BottomSheet } from '../../kit/BottomSheet';
import { ConfirmSheet } from '../../kit/VendorDialogs';
import { VendorShell } from '../layout/VendorShell';
import { Pill, Empty, Card, fmtDate } from '../components/ui';
import { FilePick } from '../components/FilePick';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { getVendorDocuments, uploadVendorDocument, deleteVendorDocument, replaceVendorDocument } from '../../modules/Vendor/services/vendorService';

const tone = (s) => (s === 'approved' ? 'green' : s === 'rejected' ? 'red' : 'yellow');

function UploadSheet({ initialCategory, hasLoa, busy, onSave, onClose }) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState(initialCategory);
  const [expiry, setExpiry] = useState('');
  const [file, setFile] = useState(null);
  const options = ['License', 'Certificate', 'Tax Document', ...(hasLoa ? [] : [{ value: 'LOA', label: 'LOA (Letter of Authorization)' }]), 'Other'];
  const save = () => {
    if (!file) return toast.error('Please select a file');
    if (category !== 'LOA' && !name.trim()) return toast.error('Please enter a document name');
    return onSave({ name: name.trim(), category, expiryDate: expiry }, file);
  };
  return (
    <BottomSheet open onClose={onClose} title="Upload Document" footer={(
      <View className="flex-row gap-2">
        <Pressable onPress={onClose} className="flex-1 h-12 rounded-xl bg-gray-100 dark:bg-white/10 items-center justify-center"><Text className="font-semibold text-gray-700 dark:text-gray-200">Cancel</Text></Pressable>
        <Pressable onPress={save} disabled={busy} className={`flex-[2] h-12 rounded-xl bg-[#AE020B] flex-row items-center justify-center gap-2 ${busy ? 'opacity-60' : ''}`}>{busy ? <Spinner size={15} /> : null}<Text className="font-bold text-white">{busy ? 'Uploading...' : 'Upload'}</Text></Pressable>
      </View>
    )}>
      <View className="gap-3 pb-2">
        <View><Text className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">Document Name</Text><TextField value={name} onChangeText={setName} placeholder={category === 'LOA' ? 'Letter of Authorization (LOA)' : ''} /></View>
        <View><Text className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">Category</Text><Select value={category} onChange={setCategory} options={options} title="Category" /></View>
        <View><Text className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">Expiry Date (optional)</Text><DateInput value={expiry} onChange={setExpiry} clearable /></View>
        <FilePick label="Upload File" file={file} onChange={setFile} hint={category === 'LOA' ? 'PDF, JPG or PNG' : 'PDF or an image'} />
      </View>
    </BottomSheet>
  );
}

/** Port of Vendor/pages/Documents (with the Letter of Authorization card). */
export function VendorDocuments() {
  const { vendor } = useVendorAuthStore();
  const vendorId = vendor?.id || vendor?._id;
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [upload, setUpload] = useState(null); // category to start with
  const [delId, setDelId] = useState(null);

  const load = useCallback(async () => {
    if (!vendorId) return;
    setLoading(true);
    try {
      const res = await getVendorDocuments();
      const data = res?.data ?? res;
      setDocs(Array.isArray(data) ? data : []);
    } catch { /* api.js shows the error */ } finally {
      setLoading(false);
    }
  }, [vendorId]);
  useEffect(() => { load(); }, [load]);

  const loa = docs.find((d) => d.category === 'LOA');

  const replace = async (doc) => {
    const file = await pickDocument(['application/pdf', 'image/jpeg', 'image/png']);
    if (!file) return;
    setBusy(true);
    try {
      await replaceVendorDocument(doc._id, filePart(file));
      toast.success('Document replaced. It will be reviewed again.');
      load();
    } catch { /* api.js shows the error */ } finally {
      setBusy(false);
    }
  };

  const save = async (data, file) => {
    setBusy(true);
    try {
      await uploadVendorDocument(data, filePart(file));
      setUpload(null);
      toast.success('Document uploaded');
      load();
    } catch { /* api.js shows the error */ } finally {
      setBusy(false);
    }
  };

  return (
    <VendorShell title="Documents" back refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
      <View className="flex-row items-start justify-between gap-2">
        <View className="flex-1">
          <View className="flex-row items-center gap-2"><File size={20} color="#AE020B" /><Text className="text-xl font-bold text-gray-900 dark:text-white">Documents</Text></View>
          <Text className="text-xs text-gray-500 dark:text-gray-400">Manage business documents and certificates</Text>
        </View>
        <Pressable onPress={() => setUpload('License')} className="flex-row items-center gap-1.5 px-3 h-10 rounded-xl bg-[#AE020B]"><Upload size={14} color="#FFFFFF" /><Text className="text-xs font-bold text-white">Upload</Text></Pressable>
      </View>

      <View className="p-4 rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/40 gap-2">
        <Text className="text-sm font-bold text-indigo-900 dark:text-indigo-100">Letter of Authorization (LOA)</Text>
        {loa ? (
          <Text className="text-xs text-indigo-800 dark:text-indigo-200">{loa.fileName || loa.name} · status <Text className="font-bold">{loa.status}</Text>{loa.replacedAt ? ` · replaced ${fmtDate(loa.replacedAt)}` : ''}</Text>
        ) : <Text className="text-xs text-indigo-800 dark:text-indigo-200">No LOA uploaded yet. Upload a signed PDF, JPG or PNG.</Text>}
        <View className="flex-row gap-2">
          {loa ? (
            <>
              <Pressable onPress={() => Linking.openURL(loa.fileUrl)} className="px-3 h-9 rounded-lg bg-white border border-indigo-200 justify-center"><Text className="text-xs font-semibold text-indigo-700">View</Text></Pressable>
              <Pressable onPress={() => replace(loa)} disabled={busy} className="px-3 h-9 rounded-lg bg-white border border-indigo-200 justify-center"><Text className="text-xs font-semibold text-indigo-700">Replace</Text></Pressable>
              <Pressable onPress={() => setDelId(loa._id)} className="px-3 h-9 rounded-lg bg-white border border-red-200 justify-center"><Text className="text-xs font-semibold text-red-600">Delete</Text></Pressable>
            </>
          ) : <Pressable onPress={() => setUpload('LOA')} className="px-3 h-9 rounded-lg bg-indigo-600 justify-center"><Text className="text-xs font-bold text-white">Upload LOA</Text></Pressable>}
        </View>
      </View>

      {loading && !docs.length ? <Text className="text-center text-gray-400 text-xs py-6">Loading documents...</Text> : docs.length ? docs.map((d) => (
        <View key={d._id} className="bg-white dark:bg-[#1A1A1A] rounded-xl p-3.5 border border-gray-200 dark:border-white/5 gap-1.5">
          <View className="flex-row items-center gap-2">
            <Text className="flex-1 font-semibold text-sm text-gray-900 dark:text-white" numberOfLines={1}>{d.name}{d.version > 1 ? `  v${d.version}` : ''}</Text>
            <Pill label={d.status} tone={tone(d.status)} />
          </View>
          <Text className="text-xs text-gray-500">{d.category === 'LOA' ? 'LOA' : d.category} · Expiry {d.expiryDate ? fmtDate(d.expiryDate) : 'N/A'}</Text>
          <View className="flex-row gap-2 justify-end">
            <Pressable onPress={() => Linking.openURL(d.fileUrl)} className="flex-row items-center gap-1 px-3 h-8 rounded-lg border border-gray-300 dark:border-white/20"><Eye size={12} color="#374151" /><Text className="text-xs text-gray-700 dark:text-gray-200">View</Text></Pressable>
            <Pressable onPress={() => replace(d)} disabled={busy} className="flex-row items-center gap-1 px-3 h-8 rounded-lg border border-gray-300 dark:border-white/20"><RefreshCw size={12} color="#374151" /><Text className="text-xs text-gray-700 dark:text-gray-200">Replace</Text></Pressable>
            <Pressable onPress={() => setDelId(d._id)} className="flex-row items-center gap-1 px-3 h-8 rounded-lg border border-red-200"><Trash2 size={12} color="#DC2626" /><Text className="text-xs text-red-600">Delete</Text></Pressable>
          </View>
        </View>
      )) : <Empty title="No documents yet" />}

      {upload ? <UploadSheet initialCategory={upload} hasLoa={!!loa} busy={busy} onSave={save} onClose={() => setUpload(null)} /> : null}
      <ConfirmSheet
        open={!!delId}
        danger
        title="Delete Document"
        message="Are you sure you want to delete this document?"
        confirmLabel="Delete"
        onConfirm={async () => { const id = delId; setDelId(null); setBusy(true); try { await deleteVendorDocument(id); toast.success('Document deleted'); load(); } catch { /* api.js */ } finally { setBusy(false); } }}
        onCancel={() => setDelId(null)}
      />
    </VendorShell>
  );
}

const LANGUAGES = [{ code: 'en', name: 'English' }, { code: 'es', name: 'Spanish' }, { code: 'fr', name: 'French' }, { code: 'de', name: 'German' }, { code: 'hi', name: 'Hindi' }];

/** Port of Vendor/pages/LanguageSettings (a preference kept on this phone, as the web keeps it in the browser). */
export function VendorLanguageSettings() {
  const { vendor } = useVendorAuthStore();
  const vendorId = vendor?.id || vendor?._id;
  const [lang, setLang] = useState('en');
  const [translations, setTranslations] = useState([]);

  useEffect(() => {
    if (!vendorId) return;
    try {
      const saved = localStorage.getItem(`vendor-${vendorId}-language`);
      if (saved) setLang(saved);
      const t = JSON.parse(localStorage.getItem(`vendor-${vendorId}-translations`) || '[]');
      if (Array.isArray(t)) setTranslations(t);
    } catch { /* ignore */ }
  }, [vendorId]);

  const choose = (code) => {
    setLang(code);
    localStorage.setItem(`vendor-${vendorId}-language`, code);
    toast.success('Language preference saved');
  };

  return (
    <VendorShell title="Language Settings" back>
      <View>
        <View className="flex-row items-center gap-2"><Globe size={20} color="#AE020B" /><Text className="text-xl font-bold text-gray-900 dark:text-white">Language Settings</Text></View>
        <Text className="text-xs text-gray-500 dark:text-gray-400">Manage interface language and product translations</Text>
      </View>
      <Card title="Interface Language">
        <View className="gap-2">
          {LANGUAGES.map((l) => (
            <Pressable key={l.code} onPress={() => choose(l.code)} className={`flex-row items-center justify-between p-3.5 rounded-lg border-2 ${lang === l.code ? 'border-[#AE020B] bg-red-50 dark:bg-red-950/20' : 'border-gray-200 dark:border-white/10'}`}>
              <Text className="text-sm font-semibold text-gray-900 dark:text-white">{l.name}</Text>
              {lang === l.code ? <Check size={16} color="#AE020B" /> : null}
            </Pressable>
          ))}
        </View>
      </Card>
      <Card title="Product Translations" subtitle="Manage translations for your products in different languages">
        {translations.length ? translations.map((t) => (
          <View key={t.id} className="py-2 border-b border-gray-100 dark:border-white/5"><Text className="text-sm font-semibold text-gray-900 dark:text-white">{t.productName}</Text><Text className="text-xs text-gray-500">{t.language}</Text></View>
        )) : <Empty title="No translations available" body="Product translations will appear here when available" />}
      </Card>
    </VendorShell>
  );
}
