import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import {
    getVendorOrderQarps,
    declareVendorQarpsCodes,
    packVendorQarpsItem,
    packVendorQarpsCrateBulk,
    reportVendorQarpsMissing,
    completeVendorQarpsPacking,
    updateVendorQarpsShipping1,
    approveVendorQarpsReplacement,
    recordVendorQarpsReturnReceipt,
    submitVendorQarpsObjection,
    openVendorQarpsDispute,
    postVendorQarpsMessage,
    issueVendorQarpsNudge,
    payVendorQarpsDispute,
    getBuyerOrderQarps,
    submitBuyerQarpsReturn,
    openBuyerQarpsDispute,
    postBuyerQarpsMessage,
    issueBuyerQarpsNudge,
    payBuyerQarpsDispute,
} from '../services/qarpsService';

const PILL_CLASS = {
    pink: 'bg-pink-100 text-pink-800 border-pink-300',
    green: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    grey: 'bg-slate-100 text-slate-700 border-slate-300',
};

export default function QarpsOrderPanel({ order, role = 'vendor' }) {
    const orderId = order?._id;
    const isB2B = Boolean(
        order &&
            (order.orderType !== 'b2c' ||
                order.companyId ||
                order.rfqId ||
                order.multiRfqId ||
                order.requestProductId)
    );

    const [qarps, setQarps] = useState(null);
    const [loading, setLoading] = useState(false);
    const [loadError, setLoadError] = useState('');
    const [returnEligibility, setReturnEligibility] = useState(null);

    // Vendor declaration form
    const [totalPieces, setTotalPieces] = useState('');
    const [totalCrates, setTotalCrates] = useState('1');
    const [photos, setPhotos] = useState({
        vulnerableArea1Url: '',
        vulnerableArea2Url: '',
        firstProductFirstCrateUrl: '',
        lastProductLastCrateUrl: '',
        wholeLotPhotoUrl: '',
    });
    const [showWholeLotPopup, setShowWholeLotPopup] = useState(false);

    // Buyer return form
    const [returnForm, setReturnForm] = useState({
        scope: 'ITEM',
        affectedCodesText: '',
        reasonCategory: 'DAMAGED_DEFECTIVE',
        reasonDetails: '',
        evidenceZipUrl: '',
        requestType: 'RETURN',
    });

    // Embedded dispute state
    const [disputeReason, setDisputeReason] = useState('');
    const [chatText, setChatText] = useState({});
    const [nudgeText, setNudgeText] = useState({});

    const loadQarps = async () => {
        if (!orderId || !isB2B) return;
        setLoading(true);
        setLoadError('');
        setQarps(null);
        setReturnEligibility(null);
        try {
            const res = role === 'vendor' ? await getVendorOrderQarps(orderId) : await getBuyerOrderQarps(orderId);
            setQarps(res?.data?.qarps || null);
            if (!res?.data?.qarps) throw new Error('QARPS data is unavailable for this order.');
            setReturnEligibility(res.data.returnEligibility || null);
        } catch (err) {
            setLoadError(err?.response?.data?.message || err.message || 'Could not load QARPS. Please retry.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadQarps();
    }, [orderId, isB2B, role]);

    if (!isB2B) return null;

    const handleDeclareCodes = async (e) => {
        e.preventDefault();
        const pieces = Number(totalPieces || 0);
        const cratesCount = Number(totalCrates || 1);
        if (pieces <= 0 || cratesCount <= 0) return toast.error('Enter valid pieces and crates.');
        const baseQty = Math.floor(pieces / cratesCount);
        const rem = pieces % cratesCount;
        const crateAllocations = Array.from({ length: cratesCount }, (_, idx) => ({
            crateNumber: idx + 1,
            productAllocations: [
                {
                    productId: order?.items?.[0]?.productId || null,
                    productName: order?.items?.[0]?.name || 'B2B Order Item',
                    quantity: idx === cratesCount - 1 ? baseQty + rem : baseQty,
                },
            ],
        }));
        try {
            const res = await declareVendorQarpsCodes(orderId, {
                totalPieces: pieces,
                totalCrates: cratesCount,
                crateAllocations,
            });
            setQarps(res?.data?.qarps);
            toast.success('QARPS assessment codes & crate stickers generated.');
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to generate QARPS codes.');
        }
    };

    const handlePackItem = async (assessmentCode) => {
        try {
            const res = await packVendorQarpsItem(orderId, { assessmentCode, stickersVerified: true });
            setQarps(res?.data?.qarps);
            toast.success(`${assessmentCode} packed (irrevocable).`);
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to pack item.');
        }
    };

    const handleBulkCrate = async (crateNumber) => {
        try {
            const res = await packVendorQarpsCrateBulk(orderId, { crateNumber, stickerConfirmed: true, sealConfirmed: true });
            setQarps(res?.data?.qarps);
            toast.success(`Crate #${crateNumber} bulk packed (irrevocable).`);
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Bulk crate packing unavailable.');
        }
    };

    const handleReportMissing = async (assessmentCode) => {
        const reason = window.prompt(`Reason for missing item ${assessmentCode}:`);
        if (!reason) return;
        try {
            const res = await reportVendorQarpsMissing(orderId, { assessmentCode, reason });
            setQarps(res?.data?.qarps);
            toast.success(`${assessmentCode} reported missing.`);
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to report missing item.');
        }
    };

    const handleCompletePacking = async (e) => {
        e.preventDefault();
        try {
            const res = await completeVendorQarpsPacking(orderId, { packingPhotos: photos });
            setQarps(res?.data?.qarps);
            setShowWholeLotPopup(false);
            toast.success('Packing completed with 4+1 evidence photos! Buyer register published.');
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to complete packing.');
        }
    };

    const handleBuyerReturn = async (e) => {
        e.preventDefault();
        let affectedCodes = returnForm.affectedCodesText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
        if (returnForm.scope === 'WHOLE_ORDER' && !affectedCodes.length) {
            affectedCodes = (qarps?.items || []).map(item => item.assessmentCode);
        }
        try {
            const res = await submitBuyerQarpsReturn(orderId, {
                ...returnForm,
                affectedCodes,
            });
            setQarps(res?.data?.qarps);
            toast.success('QARPS return/replacement request submitted.');
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to submit return request.');
        }
    };

    const handleOpenDispute = async (e) => {
        e.preventDefault();
        try {
            const res = role === 'vendor'
                ? await openVendorQarpsDispute(orderId, { reason: disputeReason })
                : await openBuyerQarpsDispute(orderId, { reason: disputeReason });
            setQarps(res?.data?.qarps);
            setDisputeReason('');
            toast.success('Embedded order dispute opened.');
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to open dispute.');
        }
    };

    const handleSendChat = async (disputeId) => {
        const text = chatText[disputeId];
        if (!text?.trim()) return;
        try {
            const res = role === 'vendor'
                ? await postVendorQarpsMessage(orderId, disputeId, { text })
                : await postBuyerQarpsMessage(orderId, disputeId, { text });
            setQarps(res?.data?.qarps);
            setChatText((p) => ({ ...p, [disputeId]: '' }));
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to send message.');
        }
    };

    const handleIssueNudge = async (disputeId) => {
        const proposedResolution = nudgeText[disputeId];
        if (!proposedResolution?.trim()) return;
        try {
            const res = role === 'vendor'
                ? await issueVendorQarpsNudge(orderId, disputeId, { nudgeType: 'SELLER_NUDGE', proposedResolution })
                : await issueBuyerQarpsNudge(orderId, disputeId, { nudgeType: 'BUYER_NUDGE', proposedResolution });
            setQarps(res?.data?.qarps);
            setNudgeText((p) => ({ ...p, [disputeId]: '' }));
            toast.success('Nudge sent.');
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to send nudge.');
        }
    };

    const handlePayDispute = async (disputeId, dueInr) => {
        try {
            const res = role === 'vendor'
                ? await payVendorQarpsDispute(orderId, disputeId, dueInr)
                : await payBuyerQarpsDispute(orderId, disputeId, dueInr);
            setQarps(res?.data?.qarps);
            toast.success('Dispute charges paid.');
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to pay charges.');
        }
    };

    const bulkEligible = Boolean(qarps && qarps.declaredTotalCrates > 5 && qarps.declaredTotalPieces > 210);

    if (!qarps) return (
        <div className="mt-6 rounded-xl border border-indigo-200 bg-white p-5 space-y-3">
            <h3 className="text-base font-bold text-slate-900">QARPS — Returns &amp; Disputes</h3>
            {loadError ? <p role="alert" className="text-sm text-red-700">{loadError}</p>
                : <p role="status" className="text-sm text-slate-600">Loading QARPS and return eligibility…</p>}
            {loadError && <button type="button" onClick={loadQarps} className="px-3 py-2 rounded border text-sm">Retry QARPS</button>}
        </div>
    );

    return (
        <div className="mt-6 rounded-xl border border-indigo-200 bg-white p-5 space-y-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                <div>
                    <h3 className="text-base font-bold text-slate-900">
                        QARPS — B2B Quantitative Assessment, Packing, Returns & Embedded Dispute
                    </h3>
                    <p className="text-xs text-slate-500">
                        Channel: {qarps?.channelType || 'B2B'} · Status: <strong>{qarps?.status || 'ACTIVATED'}</strong> · Shipping 1: <strong>{qarps?.shipping1?.status || 'NOT_PACKED'}</strong>
                        {qarps?.shipping2?.active && ` · Shipping 2: ${qarps.shipping2.status}`}
                    </p>
                </div>
                <button onClick={loadQarps} className="px-3 py-1 rounded border text-xs font-medium hover:bg-slate-50">
                    Refresh QARPS
                </button>
            </div>

            {loading && <div className="text-xs text-slate-500">Loading QARPS workflow...</div>}

            {/* Vendor Step 1: Declare pieces & crates */}
            {role === 'vendor' && qarps && qarps.items?.length === 0 && (
                <form onSubmit={handleDeclareCodes} className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-4 rounded-lg border text-xs">
                    <input
                        type="number"
                        placeholder="Total Pieces Being Dispatched"
                        value={totalPieces}
                        onChange={(e) => setTotalPieces(e.target.value)}
                        className="px-3 py-2 border rounded bg-white"
                        required
                    />
                    <input
                        type="number"
                        placeholder="Number of Crates"
                        value={totalCrates}
                        onChange={(e) => setTotalCrates(e.target.value)}
                        className="px-3 py-2 border rounded bg-white"
                        required
                    />
                    <button type="submit" className="px-4 py-2 rounded bg-slate-900 text-white font-semibold">
                        Confirm & Generate Assessment Codes
                    </button>
                </form>
            )}

            {/* Crates & Item Codes Register */}
            {qarps?.crates?.length > 0 && (
                <div className="space-y-3">
                    <div className="text-xs font-bold text-slate-800">
                        Crate & Assessment Code Register ({qarps.declaredTotalPieces} items across {qarps.declaredTotalCrates} crates)
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {qarps.crates.map((c) => {
                            const crateItems = qarps.items.filter((i) => i.crateNumber === c.crateNumber);
                            return (
                                <div key={c.crateNumber} className="border rounded-lg p-3 bg-slate-50 space-y-2 text-xs">
                                    <div className="flex items-center justify-between">
                                        <span className="font-bold text-slate-900">{c.crateCode} ({c.allocatedQuantity} pcs)</span>
                                        {role === 'vendor' && bulkEligible && !c.bulkPackedImmutable && (
                                            <button
                                                onClick={() => handleBulkCrate(c.crateNumber)}
                                                className="px-2 py-1 rounded bg-indigo-600 text-white font-semibold"
                                            >
                                                Crate Packed (Bulk)
                                            </button>
                                        )}
                                    </div>
                                    <div className="max-h-40 overflow-y-auto space-y-1">
                                        {crateItems.map((it) => (
                                            <div key={it.assessmentCode} className="flex items-center justify-between bg-white px-2 py-1 rounded border">
                                                <span>
                                                    <strong>{it.assessmentCode}</strong>
                                                    {it.replacementCode && <span className="ml-1 text-indigo-700 font-semibold">→ {it.replacementCode}</span>}
                                                </span>
                                                <div className="flex items-center gap-1.5">
                                                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-semibold">{it.packingStatus}</span>
                                                    {role === 'vendor' && it.packingStatus === 'PENDING' && (
                                                        <>
                                                            <button onClick={() => handlePackItem(it.assessmentCode)} className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px]">
                                                                Item Packed
                                                            </button>
                                                            <button onClick={() => handleReportMissing(it.assessmentCode)} className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px]">
                                                                Missing
                                                            </button>
                                                        </>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Vendor 4 + 1 Packing Completion & Shipping 1 */}
            {role === 'vendor' && qarps?.items?.length > 0 && !qarps?.packingCompletedAt && (
                <div className="border rounded-lg p-4 bg-amber-50/60 space-y-3 text-xs">
                    <div className="font-bold text-slate-900">Pre-Dispatch Evidence (4 Selected Photos + 1 Mandatory Whole-Lot Photo)</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input type="text" placeholder="Photo 1: Vulnerable Area 1 URL" value={photos.vulnerableArea1Url} onChange={(e) => setPhotos({ ...photos, vulnerableArea1Url: e.target.value })} className="px-2.5 py-1.5 border rounded bg-white" />
                        <input type="text" placeholder="Photo 2: Vulnerable Area 2 URL" value={photos.vulnerableArea2Url} onChange={(e) => setPhotos({ ...photos, vulnerableArea2Url: e.target.value })} className="px-2.5 py-1.5 border rounded bg-white" />
                        <input type="text" placeholder="Photo 3: First Product in First Crate URL" value={photos.firstProductFirstCrateUrl} onChange={(e) => setPhotos({ ...photos, firstProductFirstCrateUrl: e.target.value })} className="px-2.5 py-1.5 border rounded bg-white" />
                        <input type="text" placeholder="Photo 4: Last Product in Last Crate URL" value={photos.lastProductLastCrateUrl} onChange={(e) => setPhotos({ ...photos, lastProductLastCrateUrl: e.target.value })} className="px-2.5 py-1.5 border rounded bg-white" />
                    </div>
                    <button onClick={() => setShowWholeLotPopup(true)} className="px-4 py-2 rounded bg-slate-900 text-white font-semibold">
                        Packing Completed (Upload Whole-Lot Photo)
                    </button>
                </div>
            )}

            {role === 'vendor' && qarps?.packingCompletedAt && qarps?.shipping1?.status === 'PACKING_COMPLETED' && (
                <button
                    onClick={async () => {
                        const res = await updateVendorQarpsShipping1(orderId, { status: 'DISPATCHED' });
                        setQarps(res?.data?.qarps);
                        toast.success('Marked Dispatched (Shipping 1).');
                    }}
                    className="px-4 py-2 rounded bg-indigo-600 text-white text-xs font-semibold"
                >
                    Mark Handed to Carrier / Dispatched (Shipping 1)
                </button>
            )}

            {/* Buyer 7-Day Return / Replacement Form */}
            {role === 'buyer' && (
                <div className="border rounded-lg p-4 bg-slate-50 space-y-2 text-xs">
                    <h4 className="font-bold text-slate-900">Return / Replacement</h4>
                    <p role="status">{returnEligibility?.message || 'Return eligibility could not be loaded. Refresh QARPS to check availability.'}</p>
                    {returnEligibility?.deadlineAt && <p>Return deadline: {new Intl.DateTimeFormat('en-IN', {
                        dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
                    }).format(new Date(returnEligibility.deadlineAt))} IST</p>}
                </div>
            )}
            {role === 'buyer' && returnEligibility?.canRequest && (
                <form onSubmit={handleBuyerReturn} className="border rounded-lg p-4 bg-slate-50 space-y-2 text-xs">
                    <div className="font-bold text-slate-900">7-Calendar-Day Return / Replacement Request (ZIP Video Evidence)</div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <select value={returnForm.scope} onChange={(e) => setReturnForm({ ...returnForm, scope: e.target.value })} className="px-2.5 py-1.5 border rounded bg-white">
                            <option value="ITEM">Single Item</option>
                            <option value="MULTI_ITEM">Multiple Items</option>
                            <option value="CRATE">Entire Crate</option>
                            <option value="WHOLE_ORDER">Whole Order</option>
                        </select>
                        <select value={returnForm.reasonCategory} onChange={(e) => setReturnForm({ ...returnForm, reasonCategory: e.target.value })} className="px-2.5 py-1.5 border rounded bg-white">
                            <option value="DAMAGED_DEFECTIVE">Damaged / Defective</option>
                            <option value="DUPLICATE_STICKERS">Duplicate / Multiple Stickers</option>
                            <option value="ID_MISMATCH">ID Mismatch</option>
                            <option value="GOOD_PRODUCT_VOLUNTARY">Voluntary Return (Good Product)</option>
                        </select>
                        <select value={returnForm.requestType} onChange={(e) => setReturnForm({ ...returnForm, requestType: e.target.value })} className="px-2.5 py-1.5 border rounded bg-white">
                            <option value="RETURN">Return & Refund</option>
                            <option value="REPLACEMENT">Replacement (Shipping 2)</option>
                        </select>
                    </div>
                    <input
                        type="text"
                        placeholder="Affected Assessment Codes (comma-separated, e.g. QNT-CRT1-01, QNT-CRT1-02)"
                        value={returnForm.affectedCodesText}
                        onChange={(e) => setReturnForm({ ...returnForm, affectedCodesText: e.target.value })}
                        className="w-full px-2.5 py-1.5 border rounded bg-white"
                        required={returnForm.scope !== 'WHOLE_ORDER'}
                    />
                    <input
                        type="text"
                        placeholder="Evidence ZIP File URL"
                        value={returnForm.evidenceZipUrl}
                        onChange={(e) => setReturnForm({ ...returnForm, evidenceZipUrl: e.target.value })}
                        className="w-full px-2.5 py-1.5 border rounded bg-white"
                    />
                    <textarea
                        rows={2}
                        placeholder="Describe issue..."
                        value={returnForm.reasonDetails}
                        onChange={(e) => setReturnForm({ ...returnForm, reasonDetails: e.target.value })}
                        className="w-full px-2.5 py-1.5 border rounded bg-white"
                        required
                    />
                    <button type="submit" className="px-4 py-2 rounded bg-amber-600 text-white font-semibold">
                        Submit Return / Replacement Request
                    </button>
                </form>
            )}

            {/* Embedded Dispute Window & Chat (Inside Order Page — Mandatory Rule) */}
            <div className="border-t pt-4 space-y-3">
                <div className="font-bold text-sm text-slate-900">Embedded Order Dispute Window & Chat</div>
                <form onSubmit={handleOpenDispute} className="flex flex-wrap gap-2 text-xs">
                    <input
                        type="text"
                        placeholder="Open a QARPS dispute inside this order..."
                        value={disputeReason}
                        onChange={(e) => setDisputeReason(e.target.value)}
                        className="flex-1 min-w-[220px] px-3 py-2 border rounded"
                        required
                    />
                    <button type="submit" className="px-4 py-2 rounded bg-rose-600 text-white font-semibold">
                        Open Order Dispute
                    </button>
                </form>

                {(qarps?.disputes || []).map((d) => {
                    const pill = d.assignedPersonnel?.pillColor || 'grey';
                    const myDue = role === 'vendor' ? d.billing?.sellerDueInr : d.billing?.buyerDueInr;
                    const myPaid = role === 'vendor' ? d.billing?.sellerPaymentStatus : d.billing?.buyerPaymentStatus;
                    return (
                        <div key={d._id} className="border rounded-lg p-4 space-y-3 bg-slate-50 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                    <strong>{d.disputeNumber}</strong>
                                    <span className="px-2 py-0.5 rounded bg-white border font-semibold">{d.prioritySlot}</span>
                                    <span className={`px-2.5 py-0.5 rounded-full border font-semibold ${PILL_CLASS[pill] || PILL_CLASS.grey}`}>
                                        PLE Personnel: {d.assignedPersonnel?.name || 'Unassigned'} ({pill})
                                    </span>
                                </div>
                                <span className="font-semibold">{d.status}</span>
                            </div>

                            <div className="bg-white p-2.5 rounded border flex flex-wrap items-center justify-between gap-2">
                                <span>
                                    Daily Dispute Fee (₹10/day): <strong>₹{myDue || 0}</strong> ({myPaid || 'UNPAID'}) · Days: {d.billing?.chargeableDays || 0}
                                </span>
                                {myDue > 0 && myPaid !== 'PAID' && (
                                    <button onClick={() => handlePayDispute(d._id, myDue)} className="px-3 py-1 rounded bg-emerald-600 text-white font-semibold">
                                        Pay ₹{myDue}
                                    </button>
                                )}
                            </div>

                            <div className="max-h-40 overflow-y-auto bg-white p-2.5 rounded border space-y-1.5">
                                {(d.messages || []).map((m, idx) => (
                                    <div key={idx} className={m.isSystemNotice ? 'text-indigo-700 font-medium' : 'text-slate-800'}>
                                        <strong>[{m.senderRole}] {m.senderName}:</strong> {m.text}
                                    </div>
                                ))}
                            </div>

                            <div className="flex flex-wrap gap-2">
                                <input
                                    type="text"
                                    placeholder="Message inside order dispute..."
                                    value={chatText[d._id] || ''}
                                    onChange={(e) => setChatText({ ...chatText, [d._id]: e.target.value })}
                                    className="flex-1 px-2.5 py-1.5 border rounded bg-white"
                                />
                                <button onClick={() => handleSendChat(d._id)} className="px-3 py-1.5 rounded bg-slate-900 text-white font-semibold">
                                    Send
                                </button>
                                <input
                                    type="text"
                                    placeholder="Propose resolution nudge..."
                                    value={nudgeText[d._id] || ''}
                                    onChange={(e) => setNudgeText({ ...nudgeText, [d._id]: e.target.value })}
                                    className="flex-1 px-2.5 py-1.5 border rounded bg-white"
                                />
                                <button onClick={() => handleIssueNudge(d._id)} className="px-3 py-1.5 rounded bg-amber-600 text-white font-semibold">
                                    Send Nudge
                                </button>
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* Mandatory Whole-Lot Photo Pop-up */}
            {showWholeLotPopup && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
                    <form onSubmit={handleCompletePacking} className="bg-white rounded-xl max-w-md w-full p-5 space-y-3 text-xs">
                        <h4 className="text-sm font-bold text-slate-900">Mandatory Final Whole-Lot Photograph</h4>
                        <p className="text-slate-600">
                            Upload a photograph of the entire packed lot showing all {qarps?.declaredTotalCrates || 0} crates together before completing packing.
                        </p>
                        <input
                            type="text"
                            placeholder="Whole-Lot Photo URL"
                            value={photos.wholeLotPhotoUrl}
                            onChange={(e) => setPhotos({ ...photos, wholeLotPhotoUrl: e.target.value })}
                            className="w-full px-3 py-2 border rounded"
                            required
                        />
                        <div className="flex justify-end gap-2">
                            <button type="button" onClick={() => setShowWholeLotPopup(false)} className="px-3 py-1.5 rounded border">
                                Cancel
                            </button>
                            <button type="submit" className="px-4 py-1.5 rounded bg-slate-900 text-white font-semibold">
                                Submit 4+1 Photos & Publish Register
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
}
