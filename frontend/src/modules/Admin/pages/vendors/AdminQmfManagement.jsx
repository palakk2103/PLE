import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { FileText, Settings, ShieldCheck, RefreshCw, Plus } from 'lucide-react';
import { QmfGuideButtons } from '../../../../shared/components/QmfAndArcGuidesModal';
import {
    getAdminQmfPolicy,
    updateAdminQmfPolicy,
    getAdminVendors,
    verifyAdminVendorTurnover,
    getAdminVendorDirectors,
    updateAdminDirectorPermissions,
    getAdminVendorEnach,
    updateAdminVendorEnach,
    getAdminVendorQmfRates,
    updateAdminVendorQmfRates,
    getAdminVendorQmfSalesSummary,
    triggerMonthlyTurnoverReview,
    getAdminQmfos,
    generateAdminQmfo,
    issueAdminQmfo,
    cancelAdminQmfo,
    reviewAdminQmfoDispute,
    triggerAdminQmfoCollection,
    applyAdminSlabRelief,
    reviewAdminSlabRelief,
    getAdminVendorDynamicDashboard,
    previewAdminAutoSlabRelief,
    generateAdminDynamicQmfo,
    reviewAdminNilDeclaration,
    reviewAdminEmiApplication,
    reviewAdminBillAppeal,
    getAdminQmfPayments,
    reconcileAdminQmfPayment,
    getAdminArcCarryForwardLedger,
    createAdminArcCarryForwardEntry,
    searchAdminAuthorisationRegistry,
    updateAdminRepresentativeStatus,
    getAdminVendorQmfCoverage,
} from '../../../../shared/services/qmfService';

const TABS = [
    { id: 'qmfos', label: '1. QMFO & Dynamic Billing', icon: FileText },
    { id: 'emi', label: '2. EMI Management', icon: RefreshCw },
    { id: 'appeals', label: '3. Appeals & Negotiations', icon: FileText },
    { id: 'arc', label: '4. ARC & Carry-Forward', icon: ShieldCheck },
    { id: 'slab-relief', label: '5. Slab Transition Relief', icon: Settings },
    { id: 'vendors', label: '6-7. e-NACH & Turnover', icon: ShieldCheck },
    { id: 'payments', label: '8. Payment Management', icon: FileText },
    { id: 'ba-registry', label: '9. MX-BA Registry', icon: ShieldCheck },
    { id: 'audit', label: '10. Financial Audit', icon: FileText },
    { id: 'policy', label: 'Policy Config', icon: Settings },
];

