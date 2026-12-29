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
    getMyDynamicBillingDashboard,
    acceptMyQmfo,
    submitMyNilQmfDeclaration,
    applyMyQmfoEmi,
    acceptMyApprovedEmi,
    submitMyBillAppeal,
    respondToMyCounteroffer,
    getMyQmfPayments,
    recordMyQmfPayment,
} from '../../../shared/services/qmfService';
import { QmfGuideButtons } from '../../../shared/components/QmfAndArcGuidesModal';

const STATUS_BADGE = {
    ACTIVE: 'bg-emerald-100 text-emerald-800',
    PAID: 'bg-emerald-100 text-emerald-800',
    RECONCILED: 'bg-emerald-100 text-emerald-800',
    AWAITING_COLLECTION: 'bg-amber-100 text-amber-800',
    PENDING: 'bg-amber-100 text-amber-800',
    PENDING_OTP: 'bg-amber-100 text-amber-800',
    PENDING_VERIFICATION: 'bg-amber-100 text-amber-800',
    PENDING_APPROVAL: 'bg-amber-100 text-amber-800',
    APPROVED_AWAITING_ACCEPTANCE: 'bg-indigo-100 text-indigo-800',
    DISPUTED_UNDER_REVIEW: 'bg-blue-100 text-blue-800',
    PROCESSING: 'bg-indigo-100 text-indigo-800',
    SUPERSEDED: 'bg-slate-200 text-slate-700',
    MUTED: 'bg-slate-200 text-slate-700',
    FORMER: 'bg-slate-200 text-slate-700',
    NOT_STARTED: 'bg-rose-100 text-rose-800',
    FAILED: 'bg-rose-100 text-rose-800',
    REJECTED: 'bg-rose-100 text-rose-800',
    SUSPENDED: 'bg-rose-100 text-rose-800',
    REVOKED: 'bg-rose-100 text-rose-800',
    CANCELLED: 'bg-slate-200 text-slate-600',
};

const TABS = [
    { id: 'qmfos', label: 'QMFO Billing & Appeals', icon: FileText },
    { id: 'emi-history', label: 'EMI & History', icon: Calendar },
    { id: 'payments', label: 'Payments & Receipts', icon: CheckCircle2 },
    { id: 'enach', label: 'e-NACH Mandate', icon: Landmark },
    { id: 'turnover', label: 'Turnover Classification', icon: ShieldCheck },
    { id: 'directors', label: 'Board of Authorisation (MX-BA)', icon: Users },
];

