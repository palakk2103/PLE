import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FiAward,
  FiLayers,
  FiAlertTriangle,
  FiCheckCircle,
  FiClock,
  FiExternalLink,
  FiUpload,
  FiXCircle,
  FiRefreshCw,
} from 'react-icons/fi';
import toast from 'react-hot-toast';
import {
  checkBrandDuplicate,
  getApprovedParentCategories,
  getMyBasCasApplications,
  submitBasApplication,
  submitCasApplication,
  withdrawBasCasApplication,
  uploadMissingLoaToApplication,
} from '../../../../shared/services/basCasService';

const COUNTRIES = [
  'India',
  'China',
  'Taiwan',
  'United States',
  'South Korea',
  'Japan',
  'Germany',
  'United Kingdom',
  'Singapore',
  'Malaysia',
  'Vietnam',
  'Thailand',
  'France',
  'Italy',
  'Netherlands',
  'Other',
];

const STATUS_BADGE = {
  DRAFT: 'bg-slate-100 text-slate-700',
  SUBMITTED: 'bg-blue-100 text-blue-700',
  UNDER_REVIEW: 'bg-indigo-100 text-indigo-700',
  ADDITIONAL_INFO_REQUIRED: 'bg-amber-100 text-amber-800',
  PENDING_LOA: 'bg-orange-100 text-orange-800',
  APPROVED: 'bg-emerald-100 text-emerald-700',
  REJECTED: 'bg-red-100 text-red-700',
  WITHDRAWN: 'bg-gray-100 text-gray-600',
};