export default function AdminQmfManagement() {
    const [activeTab, setActiveTab] = useState('qmfos');
    const [loading, setLoading] = useState(true);

    const [policy, setPolicy] = useState(null);
    const [qmfos, setQmfos] = useState([]);
    const [vendors, setVendors] = useState([]);

    const [selectedVendorId, setSelectedVendorId] = useState('');
    const [vendorEnach, setVendorEnach] = useState(null);
    const [vendorDirectors, setVendorDirectors] = useState([]);
    const [vendorSalesSummary, setVendorSalesSummary] = useState(null);
    const [vendorRestrictionInfo, setVendorRestrictionInfo] = useState(null);
    const [vendorRates, setVendorRates] = useState({
        platformPercent: 0,
        listingPercent: 0,
        b2cPercent: 0,
        b2bPercent: 0,
        sourceNowPercent: 0,
        cnsPercent: 0,
        refurbishedPercent: 0,
        arcPercent: 0,
        salesBasis: 'PLE_ONLY',
        rateHistory: [],
        arcRateHistory: [],
    });

    const [qmfoForm, setQmfoForm] = useState({
        vendorId: '',
        billingType: 'QMF_QUARTERLY',
        billingPeriod: 'Q4 2026',
        billingDescription: 'Quarterly Maintenance Fee Order',
        b2cSales: '2000000',
        b2bSales: '1500000',
        cnsSales: '1000000',
        sourceNowSales: '500000',
        manualBaseQmfPercent: '',
        previousAdjustmentsAmount: '0',
        arcAmount: '0',
        saveAsDraft: true,
    });

    const [reliefModal, setReliefModal] = useState(null);
    const [reliefForm, setReliefForm] = useState({
        reliefSlabSalesLimit: '',
        reliefSlabPercent: '',
        reliefBaseAmount: '',
        additionalReliefAmount: '',
        revisedBaseQmfAmount: '',
        reliefReason: '',
        supportingReferenceLabel: '',
        supportingReferenceUrl: '',
    });
    const [reviewReliefModal, setReviewReliefModal] = useState(null);
    const [reviewReliefRemarks, setReviewReliefRemarks] = useState('');

    const [reviewModal, setReviewModal] = useState(null);
    const [reviewForm, setReviewForm] = useState({
        decision: 'PARTIALLY_ACCEPTED',
        decisionRationale: '',
        adjustedTotalAmount: '',
    });

    // v2 Extended States
    const [payments, setPayments] = useState([]);
    const [arcLedger, setArcLedger] = useState([]);
    const [arcForm, setArcForm] = useState({ vendorId: '', originalFinancialYear: '2025-26', missedQuarter: 'Q1', carriedForwardSalesAmount: '', weightingPercent: '50', notes: '' });
    const [baRegistry, setBaRegistry] = useState([]);
    const [baSearch, setBaSearch] = useState({ mxBaId: '', vendorId: '', status: '' });
    const [dynDash, setDynDash] = useState(null);
    const [dynForm, setDynForm] = useState({
        vendorId: '',
        billingPeriod: 'Q4 2026',
        quarterlyEligibleSales: '',
        mainQmfPercent: '',
        cnsEligibleSales: '',
        sourceNowEligibleSales: '',
        annualEligibleSales: '',
        isQ4: false,
        applyAutoSlabRelief: false,
        slabReliefReason: '',
        correctionReason: '',
    });
    const [autoReliefPreview, setAutoReliefPreview] = useState(null);
    const [coverageData, setCoverageData] = useState(null);
    const [coveragePeriod, setCoveragePeriod] = useState('');
    const [coverageFilter, setCoverageFilter] = useState('ALL');

    const loadCoverage = async (period = coveragePeriod) => {
        try {
            const res = await getAdminVendorQmfCoverage(period ? { billingPeriod: period } : {});
            setCoverageData(res?.data || null);
        } catch {
            // ignore
        }
    };

    const loadAll = async () => {
        setLoading(true);
        try {
            const [pRes, qRes, vRes, payRes, arcRes, baRes, covRes] = await Promise.all([
                getAdminQmfPolicy(),
                getAdminQmfos(),
                getAdminVendors({ limit: 50 }),
                getAdminQmfPayments().catch(() => ({ data: { payments: [] } })),
                getAdminArcCarryForwardLedger().catch(() => ({ data: { entries: [] } })),
                searchAdminAuthorisationRegistry().catch(() => ({ data: { records: [] } })),
                getAdminVendorQmfCoverage(coveragePeriod ? { billingPeriod: coveragePeriod } : {}).catch(() => ({ data: null })),
            ]);
            setPolicy(pRes?.data || null);
            setQmfos(qRes?.data?.qmfos || []);
            setPayments(payRes?.data?.payments || []);
            setArcLedger(arcRes?.data?.entries || []);
            setBaRegistry(baRes?.data?.records || []);
            setCoverageData(covRes?.data || null);
            const vList = vRes?.data?.vendors || vRes?.data || [];
            setVendors(Array.isArray(vList) ? vList : []);
            if (Array.isArray(vList) && vList.length > 0 && !qmfoForm.vendorId) {
                setQmfoForm((f) => ({ ...f, vendorId: vList[0]._id }));
                setDynForm((f) => ({ ...f, vendorId: vList[0]._id }));
                setArcForm((f) => ({ ...f, vendorId: vList[0]._id }));
                setSelectedVendorId(vList[0]._id);
            }
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to load QMF admin data.');
        } finally {
            setLoading(false);
        }
    };

    const handleLoadDynamicDashboard = async (vendorIdToLoad) => {
        const targetId = vendorIdToLoad || dynForm.vendorId || selectedVendorId;
        if (!targetId) return;
        try {
            const res = await getAdminVendorDynamicDashboard(targetId);
            const d = res?.data;
            setDynDash(d);
            setDynForm((f) => ({
                ...f,
                vendorId: targetId,
                quarterlyEligibleSales: String(d?.salesBreakdown?.completedEligibleSales ?? 0),
                mainQmfPercent: String(d?.suggestedSlab?.ratePercent ?? 0),
                cnsEligibleSales: String(d?.salesBreakdown?.cnsEligibleSales ?? 0),
                sourceNowEligibleSales: String(d?.salesBreakdown?.sourceNowEligibleSales ?? 0),
                annualEligibleSales: String(d?.salesBreakdown?.annualEligibleSales ?? 0),
            }));
            setAutoReliefPreview(null);
            toast.success('Dynamic sales & pending earnings fetched.');
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to fetch dynamic dashboard.');
        }
    };

    const handlePreviewAutoSlabRelief = async () => {
        try {
            const res = await previewAdminAutoSlabRelief(Number(dynForm.quarterlyEligibleSales || 0));
            setAutoReliefPreview(res?.data || null);
            setDynForm((f) => ({ ...f, applyAutoSlabRelief: true }));
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to preview slab relief.');
        }
    };

    const handleGenerateDynamicQmfo = async (e) => {
        e.preventDefault();
        try {
            await generateAdminDynamicQmfo({
                vendorId: dynForm.vendorId,
                billingPeriod: dynForm.billingPeriod,
                quarterlyEligibleSales: Number(dynForm.quarterlyEligibleSales || 0),
                mainQmfPercent: Number(dynForm.mainQmfPercent || 0),
                cnsEligibleSales: Number(dynForm.cnsEligibleSales || 0),
                sourceNowEligibleSales: Number(dynForm.sourceNowEligibleSales || 0),
                annualEligibleSales: Number(dynForm.annualEligibleSales || 0),
                isQ4: Boolean(dynForm.isQ4),
                applyAutoSlabRelief: Boolean(dynForm.applyAutoSlabRelief),
                slabReliefReason: dynForm.slabReliefReason,
                correctionReason: dynForm.correctionReason,
            });
            toast.success('Dynamic QMFO generated and published to Vendor Portal!');
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to generate dynamic QMFO.');
        }
    };

    const handleReviewNilDeclaration = async (qmfoId, imposeCns, imposeSourceNow) => {
        const overrideReason = (imposeCns || imposeSourceNow)
            ? window.prompt('Mandatory reason for imposing CNS/SourceNow charges despite NIL QMF declaration:')
            : 'NIL QMF Exemption approved';
        if ((imposeCns || imposeSourceNow) && !overrideReason) return;
        try {
            await reviewAdminNilDeclaration(qmfoId, {
                imposeCnsCharge: imposeCns,
                imposeSourceNowCharge: imposeSourceNow,
                overrideReason,
            });
            toast.success('NIL QMF declaration reviewed.');
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to review NIL declaration.');
        }
    };

    const handleReviewEmiApp = async (qmfoId, decision) => {
        const reviewRemarks = window.prompt(`Remarks for ${decision} EMI application:`) || '';
        try {
            await reviewAdminEmiApplication(qmfoId, { decision, reviewRemarks });
            toast.success(`EMI application ${decision.toLowerCase()}.`);
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to review EMI application.');
        }
    };

    const handleReviewBillAppeal = async (qmfoId, action) => {
        let counterofferAmount;
        if (action === 'COUNTEROFFER') {
            const val = window.prompt('Enter PLE Counteroffer Payable Amount (₹):');
            if (!val) return;
            counterofferAmount = Number(val);
        }
        const decisionRationale = window.prompt('Decision rationale:') || `Appeal ${action}`;
        try {
            await reviewAdminBillAppeal(qmfoId, { action, counterofferAmount, decisionRationale });
            toast.success(`Appeal ${action} recorded.`);
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to review appeal.');
        }
    };

    const handleReconcilePayment = async (paymentId) => {
        try {
            await reconcileAdminQmfPayment(paymentId);
            toast.success('Payment reconciled.');
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to reconcile payment.');
        }
    };

    const handleCreateArcCarryForward = async (e) => {
        e.preventDefault();
        try {
            await createAdminArcCarryForwardEntry({
                ...arcForm,
                carriedForwardSalesAmount: Number(arcForm.carriedForwardSalesAmount || 0),
                weightingPercent: Number(arcForm.weightingPercent || 50),
            });
            toast.success('ARC Carry-Forward Ledger entry created.');
            setArcForm((f) => ({ ...f, carriedForwardSalesAmount: '', notes: '' }));
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to create ARC carry-forward entry.');
        }
    };

    const handleSearchBaRegistry = async (e) => {
        e?.preventDefault?.();
        try {
            const res = await searchAdminAuthorisationRegistry(baSearch);
            setBaRegistry(res?.data?.records || []);
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to search MX-BA registry.');
        }
    };

    const handleUpdateBaStatus = async (record, status) => {
        const reason = window.prompt(`Reason to mark ${record.mxBaId || record.fullName} as ${status}:`) || '';
        try {
            await updateAdminRepresentativeStatus(record.vendorId?._id || record.vendorId, record._id, { status, reason });
            toast.success(`Representative marked ${status}.`);
            await handleSearchBaRegistry();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to update representative status.');
        }
    };

    useEffect(() => {
        loadAll();
    }, []);

    useEffect(() => {
        if (!selectedVendorId) return;
        Promise.all([
            getAdminVendorEnach(selectedVendorId),
            getAdminVendorDirectors(selectedVendorId),
            getAdminVendorQmfRates(selectedVendorId),
            getAdminVendorQmfSalesSummary(selectedVendorId),
        ])
            .then(([eRes, dRes, rRes, sRes]) => {
                setVendorEnach(eRes?.data?.mandate || null);
                setVendorDirectors(dRes?.data?.directors || []);
                setVendorSalesSummary(sRes?.data || null);
                const rData = rRes?.data;
                if (rData) {
                    setVendorRestrictionInfo({
                        sellingRestricted: Boolean(rData.sellingRestricted),
                        sellingRestrictionReason: rData.sellingRestrictionReason || '',
                        flaggedForAdminReview: Boolean(rData.flaggedForAdminReview),
                    });
                    setVendorRates({
                        platformPercent: rData.qmfRateConfig?.platformPercent ?? 0,
                        listingPercent: rData.qmfRateConfig?.listingPercent ?? 0,
                        b2cPercent: rData.qmfRateConfig?.b2cPercent ?? 0,
                        b2bPercent: rData.qmfRateConfig?.b2bPercent ?? 0,
                        sourceNowPercent: rData.qmfRateConfig?.sourceNowPercent ?? 0,
                        cnsPercent: rData.qmfRateConfig?.cnsPercent ?? 0,
                        refurbishedPercent: rData.qmfRateConfig?.refurbishedPercent ?? 0,
                        arcPercent: rData.arcRateConfig?.arcPercent ?? 0,
                        salesBasis: rData.arcRateConfig?.salesBasis || 'PLE_ONLY',
                        rateHistory: rData.qmfRateConfig?.rateHistory || [],
                        arcRateHistory: rData.arcRateConfig?.rateHistory || [],
                    });
                }
            })
            .catch(() => {});
    }, [selectedVendorId]);

    const handleGenerateQmfo = async (e) => {
        e.preventDefault();
        const arcVal = Number(qmfoForm.arcAmount || 0);
        try {
            await generateAdminQmfo({
                vendorId: qmfoForm.vendorId,
                billingType: qmfoForm.billingType,
                billingPeriod: qmfoForm.billingPeriod,
                billingDescription: qmfoForm.billingDescription,
                issueImmediately: !qmfoForm.saveAsDraft,
                ...(qmfoForm.billingType === 'QMF_QUARTERLY'
                    ? {
                        channelSales: {
                            b2c: Number(qmfoForm.b2cSales || 0),
                            b2b: Number(qmfoForm.b2bSales || 0),
                            cns: Number(qmfoForm.cnsSales || 0),
                            sourceNow: Number(qmfoForm.sourceNowSales || 0),
                        },
                        ...(qmfoForm.manualBaseQmfPercent !== '' ? { manualBaseQmfPercent: Number(qmfoForm.manualBaseQmfPercent) } : {}),
                        previousAdjustmentsAmount: Number(qmfoForm.previousAdjustmentsAmount || 0),
                    }
                    : {}),
                arcDetails: arcVal > 0 ? { applicable: true, assessedAmount: arcVal } : { applicable: false, assessedAmount: 0 },
            });
            toast.success(qmfoForm.saveAsDraft ? 'Normal QMF calculation saved as Draft for Accounting review.' : 'Consolidated QMFO generated & 7-calendar-day notice window started.');
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to generate QMFO.');
        }
    };

    const handleIssueQmfo = async (qmfoId) => {
        try {
            await issueAdminQmfo(qmfoId);
            toast.success('QMFO issued & 7-calendar-day window started.');
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to issue QMFO.');
        }
    };

    const handleApplySlabRelief = async (e) => {
        e.preventDefault();
        try {
            await applyAdminSlabRelief(reliefModal._id, {
                reliefSlabSalesLimit: Number(reliefForm.reliefSlabSalesLimit),
                reliefSlabPercent: Number(reliefForm.reliefSlabPercent),
                reliefBaseAmount: Number(reliefForm.reliefBaseAmount),
                additionalReliefAmount: Number(reliefForm.additionalReliefAmount),
                revisedBaseQmfAmount: Number(reliefForm.revisedBaseQmfAmount),
                reliefReason: reliefForm.reliefReason,
                supportingReferenceLabel: reliefForm.supportingReferenceLabel,
                supportingReferenceUrl: reliefForm.supportingReferenceUrl,
            });
            toast.success('Manual Slab Relief submitted for approval.');
            setReliefModal(null);
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to submit slab relief.');
        }
    };

    const handleReviewSlabRelief = async (decision) => {
        try {
            await reviewAdminSlabRelief(reviewReliefModal._id, {
                decision,
                reviewRemarks: reviewReliefRemarks,
            });
            toast.success(decision === 'APPROVE' ? 'Slab Relief approved and applied to QMFO.' : 'Slab Relief rejected; original QMF retained.');
            setReviewReliefModal(null);
            setReviewReliefRemarks('');
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to review slab relief.');
        }
    };

    const handleReviewSubmit = async (e) => {
        e.preventDefault();
        try {
            await reviewAdminQmfoDispute(reviewModal._id, {
                decision: reviewForm.decision,
                decisionRationale: reviewForm.decisionRationale,
                ...(reviewForm.adjustedTotalAmount !== '' ? { adjustedTotalAmount: Number(reviewForm.adjustedTotalAmount) } : {}),
            });
            toast.success('Dispute review decision recorded.');
            setReviewModal(null);
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to record review decision.');
        }
    };

    const handleCollect = async (qmfoId) => {
        try {
            await triggerAdminQmfoCollection(qmfoId, { simulateSuccess: true, bypassNoticeWindowForTest: true });
            toast.success('e-NACH collection processed and reconciled.');
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Collection failed.');
        }
    };

    const handleCancelQmfo = async (qmfoId) => {
        const reason = window.prompt('Enter cancellation reason:');
        if (!reason) return;
        try {
            await cancelAdminQmfo(qmfoId, reason);
            toast.success('QMFO cancelled.');
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to cancel QMFO.');
        }
    };

    const handleToggleEnachGate = async () => {
        try {
            const res = await updateAdminQmfPolicy({ enforceEnachSellingGate: !policy?.enforceEnachSellingGate });
            setPolicy(res?.data);
            toast.success(`e-NACH selling gate ${res?.data?.enforceEnachSellingGate ? 'ENABLED' : 'DISABLED'}.`);
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to update policy.');
        }
    };

    const handleEnachStatusChange = async (status) => {
        try {
            const res = await updateAdminVendorEnach(selectedVendorId, { status });
            setVendorEnach(res?.data?.mandate);
            toast.success(`Vendor e-NACH status updated to ${status}.`);
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to update e-NACH status.');
        }
    };

    const handleTurnoverVerify = async (band) => {
        try {
            await verifyAdminVendorTurnover(selectedVendorId, {
                declaredMonthlyTurnoverBand: band,
                verificationStatus: 'VERIFIED',
                reason: 'Verified by Admin',
            });
            toast.success('Vendor turnover verified.');
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to verify turnover.');
        }
    };

    const handleToggleDirectorPermission = async (director, permKey) => {
        try {
            const nextVal = !director.permissions?.[permKey];
            const res = await updateAdminDirectorPermissions(selectedVendorId, director._id, {
                [permKey]: nextVal,
            });
            setVendorDirectors((prev) =>
                prev.map((d) => (d._id === director._id ? res?.data?.record || { ...d, permissions: { ...d.permissions, [permKey]: nextVal } } : d))
            );
            toast.success('Director permission updated.');
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to update permission.');
        }
    };

    const handleComponentRateChange = (idx, field, val) => {
        setPolicy((prev) => {
            if (!prev) return prev;
            const next = [...(prev.components || [])];
            next[idx] = { ...next[idx], [field]: val === '' ? null : Number(val) };
            return { ...prev, components: next };
        });
    };

    const handleSavePolicySettings = async () => {
        try {
            const res = await updateAdminQmfPolicy({
                components: policy.components,
                arcConfig: policy.arcConfig,
                disputeWindowConfig: policy.disputeWindowConfig,
                taxRatePercent: Number(policy.taxRatePercent ?? 18),
                cnsFeePercent: Number(policy.cnsFeePercent ?? 0.5),
                sourceNowFeePercent: Number(policy.sourceNowFeePercent ?? 0.9),
                baseQmfSlabs: policy.baseQmfSlabs,
            });
            setPolicy(res?.data);
            toast.success('Policy rate cards & rules saved.');
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to save policy.');
        }
    };

    const handleSaveVendorRates = async (e) => {
        e.preventDefault();
        try {
            const res = await updateAdminVendorQmfRates(selectedVendorId, {
                qmfRates: {
                    platformPercent: vendorRates.platformPercent,
                    listingPercent: vendorRates.listingPercent,
                    b2cPercent: vendorRates.b2cPercent,
                    b2bPercent: vendorRates.b2bPercent,
                    sourceNowPercent: vendorRates.sourceNowPercent,
                    cnsPercent: vendorRates.cnsPercent,
                    refurbishedPercent: vendorRates.refurbishedPercent,
                },
                arcConfig: {
                    arcPercent: vendorRates.arcPercent,
                    salesBasis: vendorRates.salesBasis,
                },
                reason: 'Updated via Admin QMF Oversight',
            });
            setVendorRates((prev) => ({
                ...prev,
                rateHistory: res?.data?.qmfRateConfig?.rateHistory || prev.rateHistory,
            }));
            toast.success('Vendor-specific QMF & ARC percentages saved.');
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to save vendor rates.');
        }
    };

    const handleRunMonthlyReview = async () => {
        try {
            await triggerMonthlyTurnoverReview({});
            toast.success('Monthly turnover classification review completed.');
            await loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Monthly review failed.');
        }
    };

    return (
        <div className="p-6 max-w-6xl mx-auto space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900">QMF, ARC, e-NACH & Director Oversight</h1>
                    <p className="text-sm text-slate-600">
                        Administer Consolidated QMFO billing, human dispute reviews, e-NACH mandate status, and Section 15 policy approvals.
                    </p>
                </div>
                <button
                    onClick={loadAll}
                    className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg border border-slate-300 bg-white hover:bg-slate-50"
                >
                    <RefreshCw className="w-4 h-4" /> Refresh
                </button>
            </div>

            <QmfGuideButtons role="admin" />

            <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
                {TABS.map((tab) => {
                    const Icon = tab.icon;
                    return (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id)}
                            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium ${
                                activeTab === tab.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                            }`}
                        >
                            <Icon className="w-4 h-4" /> {tab.label}
                        </button>
                    );
                })}
            </div>

            {loading ? (
                <div className="py-12 text-center text-slate-500">Loading QMF console...</div>
            ) : (
                <>
                    {/* TAB 1: QMFO Billing & Dispute Review */}
                    {activeTab === 'qmfos' && (
                        <div className="space-y-6">
                            {/* Dynamic Billing Engine (v2) */}
                            <form onSubmit={handleGenerateDynamicQmfo} className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-5 space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <h2 className="font-semibold text-slate-900">Dynamic Calculation & Bill Generation Engine</h2>
                                        <p className="text-xs text-slate-600">
                                            Auto-fetches completed eligible sales (excluding Pending Earnings), locks CNS (0.5%) / SourceNow (0.9%) / ARC (0.969%), and supports Auto Slab Transition Relief.
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => handleLoadDynamicDashboard(dynForm.vendorId)}
                                        className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700"
                                    >
                                        Fetch Vendor Sales & Pending Earnings
                                    </button>
                                </div>
                                {dynDash?.salesBreakdown && (
                                    <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
                                        <div className="bg-white p-2 rounded border">Completed: <strong>₹{Number(dynDash.salesBreakdown.completedEligibleSales || 0).toLocaleString('en-IN')}</strong></div>
                                        <div className="bg-white p-2 rounded border">Pending Earnings: <strong>₹{Number(dynDash.salesBreakdown.pendingEarnings || 0).toLocaleString('en-IN')}</strong></div>
                                        <div className="bg-white p-2 rounded border">Return (7d): <strong>₹{Number(dynDash.salesBreakdown.salesUnderReturnPeriod || 0).toLocaleString('en-IN')}</strong></div>
                                        <div className="bg-white p-2 rounded border">Packing: <strong>₹{Number(dynDash.salesBreakdown.packingOrders || 0).toLocaleString('en-IN')}</strong></div>
                                        <div className="bg-white p-2 rounded border">Transit: <strong>₹{Number(dynDash.salesBreakdown.ordersInTransit || 0).toLocaleString('en-IN')}</strong></div>
                                        <div className="bg-white p-2 rounded border">Suggested Slab: <strong>{dynDash.suggestedSlab?.ratePercent ?? 0}%</strong></div>
                                    </div>
                                )}
                                <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                                    <select
                                        value={dynForm.vendorId}
                                        onChange={(e) => setDynForm({ ...dynForm, vendorId: e.target.value })}
                                        className="px-3 py-2 border rounded-lg bg-white"
                                        required
                                    >
                                        <option value="">Select Vendor</option>
                                        {vendors.map((v) => (
                                            <option key={v._id} value={v._id}>{v.storeName} ({v.legalName})</option>
                                        ))}
                                    </select>
                                    <input
                                        type="text"
                                        placeholder="Billing Period (e.g. Q4 2026)"
                                        value={dynForm.billingPeriod}
                                        onChange={(e) => setDynForm({ ...dynForm, billingPeriod: e.target.value })}
                                        className="px-3 py-2 border rounded-lg bg-white"
                                        required
                                    />
                                    <input
                                        type="number"
                                        step="0.01"
                                        placeholder="Quarterly Eligible Sales (₹)"
                                        value={dynForm.quarterlyEligibleSales}
                                        onChange={(e) => setDynForm({ ...dynForm, quarterlyEligibleSales: e.target.value })}
                                        className="px-3 py-2 border rounded-lg bg-white"
                                        required
                                    />
                                    <input
                                        type="number"
                                        step="0.01"
                                        placeholder="Main QMF % (Editable)"
                                        value={dynForm.mainQmfPercent}
                                        onChange={(e) => setDynForm({ ...dynForm, mainQmfPercent: e.target.value })}
                                        className="px-3 py-2 border rounded-lg bg-white"
                                        required
                                    />
                                    <input
                                        type="number"
                                        step="0.01"
                                        placeholder="CNS Eligible Sales (₹) @ 0.5% locked"
                                        value={dynForm.cnsEligibleSales}
                                        onChange={(e) => setDynForm({ ...dynForm, cnsEligibleSales: e.target.value })}
                                        className="px-3 py-2 border rounded-lg bg-white"
                                    />
                                    <input
                                        type="number"
                                        step="0.01"
                                        placeholder="SourceNow Sales (₹) @ 0.9% locked"
                                        value={dynForm.sourceNowEligibleSales}
                                        onChange={(e) => setDynForm({ ...dynForm, sourceNowEligibleSales: e.target.value })}
                                        className="px-3 py-2 border rounded-lg bg-white"
                                    />
                                    <input
                                        type="number"
                                        step="0.01"
                                        placeholder="Annual Eligible Sales (₹) for Q4 ARC (0.969%)"
                                        value={dynForm.annualEligibleSales}
                                        onChange={(e) => setDynForm({ ...dynForm, annualEligibleSales: e.target.value })}
                                        className="px-3 py-2 border rounded-lg bg-white"
                                    />
                                    <label className="flex items-center gap-2 px-3 py-2 bg-white border rounded-lg">
                                        <input
                                            type="checkbox"
                                            checked={dynForm.isQ4}
                                            onChange={(e) => setDynForm({ ...dynForm, isQ4: e.target.checked })}
                                        />
                                        Q4 Billing (Include ARC 0.969%)
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="Sales Correction Reason (if edited)"
                                        value={dynForm.correctionReason}
                                        onChange={(e) => setDynForm({ ...dynForm, correctionReason: e.target.value })}
                                        className="px-3 py-2 border rounded-lg bg-white md:col-span-2"
                                    />
                                    <input
                                        type="text"
                                        placeholder="Slab Transition Relief Reason"
                                        value={dynForm.slabReliefReason}
                                        onChange={(e) => setDynForm({ ...dynForm, slabReliefReason: e.target.value })}
                                        className="px-3 py-2 border rounded-lg bg-white md:col-span-2"
                                    />
                                </div>
                                {autoReliefPreview && (
                                    <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950">
                                        <strong>Auto Slab Transition Relief Preview:</strong> Standard Main QMF ₹{autoReliefPreview.standardQmf} → Relief-Adjusted ₹{autoReliefPreview.reliefAdjustedQmf} (Savings: ₹{autoReliefPreview.savings ?? autoReliefPreview.savingsAmount ?? 0})
                                    </div>
                                )}
                                <div className="flex flex-wrap gap-2">
                                    <button
                                        type="button"
                                        onClick={handlePreviewAutoSlabRelief}
                                        className="px-3 py-2 rounded-lg border border-indigo-600 text-indigo-700 text-xs font-semibold hover:bg-indigo-50"
                                    >
                                        Apply Slab Transition Relief (Auto Preview)
                                    </button>
                                    <button
                                        type="submit"
                                        className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                                    >
                                        Generate Dynamic QMFO
                                    </button>
                                </div>
                            </form>

                            <form onSubmit={handleGenerateQmfo} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                                <h2 className="font-semibold text-slate-900 flex items-center gap-2">
                                    <Plus className="w-4 h-4" /> Generate Consolidated QMFO
                                </h2>
                                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                                    <select
                                        value={qmfoForm.vendorId}
                                        onChange={(e) => setQmfoForm({ ...qmfoForm, vendorId: e.target.value })}
                                        className="px-3 py-2 border rounded-lg text-sm"
                                        required
                                    >
                                        <option value="">Select Vendor</option>
                                        {vendors.map((v) => (
                                            <option key={v._id} value={v._id}>
                                                {v.storeName || v.name} ({v.turnoverClassification?.category || 'UNCLASSIFIED'})
                                            </option>
                                        ))}
                                    </select>
                                    <select
                                        value={qmfoForm.billingType}
                                        onChange={(e) => setQmfoForm({ ...qmfoForm, billingType: e.target.value })}
                                        className="px-3 py-2 border rounded-lg text-sm"
                                    >
                                        <option value="QMF_QUARTERLY">Quarterly QMF (QMFO — includes Q4 ARC)</option>
                                    </select>
                                    <input
                                        type="text"
                                        placeholder="Billing Period (e.g. Q4 2026)"
                                        value={qmfoForm.billingPeriod}
                                        onChange={(e) => setQmfoForm({ ...qmfoForm, billingPeriod: e.target.value })}
                                        className="px-3 py-2 border rounded-lg text-sm"
                                        required
                                    />
                                    <input
                                        type="text"
                                        placeholder="Billing Description"
                                        value={qmfoForm.billingDescription}
                                        onChange={(e) => setQmfoForm({ ...qmfoForm, billingDescription: e.target.value })}
                                        className="px-3 py-2 border rounded-lg text-sm"
                                    />
                                </div>
                                <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                                    <label className="space-y-1">
                                        <span>Regular B2C Sales (₹)</span>
                                        <input type="number" value={qmfoForm.b2cSales} onChange={(e) => setQmfoForm({ ...qmfoForm, b2cSales: e.target.value })} className="w-full px-2.5 py-1.5 border rounded" />
                                    </label>
                                    <label className="space-y-1">
                                        <span>Regular B2B Sales (₹)</span>
                                        <input type="number" value={qmfoForm.b2bSales} onChange={(e) => setQmfoForm({ ...qmfoForm, b2bSales: e.target.value })} className="w-full px-2.5 py-1.5 border rounded" />
                                    </label>
                                    <label className="space-y-1">
                                        <span>CNS Completed Sales (₹)</span>
                                        <input type="number" value={qmfoForm.cnsSales} onChange={(e) => setQmfoForm({ ...qmfoForm, cnsSales: e.target.value })} className="w-full px-2.5 py-1.5 border rounded" />
                                    </label>
                                    <label className="space-y-1">
                                        <span>SourceNow Completed Sales (₹)</span>
                                        <input type="number" value={qmfoForm.sourceNowSales} onChange={(e) => setQmfoForm({ ...qmfoForm, sourceNowSales: e.target.value })} className="w-full px-2.5 py-1.5 border rounded" />
                                    </label>
                                    <label className="space-y-1">
                                        <span>Manual Base QMF % (Optional)</span>
                                        <input type="number" step="0.01" placeholder="Auto slab if blank" value={qmfoForm.manualBaseQmfPercent} onChange={(e) => setQmfoForm({ ...qmfoForm, manualBaseQmfPercent: e.target.value })} className="w-full px-2.5 py-1.5 border rounded" />
                                    </label>
                                    <label className="space-y-1">
                                        <span>Previous Adjustments / Credits (₹)</span>
                                        <input type="number" value={qmfoForm.previousAdjustmentsAmount} onChange={(e) => setQmfoForm({ ...qmfoForm, previousAdjustmentsAmount: e.target.value })} className="w-full px-2.5 py-1.5 border rounded" />
                                    </label>
                                    <label className="space-y-1">
                                        <span>ARC (≥ ₹5 Cr only)</span>
                                        <input type="number" value={qmfoForm.arcAmount} onChange={(e) => setQmfoForm({ ...qmfoForm, arcAmount: e.target.value })} className="w-full px-2.5 py-1.5 border rounded" />
                                    </label>
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={qmfoForm.saveAsDraft}
                                            onChange={(e) => setQmfoForm({ ...qmfoForm, saveAsDraft: e.target.checked })}
                                        />
                                        <span>Save as Draft first (for Accounting Review / Manual Slab Relief)</span>
                                    </label>
                                    <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800">
                                        {qmfoForm.saveAsDraft ? 'Save Normal QMF Calculation (Draft)' : 'Generate & Issue QMFO (Starts 7-Day Window)'}
                                    </button>
                                </div>
                            </form>

                            {/* Vendor QMF Sent vs Not Sent Tracker */}
                            {coverageData && (
                                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div>
                                            <h3 className="font-semibold text-slate-900 text-sm">
                                                Vendor QMF Status List (Sent vs Not Sent)
                                            </h3>
                                            <p className="text-xs text-slate-500">
                                                Total Approved: <strong>{coverageData.summary?.totalVendors || 0}</strong> ·
                                                QMF Sent: <strong className="text-emerald-700">{coverageData.summary?.sentCount || 0}</strong> ·
                                                Not Sent: <strong className="text-rose-700">{coverageData.summary?.notSentCount || 0}</strong>
                                            </p>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2 text-xs">
                                            <input
                                                type="text"
                                                placeholder="Filter Period (e.g. Q4 2026)"
                                                value={coveragePeriod}
                                                onChange={(e) => setCoveragePeriod(e.target.value)}
                                                className="px-2.5 py-1.5 border rounded-lg"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => loadCoverage(coveragePeriod)}
                                                className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold"
                                            >
                                                Filter
                                            </button>
                                            <select
                                                value={coverageFilter}
                                                onChange={(e) => setCoverageFilter(e.target.value)}
                                                className="px-2.5 py-1.5 border rounded-lg bg-white"
                                            >
                                                <option value="ALL">All Vendors</option>
                                                <option value="SENT">QMF Sent Only</option>
                                                <option value="NOT_SENT">QMF Not Sent Only</option>
                                            </select>
                                        </div>
                                    </div>
                                    <div className="max-h-64 overflow-y-auto overflow-x-auto border rounded-lg">
                                        <table className="w-full text-xs text-left border-collapse">
                                            <thead className="bg-slate-50 text-slate-600 sticky top-0">
                                                <tr className="border-b">
                                                    <th className="p-2">Vendor</th>
                                                    <th className="p-2">Category</th>
                                                    <th className="p-2">QMF Status</th>
                                                    <th className="p-2">QMFO # / Period</th>
                                                    <th className="p-2">Amount</th>
                                                    <th className="p-2">Generated By (Employee ID)</th>
                                                    <th className="p-2">Action</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {(coverageData.vendors || [])
                                                    .filter((row) =>
                                                        coverageFilter === 'ALL'
                                                            ? true
                                                            : coverageFilter === 'SENT'
                                                                ? row.qmfSent
                                                                : !row.qmfSent
                                                    )
                                                    .map((row) => (
                                                        <tr key={row.vendorId} className="border-b">
                                                            <td className="p-2 font-medium">{row.storeName}</td>
                                                            <td className="p-2">{row.turnoverCategory}</td>
                                                            <td className="p-2">
                                                                <span className={`px-2 py-0.5 rounded-full font-semibold ${row.qmfSent ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                                                                    {row.qmfSent ? 'SENT' : 'NOT SENT'}
                                                                </span>
                                                            </td>
                                                            <td className="p-2">{row.qmfoNumber ? `${row.qmfoNumber} (${row.billingPeriod})` : '—'}</td>
                                                            <td className="p-2">{row.qmfSent ? `₹${Number(row.totalAmount || 0).toLocaleString('en-IN')}` : '—'}</td>
                                                            <td className="p-2">{row.generatedByEmployeeId ? `${row.generatedByEmployeeId} (${row.generatedByDepartment || 'Admin'})` : '—'}</td>
                                                            <td className="p-2">
                                                                {!row.qmfSent && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            setDynForm((f) => ({ ...f, vendorId: row.vendorId }));
                                                                            handleLoadDynamicDashboard(row.vendorId);
                                                                        }}
                                                                        className="px-2 py-1 rounded bg-indigo-600 text-white font-semibold"
                                                                    >
                                                                        Select to Generate
                                                                    </button>
                                                                )}
                                                            </td>
                                                        </tr>
                                                    ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}

                            <div className="space-y-3">
                                {qmfos.map((q) => (
                                    <div key={q._id} className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-4">
                                        <div>
                                            <div className="font-bold text-slate-900 flex flex-wrap items-center gap-2">
                                                <span>{q.qmfoNumber} — {q.vendorStoreName}</span>
                                                <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-700">
                                                    {q.billingType === 'ARC_ANNUAL' ? 'Annual ARC' : 'Quarterly QMF'}
                                                </span>
                                                <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-indigo-50 text-indigo-800">
                                                    By: {q.generatedByEmployeeId || 'ADMIN'} ({q.generatedByDepartment || 'Admin'})
                                                </span>
                                                {q.slabRelief?.status && q.slabRelief.status !== 'NONE' && (
                                                    <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                                                        q.slabRelief.status === 'RELIEF_APPROVED'
                                                            ? 'bg-emerald-100 text-emerald-800'
                                                            : q.slabRelief.status === 'PENDING_RELIEF_APPROVAL'
                                                                ? 'bg-amber-100 text-amber-800'
                                                                : 'bg-rose-100 text-rose-800'
                                                    }`}>
                                                        {q.slabRelief.status.replace(/_/g, ' ')}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="text-xs text-slate-600">
                                                Status: <strong>{q.status}</strong> · Collection: <strong>{q.collectionStatus}</strong>
                                                {q.taxAmount > 0 && ` · Subtotal: ₹${Number(q.subtotalAmount || (q.totalAmount - q.taxAmount)).toLocaleString('en-IN')} + Tax (${q.taxRatePercent ?? 18}%): ₹${Number(q.taxAmount).toLocaleString('en-IN')}`}
                                                {' '}· Total: <strong>₹{Number(q.totalAmount).toLocaleString('en-IN')}</strong>
                                                {q.effectiveConsolidatedPercent > 0 && ` · Effective Rate: ${q.effectiveConsolidatedPercent}%`}
                                                {q.disputedAmount > 0 && ` · Disputed: ₹${Number(q.disputedAmount).toLocaleString('en-IN')} / Undisputed: ₹${Number(q.undisputedAmount || 0).toLocaleString('en-IN')}`}
                                                {q.instalmentPlan?.optedIn && ` · Instalments: ${q.instalmentPlan.instalmentStatus}`}
                                            </div>
                                            {q.slabRelief?.status && q.slabRelief.status !== 'NONE' && (
                                                <div className="text-xs text-indigo-800 mt-0.5">
                                                    Original Base QMF: ₹{Number(q.slabRelief.originalBaseQmfAmount || 0).toLocaleString('en-IN')} · Revised Base QMF: ₹{Number(q.slabRelief.revisedBaseQmfAmount || 0).toLocaleString('en-IN')} · Difference: ₹{Number(q.slabRelief.differenceAmount || 0).toLocaleString('en-IN')}
                                                </div>
                                            )}
                                        </div>
                                        <div className="flex flex-wrap gap-2">
                                            {q.status === 'DRAFT' && q.billingType === 'QMF_QUARTERLY' && q.slabRelief?.status !== 'RELIEF_APPROVED' && (
                                                <button
                                                    onClick={() => {
                                                        setReliefModal(q);
                                                        setReliefForm({
                                                            reliefSlabSalesLimit: '',
                                                            reliefSlabPercent: '',
                                                            reliefBaseAmount: '',
                                                            additionalReliefAmount: '',
                                                            revisedBaseQmfAmount: '',
                                                            reliefReason: '',
                                                            supportingReferenceLabel: '',
                                                            supportingReferenceUrl: '',
                                                        });
                                                    }}
                                                    className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-medium"
                                                >
                                                    Apply Slab Relief
                                                </button>
                                            )}
                                            {q.slabRelief?.status === 'PENDING_RELIEF_APPROVAL' && (
                                                <button
                                                    onClick={() => {
                                                        setReviewReliefModal(q);
                                                        setReviewReliefRemarks('');
                                                    }}
                                                    className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium"
                                                >
                                                    Review Slab Relief
                                                </button>
                                            )}
                                            {q.status === 'DRAFT' && q.slabRelief?.status !== 'PENDING_RELIEF_APPROVAL' && (
                                                <button
                                                    onClick={() => handleIssueQmfo(q._id)}
                                                    className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium"
                                                >
                                                    Issue QMFO
                                                </button>
                                            )}
                                            {['DISPUTED_UNDER_REVIEW', 'ADDITIONAL_INFO_REQUIRED'].includes(q.status) && (
                                                <button
                                                    onClick={() => {
                                                        setReviewModal(q);
                                                        setReviewForm({ decision: 'PARTIALLY_ACCEPTED', decisionRationale: '', adjustedTotalAmount: String(q.totalAmount) });
                                                    }}
                                                    className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium"
                                                >
                                                    Review Dispute
                                                </button>
                                            )}
                                            {!['PAID', 'CANCELLED', 'DISPUTED_UNDER_REVIEW', 'ADDITIONAL_INFO_REQUIRED'].includes(q.status) && (
                                                <button
                                                    onClick={() => handleCollect(q._id)}
                                                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium"
                                                >
                                                    Trigger e-NACH Collection
                                                </button>
                                            )}
                                            {!['PAID', 'CANCELLED'].includes(q.status) && (
                                                <button
                                                    onClick={() => handleCancelQmfo(q._id)}
                                                    className="px-3 py-1.5 rounded-lg border border-rose-300 text-rose-700 text-xs font-medium"
                                                >
                                                    Cancel
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* TAB 2: Vendor e-NACH, Turnover & Directors */}
                    {activeTab === 'vendors' && (
                        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
                            <select
                                value={selectedVendorId}
                                onChange={(e) => setSelectedVendorId(e.target.value)}
                                className="px-3 py-2 border rounded-lg text-sm w-full max-w-md"
                            >
                                {vendors.map((v) => (
                                    <option key={v._id} value={v._id}>
                                        {v.storeName || v.name} ({v.email})
                                    </option>
                                ))}
                            </select>

                            {selectedVendorId && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    {(vendorRestrictionInfo?.sellingRestricted || vendorRestrictionInfo?.flaggedForAdminReview) && (
                                        <div className="md:col-span-2 p-4 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-xs space-y-1">
                                            <div className="font-bold">
                                                {vendorRestrictionInfo.sellingRestricted ? 'Selling Access Paused' : 'Flagged for Admin Review'}
                                            </div>
                                            {vendorRestrictionInfo.sellingRestrictionReason && (
                                                <div>{vendorRestrictionInfo.sellingRestrictionReason}</div>
                                            )}
                                        </div>
                                    )}
                                    <div className="p-4 rounded-lg bg-slate-50 space-y-3">
                                        <div className="font-semibold text-slate-900">e-NACH Mandate: {vendorEnach?.status || 'NOT_STARTED'}</div>
                                        <div className="flex flex-wrap gap-2">
                                            {['ACTIVE', 'REJECTED', 'EXPIRED', 'REVOKED'].map((st) => (
                                                <button
                                                    key={st}
                                                    onClick={() => handleEnachStatusChange(st)}
                                                    className="px-3 py-1 rounded border bg-white text-xs font-medium hover:bg-slate-100"
                                                >
                                                    Set {st}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                    <div className="p-4 rounded-lg bg-slate-50 space-y-3">
                                        <div className="flex items-center justify-between">
                                            <div className="font-semibold text-slate-900">Verify / Reclassify Turnover</div>
                                            <button type="button" onClick={handleRunMonthlyReview} className="px-2.5 py-1 rounded bg-slate-900 text-white text-xs">
                                                Run Monthly Review
                                            </button>
                                        </div>
                                        <div className="flex flex-wrap gap-2">
                                            <button onClick={() => handleTurnoverVerify('BELOW_5_CR')} className="px-3 py-1 rounded border bg-white text-xs font-medium">
                                                Verify Standard (&lt; ₹5 Cr)
                                            </button>
                                            <button onClick={() => handleTurnoverVerify('5_CR_AND_ABOVE')} className="px-3 py-1 rounded border bg-white text-xs font-medium">
                                                Verify High-Volume (≥ ₹5 Cr)
                                            </button>
                                        </div>
                                    </div>
                                    <form onSubmit={handleSaveVendorRates} className="md:col-span-2 p-4 rounded-lg bg-slate-50 space-y-3">
                                        <div className="flex items-center justify-between">
                                            <div className="font-semibold text-slate-900">Vendor-Specific QMF (7 Components %) & Annual ARC %</div>
                                            <button type="submit" className="px-3 py-1.5 rounded bg-indigo-600 text-white text-xs font-medium">
                                                Save Vendor Rates
                                            </button>
                                        </div>
                                        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
                                            {[
                                                ['platformPercent', 'Platform %'],
                                                ['listingPercent', 'Listing %'],
                                                ['b2cPercent', 'B2C %'],
                                                ['b2bPercent', 'B2B %'],
                                                ['sourceNowPercent', 'SourceNow %'],
                                                ['cnsPercent', 'CNS %'],
                                                ['refurbishedPercent', 'Refurbished Sales %'],
                                                ['arcPercent', 'Annual ARC %'],
                                            ].map(([k, lbl]) => (
                                                <label key={k} className="space-y-1">
                                                    <span>{lbl}</span>
                                                    <input
                                                        type="number"
                                                        step="0.01"
                                                        value={vendorRates[k]}
                                                        onChange={(e) => setVendorRates({ ...vendorRates, [k]: Number(e.target.value || 0) })}
                                                        className="w-full px-2 py-1 border rounded bg-white"
                                                    />
                                                </label>
                                            ))}
                                            <label className="space-y-1">
                                                <span>ARC Sales Basis</span>
                                                <select
                                                    value={vendorRates.salesBasis}
                                                    onChange={(e) => setVendorRates({ ...vendorRates, salesBasis: e.target.value })}
                                                    className="w-full px-2 py-1 border rounded bg-white"
                                                >
                                                    <option value="PLE_ONLY">PLE-Only Sales</option>
                                                    <option value="ALL_CHANNEL">All-Channel Sales</option>
                                                </select>
                                            </label>
                                        </div>
                                        {vendorSalesSummary && (
                                            <div className="mt-3 pt-3 border-t border-slate-200 space-y-2 text-xs">
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <span className="font-semibold text-slate-800">
                                                        90-Day Sales Report & Component Calculation ({vendorSalesSummary.orderCount} orders, {vendorSalesSummary.reversedOrderCount} reversed/refunded)
                                                    </span>
                                                    <span className="font-bold text-indigo-700">
                                                        Effective Consolidated QMF: {vendorSalesSummary.effectiveConsolidatedPercent}% · QMF: ₹{Number(vendorSalesSummary.totalAssessed || 0).toLocaleString('en-IN')} + Tax ({vendorSalesSummary.taxRatePercent ?? 18}%): ₹{Number(vendorSalesSummary.taxAmount || 0).toLocaleString('en-IN')} = ₹{Number(vendorSalesSummary.totalWithTax ?? vendorSalesSummary.totalAssessed ?? 0).toLocaleString('en-IN')}
                                                    </span>
                                                </div>
                                                {vendorSalesSummary.slabSummary && (
                                                    <div className="p-2.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-950 space-y-1">
                                                        <div className="font-semibold">
                                                            3-Component QMF Slab Summary — Eligible Sales: ₹{Number(vendorSalesSummary.slabSummary.totalEligibleSales || 0).toLocaleString('en-IN')} · Base Slab: {vendorSalesSummary.slabSummary.baseQmfSlabRatePercent}%
                                                        </div>
                                                        <div>
                                                            Base QMF: ₹{Number(vendorSalesSummary.slabSummary.baseQmfAmount || 0).toLocaleString('en-IN')} · CNS ({vendorSalesSummary.slabSummary.cnsFeePercent}% on ₹{Number(vendorSalesSummary.slabSummary.cnsSalesValue || 0).toLocaleString('en-IN')}): ₹{Number(vendorSalesSummary.slabSummary.cnsFeeAmount || 0).toLocaleString('en-IN')} · SourceNow ({vendorSalesSummary.slabSummary.sourceNowFeePercent}% on ₹{Number(vendorSalesSummary.slabSummary.sourceNowSalesValue || 0).toLocaleString('en-IN')}): ₹{Number(vendorSalesSummary.slabSummary.sourceNowFeeAmount || 0).toLocaleString('en-IN')} · Tax ({vendorSalesSummary.slabSummary.taxRatePercent}%): ₹{Number(vendorSalesSummary.slabSummary.taxAmount || 0).toLocaleString('en-IN')} → <strong>Total: ₹{Number(vendorSalesSummary.slabSummary.totalWithTax || 0).toLocaleString('en-IN')}</strong>
                                                        </div>
                                                    </div>
                                                )}
                                                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                                                    {(vendorSalesSummary.components || []).map((c) => (
                                                        <div key={c.code} className="p-2 rounded bg-white border border-slate-200">
                                                            <div className="font-semibold text-slate-800">{c.label} ({c.ratePercent}%)</div>
                                                            <div className="text-slate-600">
                                                                Gross: ₹{Number(c.grossSalesAmount || 0).toLocaleString('en-IN')} · Adj: -₹{Number(c.refundsAdjustmentsAmount || 0).toLocaleString('en-IN')}
                                                            </div>
                                                            <div className="text-slate-900 font-medium">
                                                                Net Base: ₹{Number(c.baseAmount || 0).toLocaleString('en-IN')} → Charge: ₹{Number(c.assessedAmount || 0).toLocaleString('en-IN')}
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                        {(vendorRates.rateHistory?.length > 0 || vendorRates.arcRateHistory?.length > 0) && (
                                            <div className="mt-3 pt-3 border-t border-slate-200 space-y-1 text-xs">
                                                <div className="font-semibold text-slate-800">Rate Change History & Effective Dates</div>
                                                <div className="max-h-32 overflow-y-auto space-y-1">
                                                    {(vendorRates.rateHistory || []).slice().reverse().map((h, idx) => (
                                                        <div key={idx} className="flex flex-wrap justify-between gap-2 text-slate-600 bg-white px-2 py-1 rounded border border-slate-100">
                                                            <span>
                                                                Platform {h.rates?.platformPercent ?? 0}% · Listing {h.rates?.listingPercent ?? 0}% · B2C {h.rates?.b2cPercent ?? 0}% · B2B {h.rates?.b2bPercent ?? 0}% · SourceNow {h.rates?.sourceNowPercent ?? 0}% · CNS {h.rates?.cnsPercent ?? 0}% · Refurbished {h.rates?.refurbishedPercent ?? 0}%
                                                            </span>
                                                            <span>
                                                                Eff: {h.effectiveFrom ? new Date(h.effectiveFrom).toLocaleDateString('en-IN') : '—'} ({h.reason || 'Updated'})
                                                            </span>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </form>
                                    <div className="md:col-span-2 p-4 rounded-lg bg-slate-50 space-y-2">
                                        <div className="font-semibold text-slate-900">Director Registry & Granular Permissions ({vendorDirectors.length})</div>
                                        {vendorDirectors.map((d) => (
                                            <div key={d._id} className="text-xs border-b border-slate-200 py-2 space-y-1.5">
                                                <div className="flex justify-between">
                                                    <span className="font-medium">{d.fullName} — {d.designation} ({d.email})</span>
                                                    <span className="font-semibold">{d.status}</span>
                                                </div>
                                                {d.status === 'ACTIVE' && (
                                                    <div className="flex flex-wrap gap-3 text-slate-600">
                                                        {[
                                                            ['canAddDirector', 'Add Director'],
                                                            ['canReplaceDirector', 'Replace Director'],
                                                            ['canRaiseDispute', 'Raise Dispute'],
                                                            ['canApproveInternalChanges', 'Approve Changes'],
                                                            ['canViewHistoricalRecords', 'View History'],
                                                        ].map(([k, label]) => (
                                                            <label key={k} className="inline-flex items-center gap-1 cursor-pointer">
                                                                <input
                                                                    type="checkbox"
                                                                    checked={Boolean(d.permissions?.[k])}
                                                                    onChange={() => handleToggleDirectorPermission(d, k)}
                                                                />
                                                                <span>{label}</span>
                                                            </label>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {/* TAB 3: Policy Config & Section 15 */}
                    {activeTab === 'policy' && policy && (
                        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
                            <div className="flex flex-wrap items-center justify-between gap-4">
                                <div>
                                    <h2 className="text-lg font-semibold text-slate-900">Active Working Policy (v{policy.version})</h2>
                                    <p className="text-xs text-slate-600">
                                        e-NACH Selling Gate: <strong>{policy.enforceEnachSellingGate ? 'ENABLED' : 'DISABLED'}</strong> · 7-Day Window: <strong>{policy.disputeWindowConfig?.dayCountType}</strong>
                                    </p>
                                </div>
                                <button
                                    onClick={handleToggleEnachGate}
                                    className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium"
                                >
                                    {policy.enforceEnachSellingGate ? 'Disable e-NACH Selling Gate' : 'Enable e-NACH Selling Gate'}
                                </button>
                            </div>

                            {/* Editable Rate Card & Rules */}
                            <div className="space-y-3 border-t pt-4">
                                <div className="flex items-center justify-between">
                                    <h3 className="font-semibold text-sm text-slate-800">QMF Rate Cards & Policy Rules</h3>
                                    <button
                                        onClick={handleSavePolicySettings}
                                        className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700"
                                    >
                                        Save Policy Settings
                                    </button>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                                    <label className="space-y-1">
                                        <span>CNS Usage Fee (%)</span>
                                        <input
                                            type="number"
                                            step="0.01"
                                            value={policy.cnsFeePercent ?? 0.5}
                                            onChange={(e) => setPolicy({ ...policy, cnsFeePercent: e.target.value === '' ? 0 : Number(e.target.value) })}
                                            className="w-full px-2.5 py-1.5 border rounded"
                                            placeholder="0.50"
                                        />
                                    </label>
                                    <label className="space-y-1">
                                        <span>SourceNow Usage Fee (%)</span>
                                        <input
                                            type="number"
                                            step="0.01"
                                            value={policy.sourceNowFeePercent ?? 0.9}
                                            onChange={(e) => setPolicy({ ...policy, sourceNowFeePercent: e.target.value === '' ? 0 : Number(e.target.value) })}
                                            className="w-full px-2.5 py-1.5 border rounded"
                                            placeholder="0.90"
                                        />
                                    </label>
                                    <label className="space-y-1">
                                        <span>QMF Tax Rate (%)</span>
                                        <input
                                            type="number"
                                            step="0.01"
                                            value={policy.taxRatePercent ?? 18}
                                            onChange={(e) => setPolicy({ ...policy, taxRatePercent: e.target.value === '' ? 0 : Number(e.target.value) })}
                                            className="w-full px-2.5 py-1.5 border rounded"
                                            placeholder="18"
                                        />
                                    </label>
                                    <label className="space-y-1">
                                        <span>ARC Rate (%)</span>
                                        <input
                                            type="number"
                                            step="0.01"
                                            value={policy.arcConfig?.arcRatePercent ?? ''}
                                            onChange={(e) => setPolicy({ ...policy, arcConfig: { ...policy.arcConfig, arcRatePercent: e.target.value === '' ? null : Number(e.target.value) } })}
                                            className="w-full px-2.5 py-1.5 border rounded"
                                            placeholder="Pending"
                                        />
                                    </label>
                                    <label className="space-y-1">
                                        <span>ARC Turnover Basis</span>
                                        <select
                                            value={policy.arcConfig?.turnoverBasis || 'PENDING_APPROVAL'}
                                            onChange={(e) => setPolicy({ ...policy, arcConfig: { ...policy.arcConfig, turnoverBasis: e.target.value } })}
                                            className="w-full px-2.5 py-1.5 border rounded"
                                        >
                                            <option value="PENDING_APPROVAL">Pending Approval</option>
                                            <option value="ALL_CHANNEL">All-Channel Turnover</option>
                                            <option value="PLE_ONLY">PLE-Only Turnover</option>
                                        </select>
                                    </label>
                                    <label className="space-y-1">
                                        <span>7-Day Window Type</span>
                                        <select
                                            value={policy.disputeWindowConfig?.dayCountType || 'PENDING_APPROVAL'}
                                            onChange={(e) => setPolicy({ ...policy, disputeWindowConfig: { ...policy.disputeWindowConfig, dayCountType: e.target.value } })}
                                            className="w-full px-2.5 py-1.5 border rounded"
                                        >
                                            <option value="PENDING_APPROVAL">Pending Approval</option>
                                            <option value="CALENDAR_DAYS">Calendar Days</option>
                                            <option value="WORKING_DAYS">Working Days</option>
                                        </select>
                                    </label>
                                </div>
                                <div className="space-y-2">
                                    {(policy.components || []).map((c, idx) => (
                                        <div key={c.code} className="grid grid-cols-1 md:grid-cols-3 gap-2 items-center text-xs bg-slate-50 p-2 rounded">
                                            <span className="font-medium text-slate-800">{c.label}</span>
                                            <input
                                                type="number"
                                                step="0.01"
                                                placeholder="Standard Rate %"
                                                value={c.standardRatePercent ?? ''}
                                                onChange={(e) => handleComponentRateChange(idx, 'standardRatePercent', e.target.value)}
                                                className="px-2 py-1 border rounded bg-white"
                                            />
                                            <input
                                                type="number"
                                                step="0.01"
                                                placeholder="High-Volume Rate %"
                                                value={c.highVolumeRatePercent ?? ''}
                                                onChange={(e) => handleComponentRateChange(idx, 'highVolumeRatePercent', e.target.value)}
                                                className="px-2 py-1 border rounded bg-white"
                                            />
                                        </div>
                                    ))}
                                    {(policy.baseQmfSlabs || []).length > 0 && (
                                        <div className="space-y-1.5 pt-2">
                                            <div className="font-semibold text-xs text-slate-800">Base QMF Flat Slabs (Quarterly Eligible Sales)</div>
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                                                {(policy.baseQmfSlabs || []).map((s, idx) => (
                                                    <div key={idx} className="flex items-center justify-between gap-2 bg-slate-50 p-2 rounded border border-slate-100">
                                                        <span className="text-slate-700">{s.label || `₹${Number(s.minSalesInr).toLocaleString('en-IN')} – ${s.maxSalesInr ? `₹${Number(s.maxSalesInr).toLocaleString('en-IN')}` : 'Above'}`}</span>
                                                        <input
                                                            type="number"
                                                            step="0.01"
                                                            value={s.ratePercent ?? 0}
                                                            onChange={(e) => {
                                                                const next = [...(policy.baseQmfSlabs || [])];
                                                                next[idx] = { ...next[idx], ratePercent: Number(e.target.value || 0) };
                                                                setPolicy({ ...policy, baseQmfSlabs: next });
                                                            }}
                                                            className="w-20 px-2 py-1 border rounded bg-white text-right"
                                                        />
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div>
                                <h3 className="font-semibold text-sm text-slate-800 mb-2">Section 15 — Pending Client Approvals</h3>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                    {(policy.pendingApprovals || []).map((item) => (
                                        <div key={item.itemKey} className="p-2.5 rounded border text-xs flex justify-between items-center">
                                            <span>{item.label}</span>
                                            <span className={`px-2 py-0.5 rounded font-semibold ${item.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                                                {item.status}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* TAB 2: EMI Management */}
                    {activeTab === 'emi' && (
                        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                            <h2 className="text-lg font-semibold text-slate-900">2. EMI Applications & Instalment Management</h2>
                            {qmfos.filter((q) => q.instalmentPlan?.optedIn || (q.instalmentPlan?.emiApplication?.status && q.instalmentPlan.emiApplication.status !== 'NOT_APPLIED')).length === 0 ? (
                                <p className="text-sm text-slate-500">No EMI applications or active EMI schedules.</p>
                            ) : (
                                qmfos
                                    .filter((q) => q.instalmentPlan?.optedIn || (q.instalmentPlan?.emiApplication?.status && q.instalmentPlan.emiApplication.status !== 'NOT_APPLIED'))
                                    .map((q) => {
                                        const app = q.instalmentPlan?.emiApplication;
                                        return (
                                            <div key={q._id} className="border rounded-lg p-4 space-y-2 text-sm">
                                                <div className="flex flex-wrap justify-between gap-2">
                                                    <div>
                                                        <strong>{q.qmfoNumber}</strong> · {q.vendorStoreName} · ₹{Number(q.totalAmount).toLocaleString('en-IN')}
                                                        {app?.representativeSnapshot?.mxBaId && (
                                                            <span className="text-xs text-indigo-700 ml-2">
                                                                ({app.representativeSnapshot.fullName} · {app.representativeSnapshot.mxBaId})
                                                            </span>
                                                        )}
                                                    </div>
                                                    <span className="px-2 py-0.5 rounded bg-slate-100 text-xs font-semibold">
                                                        {app?.status || q.instalmentPlan?.instalmentStatus}
                                                    </span>
                                                </div>
                                                {app?.status === 'PENDING_APPROVAL' && (
                                                    <div className="flex gap-2">
                                                        <button
                                                            onClick={() => handleReviewEmiApp(q._id, 'APPROVE')}
                                                            className="px-3 py-1 rounded bg-emerald-600 text-white text-xs font-semibold"
                                                        >
                                                            Approve EMI Application
                                                        </button>
                                                        <button
                                                            onClick={() => handleReviewEmiApp(q._id, 'REJECT')}
                                                            className="px-3 py-1 rounded bg-rose-600 text-white text-xs font-semibold"
                                                        >
                                                            Reject EMI Application
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })
                            )}
                        </div>
                    )}

                    {/* TAB 3: Appeals & Negotiations */}
                    {activeTab === 'appeals' && (
                        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                            <h2 className="text-lg font-semibold text-slate-900">3. Bill Appeals, Counteroffers & NIL QMF Reviews</h2>
                            {qmfos.filter((q) => q.disputeDetails?.requestedReductionAmount > 0 || q.nilDeclaration?.declared || q.isMuted).length === 0 ? (
                                <p className="text-sm text-slate-500">No bill appeals or NIL QMF declarations yet.</p>
                            ) : (
                                qmfos
                                    .filter((q) => q.disputeDetails?.requestedReductionAmount > 0 || q.nilDeclaration?.declared || q.isMuted)
                                    .map((q) => (
                                        <div key={q._id} className="border rounded-lg p-4 space-y-2 text-sm">
                                            <div className="flex flex-wrap justify-between gap-2">
                                                <div>
                                                    <strong>{q.qmfoNumber}</strong> (v{q.version || 1}) · {q.vendorStoreName} · Status: <strong>{q.status}</strong>
                                                </div>
                                                <span>₹{Number(q.totalAmount).toLocaleString('en-IN')}</span>
                                            </div>
                                            {q.disputeDetails?.requestedReductionAmount > 0 && (
                                                <div className="bg-amber-50 p-3 rounded border border-amber-200 text-xs space-y-2">
                                                    <div>
                                                        Requested Reduction: <strong>₹{Number(q.disputeDetails.requestedReductionAmount).toLocaleString('en-IN')}</strong> ·
                                                        Proposed Payable: <strong>₹{Number(q.disputeDetails.proposedPayableAmount).toLocaleString('en-IN')}</strong> ·
                                                        Counteroffer Status: <strong>{q.disputeDetails.counterofferStatus}</strong>
                                                    </div>
                                                    {q.disputeDetails.counterofferStatus === 'NONE' && !q.isMuted && (
                                                        <div className="flex flex-wrap gap-2">
                                                            <button onClick={() => handleReviewBillAppeal(q._id, 'ACCEPT_PROPOSAL')} className="px-3 py-1 rounded bg-emerald-600 text-white font-semibold">Accept Vendor Proposal</button>
                                                            <button onClick={() => handleReviewBillAppeal(q._id, 'COUNTEROFFER')} className="px-3 py-1 rounded bg-indigo-600 text-white font-semibold">Make Counteroffer</button>
                                                            <button onClick={() => handleReviewBillAppeal(q._id, 'REJECT')} className="px-3 py-1 rounded bg-rose-600 text-white font-semibold">Reject Appeal</button>
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                            {q.nilDeclaration?.declared && (
                                                <div className="bg-slate-50 p-3 rounded border text-xs space-y-2">
                                                    <div>NIL QMF Declaration: <strong>{q.nilDeclaration.status}</strong></div>
                                                    {q.nilDeclaration.status === 'PENDING' && (
                                                        <div className="flex flex-wrap gap-2">
                                                            <button onClick={() => handleReviewNilDeclaration(q._id, false, false)} className="px-3 py-1 rounded bg-emerald-600 text-white font-semibold">Approve Full NIL Exemption</button>
                                                            <button onClick={() => handleReviewNilDeclaration(q._id, true, false)} className="px-3 py-1 rounded bg-amber-600 text-white font-semibold">Override: Impose CNS</button>
                                                            <button onClick={() => handleReviewNilDeclaration(q._id, true, true)} className="px-3 py-1 rounded bg-rose-600 text-white font-semibold">Override: Impose CNS + SourceNow</button>
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    ))
                            )}
                        </div>
                    )}

                    {/* TAB 4: ARC & Carry-Forward Ledger */}
                    {activeTab === 'arc' && (
                        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
                            <div>
                                <h2 className="text-lg font-semibold text-slate-900">4. ARC Management (0.969%) & Carry-Forward Ledger</h2>
                                <p className="text-xs text-slate-600">50% weighting for incomplete initial-year quarters; ARC is incorporated into Q4 QMFO and is non-negotiable.</p>
                            </div>
                            <form onSubmit={handleCreateArcCarryForward} className="grid grid-cols-1 md:grid-cols-6 gap-2 text-xs bg-slate-50 p-4 rounded-lg border">
                                <select value={arcForm.vendorId} onChange={(e) => setArcForm({ ...arcForm, vendorId: e.target.value })} className="px-2 py-1.5 border rounded bg-white" required>
                                    <option value="">Vendor</option>
                                    {vendors.map((v) => <option key={v._id} value={v._id}>{v.storeName}</option>)}
                                </select>
                                <input type="text" placeholder="Original FY (e.g. 2025-26)" value={arcForm.originalFinancialYear} onChange={(e) => setArcForm({ ...arcForm, originalFinancialYear: e.target.value })} className="px-2 py-1.5 border rounded bg-white" required />
                                <select value={arcForm.missedQuarter} onChange={(e) => setArcForm({ ...arcForm, missedQuarter: e.target.value })} className="px-2 py-1.5 border rounded bg-white">
                                    <option value="Q1">Q1</option>
                                    <option value="Q2">Q2</option>
                                    <option value="Q3">Q3</option>
                                    <option value="Q4">Q4</option>
                                </select>
                                <input type="number" step="0.01" placeholder="Carried Sales (₹)" value={arcForm.carriedForwardSalesAmount} onChange={(e) => setArcForm({ ...arcForm, carriedForwardSalesAmount: e.target.value })} className="px-2 py-1.5 border rounded bg-white" required />
                                <input type="number" step="1" placeholder="Weight %" value={arcForm.weightingPercent} onChange={(e) => setArcForm({ ...arcForm, weightingPercent: e.target.value })} className="px-2 py-1.5 border rounded bg-white" required />
                                <button type="submit" className="px-3 py-1.5 rounded bg-slate-900 text-white font-semibold">Add Carry-Forward</button>
                            </form>
                            <div className="overflow-x-auto">
                                <table className="w-full text-xs text-left border-collapse">
                                    <thead>
                                        <tr className="border-b bg-slate-50 text-slate-600">
                                            <th className="p-2">Vendor</th>
                                            <th className="p-2">Original FY / Quarter</th>
                                            <th className="p-2">Carried Sales</th>
                                            <th className="p-2">Weight %</th>
                                            <th className="p-2">Weighted Sales</th>
                                            <th className="p-2">Status</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {arcLedger.map((entry) => (
                                            <tr key={entry._id} className="border-b">
                                                <td className="p-2">{entry.vendorId?.storeName || String(entry.vendorId)}</td>
                                                <td className="p-2">{entry.originalFinancialYear} · {entry.missedQuarter}</td>
                                                <td className="p-2">₹{Number(entry.carriedForwardSalesAmount).toLocaleString('en-IN')}</td>
                                                <td className="p-2">{entry.weightingPercent}%</td>
                                                <td className="p-2 font-bold">₹{Number(entry.weightedSalesAmount).toLocaleString('en-IN')}</td>
                                                <td className="p-2">{entry.status}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* TAB 5: Slab Transition Relief */}
                    {activeTab === 'slab-relief' && (
                        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                            <h2 className="text-lg font-semibold text-slate-900">5. Slab Transition Relief & Adjustment Audit</h2>
                            {qmfos.filter((q) => q.manualSlabRelief?.status && q.manualSlabRelief.status !== 'NONE').length === 0 ? (
                                <p className="text-sm text-slate-500">No slab transition relief entries yet. Use Dynamic Billing or QMFO list to apply relief.</p>
                            ) : (
                                qmfos
                                    .filter((q) => q.manualSlabRelief?.status && q.manualSlabRelief.status !== 'NONE')
                                    .map((q) => (
                                        <div key={q._id} className="border rounded-lg p-4 text-xs space-y-1">
                                            <div className="font-bold text-sm">{q.qmfoNumber} · {q.vendorStoreName} · {q.manualSlabRelief.status}</div>
                                            <div>
                                                Original Base QMF: ₹{Number(q.manualSlabRelief.originalBaseQmfAmount).toLocaleString('en-IN')} →
                                                Revised Base QMF: ₹{Number(q.manualSlabRelief.revisedBaseQmfAmount).toLocaleString('en-IN')} (Savings: ₹{Number(q.manualSlabRelief.differenceAmount).toLocaleString('en-IN')})
                                            </div>
                                            <div className="text-slate-600">Reason: {q.manualSlabRelief.reliefReason}</div>
                                        </div>
                                    ))
                            )}
                        </div>
                    )}

                    {/* TAB 8: Payment Management */}
                    {activeTab === 'payments' && (
                        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                            <h2 className="text-lg font-semibold text-slate-900">8. Payment Management & Reconciliation (1-to-1 Liability)</h2>
                            <div className="overflow-x-auto">
                                <table className="w-full text-xs text-left border-collapse">
                                    <thead>
                                        <tr className="border-b bg-slate-50 text-slate-600">
                                            <th className="p-2">Receipt</th>
                                            <th className="p-2">Vendor / QMFO</th>
                                            <th className="p-2">Liability</th>
                                            <th className="p-2">Amount</th>
                                            <th className="p-2">Representative (MX-BA)</th>
                                            <th className="p-2">Status</th>
                                            <th className="p-2">Action</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {payments.map((p) => (
                                            <tr key={p._id} className="border-b">
                                                <td className="p-2 font-semibold">{p.receiptNumber}</td>
                                                <td className="p-2">{p.vendorId?.storeName || '—'} · {p.qmfoId?.qmfoNumber || '—'}</td>
                                                <td className="p-2">{p.liabilityType}{p.instalmentNumber ? ` #${p.instalmentNumber}` : ''}</td>
                                                <td className="p-2 font-bold">₹{Number(p.amount).toLocaleString('en-IN')}</td>
                                                <td className="p-2">{p.representativeSnapshot?.fullName || '—'} ({p.representativeSnapshot?.mxBaId || '—'})</td>
                                                <td className="p-2">{p.status}</td>
                                                <td className="p-2">
                                                    {p.status === 'PAID' && (
                                                        <button onClick={() => handleReconcilePayment(p._id)} className="px-2 py-1 rounded bg-emerald-600 text-white font-semibold">
                                                            Reconcile
                                                        </button>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* TAB 9: MX-BA Director & Financial Authorisation Registry */}
                    {activeTab === 'ba-registry' && (
                        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                            <h2 className="text-lg font-semibold text-slate-900">9. Director & Financial Authorisation Registry (MX-BA-XXXXXXX)</h2>
                            <form onSubmit={handleSearchBaRegistry} className="flex flex-wrap gap-2 text-xs">
                                <input type="text" placeholder="Search MX-BA ID (e.g. MX-BA-0000001)" value={baSearch.mxBaId} onChange={(e) => setBaSearch({ ...baSearch, mxBaId: e.target.value })} className="px-3 py-2 border rounded-lg" />
                                <input type="text" placeholder="Vendor ID" value={baSearch.vendorId} onChange={(e) => setBaSearch({ ...baSearch, vendorId: e.target.value })} className="px-3 py-2 border rounded-lg" />
                                <select value={baSearch.status} onChange={(e) => setBaSearch({ ...baSearch, status: e.target.value })} className="px-3 py-2 border rounded-lg bg-white">
                                    <option value="">All Statuses</option>
                                    <option value="ACTIVE">ACTIVE</option>
                                    <option value="PENDING_VERIFICATION">PENDING_VERIFICATION</option>
                                    <option value="SUSPENDED">SUSPENDED</option>
                                    <option value="REVOKED">REVOKED</option>
                                </select>
                                <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold">Search Registry</button>
                            </form>
                            <div className="overflow-x-auto">
                                <table className="w-full text-xs text-left border-collapse">
                                    <thead>
                                        <tr className="border-b bg-slate-50 text-slate-600">
                                            <th className="p-2">MX-BA ID</th>
                                            <th className="p-2">Name / Designation</th>
                                            <th className="p-2">Vendor</th>
                                            <th className="p-2">Status</th>
                                            <th className="p-2">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {baRegistry.map((r) => (
                                            <tr key={r._id} className="border-b">
                                                <td className="p-2 font-bold text-indigo-700">{r.mxBaId || 'PENDING'}</td>
                                                <td className="p-2">{r.fullName} ({r.designation})</td>
                                                <td className="p-2">{r.vendorId?.storeName || String(r.vendorId)}</td>
                                                <td className="p-2 font-semibold">{r.status}</td>
                                                <td className="p-2 flex flex-wrap gap-1">
                                                    <button onClick={() => handleUpdateBaStatus(r, 'ACTIVE')} className="px-2 py-1 rounded bg-emerald-600 text-white">Activate</button>
                                                    <button onClick={() => handleUpdateBaStatus(r, 'SUSPENDED')} className="px-2 py-1 rounded bg-amber-600 text-white">Suspend</button>
                                                    <button onClick={() => handleUpdateBaStatus(r, 'REVOKED')} className="px-2 py-1 rounded bg-rose-600 text-white">Revoke</button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* TAB 10: Financial Audit */}
                    {activeTab === 'audit' && (
                        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                            <h2 className="text-lg font-semibold text-slate-900">10. Financial Audit & Employee Attribution Trail</h2>
                            <div className="space-y-2">
                                {qmfos.map((q) => (
                                    <div key={q._id} className="border rounded-lg p-3 text-xs space-y-1">
                                        <div className="font-bold">{q.qmfoNumber} · {q.vendorStoreName} · Generated By: {q.generatedByEmployeeId || 'ADMIN'} ({q.generatedByDepartment || 'Admin'})</div>
                                        {(q.correctionHistory || []).map((c, i) => (
                                            <div key={i} className="text-amber-800">
                                                Correction [{c.field}]: ₹{c.originalValue} → ₹{c.correctedValue} by {c.employeeId} ({c.department}) — {c.reason}
                                            </div>
                                        ))}
                                        {(q.auditLog || []).slice(-3).map((a, i) => (
                                            <div key={i} className="text-slate-600">
                                                {new Date(a.at).toLocaleString()} · <strong>{a.action}</strong> — {a.details}
                                            </div>
                                        ))}
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </>
            )}

            {/* Dispute Review Modal */}
            {reviewModal && (() => {
                const latestDispute = reviewModal.disputes?.[reviewModal.disputes.length - 1];
                return (
                    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
                        <form onSubmit={handleReviewSubmit} className="bg-white rounded-xl max-w-lg w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto">
                            <h3 className="text-lg font-bold text-slate-900">Human Review — {reviewModal.qmfoNumber}</h3>
                            {latestDispute && (
                                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs space-y-1.5 text-slate-700">
                                    <div><strong>Scope:</strong> {latestDispute.disputeScope || 'ENTIRE_BILL'} · <strong>Component:</strong> {latestDispute.disputedComponentCode || 'ALL'}</div>
                                    {latestDispute.disputedTransactionRef && (
                                        <div><strong>Transaction / Calculation Ref:</strong> {latestDispute.disputedTransactionRef}</div>
                                    )}
                                    <div><strong>Amount Disputed:</strong> ₹{Number(latestDispute.disputedAmount || 0).toLocaleString('en-IN')} (Total Bill: ₹{Number(reviewModal.totalAmount || 0).toLocaleString('en-IN')})</div>
                                    <div><strong>Grounds:</strong> {latestDispute.grounds}</div>
                                    {latestDispute.explanation && <div><strong>Explanation:</strong> {latestDispute.explanation}</div>}
                                    {latestDispute.supportingDocuments?.length > 0 && (
                                        <div className="flex flex-wrap gap-2 pt-1">
                                            <strong>Evidence:</strong>
                                            {latestDispute.supportingDocuments.map((doc, idx) => (
                                                <a key={idx} href={doc.url} target="_blank" rel="noreferrer" className="text-indigo-600 underline">
                                                    {doc.label || `Document ${idx + 1}`}
                                                </a>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                            <select
                            value={reviewForm.decision}
                            onChange={(e) => setReviewForm({ ...reviewForm, decision: e.target.value })}
                            className="w-full px-3 py-2 border rounded-lg text-sm"
                        >
                            <option value="ACCEPTED">Resolved – Accepted</option>
                            <option value="PARTIALLY_ACCEPTED">Resolved – Partially Accepted</option>
                            <option value="REJECTED">Resolved – Rejected</option>
                            <option value="ADDITIONAL_INFO_REQUIRED">Additional Information Required</option>
                        </select>
                        <input
                            type="number"
                            placeholder="Adjusted Total Amount (₹)"
                            value={reviewForm.adjustedTotalAmount}
                            onChange={(e) => setReviewForm({ ...reviewForm, adjustedTotalAmount: e.target.value })}
                            className="w-full px-3 py-2 border rounded-lg text-sm"
                        />
                        <textarea
                            placeholder="Decision Rationale"
                            value={reviewForm.decisionRationale}
                            onChange={(e) => setReviewForm({ ...reviewForm, decisionRationale: e.target.value })}
                            className="w-full px-3 py-2 border rounded-lg text-sm"
                            rows={3}
                            required
                        />
                        <div className="flex justify-end gap-2">
                            <button type="button" onClick={() => setReviewModal(null)} className="px-4 py-2 text-sm rounded-lg border">
                                Cancel
                            </button>
                            <button type="submit" className="px-4 py-2 text-sm rounded-lg bg-blue-600 text-white font-medium">
                                Record Decision
                            </button>
                        </div>
                    </form>
                </div>
                );
            })()}

            {/* Apply Manual Slab Relief Modal */}
            {reliefModal && (() => {
                const origBase = Number(
                    reliefModal.slabRelief?.originalBaseQmfAmount > 0
                        ? reliefModal.slabRelief.originalBaseQmfAmount
                        : (reliefModal.baseQmfAmount || 0)
                );
                const revisedVal = reliefForm.revisedBaseQmfAmount !== '' ? Number(reliefForm.revisedBaseQmfAmount) : null;
                const diff = revisedVal !== null && !Number.isNaN(revisedVal) ? Math.round((origBase - revisedVal) * 100) / 100 : null;
                return (
                    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
                        <form onSubmit={handleApplySlabRelief} className="bg-white rounded-xl max-w-lg w-full p-6 space-y-3 max-h-[90vh] overflow-y-auto">
                            <h3 className="text-lg font-bold text-slate-900">Apply Manual Slab Relief — {reliefModal.qmfoNumber}</h3>
                            <p className="text-xs text-slate-600">
                                Enter all relief values manually. CNS (₹{Number(reliefModal.cnsFeeAmount || 0).toLocaleString('en-IN')}) and SourceNow (₹{Number(reliefModal.sourceNowFeeAmount || 0).toLocaleString('en-IN')}) fees remain unchanged.
                            </p>
                            <div className="grid grid-cols-2 gap-2.5 text-xs">
                                <label className="space-y-1">
                                    <span>Relief slab sales limit (₹)</span>
                                    <input type="number" step="0.01" min="0" required value={reliefForm.reliefSlabSalesLimit} onChange={(e) => setReliefForm({ ...reliefForm, reliefSlabSalesLimit: e.target.value })} className="w-full px-2.5 py-1.5 border rounded" />
                                </label>
                                <label className="space-y-1">
                                    <span>Relief slab percentage (%)</span>
                                    <input type="number" step="0.01" min="0" max="100" required value={reliefForm.reliefSlabPercent} onChange={(e) => setReliefForm({ ...reliefForm, reliefSlabPercent: e.target.value })} className="w-full px-2.5 py-1.5 border rounded" />
                                </label>
                                <label className="space-y-1">
                                    <span>Relief base amount (₹)</span>
                                    <input type="number" step="0.01" min="0" required value={reliefForm.reliefBaseAmount} onChange={(e) => setReliefForm({ ...reliefForm, reliefBaseAmount: e.target.value })} className="w-full px-2.5 py-1.5 border rounded" />
                                </label>
                                <label className="space-y-1">
                                    <span>Additional relief amount (₹)</span>
                                    <input type="number" step="0.01" min="0" required value={reliefForm.additionalReliefAmount} onChange={(e) => setReliefForm({ ...reliefForm, additionalReliefAmount: e.target.value })} className="w-full px-2.5 py-1.5 border rounded" />
                                </label>
                                <label className="col-span-2 space-y-1">
                                    <span>Revised Base QMF (₹)</span>
                                    <input type="number" step="0.01" min="0" required value={reliefForm.revisedBaseQmfAmount} onChange={(e) => setReliefForm({ ...reliefForm, revisedBaseQmfAmount: e.target.value })} className="w-full px-2.5 py-1.5 border rounded font-semibold" />
                                </label>
                            </div>
                            <div className="rounded-lg bg-indigo-50 border border-indigo-200 p-3 text-xs space-y-1 text-indigo-950">
                                <div className="flex justify-between"><span>Original Base QMF:</span><strong>₹{origBase.toLocaleString('en-IN')}</strong></div>
                                <div className="flex justify-between"><span>Revised Base QMF:</span><strong>{revisedVal !== null ? `₹${revisedVal.toLocaleString('en-IN')}` : '—'}</strong></div>
                                <div className="flex justify-between border-t border-indigo-200 pt-1"><span>Difference:</span><strong>{diff !== null ? `₹${diff.toLocaleString('en-IN')}` : '—'}</strong></div>
                            </div>
                            <textarea
                                placeholder="Relief reason (mandatory)"
                                value={reliefForm.reliefReason}
                                onChange={(e) => setReliefForm({ ...reliefForm, reliefReason: e.target.value })}
                                className="w-full px-3 py-2 border rounded-lg text-sm"
                                rows={2}
                                required
                            />
                            <div className="grid grid-cols-2 gap-2 text-xs">
                                <input type="text" placeholder="Supporting reference label (optional)" value={reliefForm.supportingReferenceLabel} onChange={(e) => setReliefForm({ ...reliefForm, supportingReferenceLabel: e.target.value })} className="px-2.5 py-1.5 border rounded" />
                                <input type="text" placeholder="Supporting document URL (optional)" value={reliefForm.supportingReferenceUrl} onChange={(e) => setReliefForm({ ...reliefForm, supportingReferenceUrl: e.target.value })} className="px-2.5 py-1.5 border rounded" />
                            </div>
                            <div className="flex justify-end gap-2 pt-2">
                                <button type="button" onClick={() => setReliefModal(null)} className="px-4 py-2 text-sm rounded-lg border">Cancel</button>
                                <button type="submit" className="px-4 py-2 text-sm rounded-lg bg-amber-600 text-white font-medium">Submit for Relief Approval</button>
                            </div>
                        </form>
                    </div>
                );
            })()}

            {/* Review Manual Slab Relief Modal */}
            {reviewReliefModal && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
                    <div className="bg-white rounded-xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
                        <h3 className="text-lg font-bold text-slate-900">Review Slab Relief — {reviewReliefModal.qmfoNumber}</h3>
                        <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs space-y-1.5 text-slate-800">
                            <div><strong>Original Base QMF:</strong> ₹{Number(reviewReliefModal.slabRelief?.originalBaseQmfAmount || 0).toLocaleString('en-IN')}</div>
                            <div><strong>Relief Slab Sales Limit:</strong> ₹{Number(reviewReliefModal.slabRelief?.reliefSlabSalesLimit || 0).toLocaleString('en-IN')} · <strong>Relief %:</strong> {reviewReliefModal.slabRelief?.reliefSlabPercent}%</div>
                            <div><strong>Relief Base Amount:</strong> ₹{Number(reviewReliefModal.slabRelief?.reliefBaseAmount || 0).toLocaleString('en-IN')} · <strong>Additional Amount:</strong> ₹{Number(reviewReliefModal.slabRelief?.additionalReliefAmount || 0).toLocaleString('en-IN')}</div>
                            <div className="text-indigo-900 font-semibold">
                                Revised Base QMF: ₹{Number(reviewReliefModal.slabRelief?.revisedBaseQmfAmount || 0).toLocaleString('en-IN')} (Difference: ₹{Number(reviewReliefModal.slabRelief?.differenceAmount || 0).toLocaleString('en-IN')})
                            </div>
                            <div><strong>CNS Fee (unchanged):</strong> ₹{Number(reviewReliefModal.cnsFeeAmount || 0).toLocaleString('en-IN')} · <strong>SourceNow Fee (unchanged):</strong> ₹{Number(reviewReliefModal.sourceNowFeeAmount || 0).toLocaleString('en-IN')}</div>
                            <div><strong>Relief Reason:</strong> {reviewReliefModal.slabRelief?.reliefReason}</div>
                            {reviewReliefModal.slabRelief?.supportingReferenceUrl && (
                                <div>
                                    <strong>Supporting Reference:</strong>{' '}
                                    <a href={reviewReliefModal.slabRelief.supportingReferenceUrl} target="_blank" rel="noreferrer" className="text-indigo-600 underline">
                                        {reviewReliefModal.slabRelief.supportingReferenceLabel || 'View Document'}
                                    </a>
                                </div>
                            )}
                        </div>
                        <textarea
                            placeholder="Approval / Rejection remarks (optional)"
                            value={reviewReliefRemarks}
                            onChange={(e) => setReviewReliefRemarks(e.target.value)}
                            className="w-full px-3 py-2 border rounded-lg text-sm"
                            rows={2}
                        />
                        <div className="flex justify-end gap-2">
                            <button type="button" onClick={() => setReviewReliefModal(null)} className="px-4 py-2 text-sm rounded-lg border">Cancel</button>
                            <button type="button" onClick={() => handleReviewSlabRelief('REJECT')} className="px-4 py-2 text-sm rounded-lg bg-rose-600 text-white font-medium">Reject (Keep Original)</button>
                            <button type="button" onClick={() => handleReviewSlabRelief('APPROVE')} className="px-4 py-2 text-sm rounded-lg bg-emerald-600 text-white font-medium">Approve Relief</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
