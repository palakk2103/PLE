import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import {
    FileText,
    ShieldCheck,
    Landmark,
    Users,
    AlertTriangle,
    CheckCircle2,
    Clock,
    Plus,
    RefreshCw,
    Calendar,
} from 'lucide-react';
import {
    getVendorTurnover,
    declareVendorTurnover,
    getVendorEnachMandate,
    setupVendorEnachMandate,
    verifyVendorEnachMandate,
    getVendorDirectors,
    getVerifiedPrincipals,
    getDirectorAuditLog,
    addLinkedDirector,
    verifyDirectorOtp,
    replaceDirector,
    completeDirectorReplacement,
    deactivateVendorDirector,
    getVendorQmfos,
    downloadVendorQmfoPdf,
    uploadDisputeSupportingDoc,
    raiseVendorQmfoDispute,
    optInVendorInstalments,
} from '../../../shared/services/qmfService';
import { QmfGuideButtons } from '../../../shared/components/QmfAndArcGuidesModal';

const STATUS_BADGE = {
    ACTIVE: 'bg-emerald-100 text-emerald-800',
    PAID: 'bg-emerald-100 text-emerald-800',
    AWAITING_COLLECTION: 'bg-amber-100 text-amber-800',
    PENDING: 'bg-amber-100 text-amber-800',
    PENDING_OTP: 'bg-amber-100 text-amber-800',
    DISPUTED_UNDER_REVIEW: 'bg-blue-100 text-blue-800',
    PROCESSING: 'bg-indigo-100 text-indigo-800',
    SUPERSEDED: 'bg-slate-200 text-slate-700',
    FORMER: 'bg-slate-200 text-slate-700',
    NOT_STARTED: 'bg-rose-100 text-rose-800',
    FAILED: 'bg-rose-100 text-rose-800',
    REJECTED: 'bg-rose-100 text-rose-800',
    CANCELLED: 'bg-slate-200 text-slate-600',
};

const TABS = [
    { id: 'qmfos', label: 'QMFO Billing & Disputes', icon: FileText },
    { id: 'enach', label: 'e-NACH Mandate', icon: Landmark },
    { id: 'turnover', label: 'Turnover Classification', icon: ShieldCheck },
    { id: 'directors', label: 'Linked Directors & Audit', icon: Users },
];

