import React, { useEffect, useState } from 'react';
import { FiShield, FiClock, FiUpload, FiAlertTriangle, FiRefreshCw } from 'react-icons/fi';
import toast from 'react-hot-toast';
import {
  getSellerB2cReturns,
  uploadB2cPreDispatchEvidence,
  confirmSellerB2cReturnReceipt,
  submitSellerB2cDispute,
} from '../../../../shared/services/b2cReturnService';

const formatRemaining = (deadline) => {
  if (!deadline) return 'N/A';
  const diff = new Date(deadline).getTime() - Date.now();
  if (diff <= 0) return 'Expired';
  const hrs = Math.floor(diff / (1000 * 60 * 60));
  const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  return `${hrs}h ${mins}m remaining`;
};

const B2cReturnsAndEvidence = () => {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);

  // Pre-dispatch ZIP upload form
  const [orderId, setOrderId] = useState('');
  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [zipFileUrl, setZipFileUrl] = useState('');
  const [zipFileName, setZipFileName] = useState('pre-dispatch-evidence.zip');

  // 32h Dispute form
  const [disputeTargetId, setDisputeTargetId] = useState(null);
  const [disputeReason, setDisputeReason] = useState('');
  const [discrepancyDescription, setDiscrepancyDescription] = useState('');
  const [freshPhotos, setFreshPhotos] = useState([]);
  const [freshVideos, setFreshVideos] = useState([]);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await getSellerB2cReturns();
      const data = res?.data?.data || res?.data || {};
      setRequests(data.requests || []);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to load B2C returns');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleUploadZip = async (e) => {
    e.preventDefault();
    if (!orderId.trim() || !productId.trim() || !zipFileUrl.trim()) {
      return toast.error('Order ID, Product ID, and ZIP file are mandatory.');
    }
    try {
      await uploadB2cPreDispatchEvidence(orderId.trim(), {
        productId: productId.trim(),
        quantity: Number(quantity) || 1,
        zipFileUrl: zipFileUrl.trim(),
        zipFileName: zipFileName.trim(),
      });
      toast.success('Pre-dispatch ZIP evidence saved.');
      setZipFileUrl('');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to upload pre-dispatch ZIP');
    }
  };

  const handleConfirmReceipt = async (requestId) => {
    try {
      await confirmSellerB2cReturnReceipt(requestId, {});
      toast.success('Return receipt confirmed. 32-hour dispute window activated.');
      await loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to confirm receipt');
    }
  };

  const handleRaiseDispute = async (requestId) => {
    if (!disputeReason.trim() || !discrepancyDescription.trim() || freshPhotos.length === 0) {
      return toast.error('Dispute reason, discrepancy description, and fresh photographs are mandatory.');
    }
    try {
      await submitSellerB2cDispute(requestId, {
        disputeReason: disputeReason.trim(),
        discrepancyDescription: discrepancyDescription.trim(),
        freshPhotos,
        freshVideos,
      });
      toast.success('Seller dispute submitted for PLE internal review.');
      setDisputeTargetId(null);
      setDisputeReason('');
      setDiscrepancyDescription('');
      setFreshPhotos([]);
      setFreshVideos([]);
      await loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to submit seller dispute');
      await loadData();
    }
  };

  const handleFiles = (files, setter) => {
    Array.from(files || []).forEach((f) => {
      const reader = new FileReader();
      reader.onload = () => setter((prev) => [...prev, String(reader.result || '')]);
      reader.readAsDataURL(f);
    });
  };

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">B2C Returns &amp; Pre-Dispatch Evidence</h1>
          <p className="text-sm text-slate-600 mt-1">
            Upload mandatory pre-dispatch ZIP evidence before shipping B2C orders, confirm return receipts, and raise 32-hour disputes with fresh evidence.
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 text-sm font-medium hover:bg-slate-50"
        >
          <FiRefreshCw className="w-4 h-4" />
          Refresh
        </button>
      </div>

      {/* Mandatory Pre-Dispatch ZIP Upload */}
      <form onSubmit={handleUploadZip} className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-sm">
        <div className="flex items-center gap-2 text-base font-semibold text-slate-900">
          <FiShield className="w-5 h-5 text-indigo-600" />
          Mandatory Pre-Dispatch ZIP Evidence (Photos &amp; Videos)
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <input
            type="text"
            value={orderId}
            onChange={(e) => setOrderId(e.target.value)}
            placeholder="Order Mongo ID"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            required
          />
          <input
            type="text"
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
            placeholder="Product Mongo ID"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            required
          />
          <input
            type="number"
            min={1}
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            placeholder="Quantity"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="text"
            value={zipFileUrl}
            onChange={(e) => setZipFileUrl(e.target.value)}
            placeholder="Pre-Dispatch ZIP URL"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            required
          />
        </div>
        <div className="flex items-center justify-between gap-4">
          <input
            type="file"
            accept=".zip"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setZipFileName(f.name);
              const reader = new FileReader();
              reader.onload = () => setZipFileUrl(String(reader.result || ''));
              reader.readAsDataURL(f);
            }}
            className="text-xs"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700"
          >
            <FiUpload className="w-4 h-4" />
            Save Pre-Dispatch ZIP
          </button>
        </div>
      </form>

      {/* B2C Return Requests & 32-Hour Dispute Window */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">B2C Return Requests &amp; 32-Hour Dispute Window</h2>
        {loading ? (
          <div className="py-8 text-center text-sm text-slate-500">Loading B2C return requests...</div>
        ) : requests.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500">No B2C return requests assigned yet.</div>
        ) : (
          <div className="space-y-4">
            {requests.map((req) => {
              const canConfirmReceipt = ['PLE_APPROVED', 'RETURN_IN_TRANSIT', 'SELLER_RECEIPT_PENDING'].includes(req.finalStatus);
              const canRaiseDispute =
                req.finalStatus === 'SELLER_DISPUTE_WINDOW_ACTIVE' &&
                req.sellerDisputeStatus === 'NOT_SUBMITTED' &&
                new Date(req.sellerDisputeDeadline).getTime() > Date.now();

              return (
                <div key={req._id} className="rounded-xl border border-slate-200 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-slate-900">
                      {req.requestId} — {req.productName} ({req.requestType})
                    </div>
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700">
                      {req.finalStatus}
                    </span>
                  </div>

                  <div className="text-xs text-slate-600 flex flex-wrap gap-4">
                    <span>Order: <strong>{req.orderNumber}</strong></span>
                    <span>Customer Reason: <strong>{req.reason}</strong></span>
                    {req.sellerReceivedAt && (
                      <span>Received: <strong>{new Date(req.sellerReceivedAt).toLocaleString()}</strong></span>
                    )}
                    {req.sellerDisputeDeadline && req.finalStatus === 'SELLER_DISPUTE_WINDOW_ACTIVE' && (
                      <span className="inline-flex items-center gap-1 text-orange-700 font-semibold">
                        <FiClock className="w-3.5 h-3.5" />
                        32h Window: {formatRemaining(req.sellerDisputeDeadline)}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {canConfirmReceipt && (
                      <button
                        type="button"
                        onClick={() => handleConfirmReceipt(req.requestId)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                      >
                        Confirm Returned Product Receipt (Starts 32h Timer)
                      </button>
                    )}

                    {canRaiseDispute && (
                      <button
                        type="button"
                        onClick={() => setDisputeTargetId(disputeTargetId === req.requestId ? null : req.requestId)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-600 text-white text-xs font-semibold hover:bg-orange-700"
                      >
                        <FiAlertTriangle className="w-3.5 h-3.5" />
                        Raise Dispute
                      </button>
                    )}
                  </div>

                  {disputeTargetId === req.requestId && (
                    <div className="rounded-xl bg-orange-50 border border-orange-200 p-4 space-y-3">
                      <div className="text-xs font-bold text-orange-900">
                        Raise 32-Hour Seller Dispute (Fresh Evidence Required)
                      </div>
                      <input
                        type="text"
                        value={disputeReason}
                        onChange={(e) => setDisputeReason(e.target.value)}
                        placeholder="Dispute reason (e.g. Wrong product returned / Serial mismatch)"
                        className="w-full rounded-lg border border-orange-300 px-3 py-1.5 text-xs bg-white"
                      />
                      <textarea
                        value={discrepancyDescription}
                        onChange={(e) => setDiscrepancyDescription(e.target.value)}
                        placeholder="Describe exact discrepancy between dispatched item and returned item..."
                        rows={2}
                        className="w-full rounded-lg border border-orange-300 px-3 py-1.5 text-xs bg-white"
                      />
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                        <div>
                          <div className="font-semibold text-orange-900 mb-1">Fresh Photographs (Mandatory)</div>
                          <input type="file" accept="image/*" multiple onChange={(e) => handleFiles(e.target.files, setFreshPhotos)} />
                        </div>
                        <div>
                          <div className="font-semibold text-orange-900 mb-1">Fresh Videos (Optional)</div>
                          <input type="file" accept="video/*" multiple onChange={(e) => handleFiles(e.target.files, setFreshVideos)} />
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleRaiseDispute(req.requestId)}
                          className="px-4 py-1.5 rounded-lg bg-orange-600 text-white text-xs font-semibold hover:bg-orange-700"
                        >
                          Submit Seller Dispute
                        </button>
                        <button
                          type="button"
                          onClick={() => setDisputeTargetId(null)}
                          className="px-3 py-1.5 rounded-lg border border-orange-300 text-xs text-orange-900"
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

export default B2cReturnsAndEvidence;
