import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FiAward,
  FiLayers,
  FiShield,
  FiClock,
  FiExternalLink,
  FiRefreshCw,
  FiAlertTriangle,
} from 'react-icons/fi';
import toast from 'react-hot-toast';
import {
  getAdminBasCasManagement,
  reviewBasCasApplication,
  updateCentralBrand,
  updateCentralCategory,
  preloadBasCasMasters,
} from '../../../../shared/services/basCasService';

const TABS = [
  { id: 'BAS_APPS', label: 'A. BAS Applications' },
  { id: 'CAS_APPS', label: 'B. CAS Applications' },
  { id: 'BRAND_REGISTRY', label: 'C. Central Brand Registry' },
  { id: 'CATEGORY_REGISTRY', label: 'D. Central Category Registry' },
  { id: 'AUDIT', label: 'E. Audit History' },
];

const AdminBrandCategoryManagement = () => {
  const [activeTab, setActiveTab] = useState('BAS_APPS');
  const [loading, setLoading] = useState(true);
  const [applications, setApplications] = useState([]);
  const [brands, setBrands] = useState([]);
  const [categories, setCategories] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [remarksByApp, setRemarksByApp] = useState({});
  const [loaOverrideByApp, setLoaOverrideByApp] = useState({});
  const [preloading, setPreloading] = useState(false);

  const loadManagementData = async () => {
    setLoading(true);
    try {
      const res = await getAdminBasCasManagement();
      const data = res?.data?.data || res?.data || {};
      setApplications(data.applications || []);
      setBrands(data.brands || []);
      setCategories(data.categories || []);
      setAuditLogs(data.auditLogs || []);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to load Brand & Category Management');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadManagementData();
  }, []);

  const handleReviewApplication = async (app, decision) => {
    try {
      const loaRequiredByAdmin =
        loaOverrideByApp[app._id] !== undefined
          ? loaOverrideByApp[app._id]
          : Boolean(app.loaRequiredByAdmin || app.loaRequired);

      await reviewBasCasApplication(app._id, {
        decision,
        loaRequiredByAdmin,
        adminRemarks: remarksByApp[app._id] || '',
      });
      toast.success(`Application updated: ${decision}`);
      await loadManagementData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to review application');
    }
  };

  const handleToggleBrand = async (brand, patch) => {
    try {
      await updateCentralBrand(brand._id, patch);
      toast.success(`Updated brand ${brand.name}`);
      await loadManagementData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to update brand');
    }
  };

  const handleToggleCategory = async (category, patch) => {
    try {
      await updateCentralCategory(category._id, patch);
      toast.success(`Updated category ${category.name}`);
      await loadManagementData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to update category');
    }
  };

  const handlePreloadMasters = async () => {
    setPreloading(true);
    try {
      const res = await preloadBasCasMasters();
      const s = res?.data?.data || res?.data || {};
      toast.success(
        `Synced Masters: +${s.categoriesCreated || 0} categories (${s.categoriesExisting || 0} existing), +${s.brandsCreated || 0} LOA brands (${s.brandsExisting || 0} existing)`
      );
      await loadManagementData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to preload CAS & LOA masters');
    } finally {
      setPreloading(false);
    }
  };

  const basApps = applications.filter((a) => a.applicationType === 'BAS');
  const casApps = applications.filter((a) => a.applicationType === 'CAS');

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Brand & Category Management</h1>
          <p className="text-sm text-slate-600 mt-1">
            Review BAS & CAS applications, manage the PLE Central Brand & Category Registries, and inspect audit trails.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePreloadMasters}
            disabled={preloading}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {preloading ? 'Syncing Masters...' : 'Load Preloaded CAS & LOA Masters'}
          </button>
          <button
            type="button"
            onClick={loadManagementData}
            className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50"
          >
            <FiRefreshCw className="w-4 h-4" />
            Refresh
          </button>
        </div>
      </div>

      {/* 5 Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition ${
              activeTab === tab.id
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">Loading registry data...</div>
      ) : (
        <>
          {/* A. BAS Applications */}
          {activeTab === 'BAS_APPS' && (
            <div className="space-y-4">
              {basApps.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                  No BAS applications found.
                </div>
              ) : (
                basApps.map((app) => (
                  <div key={app._id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <FiAward className="w-5 h-5 text-indigo-600" />
                        <span className="font-bold text-slate-900 text-base">{app.brandName}</span>
                        <span className="text-xs font-mono text-slate-500">{app.applicationCode}</span>
                      </div>
                      <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700">
                        {app.status}
                      </span>
                    </div>

                    <div className="text-xs text-slate-600 flex flex-wrap gap-4">
                      <span>Vendor: <strong>{app.vendorId?.storeName || app.vendorId?.businessName || 'Vendor'}</strong></span>
                      <span>Country: <strong>{app.countryOfOrigin}</strong></span>
                      <span>Vendor LOA Declared: <strong>{app.loaRequired ? 'Yes' : 'No'}</strong></span>
                      <span>LOA Docs Attached: <strong>{app.loaDocuments?.length || 0}</strong></span>
                    </div>

                    {app.loaDocuments?.length > 0 && (
                      <div className="text-xs bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-1">
                        <div className="font-semibold text-slate-700">Uploaded LOA Documents (Admin Restricted):</div>
                        {app.loaDocuments.map((doc, idx) => (
                          <div key={idx} className="flex items-center justify-between text-slate-600">
                            <span>{doc.label || 'LOA Document'} — {doc.status}</span>
                            <a
                              href={doc.fileUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-indigo-600 hover:underline font-medium"
                            >
                              Inspect Document
                            </a>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                      <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                        <input
                          type="checkbox"
                          checked={
                            loaOverrideByApp[app._id] !== undefined
                              ? loaOverrideByApp[app._id]
                              : Boolean(app.loaRequiredByAdmin || app.loaRequired)
                          }
                          onChange={(e) =>
                            setLoaOverrideByApp((prev) => ({ ...prev, [app._id]: e.target.checked }))
                          }
                          className="accent-indigo-600"
                        />
                        PLE Admin Rule: Brand Requires LOA
                      </label>
                      <input
                        type="text"
                        value={remarksByApp[app._id] ?? app.adminRemarks ?? ''}
                        onChange={(e) =>
                          setRemarksByApp((prev) => ({ ...prev, [app._id]: e.target.value }))
                        }
                        placeholder="Admin remarks / reason..."
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                      />
                    </div>

                    {!['APPROVED', 'REJECTED', 'WITHDRAWN'].includes(app.status) && (
                      <div className="flex flex-wrap gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => handleReviewApplication(app, 'APPROVE')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                        >
                          Approve & Publish to Central Brand Registry
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReviewApplication(app, 'PENDING_LOA')}
                          className="px-3 py-1.5 rounded-lg bg-orange-600 text-white text-xs font-semibold hover:bg-orange-700"
                        >
                          Require Missing LOA (Pending LOA)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReviewApplication(app, 'ADDITIONAL_INFO_REQUIRED')}
                          className="px-3 py-1.5 rounded-lg bg-amber-500 text-white text-xs font-semibold hover:bg-amber-600"
                        >
                          Request Additional Info
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReviewApplication(app, 'REJECT')}
                          className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* B. CAS Applications */}
          {activeTab === 'CAS_APPS' && (
            <div className="space-y-4">
              {casApps.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                  No CAS applications found.
                </div>
              ) : (
                casApps.map((app) => (
                  <div key={app._id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <FiLayers className="w-5 h-5 text-emerald-600" />
                        <span className="font-bold text-slate-900 text-base">{app.categoryName}</span>
                        <span className="text-xs font-mono text-slate-500">{app.applicationCode}</span>
                      </div>
                      <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700">
                        {app.status}
                      </span>
                    </div>

                    <div className="text-xs text-slate-600 flex flex-wrap gap-4">
                      <span>Vendor: <strong>{app.vendorId?.storeName || app.vendorId?.businessName || 'Vendor'}</strong></span>
                      <span>Subcategory: <strong>{app.isSubcategory ? 'Yes' : 'No'}</strong></span>
                      {app.parentCategoryId?.name && (
                        <span>Parent: <strong>{app.parentCategoryId.name}</strong></span>
                      )}
                      <span>GST Applicable: <strong>{app.gstApplicable ? 'Yes' : 'No'}</strong></span>
                    </div>

                    {app.sameNameDifferentParentFlag && (
                      <div className="text-xs bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-amber-800 flex items-center gap-2">
                        <FiAlertTriangle className="w-4 h-4 shrink-0" />
                        <span>
                          Same category name already exists under another parent category. Please review hierarchy before approving.
                        </span>
                      </div>
                    )}

                    <input
                      type="text"
                      value={remarksByApp[app._id] ?? app.adminRemarks ?? ''}
                      onChange={(e) =>
                        setRemarksByApp((prev) => ({ ...prev, [app._id]: e.target.value }))
                      }
                      placeholder="Admin remarks / reason..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                    />

                    {!['APPROVED', 'REJECTED', 'WITHDRAWN'].includes(app.status) && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleReviewApplication(app, 'APPROVE')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                        >
                          Approve & Publish to Central Category Registry
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReviewApplication(app, 'ADDITIONAL_INFO_REQUIRED')}
                          className="px-3 py-1.5 rounded-lg bg-amber-500 text-white text-xs font-semibold hover:bg-amber-600"
                        >
                          Request Additional Info
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReviewApplication(app, 'REJECT')}
                          className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* C. Central Brand Registry */}
          {activeTab === 'BRAND_REGISTRY' && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto shadow-sm">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-600 uppercase">
                  <tr>
                    <th className="px-4 py-3">Brand</th>
                    <th className="px-4 py-3">Country</th>
                    <th className="px-4 py-3">LOA Required</th>
                    <th className="px-4 py-3">Shared URL</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {brands.map((brand) => (
                    <tr key={brand._id}>
                      <td className="px-4 py-3 font-semibold text-slate-900">{brand.name}</td>
                      <td className="px-4 py-3 text-slate-600">{brand.countryOfOrigin || 'India'}</td>
                      <td className="px-4 py-3">{brand.loaRequired ? 'Yes' : 'No'}</td>
                      <td className="px-4 py-3">
                        <Link
                          to={brand.sharedUrl || `/brands/${brand.slug}`}
                          className="inline-flex items-center gap-1 text-indigo-600 hover:underline text-xs font-medium"
                        >
                          {brand.sharedUrl || `/brands/${brand.slug}`}
                          <FiExternalLink className="w-3 h-3" />
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${brand.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                          {brand.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-4 py-3 flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleBrand(brand, { loaRequired: !brand.loaRequired })}
                          className="text-xs px-2.5 py-1 rounded border border-slate-300 hover:bg-slate-50"
                        >
                          Toggle LOA
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleBrand(brand, { isActive: !brand.isActive })}
                          className="text-xs px-2.5 py-1 rounded border border-slate-300 hover:bg-slate-50"
                        >
                          {brand.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* D. Central Category Registry */}
          {activeTab === 'CATEGORY_REGISTRY' && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto shadow-sm">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-600 uppercase">
                  <tr>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Parent</th>
                    <th className="px-4 py-3">Level</th>
                    <th className="px-4 py-3">GST Applies</th>
                    <th className="px-4 py-3">Shared URL</th>
                    <th className="px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {categories.map((cat) => (
                    <tr key={cat._id}>
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {'— '.repeat(Math.max(0, (cat.categoryLevel || 1) - 1))}
                        {cat.name}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{cat.parentId?.name || 'Top-Level'}</td>
                      <td className="px-4 py-3">{cat.categoryLevel || 1}</td>
                      <td className="px-4 py-3">{cat.gstApplicable === false ? 'No' : 'Yes'}</td>
                      <td className="px-4 py-3">
                        <Link
                          to={cat.sharedUrl || `/categories/${cat.slug}`}
                          className="inline-flex items-center gap-1 text-indigo-600 hover:underline text-xs font-medium"
                        >
                          {cat.sharedUrl || `/categories/${cat.slug}`}
                          <FiExternalLink className="w-3 h-3" />
                        </Link>
                      </td>
                      <td className="px-4 py-3 flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleCategory(cat, { gstApplicable: cat.gstApplicable === false })}
                          className="text-xs px-2.5 py-1 rounded border border-slate-300 hover:bg-slate-50"
                        >
                          Toggle GST
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleCategory(cat, { isActive: !cat.isActive })}
                          className="text-xs px-2.5 py-1 rounded border border-slate-300 hover:bg-slate-50"
                        >
                          {cat.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* E. Audit History */}
          {activeTab === 'AUDIT' && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 shadow-sm">
              {auditLogs.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-500">No audit logs recorded yet.</div>
              ) : (
                auditLogs.map((log) => (
                  <div key={log._id} className="border-b border-slate-100 pb-3 last:border-0 flex items-start justify-between gap-4 text-xs">
                    <div className="flex items-start gap-2.5">
                      <FiShield className="w-4 h-4 text-indigo-600 mt-0.5 shrink-0" />
                      <div>
                        <div className="font-semibold text-slate-900">
                          {log.entityType} — {log.action}
                        </div>
                        <div className="text-slate-600 mt-0.5">{log.notes}</div>
                        <div className="text-slate-400 mt-0.5">
                          Actor: {log.actorRole} {log.actorName ? `(${log.actorName})` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="text-slate-400 flex items-center gap-1 shrink-0">
                      <FiClock className="w-3.5 h-3.5" />
                      {new Date(log.createdAt).toLocaleString()}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default AdminBrandCategoryManagement;
