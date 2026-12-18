import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FiFile, FiDownload, FiUploadCloud, FiAlertCircle,
  FiEye, FiX, FiShield, FiExternalLink, FiLock,
} from 'react-icons/fi';
import { useVendorAuthStore } from '../store/vendorAuthStore';
import { getRegistrationDocuments, uploadRegistrationDocument, getVendorProfile } from '../services/vendorService';
import toast from 'react-hot-toast';
import { getDownloadUrl } from '../../../shared/utils/documentUrl';

const STATUS_BADGE = {
  verified: { label: 'Verified', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  pending: { label: 'Under review', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  rejected: { label: 'Re-upload needed', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  resubmission_required: { label: 'Re-upload needed', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  missing: { label: 'Missing', cls: 'bg-gray-100 text-gray-600 border-gray-200' },
};

const isPdf = (url) => url && (url.toLowerCase().includes('.pdf') || url.includes('/raw/upload/') || url.includes('application/pdf'));

/**
 * Registration documents. They are view only: a vendor can add one that is missing, or upload again
 * one that PLE sent back, but can never change or delete a document that was submitted.
 */
const VendorLegalDocuments = () => {
  const { vendor, setVendor } = useVendorAuthStore();
  const [docs, setDocs] = useState(null);
  const [uploadingKey, setUploadingKey] = useState(null);
  const [previewDoc, setPreviewDoc] = useState(null);
  const [aadhaar, setAadhaar] = useState({});

  const load = useCallback(async () => {
    try {
      const res = await getRegistrationDocuments();
      const list = res?.data?.data || res?.data || res;
      setDocs(Array.isArray(list) ? list : []);
    } catch (error) {
      setDocs([]);
      toast.error(error?.response?.data?.message || 'Could not load your documents.');
    }
  }, []);

  useEffect(() => {
    load();
    getVendorProfile().then((res) => {
      const fresh = res?.data?.data || res?.data || res;
      if (fresh) setVendor(fresh);
    }).catch(() => {});
  }, [load, setVendor]);

  const handleFileUpload = async (e, doc) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) return toast.error('File size exceeds the 10MB limit.');
    const isAadhaar = /_aadhaar$/.test(doc.key);
    if (isAadhaar && !/^\d{4}$/.test(aadhaar[doc.key] || '')) return toast.error('Enter the last 4 digits of the Aadhaar number first.');

    setUploadingKey(doc.key);
    const loadingToast = toast.loading(`Uploading ${doc.label}...`);
    try {
      const res = await uploadRegistrationDocument(doc.key, file, isAadhaar ? { aadhaarLast4: aadhaar[doc.key] } : {});
      const list = res?.data?.data || res?.data || res;
      if (Array.isArray(list)) setDocs(list);
      toast.success(`${doc.label} uploaded. We will review it.`, { id: loadingToast });
    } catch (error) {
      toast.error(error?.response?.data?.message || `Failed to upload ${doc.label}.`, { id: loadingToast });
    } finally {
      setUploadingKey(null);
    }
  };

  const toDo = (docs || []).filter((d) => d.canUpload && (d.required || d.status !== 'missing'));
  const groups = [];
  (docs || []).forEach((d) => {
    // An optional document nobody has uploaded stays out of the list
    if (!d.file && !d.required) return;
    let g = groups.find((x) => x.name === d.group);
    if (!g) { g = { name: d.group, items: [] }; groups.push(g); }
    g.items.push(d);
  });

  return (
    <motion.div initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className="space-y-6 pb-12">
      <div className="bg-gradient-to-r from-gray-900 via-slate-900 to-gray-800 rounded-2xl p-6 sm:p-8 text-white shadow-lg border border-gray-700/50">
        <div className="flex items-center gap-2.5 mb-2">
          <div className="p-2 bg-primary-500/20 rounded-xl text-primary-400 border border-primary-500/30"><FiShield className="text-2xl" /></div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Legal & Registration Documents</h1>
        </div>
        <p className="text-gray-300 text-sm max-w-2xl">
          The documents you submitted at registration. You can view and download them, but they cannot be changed or deleted.
          If a document is missing, or PLE asks for it again, you can upload it here.
        </p>
      </div>

      {vendor?.verificationRemark && vendor?.verificationStatus === 'Rejected' && (
        <div className="bg-rose-50/90 border border-rose-200 rounded-xl p-4 flex gap-3 items-start text-rose-800 text-sm shadow-sm">
          <FiAlertCircle className="text-xl flex-shrink-0 mt-0.5 text-rose-600" />
          <div><span className="font-bold">Verification Reject Remark:</span> {vendor.verificationRemark}</div>
        </div>
      )}

      {toDo.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-amber-900 text-sm" data-testid="kyc-todo">
          <p className="font-bold flex items-center gap-2"><FiAlertCircle /> {toDo.length} document{toDo.length > 1 ? 's' : ''} to upload</p>
          <p className="text-xs mt-1">Upload these to keep using your account: {toDo.map((d) => d.label).join(', ')}.</p>
        </div>
      )}

      {docs === null && <p className="text-sm text-gray-500">Loading your documents...</p>}
      {docs && groups.length === 0 && <p className="text-sm text-gray-500">No documents on file.</p>}

      {groups.map((g) => (
        <div key={g.name} className="space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-gray-500">{g.name}</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {g.items.map((doc) => {
              const badge = STATUS_BADGE[doc.status] || STATUS_BADGE.pending;
              const busy = uploadingKey === doc.key;
              const needsAadhaar = doc.canUpload && /_aadhaar$/.test(doc.key);
              return (
                <div key={doc.key} className="bg-white rounded-2xl shadow-sm border border-gray-200/80 p-5 flex flex-col gap-3" data-testid={`doc-${doc.key}`}>
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-bold text-gray-900 text-sm sm:text-base flex items-center gap-2 flex-wrap">
                      {doc.label}
                      {doc.required && !doc.file && <span className="text-[10px] text-red-600 font-bold bg-red-50 border border-red-100 px-2 py-0.5 rounded-md">Required</span>}
                    </h3>
                    <span className={`text-[10px] border px-2.5 py-0.5 rounded-full font-bold uppercase tracking-wider shrink-0 ${badge.cls}`}>{badge.label}</span>
                  </div>

                  {doc.reason && <p className="text-xs text-rose-700 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2">PLE note: {doc.reason}</p>}

                  {doc.file ? (
                    <div className="border border-gray-200/90 rounded-xl p-3 bg-slate-50/70 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <FiFile className="text-xl text-primary-600 shrink-0" />
                        <p className="text-xs font-semibold text-gray-800 truncate" title={doc.file.name || doc.label}>{doc.file.name || doc.label}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button type="button" onClick={() => setPreviewDoc(doc)} className="p-2 text-gray-600 hover:text-primary-600 hover:bg-white rounded-lg" title="Quick preview"><FiEye className="text-lg" /></button>
                        <a href={getDownloadUrl(doc.file.url)} target="_blank" rel="noopener noreferrer" download className="p-2 text-primary-600 hover:bg-primary-50 rounded-lg" title="Download"><FiDownload className="text-lg" /></a>
                      </div>
                    </div>
                  ) : (
                    <div className="border border-dashed border-gray-300 rounded-xl p-4 text-center bg-gray-50/50"><p className="text-xs text-gray-500">No document uploaded yet</p></div>
                  )}

                  {needsAadhaar && (
                    <input
                      type="text" inputMode="numeric" maxLength={4} placeholder="Aadhaar last 4 digits"
                      value={aadhaar[doc.key] || ''} onChange={(e) => setAadhaar((a) => ({ ...a, [doc.key]: e.target.value.replace(/\D/g, '') }))}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono" data-testid={`aadhaar-${doc.key}`}
                    />
                  )}

                  {doc.canUpload ? (
                    <div className="relative">
                      <input type="file" accept=".pdf,image/png,image/jpeg" onChange={(e) => handleFileUpload(e, doc)} disabled={busy}
                        className="absolute inset-0 opacity-0 cursor-pointer w-full h-full disabled:cursor-not-allowed z-10" data-testid={`upload-${doc.key}`} />
                      <button type="button" disabled={busy} className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-primary-600 text-white font-semibold text-xs sm:text-sm rounded-xl disabled:opacity-50">
                        <FiUploadCloud /> {busy ? 'Uploading...' : doc.file ? 'Upload again' : 'Upload document'}
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] text-gray-400 flex items-center gap-1.5"><FiLock /> Submitted documents cannot be changed or deleted.</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}

      <AnimatePresence>
        {previewDoc && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
              <div className="p-4 border-b border-gray-200 flex items-center justify-between bg-gray-50">
                <h3 className="font-bold text-gray-900 text-sm sm:text-base">{previewDoc.label}</h3>
                <div className="flex items-center gap-2">
                  <a href={previewDoc.file.url} target="_blank" rel="noopener noreferrer" className="p-1.5 text-gray-500 hover:text-gray-700 rounded-lg" title="Open in new tab"><FiExternalLink /></a>
                  <button onClick={() => setPreviewDoc(null)} className="p-1.5 text-gray-500 hover:text-gray-700 rounded-lg"><FiX className="text-lg" /></button>
                </div>
              </div>
              <div className="flex-1 overflow-auto p-4 bg-gray-100 flex items-center justify-center min-h-[400px]">
                {isPdf(previewDoc.file.url)
                  ? <iframe src={previewDoc.file.url} title={previewDoc.label} className="w-full h-[550px] rounded-lg border bg-white" />
                  : <img src={previewDoc.file.url} alt={previewDoc.label} className="max-h-[550px] w-auto object-contain rounded-lg shadow-sm" />}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

export default VendorLegalDocuments;
