import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import {
    getAdminListingDashboard,
    reviewAdminAllotment,
    verifyAdminLoaDocument,
    reviewAdminListingOffer,
    runAdminListingMigration,
} from '../../../../shared/services/productListingService';

const TABS = [
    ['dashboard', 'A. Listing Dashboard & Approvals'],
    ['catalogues', 'B. Catalogue & Duplicates'],
    ['documents', 'D. BAS/CAS & LOA Verification'],
    ['revisions', 'F. Revision & Audit Logs'],
];

export default function AdminListingConsole() {
    const [tab, setTab] = useState('dashboard');
    const [loading, setLoading] = useState(true);
    const [data, setData] = useState({ summary: {}, offers: [], catalogues: [], allotments: [], revisions: [] });

    const loadAll = async () => {
        setLoading(true);
        try {
            const res = await getAdminListingDashboard();
            setData(res?.data || { summary: {}, offers: [], catalogues: [], allotments: [], revisions: [] });
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to load Product Listing Console.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadAll();
    }, []);

    const handleReviewOffer = async (offerId, decision) => {
        const adminRemarks = window.prompt(`Remarks for ${decision}:`) || '';
        try {
            await reviewAdminListingOffer(offerId, { decision, adminRemarks });
            toast.success(`Listing marked ${decision}.`);
            loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to review listing.');
        }
    };

    const handleReviewAllotment = async (allotmentId, status, loaRequired) => {
        const adminDecisionNotes = window.prompt(`Notes for ${status}:`) || '';
        try {
            await reviewAdminAllotment(allotmentId, { status, loaRequired, adminDecisionNotes });
            toast.success(`Allotment ${status}.`);
            loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to review allotment.');
        }
    };

    const handleVerifyLoa = async (allotmentId, loaDocId, verificationStatus) => {
        const remarks = window.prompt(`LOA verification remarks (${verificationStatus}):`) || '';
        try {
            await verifyAdminLoaDocument(allotmentId, loaDocId, { verificationStatus, remarks });
            toast.success(`LOA ${verificationStatus}.`);
            loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to verify LOA.');
        }
    };

    const handleMigrate = async () => {
        try {
            const res = await runAdminListingMigration();
            toast.success(`Migrated ${res?.data?.migrated || 0} of ${res?.data?.scanned || 0} existing products!`);
            loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Migration failed.');
        }
    };

    return (
        <div className="p-6 max-w-7xl mx-auto space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900">Product Listing Management (Catalogue → SKU → Offer)</h1>
                    <p className="text-xs text-slate-600">Central Catalogue, Duplicate Check, BAS/CAS & LOA Verification, Approval Queue & Revision Audit.</p>
                </div>
                <div className="flex gap-2">
                    <button onClick={handleMigrate} className="px-3 py-2 rounded-lg border border-indigo-600 text-indigo-700 text-xs font-semibold">
                        Migrate Existing Products
                    </button>
                    <button onClick={loadAll} className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold">Refresh</button>
                </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-xs">
                {['total', 'DRAFT', 'UNDER_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'PUBLISHED', 'REJECTED', 'INACTIVE'].map((k) => (
                    <div key={k} className="bg-white p-3 rounded-xl border text-center">
                        <div className="text-slate-500">{k}</div>
                        <div className="text-lg font-bold text-slate-900">{data.summary?.[k] || 0}</div>
                    </div>
                ))}
            </div>

            <div className="flex flex-wrap gap-2">
                {TABS.map(([id, label]) => (
                    <button
                        key={id}
                        onClick={() => setTab(id)}
                        className={`px-4 py-2 rounded-lg text-xs font-semibold ${tab === id ? 'bg-slate-900 text-white' : 'bg-white border text-slate-700'}`}
                    >
                        {label}
                    </button>
                ))}
            </div>

            {loading ? (
                <div className="py-12 text-center text-slate-500">Loading...</div>
            ) : (
                <>
                    {tab === 'dashboard' && (
                        <div className="space-y-3">
                            {(data.offers || []).map((o) => (
                                <div key={o._id} className="bg-white rounded-xl border p-4 space-y-2 text-xs">
                                    <div className="flex flex-wrap justify-between items-center gap-2">
                                        <div>
                                            <strong className="text-sm">{o.submissionRef}</strong> · {o.catalogueProductId?.name || 'Draft'} ({o.childSkuId?.skuCode || 'No SKU'}) · Vendor: <strong>{o.vendorId?.storeName}</strong> · Channel: {o.sellingChannel}
                                        </div>
                                        <span className="px-2.5 py-0.5 rounded-full bg-slate-100 font-bold">{o.status}</span>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        <button onClick={() => handleReviewOffer(o._id, 'APPROVE')} className="px-3 py-1 rounded bg-indigo-600 text-white font-semibold">Approve</button>
                                        <button onClick={() => handleReviewOffer(o._id, 'PUBLISH')} className="px-3 py-1 rounded bg-emerald-600 text-white font-semibold">Publish to Store</button>
                                        <button onClick={() => handleReviewOffer(o._id, 'REQUEST_CHANGES')} className="px-3 py-1 rounded bg-amber-600 text-white font-semibold">Request Changes</button>
                                        <button onClick={() => handleReviewOffer(o._id, 'REJECT')} className="px-3 py-1 rounded bg-rose-600 text-white font-semibold">Reject</button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {tab === 'catalogues' && (
                        <div className="bg-white rounded-xl border p-4 space-y-2 text-xs">
                            {(data.catalogues || []).map((c) => (
                                <div key={c._id} className="border-b py-2 flex justify-between">
                                    <span><strong>{c.catalogueCode}</strong> — {c.name} ({c.brandId?.name} / {c.categoryId?.name}) {c.suspectedDuplicateOf && <span className="text-rose-700 font-bold">· SUSPECTED DUPLICATE</span>}</span>
                                    <span className="font-semibold">{c.approvalStatus}</span>
                                </div>
                            ))}
                        </div>
                    )}

                    {tab === 'documents' && (
                        <div className="space-y-3 text-xs">
                            {(data.allotments || []).map((a) => (
                                <div key={a._id} className="bg-white rounded-xl border p-4 space-y-2">
                                    <div className="flex justify-between font-bold">
                                        <span>{a.vendorId?.storeName} · {a.allotmentType} · {a.brandId?.name || a.requestedBrandName || a.categoryId?.name} (LOA Required: {a.loaRequired ? 'Yes' : 'No'})</span>
                                        <span>{a.status}</span>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        <button onClick={() => handleReviewAllotment(a._id, 'APPROVED', false)} className="px-3 py-1 rounded bg-emerald-600 text-white font-semibold">Approve (No LOA)</button>
                                        <button onClick={() => handleReviewAllotment(a._id, 'APPROVED', true)} className="px-3 py-1 rounded bg-indigo-600 text-white font-semibold">Approve (LOA Mandatory)</button>
                                        <button onClick={() => handleReviewAllotment(a._id, 'REJECTED', a.loaRequired)} className="px-3 py-1 rounded bg-rose-600 text-white font-semibold">Reject</button>
                                    </div>
                                    {(a.loaDocuments || []).map((d) => (
                                        <div key={d._id} className="p-2 bg-slate-50 rounded border flex flex-wrap justify-between items-center gap-2">
                                            <span>{d.documentId} · {d.label} · <strong>{d.verificationStatus}</strong></span>
                                            <div className="flex gap-1">
                                                <button onClick={() => handleVerifyLoa(a._id, d._id, 'VERIFIED')} className="px-2 py-1 rounded bg-emerald-600 text-white">Verify</button>
                                                <button onClick={() => handleVerifyLoa(a._id, d._id, 'REJECTED')} className="px-2 py-1 rounded bg-rose-600 text-white">Reject</button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ))}
                        </div>
                    )}

                    {tab === 'revisions' && (
                        <div className="bg-white rounded-xl border p-4 space-y-2 text-xs">
                            {(data.revisions || []).map((r) => (
                                <div key={r._id} className="border-b py-1.5">
                                    <strong>Rev #{r.revisionNumber} [{r.entityType}]</strong> · {r.modifiedByRole} · {r.reason} · {r.approvalStatus}
                                </div>
                            ))}
                        </div>
                    )}
                </>
            )}
        </div>
    );
}