export default function VendorQmfPortal() {
    const [activeTab, setActiveTab] = useState('qmfos');
    const [loading, setLoading] = useState(true);

    // Data states
    const [qmfos, setQmfos] = useState([]);
    const [mandate, setMandate] = useState(null);
    const [turnover, setTurnover] = useState(null);
    const [directors, setDirectors] = useState([]);
    const [principals, setPrincipals] = useState([]);
    const [auditLogs, setAuditLogs] = useState([]);

    // Forms & Modals
    const [enachForm, setEnachForm] = useState({ bankName: '', accountNumberLast4: '', ifscCode: '', maxAmountLimitInr: '' });
    const [disputeQmfo, setDisputeQmfo] = useState(null);
    const [disputeForm, setDisputeForm] = useState({
        type: 'DISPUTE',
        selectedPrincipalRecordId: '',
        disputeScope: 'ENTIRE_BILL',
        disputedComponentCode: 'ALL',
        disputedTransactionRef: '',
        disputedAmount: '',
        grounds: '',
        explanation: '',
        supportingDocuments: [],
    });
    const [uploadingDoc, setUploadingDoc] = useState(false);
    const [instalmentQmfo, setInstalmentQmfo] = useState(null);
    const [acceptInstalmentTerms, setAcceptInstalmentTerms] = useState(false);

    const [dirForm, setDirForm] = useState({ initiatorRecordId: '', fullName: '', designation: 'Director', email: '', phone: '', din: '', profitSharingRatio: '' });
    const [replaceTarget, setReplaceTarget] = useState(null);
    const [replaceForm, setReplaceForm] = useState({ initiatorRecordId: '', fullName: '', designation: 'Director', email: '', phone: '', din: '', profitSharingRatio: '', reason: '' });
    const [otpInputs, setOtpInputs] = useState({});

    const loadAll = async () => {
        setLoading(true);
        try {
            const [qRes, mRes, tRes, dRes, pRes, aRes] = await Promise.all([
                getVendorQmfos(),
                getVendorEnachMandate(),
                getVendorTurnover(),
                getVendorDirectors(true),
                getVerifiedPrincipals(),
                getDirectorAuditLog(),
            ]);
            setQmfos(qRes?.data?.qmfos || []);
            setMandate(mRes?.data?.mandate || null);
            setTurnover(tRes?.data || null);
            const dirList = dRes?.data?.directors || [];
            setDirectors(dirList);
            setPrincipals(pRes?.data?.principals || []);
            setAuditLogs(aRes?.data?.logs || []);

            const firstActive = dirList.find((d) => d.status === 'ACTIVE');
            if (firstActive && !dirForm.initiatorRecordId) {
                setDirForm((f) => ({ ...f, initiatorRecordId: firstActive._id }));
            }
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to load QMF & authorisation data.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadAll();
    }, []);

    const handleTurnoverDeclare = async (band) => {
        try {
            const res = await declareVendorTurnover({ declaredMonthlyTurnoverBand: band });
            setTurnover(res?.data);
            toast.success('Turnover classification saved.');
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to update turnover classification.');
        }
    };

    const loadRazorpayScript = () =>
        new Promise((resolve) => {
            if (window.Razorpay) return resolve(true);
            const script = document.createElement('script');
            script.src = 'https://checkout.razorpay.com/v1/checkout.js';
            script.onload = () => resolve(true);
            script.onerror = () => resolve(false);
            document.body.appendChild(script);
        });

    const handleEnachSetup = async (e) => {
        e.preventDefault();
        try {
            const res = await setupVendorEnachMandate({
                ...enachForm,
                maxAmountLimitInr: enachForm.maxAmountLimitInr ? Number(enachForm.maxAmountLimitInr) : undefined,
            });
            const m = res?.data?.mandate;
            setMandate(m);

            if (m?.razorpayCheckout?.orderId && m?.razorpayCheckout?.key) {
                const loaded = await loadRazorpayScript();
                if (loaded && window.Razorpay) {
                    const rzp = new window.Razorpay({
                        key: m.razorpayCheckout.key,
                        order_id: m.razorpayCheckout.orderId,
                        customer_id: m.razorpayCheckout.customerId,
                        name: 'PLE eStore',
                        description: 'e-NACH Mandate Authorisation',
                        handler: async (response) => {
                            try {
                                const vRes = await verifyVendorEnachMandate({
                                    razorpay_order_id: response.razorpay_order_id,
                                    razorpay_payment_id: response.razorpay_payment_id,
                                    razorpay_signature: response.razorpay_signature,
                                });
                                setMandate(vRes?.data?.mandate);
                                toast.success('Razorpay e-NACH mandate verified and activated!');
                            } catch (err) {
                                toast.error(err?.response?.data?.message || 'Razorpay e-NACH verification failed.');
                            }
                        },
                    });
                    rzp.open();
                    return;
                }
            }
            toast.success('e-NACH mandate setup initiated.');
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to initiate e-NACH mandate.');
        }
    };

    const handleDownloadPdf = async (qmfo) => {
        try {
            const blob = await downloadVendorQmfoPdf(qmfo._id);
            const url = window.URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
            const a = document.createElement('a');
            a.href = url;
            a.download = `${qmfo.qmfoNumber}.pdf`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.URL.revokeObjectURL(url);
        } catch {
            toast.error('Failed to download QMFO PDF.');
        }
    };

    const handleDisputeFileUpload = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setUploadingDoc(true);
        try {
            const res = await uploadDisputeSupportingDoc(file);
            const url = res?.data?.url || res?.data?.fileUrl || res?.url;
            if (url) {
                setDisputeForm((f) => ({
                    ...f,
                    supportingDocuments: [...(f.supportingDocuments || []), { label: file.name, url }],
                }));
                toast.success(`${file.name} attached.`);
            } else {
                toast.error('Could not attach file.');
            }
        } catch (err) {
            toast.error(err?.response?.data?.message || 'File upload failed.');
        } finally {
            setUploadingDoc(false);
        }
    };

    const handleSubmitDispute = async (e) => {
        e.preventDefault();
        try {
            await raiseVendorQmfoDispute(disputeQmfo._id, {
                ...disputeForm,
                disputedAmount: Number(disputeForm.disputedAmount || disputeQmfo.totalAmount),
            });
            toast.success('Dispute/Appeal submitted and selected Principal notified via email.');
            setDisputeQmfo(null);
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to submit dispute.');
        }
    };

    const handleOptInInstalments = async () => {
        try {
            await optInVendorInstalments(instalmentQmfo._id, acceptInstalmentTerms);
            toast.success('3-month zero-interest instalment plan activated.');
            setInstalmentQmfo(null);
            setAcceptInstalmentTerms(false);
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to opt in to instalment plan.');
        }
    };

    const handleAddDirector = async (e) => {
        e.preventDefault();
        try {
            const res = await addLinkedDirector({
                ...dirForm,
                ...(dirForm.profitSharingRatio !== '' ? { profitSharingRatio: Number(dirForm.profitSharingRatio) } : {}),
            });
            toast.success(`OTP sent to ${res?.data?.otpSentTo || dirForm.email}`);
            setDirForm((f) => ({ ...f, fullName: '', email: '', phone: '', din: '', profitSharingRatio: '' }));
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to initiate linked director.');
        }
    };

    const handleVerifyOtp = async (recordId) => {
        try {
            await verifyDirectorOtp(recordId, otpInputs[recordId] || '');
            toast.success('Director email verified and activated.');
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'OTP verification failed.');
        }
    };

    const handleInitiateReplace = async (e) => {
        e.preventDefault();
        try {
            await replaceDirector(replaceTarget._id, replaceForm);
            toast.success('Replacement initiated; OTP sent to replacement director email.');
            setReplaceTarget(null);
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to initiate replacement.');
        }
    };

    const handleCompleteReplacement = async (replacementId) => {
        try {
            await completeDirectorReplacement(replacementId);
            toast.success('Replacement completed; outgoing director marked SUPERSEDED.');
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Cannot complete replacement yet.');
        }
    };

    const handleDeactivateDirector = async (recordId) => {
        const activeInitiator = directors.find((d) => d.status === 'ACTIVE' && d._id !== recordId) || directors.find((d) => d.status === 'ACTIVE');
        try {
            await deactivateVendorDirector(recordId, {
                actingRecordId: activeInitiator?._id,
                reason: 'Deactivated via Vendor Portal',
            });
            toast.success('Director marked as FORMER.');
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Cannot deactivate director.');
        }
    };

    const activeDirectors = directors.filter((d) => d.status === 'ACTIVE');

    return (
        <div className="p-6 max-w-6xl mx-auto space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900">QMF Billing, e-NACH & Director Controls</h1>
                    <p className="text-sm text-slate-600">
                        Manage Consolidated Quarterly Maintenance Fee Orders, e-NACH mandate, turnover tier, and linked directors.
                    </p>
                </div>
                <button
                    onClick={loadAll}
                    className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg border border-slate-300 bg-white hover:bg-slate-50"
                >
                    <RefreshCw className="w-4 h-4" /> Refresh
                </button>
            </div>

            <QmfGuideButtons role="vendor" />

            {/* Mandate Banner */}
            {mandate && mandate.status !== 'ACTIVE' && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                    <div className="text-sm text-amber-900">
                        <strong>e-NACH Mandate Status: {mandate.status}.</strong> An active e-NACH mandate is required before publishing listings or accepting sales on PLE eStore.
                    </div>
                </div>
            )}

            {/* Tabs */}
            <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
                {TABS.map((tab) => {
                    const Icon = tab.icon;
                    const isActive = activeTab === tab.id;
                    return (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id)}
                            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition ${
                                isActive ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                            }`}
                        >
                            <Icon className="w-4 h-4" />
                            {tab.label}
                        </button>
                    );
                })}
            </div>

            {loading ? (
                <div className="py-12 text-center text-slate-500">Loading QMF & authorisation records...</div>
            ) : (
                <>
                    {/* TAB 1: QMFOs */}
                    {activeTab === 'qmfos' && (
                        <div className="space-y-4">
                            {qmfos.length === 0 ? (
                                <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-500">
                                    No Consolidated QMFOs issued yet.
                                </div>
                            ) : (
                                qmfos.map((q) => {
                                    const canDispute = ['AWAITING_COLLECTION', 'ADDITIONAL_INFO_REQUIRED'].includes(q.status);
                                    const canOptInstalment = !q.instalmentPlan?.optedIn && !['PAID', 'CANCELLED', 'PROCESSING'].includes(q.status);
                                    return (
                                        <div key={q._id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-sm">
                                            <div className="flex flex-wrap items-center justify-between gap-3">
                                                <div>
                                                    <div className="flex items-center gap-2">
                                                        <span className="font-bold text-slate-900">{q.qmfoNumber}</span>
                                                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${STATUS_BADGE[q.status] || 'bg-slate-100 text-slate-700'}`}>
                                                            {q.status}
                                                        </span>
                                                    </div>
                                                    <p className="text-xs text-slate-500 mt-0.5">
                                                        {q.billingType === 'ARC_ANNUAL' ? 'Annual ARC' : 'Quarterly QMF'} · Period: {q.billingPeriod} · Tier: {q.turnoverCategorySnapshot}
                                                        {q.totalEligibleSales > 0 && ` · Eligible Sales: ₹${Number(q.totalEligibleSales).toLocaleString('en-IN')} (Slab: ${q.baseQmfSlabRatePercent ?? 0}%)`}
                                                        {q.effectiveConsolidatedPercent > 0 && ` · Effective Rate: ${q.effectiveConsolidatedPercent}%`}
                                                        {q.noticeWindowEndsAt && ` · 7-Calendar-Day Window Ends: ${new Date(q.noticeWindowEndsAt).toLocaleString()}`}
                                                    </p>
                                                    {q.disputedAmount > 0 && (
                                                        <p className="text-xs text-blue-700 mt-0.5">
                                                            Disputed: ₹{Number(q.disputedAmount).toLocaleString('en-IN')} · Undisputed: ₹{Number(q.undisputedAmount || 0).toLocaleString('en-IN')}
                                                        </p>
                                                    )}
                                                </div>
                                                <div className="text-right">
                                                    <div className="text-xl font-bold text-slate-900">₹{Number(q.totalAmount).toLocaleString('en-IN')}</div>
                                                    <div className="text-xs text-slate-500">Collection: {q.collectionStatus}</div>
                                                </div>
                                            </div>

                                            {/* Breakdown */}
                                            <div className="bg-slate-50 rounded-lg p-3 text-sm space-y-1.5">
                                                {(q.components || []).map((c, idx) => (
                                                    <div key={idx} className="flex flex-wrap justify-between gap-2">
                                                        <div>
                                                            <span className="text-slate-700 font-medium">{c.label}</span>
                                                            {c.ratePercent > 0 && (
                                                                <span className="text-xs text-slate-500 ml-2">
                                                                    ({c.ratePercent}% on Net ₹{Number(c.baseAmount || 0).toLocaleString('en-IN')}
                                                                    {c.refundsAdjustmentsAmount > 0 && `, Gross ₹${Number(c.grossSalesAmount || 0).toLocaleString('en-IN')} − Adj ₹${Number(c.refundsAdjustmentsAmount).toLocaleString('en-IN')}`})
                                                                </span>
                                                            )}
                                                        </div>
                                                        <span className="font-medium">₹{Number(c.assessedAmount).toLocaleString('en-IN')}</span>
                                                    </div>
                                                ))}
                                                {q.arcDetails?.applicable && (
                                                    <div className="flex justify-between border-t border-slate-200 pt-1 mt-1">
                                                        <span className="text-slate-700 font-medium">
                                                            Annual Running Cost (ARC)
                                                            {q.arcDetails.arcRatePercent > 0 && ` (${q.arcDetails.arcRatePercent}%)`}
                                                        </span>
                                                        <span className="font-medium">₹{Number(q.arcDetails.assessedAmount).toLocaleString('en-IN')}</span>
                                                    </div>
                                                )}
                                                {q.previousAdjustmentsAmount !== 0 && q.previousAdjustmentsAmount !== undefined && (
                                                    <div className="flex justify-between border-t border-slate-200 pt-1 mt-1 text-slate-600">
                                                        <span>Previous Adjustments / Credits</span>
                                                        <span className="font-medium">₹{Number(q.previousAdjustmentsAmount).toLocaleString('en-IN')}</span>
                                                    </div>
                                                )}
                                                {q.taxAmount > 0 && (
                                                    <div className="flex justify-between border-t border-slate-200 pt-1 mt-1 text-slate-600">
                                                        <span>Tax / GST ({q.taxRatePercent ?? 18}% on QMF Subtotal ₹{Number(q.subtotalAmount || (q.totalAmount - q.taxAmount)).toLocaleString('en-IN')})</span>
                                                        <span className="font-medium">₹{Number(q.taxAmount).toLocaleString('en-IN')}</span>
                                                    </div>
                                                )}
                                            </div>

                                            {/* Instalment Schedule if opted in */}
                                            {q.instalmentPlan?.optedIn && (
                                                <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-sm space-y-2">
                                                    <div className="font-semibold text-indigo-900 flex items-center gap-2">
                                                        <Calendar className="w-4 h-4" />
                                                        3-Month Zero-Interest Instalment Plan ({q.instalmentPlan.instalmentStatus}) — 0% Interest, ₹0 Hidden Fees
                                                    </div>
                                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                                        {q.instalmentPlan.schedule.map((s) => (
                                                            <div key={s.instalmentNumber} className="bg-white rounded p-2 border border-indigo-100">
                                                                <div className="text-xs text-slate-500">Instalment #{s.instalmentNumber}</div>
                                                                <div className="font-bold">₹{Number(s.amount).toLocaleString('en-IN')}</div>
                                                                <div className="text-xs text-slate-600">Due: {new Date(s.dueDate).toLocaleDateString()} · {s.status}</div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}

                                            {/* Actions */}
                                            <div className="flex flex-wrap gap-2">
                                                <button
                                                    onClick={() => handleDownloadPdf(q)}
                                                    className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50"
                                                >
                                                    Download PDF
                                                </button>
                                                {canDispute && (
                                                    <button
                                                        onClick={() => {
                                                            setDisputeQmfo(q);
                                                            setDisputeForm({
                                                                type: 'DISPUTE',
                                                                selectedPrincipalRecordId: principals[0]?._id || '',
                                                                disputeScope: 'ENTIRE_BILL',
                                                                disputedComponentCode: 'ALL',
                                                                disputedTransactionRef: '',
                                                                disputedAmount: String(q.totalAmount),
                                                                grounds: '',
                                                                explanation: '',
                                                                supportingDocuments: [],
                                                            });
                                                        }}
                                                        className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-sm font-medium hover:bg-amber-700"
                                                    >
                                                        Raise Dispute / Submit Appeal
                                                    </button>
                                                )}
                                                {canOptInstalment && (
                                                    <button
                                                        onClick={() => {
                                                            setInstalmentQmfo(q);
                                                            setAcceptInstalmentTerms(false);
                                                        }}
                                                        className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700"
                                                    >
                                                        Opt-in: 3-Month Zero-Interest Instalments
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    )}

                    {/* TAB 2: e-NACH Mandate */}
                    {activeTab === 'enach' && (
                        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
                            <div className="flex items-center justify-between">
                                <div>
                                    <h2 className="text-lg font-semibold text-slate-900">e-NACH Collection Mandate</h2>
                                    <p className="text-sm text-slate-600">Mandatory before publishing listings or accepting orders on PLE eStore.</p>
                                </div>
                                <span className={`px-3 py-1 rounded-full text-xs font-semibold ${STATUS_BADGE[mandate?.status || 'NOT_STARTED']}`}>
                                    {mandate?.status || 'NOT_STARTED'}
                                </span>
                            </div>

                            {mandate?.mandateNoticeExpiresAt && ['REJECTED', 'EXPIRED', 'REVOKED', 'INACTIVE'].includes(mandate?.status) && (
                                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                                    <strong>15-Day Mandate Notice:</strong> Your e-NACH mandate is <strong>{mandate.status}</strong>{mandate.failureReason ? ` (${mandate.failureReason})` : ''}. Please restore your active e-NACH mandate before{' '}
                                    <strong>{new Date(mandate.mandateNoticeExpiresAt).toLocaleDateString('en-IN')}</strong> to avoid selling access pause.
                                </div>
                            )}

                            {mandate?.mandateReference && (
                                <div className="text-sm bg-slate-50 rounded-lg p-3">
                                    Reference: <strong>{mandate.mandateReference}</strong> · Bank: {mandate.bankName || '—'} (••••{mandate.accountNumberLast4 || '—'}) · Limit: <strong>₹{Number(mandate.maxAmountLimitInr || 2500000).toLocaleString('en-IN')}</strong>
                                </div>
                            )}

                            <form onSubmit={handleEnachSetup} className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <input
                                    type="text"
                                    placeholder="Bank Name (e.g. HDFC Bank)"
                                    value={enachForm.bankName}
                                    onChange={(e) => setEnachForm({ ...enachForm, bankName: e.target.value })}
                                    className="px-3 py-2 border rounded-lg text-sm"
                                    required
                                />
                                <input
                                    type="text"
                                    placeholder="Account Last 4 Digits"
                                    maxLength={4}
                                    value={enachForm.accountNumberLast4}
                                    onChange={(e) => setEnachForm({ ...enachForm, accountNumberLast4: e.target.value })}
                                    className="px-3 py-2 border rounded-lg text-sm"
                                    required
                                />
                                <input
                                    type="text"
                                    placeholder="IFSC Code (e.g. HDFC0001234)"
                                    value={enachForm.ifscCode}
                                    onChange={(e) => setEnachForm({ ...enachForm, ifscCode: e.target.value })}
                                    className="px-3 py-2 border rounded-lg text-sm"
                                    required
                                />
                                <input
                                    type="number"
                                    placeholder="Max Mandate Limit (₹)"
                                    value={enachForm.maxAmountLimitInr}
                                    onChange={(e) => setEnachForm({ ...enachForm, maxAmountLimitInr: e.target.value })}
                                    className="px-3 py-2 border rounded-lg text-sm"
                                />
                                <div className="md:col-span-2">
                                    <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800">
                                        Initiate / Update e-NACH Mandate Setup
                                    </button>
                                </div>
                            </form>
                        </div>
                    )}

                    {/* TAB 3: Turnover Classification */}
                    {activeTab === 'turnover' && (
                        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                            <h2 className="text-lg font-semibold text-slate-900">
                                What is your approximate monthly sales turnover across all your sales channels and marketplaces?
                            </h2>
                            <p className="text-sm text-slate-600">
                                Current Category: <strong>{turnover?.category || 'UNCLASSIFIED'}</strong> · ARC Applicable: <strong>{turnover?.arcApplicable ? 'Yes (Mandatory)' : 'No (Exempt)'}</strong> · Verification: <strong>{turnover?.verificationStatus || 'UNVERIFIED'}</strong>
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <button
                                    onClick={() => handleTurnoverDeclare('BELOW_5_CR')}
                                    className={`p-4 rounded-xl border text-left transition ${
                                        turnover?.declaredMonthlyTurnoverBand === 'BELOW_5_CR'
                                            ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900'
                                            : 'border-slate-200 hover:border-slate-400'
                                    }`}
                                >
                                    <div className="font-semibold text-slate-900">Below ₹5 crore per month</div>
                                    <div className="text-xs text-slate-600 mt-1">Standard Category · Exempt from Annual Running Cost (ARC)</div>
                                </button>
                                <button
                                    onClick={() => handleTurnoverDeclare('5_CR_AND_ABOVE')}
                                    className={`p-4 rounded-xl border text-left transition ${
                                        turnover?.declaredMonthlyTurnoverBand === '5_CR_AND_ABOVE'
                                            ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900'
                                            : 'border-slate-200 hover:border-slate-400'
                                    }`}
                                >
                                    <div className="font-semibold text-slate-900">₹5 crore or above per month</div>
                                    <div className="text-xs text-slate-600 mt-1">High-Volume Category · Mandatory Annual Running Cost (ARC)</div>
                                </button>
                            </div>
                        </div>
                    )}

                    {/* TAB 4: Linked Directors & Audit */}
                    {activeTab === 'directors' && (
                        <div className="space-y-6">
                            {/* Add Linked Director */}
                            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                                <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                                    <Plus className="w-4 h-4" /> Add Linked Director / Partner (Email OTP Required, No Personal ID Upload)
                                </h2>
                                <form onSubmit={handleAddDirector} className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                    <select
                                        value={dirForm.initiatorRecordId}
                                        onChange={(e) => setDirForm({ ...dirForm, initiatorRecordId: e.target.value })}
                                        className="px-3 py-2 border rounded-lg text-sm"
                                        required
                                    >
                                        <option value="">Initiating Active Director</option>
                                        {activeDirectors.map((d) => (
                                            <option key={d._id} value={d._id}>{d.fullName}</option>
                                        ))}
                                    </select>
                                    <input
                                        type="text"
                                        placeholder="Full Legal Name"
                                        value={dirForm.fullName}
                                        onChange={(e) => setDirForm({ ...dirForm, fullName: e.target.value })}
                                        className="px-3 py-2 border rounded-lg text-sm"
                                        required
                                    />
                                    <input
                                        type="text"
                                        placeholder="Designation (e.g. Director / Designated Partner)"
                                        value={dirForm.designation}
                                        onChange={(e) => setDirForm({ ...dirForm, designation: e.target.value })}
                                        className="px-3 py-2 border rounded-lg text-sm"
                                        required
                                    />
                                    <input
                                        type="text"
                                        placeholder="DIN / DPIN (Companies & LLPs)"
                                        value={dirForm.din}
                                        onChange={(e) => setDirForm({ ...dirForm, din: e.target.value })}
                                        className="px-3 py-2 border rounded-lg text-sm"
                                    />
                                    <input
                                        type="tel"
                                        placeholder="Mobile Number"
                                        value={dirForm.phone}
                                        onChange={(e) => setDirForm({ ...dirForm, phone: e.target.value })}
                                        className="px-3 py-2 border rounded-lg text-sm"
                                        required
                                    />
                                    <input
                                        type="email"
                                        placeholder="Director Email (OTP)"
                                        value={dirForm.email}
                                        onChange={(e) => setDirForm({ ...dirForm, email: e.target.value })}
                                        className="px-3 py-2 border rounded-lg text-sm"
                                        required
                                    />
                                    <input
                                        type="number"
                                        placeholder="Profit-Sharing % (Partnership only)"
                                        value={dirForm.profitSharingRatio}
                                        onChange={(e) => setDirForm({ ...dirForm, profitSharingRatio: e.target.value })}
                                        className="px-3 py-2 border rounded-lg text-sm"
                                    />
                                    <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800">
                                        Send OTP & Link
                                    </button>
                                </form>
                            </div>

                            {/* Director Registry */}
                            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                                <h3 className="font-semibold text-slate-900">Director & Principal Registry (Active + Historical)</h3>
                                <div className="divide-y divide-slate-100">
                                    {directors.map((d) => (
                                        <div key={d._id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                                            <div>
                                                <div className="flex items-center gap-2">
                                                    <span className="font-medium text-slate-900">{d.fullName}</span>
                                                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${STATUS_BADGE[d.status]}`}>
                                                        {d.status}
                                                    </span>
                                                </div>
                                                <div className="text-xs text-slate-500">
                                                    {d.designation} ({d.roleType}) · {d.email} · Source: {d.source}
                                                </div>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-2">
                                                {d.status === 'PENDING_OTP' && (
                                                    <>
                                                        <input
                                                            type="text"
                                                            placeholder="Enter OTP"
                                                            value={otpInputs[d._id] || ''}
                                                            onChange={(e) => setOtpInputs({ ...otpInputs, [d._id]: e.target.value })}
                                                            className="px-2.5 py-1 border rounded text-xs w-28"
                                                        />
                                                        <button
                                                            onClick={() => handleVerifyOtp(d._id)}
                                                            className="px-2.5 py-1 rounded bg-emerald-600 text-white text-xs font-medium"
                                                        >
                                                            Verify OTP
                                                        </button>
                                                    </>
                                                )}
                                                {d.status === 'ACTIVE' && d.source === 'REPLACEMENT' && d.replacesRecordId && !d.effectiveDate && (
                                                    <button
                                                        onClick={() => handleCompleteReplacement(d._id)}
                                                        className="px-2.5 py-1 rounded bg-indigo-600 text-white text-xs font-medium"
                                                    >
                                                        Complete Replacement
                                                    </button>
                                                )}
                                                {d.status === 'ACTIVE' && (
                                                    <>
                                                        <button
                                                            onClick={() => {
                                                                setReplaceTarget(d);
                                                                setReplaceForm({
                                                                    initiatorRecordId: activeDirectors.find((x) => x._id !== d._id)?._id || d._id,
                                                                    fullName: '',
                                                                    designation: d.designation,
                                                                    email: '',
                                                                    reason: '',
                                                                });
                                                            }}
                                                            className="px-2.5 py-1 rounded border border-slate-300 text-xs font-medium hover:bg-slate-50"
                                                        >
                                                            Replace
                                                        </button>
                                                        <button
                                                            onClick={() => handleDeactivateDirector(d._id)}
                                                            className="px-2.5 py-1 rounded border border-rose-300 text-rose-700 text-xs font-medium hover:bg-rose-50"
                                                        >
                                                            Deactivate
                                                        </button>
                                                    </>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Audit Log */}
                            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
                                <h3 className="font-semibold text-slate-900">Authorisation Audit History</h3>
                                <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 text-xs">
                                    {auditLogs.map((log) => (
                                        <div key={log._id} className="py-2 flex justify-between gap-4">
                                            <div>
                                                <span className="font-semibold text-slate-800">{log.action}</span>{' '}
                                                <span className="text-slate-500">({log.outcome})</span>
                                            </div>
                                            <div className="text-slate-400">{new Date(log.createdAt).toLocaleString()}</div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}
                </>
            )}

            {/* Dispute / Appeal Modal */}
            {disputeQmfo && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
                    <form onSubmit={handleSubmitDispute} className="bg-white rounded-xl max-w-lg w-full p-6 space-y-4">
                        <h3 className="text-lg font-bold text-slate-900">Submit Dispute / Appeal — {disputeQmfo.qmfoNumber}</h3>
                        <p className="text-xs text-slate-600">
                            Select an active, verified Principal from your vendor registry. An automatic alert email will be sent to the selected Principal.
                        </p>
                        <select
                            value={disputeForm.type}
                            onChange={(e) => setDisputeForm({ ...disputeForm, type: e.target.value })}
                            className="w-full px-3 py-2 border rounded-lg text-sm"
                        >
                            <option value="DISPUTE">Raise a Dispute</option>
                            <option value="APPEAL">Submit an Appeal</option>
                        </select>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <select
                                value={disputeForm.disputeScope}
                                onChange={(e) => setDisputeForm({ ...disputeForm, disputeScope: e.target.value })}
                                className="w-full px-3 py-2 border rounded-lg text-sm"
                            >
                                <option value="ENTIRE_BILL">Dispute Entire Bill</option>
                                <option value="COMPONENT">Dispute Individual Component</option>
                                <option value="TRANSACTION_OR_CALCULATION">Dispute Specific Calculation / Transaction</option>
                            </select>
                            <select
                                value={disputeForm.disputedComponentCode}
                                onChange={(e) => setDisputeForm({ ...disputeForm, disputedComponentCode: e.target.value })}
                                className="w-full px-3 py-2 border rounded-lg text-sm"
                            >
                                <option value="ALL">All Components</option>
                                {(disputeQmfo.components || []).map((c) => (
                                    <option key={c.code} value={c.code}>
                                        {c.label} (₹{Number(c.assessedAmount || 0).toLocaleString('en-IN')})
                                    </option>
                                ))}
                            </select>
                        </div>
                        {disputeForm.disputeScope === 'TRANSACTION_OR_CALCULATION' && (
                            <input
                                type="text"
                                placeholder="Order / Transaction ID or Calculation Line Reference"
                                value={disputeForm.disputedTransactionRef}
                                onChange={(e) => setDisputeForm({ ...disputeForm, disputedTransactionRef: e.target.value })}
                                className="w-full px-3 py-2 border rounded-lg text-sm"
                                required
                            />
                        )}
                        <select
                            value={disputeForm.selectedPrincipalRecordId}
                            onChange={(e) => setDisputeForm({ ...disputeForm, selectedPrincipalRecordId: e.target.value })}
                            className="w-full px-3 py-2 border rounded-lg text-sm"
                            required
                        >
                            <option value="">Select Verified Principal (No Free-Text)</option>
                            {principals.map((p) => (
                                <option key={p._id} value={p._id}>
                                    {p.fullName} — {p.designation} ({p.email})
                                </option>
                            ))}
                        </select>
                        <input
                            type="number"
                            placeholder="Disputed Amount (₹)"
                            value={disputeForm.disputedAmount}
                            onChange={(e) => setDisputeForm({ ...disputeForm, disputedAmount: e.target.value })}
                            className="w-full px-3 py-2 border rounded-lg text-sm"
                            required
                        />
                        <input
                            type="text"
                            placeholder="Grounds for Dispute / Appeal"
                            value={disputeForm.grounds}
                            onChange={(e) => setDisputeForm({ ...disputeForm, grounds: e.target.value })}
                            className="w-full px-3 py-2 border rounded-lg text-sm"
                            required
                        />
                        <textarea
                            placeholder="Additional explanation"
                            value={disputeForm.explanation}
                            onChange={(e) => setDisputeForm({ ...disputeForm, explanation: e.target.value })}
                            className="w-full px-3 py-2 border rounded-lg text-sm"
                            rows={3}
                        />
                        <div className="space-y-1.5">
                            <label className="block text-xs font-medium text-slate-700">Supporting Documents (Optional)</label>
                            <input type="file" onChange={handleDisputeFileUpload} disabled={uploadingDoc} className="block w-full text-xs text-slate-600" />
                            {(disputeForm.supportingDocuments || []).length > 0 && (
                                <div className="text-xs text-emerald-700">
                                    Attached: {disputeForm.supportingDocuments.map((d) => d.label).join(', ')}
                                </div>
                            )}
                        </div>
                        <div className="flex justify-end gap-2">
                            <button type="button" onClick={() => setDisputeQmfo(null)} className="px-4 py-2 text-sm rounded-lg border">
                                Cancel
                            </button>
                            <button type="submit" className="px-4 py-2 text-sm rounded-lg bg-amber-600 text-white font-medium">
                                Submit & Notify Principal
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* 3-Month Zero-Interest Instalment Modal */}
            {instalmentQmfo && (() => {
                const total = Number(instalmentQmfo.totalAmount || 0);
                const inst1 = Math.round((total / 3 + Number.EPSILON) * 100) / 100;
                const inst2 = inst1;
                const inst3 = Math.round((total - inst1 - inst2 + Number.EPSILON) * 100) / 100;
                const firstDate = instalmentQmfo.noticeWindowEndsAt && new Date(instalmentQmfo.noticeWindowEndsAt).getTime() > Date.now()
                    ? new Date(instalmentQmfo.noticeWindowEndsAt)
                    : new Date();
                const addM = (d, m) => {
                    const dt = new Date(d);
                    dt.setMonth(dt.getMonth() + m);
                    return dt.toLocaleDateString('en-IN');
                };
                return (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
                    <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-4">
                        <h3 className="text-lg font-bold text-slate-900">3-Month Zero-Interest Instalment Facility</h3>
                        <p className="text-sm text-slate-600">
                            Split <strong>₹{total.toLocaleString('en-IN')}</strong> into 3 monthly instalments. Total payable remains{' '}
                            <strong>₹{total.toLocaleString('en-IN')}</strong> (0% interest, zero hidden fees, no minimum bill amount).
                        </p>
                        <div className="rounded-lg bg-indigo-50 border border-indigo-200 p-3 text-xs space-y-1 text-indigo-950">
                            <div className="font-semibold">Disclosed Collection Schedule:</div>
                            <div>• 1st Debit ({addM(firstDate, 0)}): <strong>₹{inst1.toLocaleString('en-IN')}</strong></div>
                            <div>• 2nd Debit ({addM(firstDate, 1)}): <strong>₹{inst2.toLocaleString('en-IN')}</strong></div>
                            <div>• 3rd Debit ({addM(firstDate, 2)}): <strong>₹{inst3.toLocaleString('en-IN')}</strong></div>
                        </div>
                        <label className="flex items-start gap-2 text-sm text-slate-700">
                            <input
                                type="checkbox"
                                checked={acceptInstalmentTerms}
                                onChange={(e) => setAcceptInstalmentTerms(e.target.checked)}
                                className="mt-1"
                            />
                            <span>I expressly select and accept the 3-month zero-interest instalment schedule (including the first debit date and subsequent collection dates above) and authorise e-NACH collection.</span>
                        </label>
                        <div className="flex justify-end gap-2">
                            <button type="button" onClick={() => setInstalmentQmfo(null)} className="px-4 py-2 text-sm rounded-lg border">
                                Cancel
                            </button>
                            <button
                                onClick={handleOptInInstalments}
                                disabled={!acceptInstalmentTerms}
                                className="px-4 py-2 text-sm rounded-lg bg-indigo-600 text-white font-medium disabled:opacity-50"
                            >
                                Confirm Instalment Plan
                            </button>
                        </div>
                    </div>
                </div>
                );
            })()}

            {/* Replace Director Modal */}
            {replaceTarget && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
                    <form onSubmit={handleInitiateReplace} className="bg-white rounded-xl max-w-md w-full p-6 space-y-4">
                        <h3 className="text-lg font-bold text-slate-900">Replace Director: {replaceTarget.fullName}</h3>
                        <p className="text-xs text-slate-600">
                            The outgoing director remains active until the replacement director verifies their email via OTP and is activated.
                        </p>
                        <input
                            type="text"
                            placeholder="Replacement Full Legal Name"
                            value={replaceForm.fullName}
                            onChange={(e) => setReplaceForm({ ...replaceForm, fullName: e.target.value })}
                            className="w-full px-3 py-2 border rounded-lg text-sm"
                            required
                        />
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                                type="text"
                                placeholder="DIN / DPIN (Companies & LLPs)"
                                value={replaceForm.din}
                                onChange={(e) => setReplaceForm({ ...replaceForm, din: e.target.value })}
                                className="w-full px-3 py-2 border rounded-lg text-sm"
                            />
                            <input
                                type="tel"
                                placeholder="Mobile Number"
                                value={replaceForm.phone}
                                onChange={(e) => setReplaceForm({ ...replaceForm, phone: e.target.value })}
                                className="w-full px-3 py-2 border rounded-lg text-sm"
                                required
                            />
                        </div>
                        <input
                            type="email"
                            placeholder="Replacement Email (OTP)"
                            value={replaceForm.email}
                            onChange={(e) => setReplaceForm({ ...replaceForm, email: e.target.value })}
                            className="w-full px-3 py-2 border rounded-lg text-sm"
                            required
                        />
                        <input
                            type="number"
                            placeholder="Profit-Sharing % (Partnership only)"
                            value={replaceForm.profitSharingRatio}
                            onChange={(e) => setReplaceForm({ ...replaceForm, profitSharingRatio: e.target.value })}
                            className="w-full px-3 py-2 border rounded-lg text-sm"
                        />
                        <input
                            type="text"
                            placeholder="Reason for Replacement"
                            value={replaceForm.reason}
                            onChange={(e) => setReplaceForm({ ...replaceForm, reason: e.target.value })}
                            className="w-full px-3 py-2 border rounded-lg text-sm"
                            required
                        />
                        <div className="flex justify-end gap-2">
                            <button type="button" onClick={() => setReplaceTarget(null)} className="px-4 py-2 text-sm rounded-lg border">
                                Cancel
                            </button>
                            <button type="submit" className="px-4 py-2 text-sm rounded-lg bg-slate-900 text-white font-medium">
                                Send OTP to Replacement
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
}
