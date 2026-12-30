import React, { useEffect, useState } from 'react';
import { FiRotateCcw, FiCheckCircle, FiUpload, FiClock } from 'react-icons/fi';
import toast from 'react-hot-toast';
import {
  getCustomerB2cEligibility,
  submitCustomerB2cReturn,
} from '../../../shared/services/b2cReturnService';

const B2cReturnSection = ({ order }) => {
  const [eligibility, setEligibility] = useState(null);
  const [loading, setLoading] = useState(true);
  const [openForm, setOpenForm] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);
  const [requestType, setRequestType] = useState(''); // Must NOT auto-select
  const [reason, setReason] = useState('');
  const [description, setDescription] = useState('');
  const [additionalInfo, setAdditionalInfo] = useState('');
  const [photoUrls, setPhotoUrls] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [confirmationMsg, setConfirmationMsg] = useState('');

  const loadEligibility = async () => {
    if (!order?._id || order.orderType === 'b2b') {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await getCustomerB2cEligibility(order._id);
      const data = res?.data?.data || res?.data || res || {};
      setEligibility(data);
    } catch {
      setEligibility(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEligibility();
  }, [order?._id, order?.status]);

  if (!order || order.orderType === 'b2b' || loading || !eligibility) return null;

  const handlePhotoFiles = (files) => {
    Array.from(files || []).forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        setPhotoUrls((prev) => [...prev, String(reader.result || '')]);
      };
      reader.readAsDataURL(file);
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedItem) return toast.error('Select a product.');
    if (!requestType) return toast.error('Please select Return or Replacement.');
    if (!reason.trim() || !description.trim()) return toast.error('Reason and description are required.');
    if (photoUrls.length === 0) return toast.error('Please upload at least one photograph.');

    setSubmitting(true);
    try {
      const res = await submitCustomerB2cReturn(order._id, {
        productId: selectedItem.productId,
        orderItemId: selectedItem.orderItemId,
        requestType,
        reason: reason.trim(),
        description: description.trim(),
        additionalInfo: additionalInfo.trim(),
        photographs: photoUrls,
      });
      const payload = res?.data?.data || res?.data || {};
      setConfirmationMsg(
        payload.confirmationMessage ||
          'Your request has been submitted successfully. PLE Support will examine the submitted evidence and communicate its decision within 12 hours after receiving the required evidence.'
      );
      setOpenForm(false);
      setRequestType('');
      setReason('');
      setDescription('');
      setPhotoUrls([]);
      await loadEligibility();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to submit return/replacement request');
    } finally {
      setSubmitting(false);
    }
  };

  const existingRequests = eligibility.existingRequests || [];

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">B2C Return, Refund &amp; Replacement</h3>
          {eligibility.returnDeadline && (
            <p className="text-xs text-slate-600 mt-0.5">
              7-Calendar-Day Return Deadline (from delivery):{' '}
              <strong>{new Date(eligibility.returnDeadline).toLocaleString()}</strong>
            </p>
          )}
        </div>
        {eligibility.eligible && (
          <button
            type="button"
            onClick={() => {
              const firstEligible = (eligibility.items || []).find((i) => i.eligible);
              setSelectedItem(firstEligible || null);
              setRequestType('');
              setOpenForm((v) => !v);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700"
          >
            <FiRotateCcw className="w-4 h-4" />
            Return or Replace
          </button>
        )}
      </div>

      {confirmationMsg && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-900 flex items-start gap-2">
          <FiCheckCircle className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          <span>{confirmationMsg}</span>
        </div>
      )}

      {openForm && selectedItem && (
        <form onSubmit={handleSubmit} className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-slate-700">
            <div>Order ID: <strong className="font-mono">{order.orderId || order._id}</strong></div>
            <div>
              Select Product:
              <select
                value={selectedItem.productId}
                onChange={(e) => {
                  const found = (eligibility.items || []).find((i) => String(i.productId) === e.target.value);
                  setSelectedItem(found || null);
                  setRequestType('');
                }}
                className="ml-2 rounded border border-slate-300 px-2 py-1 bg-white"
              >
                {(eligibility.items || []).filter((i) => i.eligible).map((item) => (
                  <option key={item.productId} value={item.productId}>
                    {item.productName} (Qty: {item.quantity})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Select Action (Not pre-selected) <span className="text-red-500">*</span>
            </label>
            <div className="flex gap-3">
              {(selectedItem.allowedOptions || []).map((opt) => (
                <label
                  key={opt}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg border cursor-pointer text-xs font-semibold ${
                    requestType === opt ? 'border-indigo-600 bg-indigo-50 text-indigo-800' : 'border-slate-300 bg-white'
                  }`}
                >
                  <input
                    type="radio"
                    name="b2cRequestType"
                    value={opt}
                    checked={requestType === opt}
                    onChange={() => setRequestType(opt)}
                  />
                  {opt === 'RETURN' ? 'Return & Refund' : 'Replacement'}
                </label>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason for request (e.g. Damaged, Wrong Item)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              required
            />
            <input
              type="text"
              value={additionalInfo}
              onChange={(e) => setAdditionalInfo(e.target.value)}
              placeholder="Additional supporting information (optional)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            />
          </div>

          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe the reported problem in detail..."
            rows={3}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            required
          />

          <div className="space-y-2">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <FiUpload className="w-4 h-4 text-indigo-600" />
              Photographs Showing Reported Problem <span className="text-red-500">*</span>
            </label>
            <input type="file" accept="image/*" multiple onChange={(e) => handlePhotoFiles(e.target.files)} className="text-xs" />
            {photoUrls.length > 0 && (
              <div className="text-xs text-emerald-700 font-medium">{photoUrls.length} photograph(s) attached.</div>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpenForm(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium">
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Submit Request'}
            </button>
          </div>
        </form>
      )}

      {existingRequests.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-700">Submitted Return / Replacement Requests</div>
          {existingRequests.map((req) => (
            <div key={req._id} className="rounded-lg border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <div className="font-bold text-slate-900">
                  {req.requestId} — {req.productName} ({req.requestType})
                </div>
                <div className="text-slate-600 mt-0.5">Reason: {req.reason}</div>
                {req.finalResponsibility && (
                  <div className="text-slate-700 mt-0.5">
                    Determination: <strong>{req.finalResponsibility}</strong>
                    {req.shippingChargeTotal > 0 ? ` • Shipping Charges: ₹${req.shippingChargeTotal}` : ''}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 font-semibold">
                  <FiClock className="w-3.5 h-3.5" />
                  {req.finalStatus}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default B2cReturnSection;