const BrandCategoryApplications = () => {
  const [applicationType, setApplicationType] = useState('BAS'); // 'BAS' | 'CAS'
  const [applications, setApplications] = useState([]);
  const [parentCategories, setParentCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // BAS Form State
  const [brandName, setBrandName] = useState('');
  const [countryOfOrigin, setCountryOfOrigin] = useState('India');
  const [loaRequired, setLoaRequired] = useState('YES'); // 'YES' | 'NO'
  const [loaDocumentUrl, setLoaDocumentUrl] = useState('');
  const [loaDocumentName, setLoaDocumentName] = useState('');
  const [duplicateBrand, setDuplicateBrand] = useState(null);
  const [checkingBrand, setCheckingBrand] = useState(false);

  // CAS Form State
  const [categoryName, setCategoryName] = useState('');
  const [isSubcategory, setIsSubcategory] = useState('NO'); // 'YES' | 'NO'
  const [parentCategoryId, setParentCategoryId] = useState('');
  const [gstApplicable, setGstApplicable] = useState('YES'); // 'YES' | 'NO'

  // Missing LOA Upload Modal/Inline State
  const [loaTargetAppId, setLoaTargetAppId] = useState(null);
  const [missingLoaUrl, setMissingLoaUrl] = useState('');
  const [missingLoaLabel, setMissingLoaLabel] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const [appsRes, catsRes] = await Promise.all([
        getMyBasCasApplications(),
        getApprovedParentCategories(),
      ]);
      const appsData = appsRes?.data?.data || appsRes?.data || {};
      const catsData = catsRes?.data?.data || catsRes?.data || {};
      setApplications(appsData.applications || []);
      setParentCategories(catsData.categories || []);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to load BAS/CAS applications');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCheckBrandDuplicate = async (nameToCheck = brandName) => {
    const trimmed = String(nameToCheck || '').trim();
    if (!trimmed) {
      setDuplicateBrand(null);
      return null;
    }
    setCheckingBrand(true);
    try {
      const res = await checkBrandDuplicate(trimmed);
      const checkData = res?.data?.data || res?.data || {};
      const existing = checkData.existingBrand || null;
      setDuplicateBrand(checkData.exists ? existing : null);
      return checkData.exists ? existing : null;
    } catch {
      setDuplicateBrand(null);
      return null;
    } finally {
      setCheckingBrand(false);
    }
  };

  const handleFileToDataUrl = (file, onDone) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error('File size must be under 5 MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      onDone(String(reader.result || ''), file.name);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitBas = async (e) => {
    e.preventDefault();
    if (!brandName.trim()) return toast.error('Brand Name is mandatory');
    if (!countryOfOrigin) return toast.error('Country of Origin is mandatory');
    if (loaRequired === 'YES' && !loaDocumentUrl.trim()) {
      return toast.error('LOA Document is required when LOA is marked Yes');
    }

    setSubmitting(true);
    try {
      const res = await submitBasApplication({
        brandName: brandName.trim(),
        countryOfOrigin,
        loaRequired: loaRequired === 'YES',
        loaDocumentUrl: loaRequired === 'YES' ? loaDocumentUrl.trim() : '',
        loaDocumentName: loaRequired === 'YES' ? loaDocumentName.trim() || 'LOA Document' : '',
      });
      toast.success(res?.data?.message || 'BAS application submitted');
      setBrandName('');
      setLoaDocumentUrl('');
      setLoaDocumentName('');
      setDuplicateBrand(null);
      await loadData();
    } catch (err) {
      const dup = err?.response?.data?.data?.existingBrand;
      if (err?.response?.status === 409 && dup) {
        setDuplicateBrand(dup);
        toast.error('Brand Already Exists in PLE Central Brand Registry');
      } else {
        toast.error(err?.response?.data?.message || 'Failed to submit BAS application');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitCas = async (e) => {
    e.preventDefault();
    if (!categoryName.trim()) return toast.error('Category Name is mandatory');
    if (isSubcategory === 'YES' && !parentCategoryId) {
      return toast.error('Please select an approved Parent Category');
    }

    setSubmitting(true);
    try {
      const res = await submitCasApplication({
        categoryName: categoryName.trim(),
        isSubcategory: isSubcategory === 'YES',
        parentCategoryId: isSubcategory === 'YES' ? parentCategoryId : null,
        gstApplicable: gstApplicable === 'YES',
      });
      toast.success(res?.data?.message || 'CAS application submitted');
      setCategoryName('');
      setIsSubcategory('NO');
      setParentCategoryId('');
      await loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to submit CAS application');
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async (applicationId) => {
    try {
      await withdrawBasCasApplication(applicationId);
      toast.success('Application withdrawn');
      await loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to withdraw application');
    }
  };

  const handleUploadMissingLoa = async (applicationId) => {
    if (!missingLoaUrl.trim()) {
      return toast.error('Please provide an LOA document');
    }
    try {
      await uploadMissingLoaToApplication(applicationId, {
        loaFileUrl: missingLoaUrl.trim(),
        loaLabel: missingLoaLabel.trim() || 'LOA Document',
      });
      toast.success('LOA document uploaded and submitted for review');
      setLoaTargetAppId(null);
      setMissingLoaUrl('');
      setMissingLoaLabel('');
      await loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to upload LOA');
    }
  };

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Brand & Category Applications</h1>
          <p className="text-sm text-slate-600 mt-1">
            Unified BAS (Brand Allotment Scheme) & CAS (Category Allotment Scheme) application portal linked to the PLE Central Registry.
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50"
        >
          <FiRefreshCw className="w-4 h-4" />
          Refresh
        </button>
      </div>

      {/* Unified Entry Point Selector */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900 mb-3">
          What would you like to apply for?
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => setApplicationType('BAS')}
            className={`flex items-start gap-3 p-4 rounded-xl border-2 text-left transition ${
              applicationType === 'BAS'
                ? 'border-indigo-600 bg-indigo-50/50'
                : 'border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="p-2.5 rounded-lg bg-indigo-100 text-indigo-700">
              <FiAward className="w-5 h-5" />
            </div>
            <div>
              <div className="font-semibold text-slate-900">1. BAS — Brand Application</div>
              <div className="text-xs text-slate-600 mt-1">
                Apply to register a brand in the PLE Central Brand Registry and submit LOA declaration/documentation.
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setApplicationType('CAS')}
            className={`flex items-start gap-3 p-4 rounded-xl border-2 text-left transition ${
              applicationType === 'CAS'
                ? 'border-indigo-600 bg-indigo-50/50'
                : 'border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="p-2.5 rounded-lg bg-emerald-100 text-emerald-700">
              <FiLayers className="w-5 h-5" />
            </div>
            <div>
              <div className="font-semibold text-slate-900">2. CAS — Category Application</div>
              <div className="text-xs text-slate-600 mt-1">
                Apply to register a top-level category or subcategory under an approved Central Registry parent.
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* BAS Form */}
      {applicationType === 'BAS' && (
        <form onSubmit={handleSubmitBas} className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-semibold text-slate-900">BAS — Brand Registration Application</h3>
            <span className="text-xs px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 font-medium">
              Central Brand Registry
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Brand Name <span className="text-red-500">*</span>
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={brandName}
                  onChange={(e) => {
                    setBrandName(e.target.value);
                    if (duplicateBrand) setDuplicateBrand(null);
                  }}
                  onBlur={() => handleCheckBrandDuplicate(brandName)}
                  placeholder="e.g. GIGABYTE, ASUS, Samsung"
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                  required
                />
                <button
                  type="button"
                  onClick={() => handleCheckBrandDuplicate(brandName)}
                  disabled={checkingBrand || !brandName.trim()}
                  className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {checkingBrand ? 'Checking...' : 'Check Registry'}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Country of Origin <span className="text-red-500">*</span>
              </label>
              <select
                value={countryOfOrigin}
                onChange={(e) => setCountryOfOrigin(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                required
              >
                {COUNTRIES.map((country) => (
                  <option key={country} value={country}>
                    {country}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {duplicateBrand && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 flex items-start gap-3">
              <FiAlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div className="text-sm">
                <div className="font-bold text-red-900">Brand Already Exists</div>
                <p className="text-red-800 mt-0.5">
                  This brand is already registered in the PLE Central Brand Registry. You cannot submit another BAS application for this brand.
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <span className="text-xs font-medium text-red-900">
                    Registered Brand: <strong>{duplicateBrand.name}</strong> ({duplicateBrand.countryOfOrigin || 'N/A'})
                    {duplicateBrand.loaRequired ? ' • Per-Vendor LOA Required (Pass/Cancel)' : ''}
                  </span>
                  {duplicateBrand.loaRequired && (
                    <Link
                      to="/vendor/products/add-product"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
                    >
                      Upload your own LOA in Add Product → Step 2
                    </Link>
                  )}
                  {duplicateBrand.sharedUrl && (
                    <Link
                      to={duplicateBrand.sharedUrl}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline"
                    >
                      View Shared Brand URL ({duplicateBrand.sharedUrl})
                      <FiExternalLink className="w-3.5 h-3.5" />
                    </Link>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="space-y-3">
            <label className="block text-sm font-medium text-slate-700">
              Does this brand require a Letter of Authorization (LOA)? <span className="text-red-500">*</span>
            </label>
            <div className="flex gap-4">
              {['YES', 'NO'].map((opt) => (
                <label
                  key={opt}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg border cursor-pointer text-sm font-medium ${
                    loaRequired === opt
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-800'
                      : 'border-slate-300 text-slate-700'
                  }`}
                >
                  <input
                    type="radio"
                    name="loaRequired"
                    value={opt}
                    checked={loaRequired === opt}
                    onChange={() => setLoaRequired(opt)}
                    className="accent-indigo-600"
                  />
                  {opt === 'YES' ? 'Yes' : 'No'}
                </label>
              ))}
            </div>
            <p className="text-xs text-slate-500">
              Note: Selecting &quot;No&quot; does not override PLE&apos;s brand authorisation requirements. Administrators may still require an LOA before approval.
            </p>
          </div>

          {loaRequired === 'YES' && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                <FiUpload className="w-4 h-4 text-indigo-600" />
                LOA Document Upload <span className="text-red-500">*</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Upload PDF / Scanned LOA</label>
                  <input
                    type="file"
                    accept=".pdf,image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      handleFileToDataUrl(file, (url, name) => {
                        setLoaDocumentUrl(url);
                        setLoaDocumentName(name);
                      });
                    }}
                    className="block w-full text-xs text-slate-700 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Or Document Reference / URL</label>
                  <input
                    type="text"
                    value={loaDocumentUrl}
                    onChange={(e) => setLoaDocumentUrl(e.target.value)}
                    placeholder="https://... or uploaded file"
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white"
                  />
                </div>
              </div>
              {loaDocumentName && (
                <div className="text-xs text-emerald-700 font-medium">
                  Attached: {loaDocumentName}
                </div>
              )}
              <p className="text-xs text-slate-500">
                Uploaded LOA documents are restricted to authorised PLE personnel and never exposed publicly on shared brand URLs.
              </p>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting || Boolean(duplicateBrand)}
              className="px-5 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Submit BAS Application'}
            </button>
          </div>
        </form>
      )}

      {/* CAS Form */}
      {applicationType === 'CAS' && (
        <form onSubmit={handleSubmitCas} className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-semibold text-slate-900">CAS — Category & Subcategory Application</h3>
            <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-medium">
              No LOA Required
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Category Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={categoryName}
                onChange={(e) => setCategoryName(e.target.value)}
                placeholder="e.g. Graphics Cards, Laptops"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Is this a subcategory? <span className="text-red-500">*</span>
              </label>
              <div className="flex gap-4">
                {['YES', 'NO'].map((opt) => (
                  <label
                    key={opt}
                    className={`flex items-center gap-2 px-4 py-2 rounded-lg border cursor-pointer text-sm font-medium ${
                      isSubcategory === opt
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-800'
                        : 'border-slate-300 text-slate-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name="isSubcategory"
                      value={opt}
                      checked={isSubcategory === opt}
                      onChange={() => {
                        setIsSubcategory(opt);
                        if (opt === 'NO') setParentCategoryId('');
                      }}
                      className="accent-indigo-600"
                    />
                    {opt === 'YES' ? 'Yes' : 'No'}
                  </label>
                ))}
              </div>
            </div>
          </div>

          {isSubcategory === 'YES' && (
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Parent Category (Approved Central Registry) <span className="text-red-500">*</span>
              </label>
              <select
                value={parentCategoryId}
                onChange={(e) => setParentCategoryId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                required
              >
                <option value="">Select approved parent category...</option>
                {parentCategories.map((cat) => (
                  <option key={cat._id} value={cat._id}>
                    {'— '.repeat(Math.max(0, (cat.categoryLevel || 1) - 1))}
                    {cat.name} (Level {cat.categoryLevel || 1})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-sm font-medium text-slate-700">
              Does GST apply to this category? <span className="text-red-500">*</span>
            </label>
            <div className="flex gap-4">
              {['YES', 'NO'].map((opt) => (
                <label
                  key={opt}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg border cursor-pointer text-sm font-medium ${
                    gstApplicable === opt
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-800'
                      : 'border-slate-300 text-slate-700'
                  }`}
                >
                  <input
                    type="radio"
                    name="gstApplicable"
                    value={opt}
                    checked={gstApplicable === opt}
                    onChange={() => setGstApplicable(opt)}
                    className="accent-indigo-600"
                  />
                  {opt === 'YES' ? 'Yes' : 'No'}
                </label>
              ))}
            </div>
            <p className="text-xs text-slate-500">
              This indicates category tax applicability only. Vendor GST verification and HSN/tax rates are managed separately in PLE tax configuration.
            </p>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Submit CAS Application'}
            </button>
          </div>
        </form>
      )}

      {/* My BAS & CAS Applications */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold text-slate-900">My BAS & CAS Applications</h3>
          <span className="text-xs text-slate-500">{applications.length} application(s)</span>
        </div>

        {loading ? (
          <div className="py-8 text-center text-sm text-slate-500">Loading applications...</div>
        ) : applications.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500">
            No BAS or CAS applications submitted yet.
          </div>
        ) : (
          <div className="space-y-3">
            {applications.map((app) => {
              const badge = STATUS_BADGE[app.status] || 'bg-slate-100 text-slate-700';
              const sharedUrl =
                app.applicationType === 'BAS'
                  ? app.approvedBrandId?.sharedUrl
                  : app.approvedCategoryId?.sharedUrl;
              const canUploadLoa =
                app.applicationType === 'BAS' &&
                ['PENDING_LOA', 'ADDITIONAL_INFO_REQUIRED'].includes(app.status);
              const canWithdraw = !['APPROVED', 'REJECTED', 'WITHDRAWN'].includes(app.status);

              return (
                <div
                  key={app._id}
                  className="rounded-xl border border-slate-200 p-4 flex flex-col gap-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                          app.applicationType === 'BAS'
                            ? 'bg-indigo-100 text-indigo-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {app.applicationType}
                      </span>
                      <span className="font-semibold text-slate-900">
                        {app.applicationType === 'BAS' ? app.brandName : app.categoryName}
                      </span>
                      {app.applicationCode && (
                        <span className="text-xs text-slate-500 font-mono">{app.applicationCode}</span>
                      )}
                    </div>
                    <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${badge}`}>
                      {app.status}
                    </span>
                  </div>

                  <div className="text-xs text-slate-600 flex flex-wrap gap-4">
                    {app.applicationType === 'BAS' ? (
                      <>
                        <span>Country: <strong>{app.countryOfOrigin}</strong></span>
                        <span>Vendor LOA Declared: <strong>{app.loaRequired ? 'Yes' : 'No'}</strong></span>
                        {app.loaRequiredByAdmin && (
                          <span className="text-orange-700 font-semibold">Admin Requires LOA</span>
                        )}
                      </>
                    ) : (
                      <>
                        <span>Subcategory: <strong>{app.isSubcategory ? 'Yes' : 'No'}</strong></span>
                        {app.parentCategoryId?.name && (
                          <span>Parent: <strong>{app.parentCategoryId.name}</strong></span>
                        )}
                        <span>GST Applies: <strong>{app.gstApplicable ? 'Yes' : 'No'}</strong></span>
                        {app.sameNameDifferentParentFlag && (
                          <span className="text-amber-700 font-semibold">
                            Flagged: Same name exists under another parent
                          </span>
                        )}
                      </>
                    )}
                    <span>Submitted: {new Date(app.createdAt).toLocaleDateString()}</span>
                  </div>

                  {app.adminRemarks && (
                    <div className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-700">
                      <strong>Admin Remarks:</strong> {app.adminRemarks}
                    </div>
                  )}

                  {app.rejectionReason && (
                    <div className="text-xs bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-red-800 flex items-center gap-1.5">
                      <FiXCircle className="w-4 h-4 shrink-0" />
                      <span><strong>Rejection Reason:</strong> {app.rejectionReason}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {app.status === 'APPROVED' && sharedUrl && (
                      <Link
                        to={sharedUrl}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 bg-indigo-50 px-3 py-1.5 rounded-lg hover:bg-indigo-100"
                      >
                        <FiCheckCircle className="w-3.5 h-3.5" />
                        Open Shared Registry URL ({sharedUrl})
                        <FiExternalLink className="w-3.5 h-3.5" />
                      </Link>
                    )}

                    {canUploadLoa && (
                      <button
                        type="button"
                        onClick={() => setLoaTargetAppId(loaTargetAppId === app._id ? null : app._id)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-orange-800 bg-orange-100 px-3 py-1.5 rounded-lg hover:bg-orange-200"
                      >
                        <FiUpload className="w-3.5 h-3.5" />
                        Upload Missing LOA
                      </button>
                    )}

                    {canWithdraw && (
                      <button
                        type="button"
                        onClick={() => handleWithdraw(app._id)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 border border-slate-300 px-3 py-1.5 rounded-lg hover:bg-slate-50"
                      >
                        <FiClock className="w-3.5 h-3.5" />
                        Withdraw
                      </button>
                    )}
                  </div>

                  {loaTargetAppId === app._id && (
                    <div className="mt-2 p-3 rounded-lg bg-orange-50 border border-orange-200 space-y-2">
                      <div className="text-xs font-semibold text-orange-900">
                        Upload Missing LOA Document
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        <input
                          type="file"
                          accept=".pdf,image/*"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            handleFileToDataUrl(file, (url, name) => {
                              setMissingLoaUrl(url);
                              setMissingLoaLabel(name);
                            });
                          }}
                          className="text-xs"
                        />
                        <input
                          type="text"
                          value={missingLoaUrl}
                          onChange={(e) => setMissingLoaUrl(e.target.value)}
                          placeholder="LOA URL or uploaded file"
                          className="rounded border border-orange-300 px-2.5 py-1 text-xs bg-white"
                        />
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleUploadMissingLoa(app._id)}
                          className="px-3 py-1.5 rounded bg-orange-600 text-white text-xs font-semibold hover:bg-orange-700"
                        >
                          Submit LOA
                        </button>
                        <button
                          type="button"
                          onClick={() => setLoaTargetAppId(null)}
                          className="px-3 py-1.5 rounded border border-orange-300 text-xs text-orange-900"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default BrandCategoryApplications;