export default function VendorQmfPortal() {
    const [activeTab, setActiveTab] = useState('qmfos');
    const [loading, setLoading] = useState(true);

    // Data states
    const [qmfos, setQmfos] = useState([]);
    const [salesDashboard, setSalesDashboard] = useState(null);
    const [payments, setPayments] = useState([]);
    const [mandate, setMandate] = useState(null);
    const [turnover, setTurnover] = useState(null);
    const [directors, setDirectors] = useState([]);
    const [principals, setPrincipals] = useState([]);
    const [auditLogs, setAuditLogs] = useState([]);

    // Forms & Modals
    const [enachForm, setEnachForm] = useState({ bankName: '', accountNumberLast4: '', ifscCode: '', representativeRecordId: '' });
    const [selectedRepId, setSelectedRepId] = useState('');
    const [emiModalQmfo, setEmiModalQmfo] = useState(null);
    const [emiForm, setEmiForm] = useState({ durationMonths: 3, termSheetScrolledToBottom: false, acceptTerms: false, representativeRecordId: '' });
    const [appealModalQmfo, setAppealModalQmfo] = useState(null);
    const [appealForm, setAppealForm] = useState({ requestedReductionAmount: '', reason: '', representativeRecordId: '' });
    const [payModalQmfo, setPayModalQmfo] = useState(null);
    const [payForm, setPayForm] = useState({ instalmentNumber: '', amount: '', paymentMethod: 'UPI', providerRef: '', representativeRecordId: '' });
    const [selectedTurnoverBand, setSelectedTurnoverBand] = useState(null);
    const [savingTurnover, setSavingTurnover] = useState(false);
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
            const [qRes, mRes, tRes, dRes, pRes, aRes, sdRes, payRes] = await Promise.all([
                getVendorQmfos(),
                getVendorEnachMandate(),
                getVendorTurnover(),
                getVendorDirectors(true),
                getVerifiedPrincipals(),
                getDirectorAuditLog(),
                getMyDynamicBillingDashboard().catch(() => ({ data: null })),
                getMyQmfPayments().catch(() => ({ data: { payments: [] } })),
            ]);
            setQmfos(qRes?.data?.qmfos || []);
            setSalesDashboard(sdRes?.data || null);
            setPayments(payRes?.data?.payments || []);
            const loadedMandate = mRes?.data?.mandate || null;
            setMandate(loadedMandate);
            if (loadedMandate?.uploadedBankAccounts?.length > 0 && !enachForm.accountNumberLast4) {
                const pref = loadedMandate.uploadedBankAccounts.find((b) => b.isPreferred) || loadedMandate.uploadedBankAccounts[0];
                if (pref) {
                    setEnachForm((prev) => ({
                        ...prev,
                        bankName: pref.bankName || '',
                        accountNumberLast4: pref.accountNumberLast4 || '',
                        ifscCode: pref.ifscCode || '',
                    }));
                }
            }
            const loadedTurnover = tRes?.data || null;
            setTurnover(loadedTurnover);
            setSelectedTurnoverBand(loadedTurnover?.declaredMonthlyTurnoverBand || null);
            const dirList = dRes?.data?.directors || [];
            setDirectors(dirList);
            const prinList = pRes?.data?.principals || [];
            setPrincipals(prinList);
            setAuditLogs(aRes?.data?.logs || []);

            const firstActive = prinList.find((d) => d.status === 'ACTIVE') || dirList.find((d) => d.status === 'ACTIVE');
            if (firstActive) {
                if (!dirForm.initiatorRecordId) {
                    setDirForm((f) => ({ ...f, initiatorRecordId: firstActive._id }));
                }
                if (!selectedRepId) {
                    setSelectedRepId(firstActive._id);
                }
                setEnachForm((prev) => (prev.representativeRecordId ? prev : { ...prev, representativeRecordId: firstActive._id }));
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

    const handleTurnoverSave = async () => {
        if (!selectedTurnoverBand) {
            toast.error('Please select a turnover classification first.');
            return;
        }
        setSavingTurnover(true);
        try {
            const res = await declareVendorTurnover({ declaredMonthlyTurnoverBand: selectedTurnoverBand });
            setTurnover(res?.data);
            toast.success('Turnover classification saved.');
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to update turnover classification.');
        } finally {
            setSavingTurnover(false);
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
        const repId = enachForm.representativeRecordId || selectedRepId;
        if (!repId && principals.length > 0) {
            return toast.error('Please select an Authorised Representative (MX-BA) before e-NACH setup.');
        }
        try {
            const res = await setupVendorEnachMandate({
                bankName: enachForm.bankName,
                accountNumberLast4: enachForm.accountNumberLast4,
                ifscCode: enachForm.ifscCode,
                representativeRecordId: repId || undefined,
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

    const handleAcceptQmfo = async (qmfo) => {
        const repId = selectedRepId || principals[0]?._id;
        if (!repId) return toast.error('Select an Authorised Representative (MX-BA) first.');
        try {
            await acceptMyQmfo(qmfo._id, repId);
            toast.success('QMFO accepted by Authorised Representative.');
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to accept QMFO.');
        }
    };

    const handleSubmitNilDeclaration = async (qmfo) => {
        const repId = selectedRepId || principals[0]?._id;
        if (!repId) return toast.error('Select an Authorised Representative (MX-BA) first.');
        try {
            await submitMyNilQmfDeclaration(qmfo._id, repId);
            toast.success('NIL QMF Declaration submitted.');
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to submit NIL QMF Declaration.');
        }
    };

    const handleApplyEmi = async (e) => {
        e.preventDefault();
        if (!emiForm.representativeRecordId) return toast.error('Select an Authorised Representative (MX-BA).');
        if (!emiForm.termSheetScrolledToBottom) return toast.error('Please scroll to the bottom of the term sheet.');
        if (!emiForm.acceptTerms) return toast.error('Please agree to the EMI terms and conditions.');
        try {
            await applyMyQmfoEmi(emiModalQmfo._id, {
                durationMonths: Number(emiForm.durationMonths),
                termSheetScrolledToBottom: emiForm.termSheetScrolledToBottom,
                acceptTerms: emiForm.acceptTerms,
                representativeRecordId: emiForm.representativeRecordId,
            });
            toast.success('EMI Application submitted for PLE Accounts approval.');
            setEmiModalQmfo(null);
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to submit EMI application.');
        }
    };

    const handleAcceptApprovedEmi = async (qmfo) => {
        const repId = selectedRepId || principals[0]?._id;
        if (!repId) return toast.error('Select an Authorised Representative (MX-BA) first.');
        try {
            await acceptMyApprovedEmi(qmfo._id, repId);
            toast.success('Approved EMI Agreement accepted! Schedule is now active.');
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to accept approved EMI agreement.');
        }
    };

    const handleSubmitBillAppeal = async (e) => {
        e.preventDefault();
        if (!appealForm.representativeRecordId) return toast.error('Select an Authorised Representative (MX-BA).');
        try {
            await submitMyBillAppeal(appealModalQmfo._id, {
                requestedReductionAmount: Number(appealForm.requestedReductionAmount),
                reason: appealForm.reason,
                representativeRecordId: appealForm.representativeRecordId,
            });
            toast.success('Bill appeal submitted. Original QMFO remains active until revised bill is accepted.');
            setAppealModalQmfo(null);
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to submit bill appeal.');
        }
    };

    const handleRespondCounteroffer = async (qmfo, accept) => {
        const repId = selectedRepId || principals[0]?._id;
        if (!repId) return toast.error('Select an Authorised Representative (MX-BA) first.');
        try {
            await respondToMyCounteroffer(qmfo._id, { accept, representativeRecordId: repId });
            toast.success(accept ? 'Counteroffer accepted! Revised QMFO is now ACTIVE.' : 'Counteroffer rejected. Original QMFO remains ACTIVE.');
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to respond to counteroffer.');
        }
    };

    const handleRecordPayment = async (e) => {
        e.preventDefault();
        if (!payForm.representativeRecordId) return toast.error('Select an Authorised Representative (MX-BA).');
        try {
            await recordMyQmfPayment({
                qmfoId: payModalQmfo._id,
                instalmentNumber: payForm.instalmentNumber ? Number(payForm.instalmentNumber) : undefined,
                amount: Number(payForm.amount),
                paymentMethod: payForm.paymentMethod,
                providerRef: payForm.providerRef,
                representativeRecordId: payForm.representativeRecordId,
            });
            toast.success('Payment recorded and linked to liability.');
            setPayModalQmfo(null);
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to record payment.');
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
                            {/* Mandatory Authorised Representative (MX-BA) Bar */}
                            <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 flex flex-wrap items-center justify-between gap-3">
                                <div>
                                    <div className="text-sm font-semibold text-indigo-950">Acting Authorised Representative (Board of Authorisation)</div>
                                    <div className="text-xs text-indigo-800">
                                        Mandatory for QMFO Acceptance, EMI Application/Acceptance, Bill Appeals, Counteroffers & Payments.
                                    </div>
                                </div>
                                <select
                                    value={selectedRepId}
                                    onChange={(e) => setSelectedRepId(e.target.value)}
                                    className="px-3 py-2 rounded-lg border border-indigo-300 bg-white text-sm font-medium min-w-[280px]"
                                >
                                    <option value="">-- Select Authorised Representative (MX-BA) --</option>
                                    {principals.map((p) => (
                                        <option key={p._id} value={p._id}>
                                            {p.fullName} ({p.designation}) · {p.mxBaId || 'MX-BA-PENDING'} · {p.status}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            {/* Pending Earnings vs Completed Eligible Sales Dashboard */}
                            {salesDashboard?.salesBreakdown && (
                                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-sm">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <h3 className="text-sm font-bold text-slate-900">Consolidated Sales & Pending Earnings Breakdown</h3>
                                        <span className="text-xs text-slate-500">Orders in 7-day return window, packing, or in transit stay in Pending Earnings</span>
                                    </div>
                                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
                                        <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                                            <div className="text-emerald-700">Completed Eligible</div>
                                            <div className="text-sm font-bold text-emerald-950">₹{Number(salesDashboard.salesBreakdown.completedEligibleSales || 0).toLocaleString('en-IN')}</div>
                                        </div>
                                        <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200">
                                            <div className="text-amber-700">Pending Earnings</div>
                                            <div className="text-sm font-bold text-amber-950">₹{Number(salesDashboard.salesBreakdown.pendingEarnings || 0).toLocaleString('en-IN')}</div>
                                        </div>
                                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                                            <div className="text-slate-600">Return Window (7d)</div>
                                            <div className="text-sm font-bold text-slate-900">₹{Number(salesDashboard.salesBreakdown.salesUnderReturnPeriod || 0).toLocaleString('en-IN')}</div>
                                        </div>
                                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                                            <div className="text-slate-600">Packing Orders</div>
                                            <div className="text-sm font-bold text-slate-900">₹{Number(salesDashboard.salesBreakdown.packingOrders || 0).toLocaleString('en-IN')}</div>
                                        </div>
                                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                                            <div className="text-slate-600">Orders in Transit</div>
                                            <div className="text-sm font-bold text-slate-900">₹{Number(salesDashboard.salesBreakdown.ordersInTransit || 0).toLocaleString('en-IN')}</div>
                                        </div>
                                        <div className="p-2.5 rounded-lg bg-indigo-50 border border-indigo-200">
                                            <div className="text-indigo-700">Total Quarterly Sales</div>
                                            <div className="text-sm font-bold text-indigo-950">₹{Number(salesDashboard.salesBreakdown.totalQuarterlySales || 0).toLocaleString('en-IN')}</div>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {qmfos.length === 0 ? (
                                <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-500">
                                    No Consolidated QMFOs issued yet.
                                </div>
                            ) : (
                                qmfos.map((q) => {
                                    const isMuted = q.isMuted || ['MUTED', 'SUPERSEDED'].includes(q.status);
                                    const canDispute = !isMuted && ['AWAITING_COLLECTION', 'ADDITIONAL_INFO_REQUIRED'].includes(q.status);
                                    const canAcceptQmfo = !isMuted && !q.vendorAcceptedAt && !['PAID', 'CANCELLED'].includes(q.status);
                                    const canApplyEmi = !isMuted && !q.instalmentPlan?.optedIn && !['PENDING_APPROVAL', 'APPROVED_AWAITING_ACCEPTANCE', 'ACTIVE'].includes(q.instalmentPlan?.emiApplication?.status) && !['PAID', 'CANCELLED', 'PROCESSING'].includes(q.status);
                                    const canAcceptApprovedEmi = !isMuted && q.instalmentPlan?.emiApplication?.status === 'APPROVED_AWAITING_ACCEPTANCE';
                                    const canDeclareNil = !isMuted && Number(q.totalEligibleSales || 0) <= 10500 && !q.nilDeclaration?.declared && !['PAID', 'CANCELLED'].includes(q.status);
                                    const hasPendingCounteroffer = q.disputeDetails?.counterofferStatus === 'ISSUED';
                                    const canPay = !isMuted && !['PAID', 'CANCELLED'].includes(q.status);
                                    return (
                                        <div key={q._id} className={`rounded-xl border bg-white p-5 space-y-4 shadow-sm ${isMuted ? 'border-slate-300 opacity-80' : 'border-slate-200'}`}>
                                            <div className="flex flex-wrap items-center justify-between gap-3">
                                                <div>
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <span className="font-bold text-slate-900">{q.qmfoNumber}</span>
                                                        {q.version > 1 && (
                                                            <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-indigo-100 text-indigo-800">v{q.version} Revised</span>
                                                        )}
                                                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${STATUS_BADGE[q.status] || 'bg-slate-100 text-slate-700'}`}>
                                                            {q.status}
                                                        </span>
                                                        {q.vendorAcceptedAt && (
                                                            <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700">
                                                                Accepted ({q.vendorAcceptedBySnapshot?.mxBaId || 'MX-BA'})
                                                            </span>
                                                        )}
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
                                                    {q.selectedPrincipalSnapshot?.mxBaId && (
                                                        <p className="text-xs text-indigo-700 mt-0.5">
                                                            Attributed Representative: {q.selectedPrincipalSnapshot.fullName} ({q.selectedPrincipalSnapshot.designation}) · {q.selectedPrincipalSnapshot.mxBaId}
                                                        </p>
                                                    )}
                                                </div>
                                                <div className="text-right">
                                                    <div className="text-xl font-bold text-slate-900">₹{Number(q.totalAmount).toLocaleString('en-IN')}</div>
                                                    <div className="text-xs text-slate-500">Collection: {q.collectionStatus}</div>
                                                </div>
                                            </div>

                                            {/* PLE Counteroffer Banner (Original Bill Protection) */}
                                            {hasPendingCounteroffer && (
                                                <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 space-y-2">
                                                    <div className="font-bold">PLE Counteroffer Issued — Original QMFO Remains ACTIVE Until Accepted</div>
                                                    <div>
                                                        Original Amount: <strong>₹{Number(q.totalAmount).toLocaleString('en-IN')}</strong> ·
                                                        Vendor Requested: <strong>₹{Number(q.disputeDetails?.proposedPayableAmount || 0).toLocaleString('en-IN')}</strong> ·
                                                        PLE Counteroffer: <strong>₹{Number(q.disputeDetails?.counterofferAmount || 0).toLocaleString('en-IN')}</strong>
                                                    </div>
                                                    <div className="flex flex-wrap gap-2">
                                                        <button
                                                            onClick={() => handleRespondCounteroffer(q, true)}
                                                            className="px-3 py-1 rounded bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                                                        >
                                                            Accept Counteroffer & Generate Revised QMFO
                                                        </button>
                                                        <button
                                                            onClick={() => handleRespondCounteroffer(q, false)}
                                                            className="px-3 py-1 rounded bg-rose-600 text-white font-semibold hover:bg-rose-700"
                                                        >
                                                            Reject Counteroffer (Keep Original Active)
                                                        </button>
                                                    </div>
                                                </div>
                                            )}

                                            {/* NIL QMF Declaration Status */}
                                            {q.nilDeclaration?.declared && (
                                                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-700">
                                                    <strong>NIL QMF Declaration:</strong> {q.nilDeclaration.status}
                                                    {q.nilDeclaration.overrideReason && ` · Override Reason: ${q.nilDeclaration.overrideReason}`}
                                                </div>
                                            )}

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
                                                {q.manualSlabRelief?.status === 'RELIEF_APPROVED' && (
                                                    <div className="flex justify-between border-t border-slate-200 pt-1 mt-1 text-emerald-700">
                                                        <span>Slab Transition Relief (Savings)</span>
                                                        <span className="font-medium">−₹{Number(q.manualSlabRelief.differenceAmount || 0).toLocaleString('en-IN')}</span>
                                                    </div>
                                                )}
                                                {q.arcDetails?.applicable && (
                                                    <div className="flex justify-between border-t border-slate-200 pt-1 mt-1">
                                                        <span className="text-slate-700 font-medium">
                                                            Annual Running Cost (ARC) — Non-Negotiable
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

                                            {/* 4-Step EMI Status Banner */}
                                            {q.instalmentPlan?.emiApplication?.status && q.instalmentPlan.emiApplication.status !== 'NOT_APPLIED' && !q.instalmentPlan?.optedIn && (
                                                <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-950 flex flex-wrap items-center justify-between gap-2">
                                                    <div>
                                                        <strong>EMI Application Status:</strong> {q.instalmentPlan.emiApplication.status} ({q.instalmentPlan.emiApplication.durationMonths} months)
                                                        {q.instalmentPlan.emiApplication.reviewRemarks && ` · ${q.instalmentPlan.emiApplication.reviewRemarks}`}
                                                    </div>
                                                    {canAcceptApprovedEmi && (
                                                        <button
                                                            onClick={() => handleAcceptApprovedEmi(q)}
                                                            className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                                                        >
                                                            Accept Approved EMI Agreement
                                                        </button>
                                                    )}
                                                </div>
                                            )}

                                            {/* Individual EMI Cards */}
                                            {q.instalmentPlan?.optedIn && (
                                                <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-sm space-y-2">
                                                    <div className="font-semibold text-indigo-900 flex items-center gap-2">
                                                        <Calendar className="w-4 h-4" />
                                                        EMI Instalment Plan ({q.instalmentPlan.instalmentStatus}) — 0% Interest, ₹0 Hidden Fees
                                                    </div>
                                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                                        {q.instalmentPlan.schedule.map((s) => (
                                                            <div key={s.instalmentNumber} className="bg-white rounded p-2.5 border border-indigo-100 space-y-1">
                                                                <div className="flex items-center justify-between">
                                                                    <span className="text-xs font-semibold text-slate-600">EMI {String(s.instalmentNumber).padStart(2, '0')}</span>
                                                                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${STATUS_BADGE[s.status] || 'bg-slate-100 text-slate-700'}`}>{s.status}</span>
                                                                </div>
                                                                <div className="font-bold">₹{Number(s.amount).toLocaleString('en-IN')}</div>
                                                                <div className="text-xs text-slate-600">Due: {new Date(s.dueDate).toLocaleDateString()}</div>
                                                                {s.paymentTransactionRef && <div className="text-[11px] text-emerald-700">Ref: {s.paymentTransactionRef}</div>}
                                                                {s.status !== 'PAID' && !isMuted && (
                                                                    <button
                                                                        onClick={() => {
                                                                            setPayModalQmfo(q);
                                                                            setPayForm({
                                                                                instalmentNumber: String(s.instalmentNumber),
                                                                                amount: String(s.amount),
                                                                                paymentMethod: 'UPI',
                                                                                providerRef: '',
                                                                                representativeRecordId: selectedRepId || principals[0]?._id || '',
                                                                            });
                                                                        }}
                                                                        className="w-full mt-1 px-2 py-1 rounded bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
                                                                    >
                                                                        Pay EMI {String(s.instalmentNumber).padStart(2, '0')}
                                                                    </button>
                                                                )}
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
                                                {canAcceptQmfo && (
                                                    <button
                                                        onClick={() => handleAcceptQmfo(q)}
                                                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700"
                                                    >
                                                        Accept QMFO
                                                    </button>
                                                )}
                                                {canDispute && (
                                                    <>
                                                        <button
                                                            onClick={() => {
                                                                setAppealModalQmfo(q);
                                                                setAppealForm({
                                                                    requestedReductionAmount: '',
                                                                    reason: '',
                                                                    representativeRecordId: selectedRepId || principals[0]?._id || '',
                                                                });
                                                            }}
                                                            className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-sm font-medium hover:bg-amber-700"
                                                        >
                                                            Appeal This Bill
                                                        </button>
                                                        <button
                                                            onClick={() => {
                                                                setDisputeQmfo(q);
                                                                setDisputeForm({
                                                                    type: 'DISPUTE',
                                                                    selectedPrincipalRecordId: selectedRepId || principals[0]?._id || '',
                                                                    disputeScope: 'ENTIRE_BILL',
                                                                    disputedComponentCode: 'ALL',
                                                                    disputedTransactionRef: '',
                                                                    disputedAmount: String(q.totalAmount),
                                                                    grounds: '',
                                                                    explanation: '',
                                                                    supportingDocuments: [],
                                                                });
                                                            }}
                                                            className="px-3 py-1.5 rounded-lg border border-amber-600 text-amber-700 text-sm font-medium hover:bg-amber-50"
                                                        >
                                                            Raise Component Dispute
                                                        </button>
                                                    </>
                                                )}
                                                {canApplyEmi && (
                                                    <button
                                                        onClick={() => {
                                                            setEmiModalQmfo(q);
                                                            setEmiForm({
                                                                durationMonths: 3,
                                                                termSheetScrolledToBottom: false,
                                                                acceptTerms: false,
                                                                representativeRecordId: selectedRepId || principals[0]?._id || '',
                                                            });
                                                        }}
                                                        className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700"
                                                    >
                                                        Apply for EMI
                                                    </button>
                                                )}
                                                {canDeclareNil && (
                                                    <button
                                                        onClick={() => handleSubmitNilDeclaration(q)}
                                                        className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50"
                                                    >
                                                        Submit NIL QMF Declaration (≤ ₹10,500)
                                                    </button>
                                                )}
                                                {canPay && !q.instalmentPlan?.optedIn && (
                                                    <button
                                                        onClick={() => {
                                                            setPayModalQmfo(q);
                                                            setPayForm({
                                                                instalmentNumber: '',
                                                                amount: String(q.totalAmount),
                                                                paymentMethod: 'UPI',
                                                                providerRef: '',
                                                                representativeRecordId: selectedRepId || principals[0]?._id || '',
                                                            });
                                                        }}
                                                        className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
                                                    >
                                                        Pay QMFO
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    )}

                    {/* TAB: EMI & History */}
                    {activeTab === 'emi-history' && (
                        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                            <div>
                                <h2 className="text-lg font-semibold text-slate-900">EMI Applications & Permanent History</h2>
                                <p className="text-xs text-slate-500">All EMI applications, approvals, rejections, active agreements, and completed instalments are permanently preserved.</p>
                            </div>
                            {qmfos.filter((q) => q.instalmentPlan?.optedIn || (q.instalmentPlan?.emiApplication?.status && q.instalmentPlan.emiApplication.status !== 'NOT_APPLIED')).length === 0 ? (
                                <div className="text-sm text-slate-500 py-6 text-center">No EMI applications or schedules yet.</div>
                            ) : (
                                qmfos
                                    .filter((q) => q.instalmentPlan?.optedIn || (q.instalmentPlan?.emiApplication?.status && q.instalmentPlan.emiApplication.status !== 'NOT_APPLIED'))
                                    .map((q) => (
                                        <div key={q._id} className="border rounded-lg p-4 space-y-3">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div>
                                                    <span className="font-bold text-slate-900">{q.qmfoNumber}</span>
                                                    <span className="text-xs text-slate-500 ml-2">Period: {q.billingPeriod} · Total ₹{Number(q.totalAmount).toLocaleString('en-IN')}</span>
                                                </div>
                                                <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${STATUS_BADGE[q.instalmentPlan?.emiApplication?.status || q.instalmentPlan?.instalmentStatus] || 'bg-slate-100 text-slate-700'}`}>
                                                    {q.instalmentPlan?.emiApplication?.status || q.instalmentPlan?.instalmentStatus}
                                                </span>
                                            </div>
                                            {q.instalmentPlan?.emiApplication?.representativeSnapshot?.mxBaId && (
                                                <div className="text-xs text-slate-600">
                                                    Authorised Representative: {q.instalmentPlan.emiApplication.representativeSnapshot.fullName} ({q.instalmentPlan.emiApplication.representativeSnapshot.mxBaId})
                                                </div>
                                            )}
                                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                                {(q.instalmentPlan?.schedule || []).map((s) => (
                                                    <div key={s.instalmentNumber} className="bg-slate-50 rounded p-2.5 border text-xs">
                                                        <div className="font-semibold">EMI {String(s.instalmentNumber).padStart(2, '0')} · {s.status}</div>
                                                        <div className="font-bold text-sm">₹{Number(s.amount).toLocaleString('en-IN')}</div>
                                                        <div>Due: {new Date(s.dueDate).toLocaleDateString()}</div>
                                                        {s.paidAt && <div className="text-emerald-700">Paid: {new Date(s.paidAt).toLocaleDateString()}</div>}
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    ))
                            )}
                        </div>
                    )}

                    {/* TAB: Payments & Receipts */}
                    {activeTab === 'payments' && (
                        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                            <div>
                                <h2 className="text-lg font-semibold text-slate-900">QMF Payments & Reconciliation History</h2>
                                <p className="text-xs text-slate-500">1-to-1 liability-linked payment records, receipts, and representative attribution.</p>
                            </div>
                            {payments.length === 0 ? (
                                <div className="text-sm text-slate-500 py-6 text-center">No payments recorded yet.</div>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full text-xs text-left border-collapse">
                                        <thead>
                                            <tr className="border-b bg-slate-50 text-slate-600">
                                                <th className="p-2">Receipt</th>
                                                <th className="p-2">Liability</th>
                                                <th className="p-2">Amount</th>
                                                <th className="p-2">Method / Ref</th>
                                                <th className="p-2">Representative (MX-BA)</th>
                                                <th className="p-2">Status</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {payments.map((p) => (
                                                <tr key={p._id} className="border-b">
                                                    <td className="p-2 font-semibold">{p.receiptNumber}</td>
                                                    <td className="p-2">{p.liabilityType}{p.instalmentNumber ? ` #${p.instalmentNumber}` : ''}</td>
                                                    <td className="p-2 font-bold">₹{Number(p.amount).toLocaleString('en-IN')}</td>
                                                    <td className="p-2">{p.paymentMethod} · {p.providerRef || '—'}</td>
                                                    <td className="p-2">{p.representativeSnapshot?.fullName || '—'} ({p.representativeSnapshot?.mxBaId || '—'})</td>
                                                    <td className="p-2">
                                                        <span className={`px-2 py-0.5 rounded-full font-semibold ${STATUS_BADGE[p.status] || 'bg-slate-100 text-slate-700'}`}>
                                                            {p.status}
                                                        </span>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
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
                                    Reference: <strong>{mandate.mandateReference}</strong> · Bank: {mandate.bankName || '—'} (••••{mandate.accountNumberLast4 || '—'}) · Limit: <strong>₹{Number(mandate.maxAmountLimitInr || mandate.autoMandateLimitInr || 2500000).toLocaleString('en-IN')}</strong>
                                </div>
                            )}

                            <div className="p-3 rounded-lg bg-indigo-50 border border-indigo-200 text-xs text-indigo-950 space-y-1">
                                <div>
                                    <strong>Auto-Configured Mandate Limit:</strong>{' '}
                                    ₹{Number(mandate?.autoMandateLimitInr || (turnover?.category === 'HIGH_VOLUME' ? 10000000 : 2500000)).toLocaleString('en-IN')}{' '}
                                    ({turnover?.category === 'HIGH_VOLUME' ? '₹5 Cr+ High-Volume Category' : 'Standard Category — auto-set from your turnover classification'})
                                </div>
                                <div>
                                    <strong>Bank Account Verification Rule:</strong> Bank details entered below must match the bank account uploaded on your vendor profile.
                                </div>
                            </div>

                            {mandate?.uploadedBankAccounts?.length > 0 && (
                                <div className="space-y-1">
                                    <label className="block text-xs font-medium text-slate-700">Select Uploaded Bank Account</label>
                                    <select
                                        value={`${enachForm.accountNumberLast4}|${enachForm.ifscCode}`}
                                        onChange={(e) => {
                                            const [last4, ifsc] = e.target.value.split('|');
                                            const found = mandate.uploadedBankAccounts.find(
                                                (b) => b.accountNumberLast4 === last4 && b.ifscCode === ifsc
                                            );
                                            if (found) {
                                                setEnachForm({
                                                    bankName: found.bankName || '',
                                                    accountNumberLast4: found.accountNumberLast4 || '',
                                                    ifscCode: found.ifscCode || '',
                                                });
                                            }
                                        }}
                                        className="w-full max-w-md px-3 py-2 border rounded-lg text-sm bg-white"
                                    >
                                        {mandate.uploadedBankAccounts.map((b, idx) => (
                                            <option key={b._id || idx} value={`${b.accountNumberLast4}|${b.ifscCode}`}>
                                                {b.bankName || 'Bank'} (••••{b.accountNumberLast4}) — {b.ifscCode} [{b.verificationStatus}]
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}

                            <form onSubmit={handleEnachSetup} className="grid grid-cols-1 md:grid-cols-4 gap-4">
                                <select
                                    value={enachForm.representativeRecordId}
                                    onChange={(e) => setEnachForm({ ...enachForm, representativeRecordId: e.target.value })}
                                    className="px-3 py-2 border rounded-lg text-sm bg-white md:col-span-4"
                                    required={principals.length > 0}
                                >
                                    <option value="">-- Select Authorised Representative (MX-BA) --</option>
                                    {principals.map((p) => (
                                        <option key={p._id} value={p._id}>
                                            {p.fullName} ({p.designation}) · {p.mxBaId || 'MX-BA'} · {p.status}
                                        </option>
                                    ))}
                                </select>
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
                                <div className="md:col-span-4">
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
                                    type="button"
                                    onClick={() => setSelectedTurnoverBand('BELOW_5_CR')}
                                    className={`p-4 rounded-xl border text-left transition flex items-start gap-3 ${
                                        selectedTurnoverBand === 'BELOW_5_CR'
                                            ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900'
                                            : 'border-slate-200 hover:border-slate-400'
                                    }`}
                                >
                                    <input
                                        type="checkbox"
                                        checked={selectedTurnoverBand === 'BELOW_5_CR'}
                                        onChange={() => setSelectedTurnoverBand('BELOW_5_CR')}
                                        className="mt-1"
                                    />
                                    <div>
                                        <div className="font-semibold text-slate-900">Below ₹5 crore per month</div>
                                        <div className="text-xs text-slate-600 mt-1">Standard Category · Exempt from Annual Running Cost (ARC)</div>
                                    </div>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSelectedTurnoverBand('5_CR_AND_ABOVE')}
                                    className={`p-4 rounded-xl border text-left transition flex items-start gap-3 ${
                                        selectedTurnoverBand === '5_CR_AND_ABOVE'
                                            ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900'
                                            : 'border-slate-200 hover:border-slate-400'
                                    }`}
                                >
                                    <input
                                        type="checkbox"
                                        checked={selectedTurnoverBand === '5_CR_AND_ABOVE'}
                                        onChange={() => setSelectedTurnoverBand('5_CR_AND_ABOVE')}
                                        className="mt-1"
                                    />
                                    <div>
                                        <div className="font-semibold text-slate-900">₹5 crore or above per month</div>
                                        <div className="text-xs text-slate-600 mt-1">High-Volume Category · Mandatory Annual Running Cost (ARC)</div>
                                    </div>
                                </button>
                            </div>
                            <div className="flex items-center justify-between pt-2">
                                <span className="text-xs text-slate-500">
                                    Tick your turnover category and click Save &amp; Confirm to update.
                                </span>
                                <button
                                    type="button"
                                    onClick={handleTurnoverSave}
                                    disabled={savingTurnover || !selectedTurnoverBand || selectedTurnoverBand === turnover?.declaredMonthlyTurnoverBand}
                                    className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
                                >
                                    {savingTurnover ? 'Saving...' : 'Save & Confirm Classification'}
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
                                <option value="ENTIRE_BILL">Dispute Entire Bill (Full QMFO)</option>
                                <option value="COMPONENT">Dispute Individual Component (e.g. Base QMF / CNS / SourceNow)</option>
                                <option value="TRANSACTION_OR_CALCULATION">Dispute Specific Order / Calculation Line</option>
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
                        <p className="text-[11px] text-slate-500">
                            Scope Guide: Choose <strong>Entire Bill</strong> to dispute the full QMFO, <strong>Individual Component</strong> for a specific fee (Base QMF, CNS, or SourceNow), or <strong>Specific Order / Calculation Line</strong> to enter an Order/Transaction ID.
                        </p>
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

            {/* Apply for EMI (Personalised Digital Term Sheet with Scroll-to-Bottom) Modal */}
            {emiModalQmfo && (() => {
                const total = Number(emiModalQmfo.totalAmount || 0);
                const count = Number(emiForm.durationMonths || 3);
                const base = Math.floor((total / count) * 100) / 100;
                const last = Number((total - base * (count - 1)).toFixed(2));
                const preview = Array.from({ length: count }, (_, idx) => (idx === count - 1 ? last : base));
                return (
                    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
                        <form onSubmit={handleApplyEmi} className="bg-white rounded-xl max-w-lg w-full p-6 space-y-4">
                            <h3 className="text-lg font-bold text-slate-900">Apply for EMI — {emiModalQmfo.qmfoNumber}</h3>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                                <div>
                                    <label className="block text-xs font-medium text-slate-700 mb-1">Authorised Representative (MX-BA)</label>
                                    <select
                                        value={emiForm.representativeRecordId}
                                        onChange={(e) => setEmiForm({ ...emiForm, representativeRecordId: e.target.value })}
                                        className="w-full px-3 py-2 border rounded-lg text-sm bg-white"
                                        required
                                    >
                                        <option value="">-- Select MX-BA --</option>
                                        {principals.map((p) => (
                                            <option key={p._id} value={p._id}>{p.fullName} ({p.mxBaId})</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-slate-700 mb-1">EMI Duration</label>
                                    <select
                                        value={emiForm.durationMonths}
                                        onChange={(e) => setEmiForm({ ...emiForm, durationMonths: Number(e.target.value) })}
                                        className="w-full px-3 py-2 border rounded-lg text-sm bg-white"
                                    >
                                        <option value={3}>3 Monthly Instalments (0% Interest)</option>
                                        <option value={6}>6 Monthly Instalments (0% Interest)</option>
                                    </select>
                                </div>
                            </div>

                            <div className="grid grid-cols-3 gap-2 text-xs">
                                {preview.map((amt, i) => (
                                    <div key={i} className="p-2 rounded border bg-slate-50">
                                        <div className="text-slate-500">EMI {String(i + 1).padStart(2, '0')}</div>
                                        <div className="font-bold text-slate-900">₹{amt.toLocaleString('en-IN')}</div>
                                    </div>
                                ))}
                            </div>

                            <div>
                                <div className="text-xs font-semibold text-slate-700 mb-1">
                                    Personalised Digital Term Sheet (Scroll to bottom to enable agreement)
                                </div>
                                <div
                                    onScroll={(e) => {
                                        const el = e.currentTarget;
                                        if (el.scrollTop + el.clientHeight >= el.scrollHeight - 8) {
                                            setEmiForm((f) => (f.termSheetScrolledToBottom ? f : { ...f, termSheetScrolledToBottom: true }));
                                        }
                                    }}
                                    className="h-40 overflow-y-auto border rounded-lg p-3 text-xs text-slate-700 space-y-2 bg-slate-50"
                                >
                                    <p><strong>Vendor:</strong> {emiModalQmfo.vendorLegalName} ({emiModalQmfo.vendorStoreName})</p>
                                    <p><strong>QMFO Reference:</strong> {emiModalQmfo.qmfoNumber} | <strong>Original Bill Amount:</strong> ₹{total.toLocaleString('en-IN')}</p>
                                    <p><strong>Instalment Schedule:</strong> {count} equal monthly instalments at 0% interest and ₹0 hidden charges.</p>
                                    <p><strong>Payment Conditions:</strong> Instalments are collected via e-NACH or approved payment method on scheduled due dates.</p>
                                    <p><strong>Approval & Activation:</strong> Submitting this application routes it to PLE Accounts Team for review. Only after PLE approval and final vendor acceptance + 1st instalment/mandate fulfilment does EMI become active.</p>
                                    <p><strong>Default & Overdue Conditions:</strong> Missed instalments trigger a 2-day resolution window, after which selling access is paused until overdue dues are cleared.</p>
                                    <p className="font-semibold text-indigo-700">--- End of Personalised EMI Term Sheet ---</p>
                                </div>
                            </div>

                            <label className="flex items-center gap-2 text-xs text-slate-800">
                                <input
                                    type="checkbox"
                                    disabled={!emiForm.termSheetScrolledToBottom}
                                    checked={emiForm.acceptTerms}
                                    onChange={(e) => setEmiForm({ ...emiForm, acceptTerms: e.target.checked })}
                                />
                                I have read and agree to the EMI terms and conditions.
                            </label>

                            <div className="flex justify-end gap-2">
                                <button type="button" onClick={() => setEmiModalQmfo(null)} className="px-4 py-2 text-sm rounded-lg border">Cancel</button>
                                <button
                                    type="submit"
                                    disabled={!emiForm.termSheetScrolledToBottom || !emiForm.acceptTerms}
                                    className="px-4 py-2 text-sm rounded-lg bg-indigo-600 text-white font-medium disabled:opacity-50"
                                >
                                    Submit EMI Application
                                </button>
                            </div>
                        </form>
                    </div>
                );
            })()}

            {/* Appeal This Bill Modal */}
            {appealModalQmfo && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
                    <form onSubmit={handleSubmitBillAppeal} className="bg-white rounded-xl max-w-md w-full p-6 space-y-4">
                        <h3 className="text-lg font-bold text-slate-900">Appeal This Bill — {appealModalQmfo.qmfoNumber}</h3>
                        <p className="text-xs text-slate-600">
                            Original QMFO (₹{Number(appealModalQmfo.totalAmount).toLocaleString('en-IN')}) remains ACTIVE until a revised bill is accepted. ARC is non-negotiable.
                        </p>
                        <select
                            value={appealForm.representativeRecordId}
                            onChange={(e) => setAppealForm({ ...appealForm, representativeRecordId: e.target.value })}
                            className="w-full px-3 py-2 border rounded-lg text-sm bg-white"
                            required
                        >
                            <option value="">-- Select Authorised Representative (MX-BA) --</option>
                            {principals.map((p) => (
                                <option key={p._id} value={p._id}>{p.fullName} ({p.designation}) · {p.mxBaId}</option>
                            ))}
                        </select>
                        <input
                            type="number"
                            step="0.01"
                            placeholder="Requested Reduction Amount (₹)"
                            value={appealForm.requestedReductionAmount}
                            onChange={(e) => setAppealForm({ ...appealForm, requestedReductionAmount: e.target.value })}
                            className="w-full px-3 py-2 border rounded-lg text-sm"
                            required
                        />
                        <div className="text-xs text-slate-700 bg-slate-50 p-2 rounded border">
                            Proposed Payable Amount: <strong>₹{Math.max(0, Number(appealModalQmfo.totalAmount) - Number(appealForm.requestedReductionAmount || 0)).toLocaleString('en-IN')}</strong>
                        </div>
                        <textarea
                            rows={3}
                            placeholder="Reason for requesting reduction..."
                            value={appealForm.reason}
                            onChange={(e) => setAppealForm({ ...appealForm, reason: e.target.value })}
                            className="w-full px-3 py-2 border rounded-lg text-sm"
                            required
                        />
                        <div className="flex justify-end gap-2">
                            <button type="button" onClick={() => setAppealModalQmfo(null)} className="px-4 py-2 text-sm rounded-lg border">Cancel</button>
                            <button type="submit" className="px-4 py-2 text-sm rounded-lg bg-amber-600 text-white font-medium">Submit Appeal</button>
                        </div>
                    </form>
                </div>
            )}

            {/* Pay QMFO / EMI Instalment Modal */}
            {payModalQmfo && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
                    <form onSubmit={handleRecordPayment} className="bg-white rounded-xl max-w-md w-full p-6 space-y-4">
                        <h3 className="text-lg font-bold text-slate-900">
                            Authorise Payment — {payModalQmfo.qmfoNumber}{payForm.instalmentNumber ? ` (EMI #${payForm.instalmentNumber})` : ''}
                        </h3>
                        <select
                            value={payForm.representativeRecordId}
                            onChange={(e) => setPayForm({ ...payForm, representativeRecordId: e.target.value })}
                            className="w-full px-3 py-2 border rounded-lg text-sm bg-white"
                            required
                        >
                            <option value="">-- Select Authorised Representative (MX-BA) --</option>
                            {principals.map((p) => (
                                <option key={p._id} value={p._id}>{p.fullName} ({p.mxBaId})</option>
                            ))}
                        </select>
                        <input
                            type="number"
                            step="0.01"
                            placeholder="Payment Amount (₹)"
                            value={payForm.amount}
                            onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                            className="w-full px-3 py-2 border rounded-lg text-sm"
                            required
                        />
                        <select
                            value={payForm.paymentMethod}
                            onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })}
                            className="w-full px-3 py-2 border rounded-lg text-sm bg-white"
                        >
                            <option value="UPI">UPI</option>
                            <option value="NETBANKING">NetBanking</option>
                            <option value="ENACH">e-NACH</option>
                            <option value="NEFT">NEFT / RTGS</option>
                        </select>
                        <input
                            type="text"
                            placeholder="Payment / UTR Reference (optional)"
                            value={payForm.providerRef}
                            onChange={(e) => setPayForm({ ...payForm, providerRef: e.target.value })}
                            className="w-full px-3 py-2 border rounded-lg text-sm"
                        />
                        <div className="flex justify-end gap-2">
                            <button type="button" onClick={() => setPayModalQmfo(null)} className="px-4 py-2 text-sm rounded-lg border">Cancel</button>
                            <button type="submit" className="px-4 py-2 text-sm rounded-lg bg-slate-900 text-white font-medium">Confirm & Record Payment</button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
}
