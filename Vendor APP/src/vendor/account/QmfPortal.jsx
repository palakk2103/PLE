import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, TextInput, View } from 'react-native';
import toast from 'react-hot-toast';
import RazorpayCheckout from 'react-native-razorpay';
import { VendorShell } from '../layout/VendorShell';
import { Chips } from '../components/ui';
import { Text } from '../../kit/Text';
import { Spinner } from '../../kit/Spinner';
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
  getVendorQmfos,
  getMyDynamicBillingDashboard,
  acceptMyQmfo,
  submitMyNilQmfDeclaration,
  applyMyQmfoEmi,
  acceptMyApprovedEmi,
  submitMyBillAppeal,
  respondToMyCounteroffer,
  getMyQmfPayments,
  recordMyQmfPayment,
} from '../../modules/Vendor/services/qmfService';

const TABS = [
  { value: 'qmfos', label: 'QMFOs & Appeals' },
  { value: 'emi', label: 'EMI & History' },
  { value: 'payments', label: 'Payments' },
  { value: 'enach', label: 'e-NACH' },
  { value: 'turnover', label: 'Turnover' },
  { value: 'directors', label: 'MX-BA Auth' },
];

const TURNOVER_BANDS = [
  { value: 'BELOW_5_CR', label: 'Below ₹5 Cr / month (Standard)' },
  { value: 'FIVE_CR_AND_ABOVE', label: '₹5 Cr+ / month (High-Volume)' },
];

