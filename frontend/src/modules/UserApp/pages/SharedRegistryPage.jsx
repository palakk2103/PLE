import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { FiAward, FiLayers, FiCheckCircle, FiShield, FiArrowLeft } from 'react-icons/fi';
import {
  getPublicSharedBrand,
  getPublicSharedCategory,
} from '../../../shared/services/basCasService';

const SharedRegistryPage = ({ type }) => {
  const { slug } = useParams();
  const [loading, setLoading] = useState(true);
  const [record, setRecord] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const fetchRecord = async () => {
      setLoading(true);
      setError('');
      try {
        const res =
          type === 'BRAND'
            ? await getPublicSharedBrand(slug)
            : await getPublicSharedCategory(slug);
        if (!active) return;
        const payload = res?.data?.data || res?.data || {};
        const item = type === 'BRAND' ? payload.brand : payload.category;
        setRecord(item || null);
      } catch (err) {
        if (!active) return;
        setError(err?.response?.data?.message || 'Registry entry not found');
      } finally {
        if (active) setLoading(false);
      }
    };
    fetchRecord();
    return () => {
      active = false;
    };
  }, [slug, type]);

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center text-sm text-slate-600">
        Loading PLE Central Registry...
      </div>
    );
  }

  if (error || !record) {
    return (
      <div className="max-w-2xl mx-auto my-12 p-6 bg-white rounded-xl border border-slate-200 text-center space-y-3">
        <h1 className="text-xl font-bold text-slate-900">Registry Entry Unavailable</h1>
        <p className="text-sm text-slate-600">{error || 'This shared registry URL could not be resolved.'}</p>
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:underline">
          <FiArrowLeft className="w-4 h-4" />
          Return to Home
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto my-10 p-6 bg-white rounded-2xl border border-slate-200 shadow-sm space-y-6">
      <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="flex items-center gap-3">
          <div className={`p-3 rounded-xl ${type === 'BRAND' ? 'bg-indigo-100 text-indigo-700' : 'bg-emerald-100 text-emerald-700'}`}>
            {type === 'BRAND' ? <FiAward className="w-6 h-6" /> : <FiLayers className="w-6 h-6" />}
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              PLE Central {type === 'BRAND' ? 'Brand' : 'Category'} Registry
            </div>
            <h1 className="text-2xl font-bold text-slate-900 mt-0.5">{record.name}</h1>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
          <FiCheckCircle className="w-3.5 h-3.5" />
          Approved Registry Entry
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
          <div className="text-xs text-slate-500">Registry ID</div>
          <div className="font-mono text-xs font-semibold text-slate-900 mt-1">{record._id}</div>
        </div>
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
          <div className="text-xs text-slate-500">Shared URL</div>
          <div className="font-mono text-xs font-semibold text-indigo-700 mt-1">{record.sharedUrl}</div>
        </div>

        {type === 'BRAND' ? (
          <>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-xs text-slate-500">Country of Origin</div>
              <div className="font-semibold text-slate-900 mt-1">{record.countryOfOrigin || 'India'}</div>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-xs text-slate-500">LOA Requirement</div>
              <div className="font-semibold text-slate-900 mt-1">
                {record.loaRequired ? 'Letter of Authorization (LOA) Required' : 'No LOA Declared'}
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-xs text-slate-500">Category Hierarchy</div>
              <div className="font-semibold text-slate-900 mt-1">
                {record.parentId?.name ? `Subcategory of ${record.parentId.name}` : 'Top-Level Category'} (Level {record.categoryLevel || 1})
              </div>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-xs text-slate-500">GST Applicability</div>
              <div className="font-semibold text-slate-900 mt-1">
                {record.gstApplicable === false ? 'GST Not Applicable' : 'GST Applicable'}
              </div>
            </div>
          </>
        )}
      </div>

      <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-4 flex items-start gap-3 text-xs text-indigo-900">
        <FiShield className="w-4 h-4 shrink-0 mt-0.5 text-indigo-700" />
        <div>
          This registry entry is part of PLE&apos;s central catalogue and is available to all authorised vendors. Confidential vendor LOA documents and applicant details are strictly excluded from this public registry view.
        </div>
      </div>
    </div>
  );
};

export default SharedRegistryPage;