export function VendorQmfPortal() {
  const [tab, setTab] = useState('qmfos');
  const [loading, setLoading] = useState(true);
  const [qmfos, setQmfos] = useState([]);
  const [salesDash, setSalesDash] = useState(null);
  const [payments, setPayments] = useState([]);
  const [mandate, setMandate] = useState(null);
  const [turnover, setTurnover] = useState(null);
  const [selectedBand, setSelectedBand] = useState('');
  const [directors, setDirectors] = useState([]);
  const [principals, setPrincipals] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [selectedRepId, setSelectedRepId] = useState('');

  // Forms & Modals
  const [enachForm, setEnachForm] = useState({ bankName: '', accountNumberLast4: '', ifscCode: '', representativeRecordId: '' });
  const [emiModalQmfo, setEmiModalQmfo] = useState(null);
  const [emiForm, setEmiForm] = useState({ durationMonths: 3, scrolled: false, agreed: false });
  const [appealModalQmfo, setAppealModalQmfo] = useState(null);
  const [appealForm, setAppealForm] = useState({ requestedReductionAmount: '', reason: '' });
  const [payModal, setPayModal] = useState(null);
  const [payForm, setPayForm] = useState({ instalmentNumber: '', amount: '', paymentMethod: 'UPI', providerRef: '' });
  const [dirForm, setDirForm] = useState({ fullName: '', designation: 'Director', email: '', phone: '', din: '' });
  const [otpMap, setOtpMap] = useState({});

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
      const m = mRes?.data?.mandate || null;
      setMandate(m);
      if (m?.uploadedBankAccounts?.length > 0 && !enachForm.accountNumberLast4) {
        const pref = m.uploadedBankAccounts.find((b) => b.isPreferred) || m.uploadedBankAccounts[0];
        if (pref) {
          setEnachForm((prev) => ({
            ...prev,
            bankName: pref.bankName || '',
            accountNumberLast4: pref.accountNumberLast4 || '',
            ifscCode: pref.ifscCode || '',
          }));
        }
      }
      const t = tRes?.data || null;
      setTurnover(t);
      setSelectedBand(t?.declaredMonthlyTurnoverBand || '');
      const dirs = dRes?.data?.directors || [];
      setDirectors(dirs);
      const prin = pRes?.data?.principals || [];
      setPrincipals(prin);
      setAuditLogs(aRes?.data?.logs || []);
      setSalesDash(sdRes?.data || null);
      setPayments(payRes?.data?.payments || []);
      const firstActive = prin.find((p) => p.status === 'ACTIVE') || dirs.find((d) => d.status === 'ACTIVE');
      if (firstActive && !selectedRepId) {
        setSelectedRepId(firstActive._id);
        setEnachForm((prev) => (prev.representativeRecordId ? prev : { ...prev, representativeRecordId: firstActive._id }));
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to load QMF & e-NACH data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const repId = selectedRepId || principals[0]?._id || '';

  const handleAcceptQmfo = async (q) => {
    if (!repId) return toast.error('Select an Authorised Representative (MX-BA) first.');
    try {
      await acceptMyQmfo(q._id, repId);
      toast.success('QMFO accepted.');
      loadAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to accept QMFO.');
    }
  };

  const handleNilDeclaration = async (q) => {
    if (!repId) return toast.error('Select an Authorised Representative (MX-BA) first.');
    try {
      await submitMyNilQmfDeclaration(q._id, repId);
      toast.success('NIL QMF Declaration submitted.');
      loadAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to submit NIL declaration.');
    }
  };

  const handleApplyEmi = async () => {
    if (!repId) return toast.error('Select an Authorised Representative (MX-BA).');
    if (!emiForm.scrolled || !emiForm.agreed) return toast.error('Scroll through the term sheet and agree to the terms.');
    try {
      await applyMyQmfoEmi(emiModalQmfo._id, {
        durationMonths: emiForm.durationMonths,
        termSheetScrolledToBottom: true,
        acceptTerms: true,
        representativeRecordId: repId,
      });
      toast.success('EMI application submitted for PLE Accounts approval.');
      setEmiModalQmfo(null);
      loadAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to apply for EMI.');
    }
  };

  const handleAcceptApprovedEmi = async (q) => {
    if (!repId) return toast.error('Select an Authorised Representative (MX-BA).');
    try {
      await acceptMyApprovedEmi(q._id, repId);
      toast.success('Approved EMI agreement activated.');
      loadAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to accept EMI.');
    }
  };

  const handleAppealSubmit = async () => {
    if (!repId) return toast.error('Select an Authorised Representative (MX-BA).');
    try {
      await submitMyBillAppeal(appealModalQmfo._id, {
        requestedReductionAmount: Number(appealForm.requestedReductionAmount || 0),
        reason: appealForm.reason,
        representativeRecordId: repId,
      });
      toast.success('Appeal submitted. Original QMFO remains ACTIVE.');
      setAppealModalQmfo(null);
      loadAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to submit appeal.');
    }
  };

  const handleCounteroffer = async (q, accept) => {
    if (!repId) return toast.error('Select an Authorised Representative (MX-BA).');
    try {
      await respondToMyCounteroffer(q._id, { accept, representativeRecordId: repId });
      toast.success(accept ? 'Counteroffer accepted! Revised QMFO is ACTIVE.' : 'Counteroffer rejected.');
      loadAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to respond to counteroffer.');
    }
  };

  const handlePaySubmit = async () => {
    if (!repId) return toast.error('Select an Authorised Representative (MX-BA).');
    try {
      await recordMyQmfPayment({
        qmfoId: payModal._id,
        instalmentNumber: payForm.instalmentNumber ? Number(payForm.instalmentNumber) : undefined,
        amount: Number(payForm.amount || 0),
        paymentMethod: payForm.paymentMethod,
        providerRef: payForm.providerRef,
        representativeRecordId: repId,
      });
      toast.success('Payment recorded.');
      setPayModal(null);
      loadAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Payment failed.');
    }
  };

  const handleEnachSetup = async () => {
    const activeRep = enachForm.representativeRecordId || repId;
    if (!activeRep && principals.length > 0) return toast.error('Select an Authorised Representative (MX-BA).');
    try {
      const res = await setupVendorEnachMandate({
        bankName: enachForm.bankName,
        accountNumberLast4: enachForm.accountNumberLast4,
        ifscCode: enachForm.ifscCode,
        representativeRecordId: activeRep || undefined,
      });
      const m = res?.data?.mandate;
      setMandate(m);
      if (m?.razorpayCheckout?.orderId && m?.razorpayCheckout?.key && RazorpayCheckout?.open) {
        try {
          const rzpRes = await RazorpayCheckout.open({
            key: m.razorpayCheckout.key,
            order_id: m.razorpayCheckout.orderId,
            customer_id: m.razorpayCheckout.customerId,
            name: 'PLE eStore',
            description: 'e-NACH Mandate Authorisation',
          });
          await verifyVendorEnachMandate({
            razorpay_order_id: rzpRes.razorpay_order_id,
            razorpay_payment_id: rzpRes.razorpay_payment_id,
            razorpay_signature: rzpRes.razorpay_signature,
          });
          toast.success('Razorpay e-NACH mandate activated!');
        } catch {
          toast.error('Razorpay checkout cancelled or failed.');
        }
      } else {
        toast.success('e-NACH mandate setup initiated.');
      }
      loadAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to initiate e-NACH setup.');
    }
  };

  const handleSaveTurnover = async () => {
    if (!selectedBand) return;
    try {
      await declareVendorTurnover(selectedBand);
      toast.success('Turnover classification saved.');
      loadAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to save turnover.');
    }
  };

  const handleAddDirector = async () => {
    if (!repId && directors.some((d) => d.status === 'ACTIVE')) {
      return toast.error('Select an acting representative first.');
    }
    try {
      await addLinkedDirector({ ...dirForm, initiatorRecordId: repId });
      toast.success('OTP sent to representative email.');
      setDirForm({ fullName: '', designation: 'Director', email: '', phone: '', din: '' });
      loadAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to add representative.');
    }
  };

  const handleVerifyOtp = async (recordId) => {
    try {
      await verifyDirectorOtp(recordId, otpMap[recordId] || '');
      toast.success('Representative verified & activated with MX-BA ID!');
      loadAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'OTP verification failed.');
    }
  };

  return (
    <VendorShell title="QMF Billing & e-NACH" back>
      <View className="flex-row items-center justify-between">
        <View>
          <Text className="text-xl font-bold text-gray-900 dark:text-white">QMF Billing & e-NACH</Text>
          <Text className="text-xs text-gray-500 dark:text-gray-400">QMFOs, EMI, Appeals, e-NACH & MX-BA Authorisation</Text>
        </View>
        <Pressable onPress={loadAll} className="px-3 py-1.5 rounded-lg bg-slate-900">
          <Text className="text-xs font-semibold text-white">Refresh</Text>
        </Pressable>
      </View>

      <Chips options={TABS} value={tab} onChange={setTab} />

      {/* Global Acting Authorised Representative (MX-BA) Bar */}
      <View className="bg-indigo-50 border border-indigo-200 rounded-xl p-3 space-y-2">
        <Text className="text-xs font-bold text-indigo-950">Acting Authorised Representative (MX-BA)</Text>
        {principals.length === 0 ? (
          <Text className="text-xs text-indigo-800">No active MX-BA representative found. Add & verify one under MX-BA Auth.</Text>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View className="flex-row gap-2">
              {principals.map((p) => {
                const active = selectedRepId === p._id;
                return (
                  <Pressable
                    key={p._id}
                    onPress={() => setSelectedRepId(p._id)}
                    className={`px-3 py-1.5 rounded-lg border ${active ? 'bg-indigo-600 border-indigo-600' : 'bg-white border-indigo-200'}`}
                  >
                    <Text className={`text-xs font-semibold ${active ? 'text-white' : 'text-indigo-950'}`}>
                      {p.fullName} ({p.mxBaId || 'MX-BA'})
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        )}
      </View>

      {loading ? (
        <View className="py-10 items-center"><Spinner /></View>
      ) : (
        <View className="space-y-4 pb-8">
          {tab === 'qmfos' && (
            <>
              {salesDash?.salesBreakdown && (
                <View className="bg-white dark:bg-[#1A1A1A] rounded-xl p-4 border border-gray-200 dark:border-white/10 space-y-2">
                  <Text className="text-sm font-bold text-gray-900 dark:text-white">Sales & Pending Earnings</Text>
                  <View className="flex-row flex-wrap gap-2">
                    <View className="p-2 rounded bg-emerald-50 border border-emerald-200">
                      <Text className="text-[10px] text-emerald-700">Completed Eligible</Text>
                      <Text className="text-xs font-bold text-emerald-950">₹{Number(salesDash.salesBreakdown.completedEligibleSales || 0).toLocaleString('en-IN')}</Text>
                    </View>
                    <View className="p-2 rounded bg-amber-50 border border-amber-200">
                      <Text className="text-[10px] text-amber-700">Pending Earnings</Text>
                      <Text className="text-xs font-bold text-amber-950">₹{Number(salesDash.salesBreakdown.pendingEarnings || 0).toLocaleString('en-IN')}</Text>
                    </View>
                    <View className="p-2 rounded bg-slate-50 border border-slate-200">
                      <Text className="text-[10px] text-slate-600">Return (7d) / Packing / Transit</Text>
                      <Text className="text-xs font-bold text-slate-900">
                        ₹{Number(salesDash.salesBreakdown.salesUnderReturnPeriod || 0).toLocaleString('en-IN')} / ₹{Number(salesDash.salesBreakdown.packingOrders || 0).toLocaleString('en-IN')} / ₹{Number(salesDash.salesBreakdown.ordersInTransit || 0).toLocaleString('en-IN')}
                      </Text>
                    </View>
                  </View>
                </View>
              )}

              {qmfos.length === 0 ? (
                <Text className="text-sm text-gray-500 text-center py-6">No Consolidated QMFOs issued yet.</Text>
              ) : (
                qmfos.map((q) => {
                  const isMuted = q.isMuted || ['MUTED', 'SUPERSEDED'].includes(q.status);
                  const latestAppeal = q.disputes?.[q.disputes.length - 1];
                  const hasCounteroffer = latestAppeal?.counterofferStatus === 'AWAITING_VENDOR';
                  const emiStatus = q.instalmentPlan?.emiApplication?.status;
                  return (
                    <View key={q._id} className="bg-white dark:bg-[#1A1A1A] rounded-xl p-4 border border-gray-200 dark:border-white/10 space-y-2">
                      <View className="flex-row justify-between items-center">
                        <Text className="text-sm font-bold text-gray-900 dark:text-white">{q.qmfoNumber} (v{q.version || 1})</Text>
                        <Text className="text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-800">{q.status}</Text>
                      </View>
                      <Text className="text-xs text-gray-500">Period: {q.billingPeriod} · Total: ₹{Number(q.totalAmount).toLocaleString('en-IN')}</Text>

                      {hasCounteroffer && (
                        <View className="p-2.5 rounded bg-amber-50 border border-amber-300 space-y-2">
                          <Text className="text-xs font-bold text-amber-950">
                            PLE Counteroffer: ₹{Number(latestAppeal.counterofferAmount).toLocaleString('en-IN')} (Original stays ACTIVE until accepted)
                          </Text>
                          <View className="flex-row gap-2">
                            <Pressable onPress={() => handleCounteroffer(q, true)} className="px-3 py-1.5 rounded bg-emerald-600">
                              <Text className="text-xs font-semibold text-white">Accept Counteroffer</Text>
                            </Pressable>
                            <Pressable onPress={() => handleCounteroffer(q, false)} className="px-3 py-1.5 rounded bg-rose-600">
                              <Text className="text-xs font-semibold text-white">Reject</Text>
                            </Pressable>
                          </View>
                        </View>
                      )}

                      {emiStatus === 'APPROVED' && !q.instalmentPlan?.optedIn && (
                        <Pressable onPress={() => handleAcceptApprovedEmi(q)} className="px-3 py-2 rounded bg-emerald-600 self-start">
                          <Text className="text-xs font-semibold text-white">Accept Approved EMI Agreement</Text>
                        </Pressable>
                      )}

                      {!isMuted && (
                        <View className="flex-row flex-wrap gap-2 pt-1">
                          {!q.vendorAcceptedAt && !['PAID', 'CANCELLED'].includes(q.status) && (
                            <Pressable onPress={() => handleAcceptQmfo(q)} className="px-3 py-1.5 rounded bg-emerald-600">
                              <Text className="text-xs font-semibold text-white">Accept QMFO</Text>
                            </Pressable>
                          )}
                          {['AWAITING_COLLECTION', 'ADDITIONAL_INFO_REQUIRED'].includes(q.status) && (
                            <Pressable
                              onPress={() => {
                                setAppealModalQmfo(q);
                                setAppealForm({ requestedReductionAmount: '', reason: '' });
                              }}
                              className="px-3 py-1.5 rounded bg-amber-600"
                            >
                              <Text className="text-xs font-semibold text-white">Appeal Bill</Text>
                            </Pressable>
                          )}
                          {!q.instalmentPlan?.optedIn && !['PAID', 'CANCELLED'].includes(q.status) && (
                            <Pressable
                              onPress={() => {
                                setEmiModalQmfo(q);
                                setEmiForm({ durationMonths: 3, scrolled: false, agreed: false });
                              }}
                              className="px-3 py-1.5 rounded bg-indigo-600"
                            >
                              <Text className="text-xs font-semibold text-white">Apply EMI</Text>
                            </Pressable>
                          )}
                          {Number(q.totalEligibleSales || 0) <= 10500 && !q.nilDeclaration?.declared && (
                            <Pressable onPress={() => handleNilDeclaration(q)} className="px-3 py-1.5 rounded border border-slate-300">
                              <Text className="text-xs font-semibold text-slate-800">NIL QMF Declaration</Text>
                            </Pressable>
                          )}
                          {!['PAID', 'CANCELLED'].includes(q.status) && (
                            <Pressable
                              onPress={() => {
                                setPayModal(q);
                                setPayForm({ instalmentNumber: '', amount: String(q.totalAmount), paymentMethod: 'UPI', providerRef: '' });
                              }}
                              className="px-3 py-1.5 rounded bg-slate-900"
                            >
                              <Text className="text-xs font-semibold text-white">Pay</Text>
                            </Pressable>
                          )}
                        </View>
                      )}
                    </View>
                  );
                })
              )}
            </>
          )}

          {tab === 'emi' && (
            <View className="space-y-3">
              {qmfos
                .filter((q) => q.instalmentPlan?.optedIn || (q.instalmentPlan?.emiApplication?.status && q.instalmentPlan.emiApplication.status !== 'NOT_APPLIED'))
                .map((q) => (
                  <View key={q._id} className="bg-white dark:bg-[#1A1A1A] rounded-xl p-4 border border-gray-200 space-y-2">
                    <Text className="text-sm font-bold">{q.qmfoNumber} · {q.instalmentPlan?.emiApplication?.status || q.instalmentPlan?.instalmentStatus}</Text>
                    {(q.instalmentPlan?.schedule || []).map((s) => (
                      <View key={s.instalmentNumber} className="flex-row justify-between items-center border-t border-gray-100 pt-2">
                        <View>
                          <Text className="text-xs font-bold">EMI {String(s.instalmentNumber).padStart(2, '0')} · ₹{Number(s.amount).toLocaleString('en-IN')}</Text>
                          <Text className="text-[11px] text-gray-500">Due: {new Date(s.dueDate).toLocaleDateString()} · {s.status}</Text>
                        </View>
                        {s.status !== 'PAID' && (
                          <Pressable
                            onPress={() => {
                              setPayModal(q);
                              setPayForm({ instalmentNumber: String(s.instalmentNumber), amount: String(s.amount), paymentMethod: 'UPI', providerRef: '' });
                            }}
                            className="px-3 py-1 rounded bg-slate-900"
                          >
                            <Text className="text-xs text-white font-semibold">Pay</Text>
                          </Pressable>
                        )}
                      </View>
                    ))}
                  </View>
                ))}
            </View>
          )}

          {tab === 'payments' && (
            <View className="space-y-2">
              {payments.length === 0 ? (
                <Text className="text-sm text-gray-500 text-center py-6">No payments recorded yet.</Text>
              ) : (
                payments.map((p) => (
                  <View key={p._id} className="bg-white rounded-xl p-3 border border-gray-200 flex-row justify-between">
                    <View>
                      <Text className="text-xs font-bold">{p.receiptNumber || p.paymentRef}</Text>
                      <Text className="text-[11px] text-gray-500">{p.liabilityType}{p.instalmentNumber ? ` #${p.instalmentNumber}` : ''} · {p.paymentMethod}</Text>
                    </View>
                    <View className="items-end">
                      <Text className="text-xs font-bold">₹{Number(p.amount).toLocaleString('en-IN')}</Text>
                      <Text className="text-[11px] text-emerald-700">{p.status}</Text>
                    </View>
                  </View>
                ))
              )}
            </View>
          )}

          {tab === 'enach' && (
            <View className="bg-white rounded-xl p-4 border border-gray-200 space-y-3">
              <Text className="text-sm font-bold">e-NACH Collection Mandate ({mandate?.status || 'NOT_STARTED'})</Text>
              <Text className="text-xs text-indigo-800">
                Auto Mandate Limit: ₹{Number(mandate?.autoMandateLimitInr || (turnover?.category === 'HIGH_VOLUME' ? 10000000 : 2500000)).toLocaleString('en-IN')}
              </Text>
              <TextInput
                placeholder="Bank Name"
                value={enachForm.bankName}
                onChangeText={(v) => setEnachForm({ ...enachForm, bankName: v })}
                className="border rounded-lg px-3 py-2 text-sm"
              />
              <TextInput
                placeholder="Account Last 4 Digits"
                maxLength={4}
                value={enachForm.accountNumberLast4}
                onChangeText={(v) => setEnachForm({ ...enachForm, accountNumberLast4: v })}
                className="border rounded-lg px-3 py-2 text-sm"
              />
              <TextInput
                placeholder="IFSC Code"
                value={enachForm.ifscCode}
                onChangeText={(v) => setEnachForm({ ...enachForm, ifscCode: v })}
                className="border rounded-lg px-3 py-2 text-sm"
              />
              <Pressable onPress={handleEnachSetup} className="px-4 py-2.5 rounded-lg bg-slate-900 items-center">
                <Text className="text-xs font-semibold text-white">Initiate / Update e-NACH Mandate</Text>
              </Pressable>
            </View>
          )}

          {tab === 'turnover' && (
            <View className="bg-white rounded-xl p-4 border border-gray-200 space-y-3">
              <Text className="text-sm font-bold">Monthly Turnover Classification ({turnover?.category || 'UNCLASSIFIED'})</Text>
              {TURNOVER_BANDS.map((b) => (
                <Pressable
                  key={b.value}
                  onPress={() => setSelectedBand(b.value)}
                  className={`p-3 rounded-lg border ${selectedBand === b.value ? 'border-indigo-600 bg-indigo-50' : 'border-gray-200'}`}
                >
                  <Text className="text-xs font-semibold">{b.label}</Text>
                </Pressable>
              ))}
              <Pressable onPress={handleSaveTurnover} className="px-4 py-2.5 rounded-lg bg-slate-900 items-center">
                <Text className="text-xs font-semibold text-white">Save Turnover Classification</Text>
              </Pressable>
            </View>
          )}

          {tab === 'directors' && (
            <View className="space-y-3">
              <View className="bg-white rounded-xl p-4 border border-gray-200 space-y-2">
                <Text className="text-sm font-bold">Add Authorised Representative (MX-BA)</Text>
                <TextInput placeholder="Full Legal Name" value={dirForm.fullName} onChangeText={(v) => setDirForm({ ...dirForm, fullName: v })} className="border rounded-lg px-3 py-2 text-xs" />
                <TextInput placeholder="Email (for OTP)" value={dirForm.email} onChangeText={(v) => setDirForm({ ...dirForm, email: v })} className="border rounded-lg px-3 py-2 text-xs" />
                <TextInput placeholder="Mobile Number" value={dirForm.phone} onChangeText={(v) => setDirForm({ ...dirForm, phone: v })} className="border rounded-lg px-3 py-2 text-xs" />
                <TextInput placeholder="DIN / DPIN" value={dirForm.din} onChangeText={(v) => setDirForm({ ...dirForm, din: v })} className="border rounded-lg px-3 py-2 text-xs" />
                <Pressable onPress={handleAddDirector} className="px-4 py-2 rounded-lg bg-slate-900 items-center">
                  <Text className="text-xs font-semibold text-white">Send OTP & Add</Text>
                </Pressable>
              </View>

              {directors.map((d) => (
                <View key={d._id} className="bg-white rounded-xl p-3 border border-gray-200 space-y-1.5">
                  <View className="flex-row justify-between">
                    <Text className="text-xs font-bold">{d.fullName} ({d.designation})</Text>
                    <Text className="text-xs font-bold text-indigo-700">{d.mxBaId || d.status}</Text>
                  </View>
                  <Text className="text-[11px] text-gray-500">{d.email} · Status: {d.status}</Text>
                  {d.status === 'PENDING_OTP' && (
                    <View className="flex-row gap-2 pt-1">
                      <TextInput
                        placeholder="Enter OTP"
                        value={otpMap[d._id] || ''}
                        onChangeText={(v) => setOtpMap({ ...otpMap, [d._id]: v })}
                        className="flex-1 border rounded px-2 py-1 text-xs"
                      />
                      <Pressable onPress={() => handleVerifyOtp(d._id)} className="px-3 py-1.5 rounded bg-emerald-600">
                        <Text className="text-xs font-semibold text-white">Verify OTP</Text>
                      </Pressable>
                    </View>
                  )}
                </View>
              ))}
            </View>
          )}
        </View>
      )}

      {/* EMI Term Sheet Modal */}
      <Modal visible={Boolean(emiModalQmfo)} transparent animationType="slide" onRequestClose={() => setEmiModalQmfo(null)}>
        <View className="flex-1 bg-black/50 justify-end">
          <View className="bg-white rounded-t-2xl p-5 space-y-3 max-h-[85%]">
            <Text className="text-base font-bold">Apply for EMI — {emiModalQmfo?.qmfoNumber}</Text>
            <ScrollView
              className="h-40 border rounded-lg p-3 bg-slate-50"
              onScroll={(e) => {
                const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
                if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 12) {
                  setEmiForm((f) => ({ ...f, scrolled: true }));
                }
              }}
              scrollEventThrottle={16}
            >
              <Text className="text-xs text-slate-700">
                Vendor: {emiModalQmfo?.vendorLegalName}{'\n'}
                QMFO: {emiModalQmfo?.qmfoNumber} · Total: ₹{Number(emiModalQmfo?.totalAmount || 0).toLocaleString('en-IN')}{'\n'}
                Duration: {emiForm.durationMonths} monthly instalments at 0% interest, ₹0 hidden charges.{'\n'}
                Approval: Subject to PLE Accounts Team approval and final vendor acceptance.{'\n'}
                Overdue: 2-day resolution window before selling access pause.{'\n'}
                --- End of Personalised EMI Term Sheet ---
              </Text>
            </ScrollView>
            <Pressable onPress={() => setEmiForm((f) => ({ ...f, agreed: !f.agreed }))} className="flex-row items-center gap-2">
              <Text className="text-xs font-semibold">{emiForm.agreed ? '☑' : '☐'} I have read and agree to the EMI terms and conditions.</Text>
            </Pressable>
            <View className="flex-row justify-end gap-2">
              <Pressable onPress={() => setEmiModalQmfo(null)} className="px-4 py-2 rounded-lg border">
                <Text className="text-xs">Cancel</Text>
              </Pressable>
              <Pressable onPress={handleApplyEmi} className="px-4 py-2 rounded-lg bg-indigo-600">
                <Text className="text-xs font-semibold text-white">Submit EMI Application</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Appeal Modal */}
      <Modal visible={Boolean(appealModalQmfo)} transparent animationType="slide" onRequestClose={() => setAppealModalQmfo(null)}>
        <View className="flex-1 bg-black/50 justify-end">
          <View className="bg-white rounded-t-2xl p-5 space-y-3">
            <Text className="text-base font-bold">Appeal Bill — {appealModalQmfo?.qmfoNumber}</Text>
            <TextInput
              placeholder="Requested Reduction Amount (₹)"
              keyboardType="numeric"
              value={appealForm.requestedReductionAmount}
              onChangeText={(v) => setAppealForm({ ...appealForm, requestedReductionAmount: v })}
              className="border rounded-lg px-3 py-2 text-sm"
            />
            <TextInput
              placeholder="Reason for reduction"
              multiline
              value={appealForm.reason}
              onChangeText={(v) => setAppealForm({ ...appealForm, reason: v })}
              className="border rounded-lg px-3 py-2 text-sm"
            />
            <View className="flex-row justify-end gap-2">
              <Pressable onPress={() => setAppealModalQmfo(null)} className="px-4 py-2 rounded-lg border">
                <Text className="text-xs">Cancel</Text>
              </Pressable>
              <Pressable onPress={handleAppealSubmit} className="px-4 py-2 rounded-lg bg-amber-600">
                <Text className="text-xs font-semibold text-white">Submit Appeal</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Pay Modal */}
      <Modal visible={Boolean(payModal)} transparent animationType="slide" onRequestClose={() => setPayModal(null)}>
        <View className="flex-1 bg-black/50 justify-end">
          <View className="bg-white rounded-t-2xl p-5 space-y-3">
            <Text className="text-base font-bold">Authorise Payment — {payModal?.qmfoNumber}</Text>
            <TextInput
              placeholder="Amount (₹)"
              keyboardType="numeric"
              value={payForm.amount}
              onChangeText={(v) => setPayForm({ ...payForm, amount: v })}
              className="border rounded-lg px-3 py-2 text-sm"
            />
            <TextInput
              placeholder="UTR / Payment Reference"
              value={payForm.providerRef}
              onChangeText={(v) => setPayForm({ ...payForm, providerRef: v })}
              className="border rounded-lg px-3 py-2 text-sm"
            />
            <View className="flex-row justify-end gap-2">
              <Pressable onPress={() => setPayModal(null)} className="px-4 py-2 rounded-lg border">
                <Text className="text-xs">Cancel</Text>
              </Pressable>
              <Pressable onPress={handlePaySubmit} className="px-4 py-2 rounded-lg bg-slate-900">
                <Text className="text-xs font-semibold text-white">Confirm Payment</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </VendorShell>
  );
}

export default VendorQmfPortal;
