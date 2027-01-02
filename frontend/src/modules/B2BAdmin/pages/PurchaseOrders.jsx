import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  FiFileText, 
  FiSearch, 
  FiEye, 
  FiPrinter, 
  FiDownload, 
  FiX, 
  FiBriefcase, 
  FiUser, 
  FiTruck, 
  FiDollarSign, 
  FiFile,
  FiCalendar
} from 'react-icons/fi';
import DataTable from '../../Admin/components/DataTable';
import ExportButton from '../../Admin/components/ExportButton';
import Badge from '../../../shared/components/Badge';
import { formatPrice } from '../../../shared/utils/helpers';
import api from '../../../shared/utils/api';
import toast from 'react-hot-toast';
import CompanyLogo from '../components/CompanyLogo';
import { useB2BAdminStore } from '../store/b2bAdminStore';
import QarpsOrderPanel from '../../../shared/components/QarpsOrderPanel';

const PurchaseOrders = () => {
  const { adminProfile } = useB2BAdminStore();
  const isEmployee = adminProfile?.isEmployee || adminProfile?.role === 'b2bEmployee';
  const [pos, setPos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPo, setSelectedPo] = useState(null);
  const qarpsSectionRef = useRef(null);

  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('Card'); // 'Card' | 'UPI'
  const [mockCard, setMockCard] = useState({
    number: '4242 4242 4242 4242',
    expiry: '12/28',
    cvv: '123',
    name: 'Wholesale Buyer Admin'
  });
  const [mockUpi, setMockUpi] = useState('b2badmin@okaxis');
  const [paying, setPaying] = useState(false);

  const handleMockPaymentSubmit = async (e) => {
    e.preventDefault();
    if (!selectedPo) return;
    try {
      setPaying(true);
      const res = await api.patch(`/b2b-user/admin/purchase-orders/${selectedPo._id}/pay`, {
        paymentMethod,
        cardLast4: paymentMethod === 'Card' ? mockCard.number.replace(/\s/g, '').slice(-4) : undefined
      });
      if (res && res.success) {
        toast.success('Simulated transaction completed successfully!');
        setSelectedPo(res.data);
        fetchPOs();
        setShowPaymentModal(false);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Simulated checkout failed.');
    } finally {
      setPaying(false);
    }
  };

  const fetchPOs = async () => {
    try {
      setLoading(true);
      const res = await api.get('/b2b-user/admin/purchase-orders');
      if (res && res.data) {
        setPos(res.data);
      }
    } catch (error) {
      console.error(error);
      toast.error('Failed to load order confirmations');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPOs();
  }, []);

  const filteredPos = useMemo(() => {
    if (!searchQuery) return pos;
    const q = searchQuery.toLowerCase();
    return pos.filter(
      (po) =>
        (po.poNumber || '').toLowerCase().includes(q) ||
        (po.vendorDetails?.storeName || '').toLowerCase().includes(q) ||
        (po.productDetails?.name || '').toLowerCase().includes(q) ||
        (po.rfqId?.rfqId || '').toLowerCase().includes(q) ||
        (po.orderNumber || '').toLowerCase().includes(q)
    );
  }, [pos, searchQuery]);

  const handlePrint = () => {
    window.print();
  };

  const columns = [
    {
      key: 'poNumber',
      label: 'PO Number',
      sortable: true,
      render: (value) => <span className="font-mono font-bold text-gray-900">{value}</span>
    },
    {
      key: 'rfqId',
      label: 'RFQ / Order Ref',
      sortable: true,
      render: (value, row) => (
        <span className="font-mono text-xs font-semibold text-gray-550">
          {value?.rfqId || row.orderNumber || 'Direct B2B'}
        </span>
      )
    },
    {
      key: 'vendorDetails',
      label: 'Vendor / Store',
      sortable: true,
      render: (value) => (
        <div>
          <span className="font-bold text-gray-800 text-xs bg-gray-100 px-2 py-0.5 rounded inline-block">
            {value.storeName}
          </span>
          <span className="text-[10px] text-gray-400 block mt-0.5">{value.name}</span>
        </div>
      )
    },
    {
      key: 'productDetails',
      label: 'Product Details',
      sortable: false,
      render: (value) => (
        <div>
          <p className="font-semibold text-gray-800 text-xs truncate max-w-[200px]" title={value.name}>
            {value.name}
          </p>
          <span className="text-[10px] text-gray-400 font-bold uppercase">{value.qty.toLocaleString()} units</span>
        </div>
      )
    },
    {
      key: 'pricing',
      label: 'Total Sourcing Value',
      sortable: true,
      render: (value) => <span className="font-extrabold text-[#C07A3D] text-sm">{formatPrice(value.total)}</span>
    },
    {
      key: 'createdAt',
      label: 'Issued Date',
      sortable: true,
      render: (value) => (
        <span className="text-xs text-gray-500 font-medium">
          {new Date(value).toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'short',
            year: 'numeric'
          })}
        </span>
      )
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      render: (value) => {
        let variant = 'success';
        if (value === 'Cancelled') variant = 'danger';
        return <Badge variant={variant}>{value}</Badge>;
      }
    },
    {
      key: 'paymentStatus',
      label: 'Payment',
      sortable: true,
      render: (value, row) => {
        const val = value || 'Unpaid';
        let variant = 'warning';
        if (val === 'Paid') variant = 'success';
        if (val === 'Pending') variant = 'info';
        return (
          <div className="flex flex-col items-start gap-0.5">
            <Badge variant={variant}>{val}</Badge>
            {val === 'Paid' && row.paymentMethod && (
              <span className="text-[9px] font-bold text-gray-450 uppercase tracking-wider font-mono">
                via {row.paymentMethod}
              </span>
            )}
          </div>
        );
      }
    },
    {
      key: 'actions',
      label: 'Actions',
      sortable: false,
      render: (_, row) => (
        <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
          <button
            onClick={() => setSelectedPo(row)}
            className="p-1.5 text-primary-600 hover:bg-primary-50 rounded-lg transition-colors flex items-center gap-1 text-[11px] font-bold"
            title="View Order Confirmation"
          >
            <FiEye className="w-3.5 h-3.5" /> View PO
          </button>
        </div>
      )
    }
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6 max-w-[1400px] mx-auto"
    >
      <div className="print:hidden space-y-6">
        <div>
          <h1 className="text-2xl font-black text-gray-900 tracking-tight flex items-center gap-2">
            <CompanyLogo size={32} rounded="rounded-lg" /> Order Confirmations
          </h1>
          <p className="text-sm text-gray-500">
            Auto-generated wholesale procurement contracts with specific vendor agreements.
          </p>
        </div>

        <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100">
          {/* Filters */}
          <div className="flex flex-col sm:flex-row flex-wrap items-center gap-4 mb-6 pb-6 border-b border-gray-100">
            <div className="relative flex-1 w-full sm:min-w-[240px]">
              <FiSearch className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by PO Number, Vendor, Item..."
                className="w-full pl-10 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D71920] text-sm transition-all"
              />
            </div>

            <div className="w-full sm:w-auto ml-auto">
              <ExportButton
                data={filteredPos}
                headers={[
                  { label: 'PO Number', accessor: (row) => row.poNumber },
                  { label: 'RFQ / Order Ref', accessor: (row) => row.rfqId?.rfqId || row.orderNumber || 'Direct B2B' },
                  { label: 'Vendor Store', accessor: (row) => row.vendorDetails.storeName },
                  { label: 'Vendor Contact', accessor: (row) => row.vendorDetails.name },
                  { label: 'Product Name', accessor: (row) => row.productDetails.name },
                  { label: 'Quantity', accessor: (row) => row.productDetails.qty },
                  { label: 'Unit Rate', accessor: (row) => row.productDetails.unitPrice },
                  { label: 'Subtotal', accessor: (row) => row.pricing.subtotal },
                  { label: 'Tax', accessor: (row) => row.pricing.tax },
                  { label: 'Total Value', accessor: (row) => row.pricing.total },
                  { label: 'Issued Date', accessor: (row) => row.createdAt }
                ]}
                filename="b2b_purchase_orders"
              />
            </div>
          </div>

          {/* Table */}
          {loading ? (
            <div className="text-center py-12">
              <p className="text-gray-500 font-bold">Loading order confirmations...</p>
            </div>
          ) : filteredPos.length > 0 ? (
            <DataTable
              data={filteredPos}
              columns={columns}
              pagination={true}
              itemsPerPage={10}
              onRowClick={(row) => setSelectedPo(row)}
            />
          ) : (
            <div className="text-center py-16 text-gray-450 border border-dashed border-gray-200 rounded-2xl">
              <FiFile className="w-12 h-12 mx-auto mb-3 text-gray-300" />
              <h3 className="font-extrabold text-sm text-gray-800">No Order Confirmations Yet</h3>
              <p className="text-xs text-gray-450 mt-1 max-w-[280px] mx-auto">
                An order confirmation is created automatically for every purchase: a confirmed RFQ quotation, a paid Source Now proposal, or a direct order.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* PO Viewer Modal */}
      <AnimatePresence>
        {selectedPo && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm print:relative print:p-0 print:bg-white print:z-auto">
            {/* Backdrop */}
            <div className="fixed inset-0 print:hidden" onClick={() => setSelectedPo(null)} />
            
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl w-full max-w-4xl h-[90vh] flex flex-col shadow-2xl relative z-10 border border-gray-150 overflow-hidden print:shadow-none print:border-none print:h-auto print:w-auto"
            >
              {/* Modal Header */}
              <div className="p-6 border-b border-gray-100 flex items-center justify-between bg-gray-50/50 print:hidden">
                <h3 className="text-base font-black text-gray-900 flex items-center gap-2">
                  <FiFileText className="text-[#D71920]" /> Sourcing Purchase Agreement
                </h3>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => qarpsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                    className="py-1.5 px-3 rounded-xl border border-indigo-200 text-indigo-800 text-xs font-bold print:hidden">
                    Return / QARPS
                  </button>
                  {selectedPo.paymentStatus !== 'Paid' && selectedPo.sourceType !== 'DirectPurchase' && (
                    <a href="/b2b-dashboard/rfq-payments" className="py-1.5 px-3 bg-[#7B0A0A] text-white rounded-xl text-xs font-bold">Pay now</a>
                  )}
                  <button
                    onClick={handlePrint}
                    className="py-1.5 px-3 bg-gray-900 hover:bg-black text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm"
                  >
                    <FiPrinter /> Print / PDF
                  </button>
                  <button
                    onClick={() => setSelectedPo(null)}
                    aria-label="Close purchase agreement"
                    className="p-2 hover:bg-gray-150 rounded-xl text-gray-400 hover:text-gray-650"
                  >
                    <FiX className="w-5 h-5" strokeWidth={2.5} />
                  </button>
                </div>
              </div>

              {/* Print Document Content */}
              <div className="po-print-content flex-1 overflow-y-auto p-8 sm:p-12 space-y-8 print:p-0 print:overflow-visible font-sans select-text">
                
                {/* PO Header */}
                <div className="flex justify-between items-start gap-4">
                  <div className="space-y-1.5">
                    <CompanyLogo size={56} className="mb-2" />
                    <span className="text-[10px] font-black uppercase text-[#C07A3D] tracking-widest block">Wholesale Procurement PO</span>
                    <h1 className="text-2xl font-black text-gray-950 tracking-tight">{selectedPo.poNumber}</h1>
                    <p className="text-xs text-gray-400 font-bold font-mono">
                      {selectedPo.rfqId?.rfqId 
                        ? `Linked RFQ ID: ${selectedPo.rfqId.rfqId}` 
                        : `Direct Order Ref: ${selectedPo.orderNumber || 'B2B Purchase'}`}
                    </p>
                  </div>
                  <div className="text-right text-xs">
                    <p className="font-bold text-gray-800">Date Issued:</p>
                    <p className="text-gray-500 font-medium mt-0.5">
                      {new Date(selectedPo.createdAt).toLocaleDateString('en-IN', {
                        day: 'numeric', month: 'long', year: 'numeric'
                      })}
                    </p>
                    <div className="flex flex-col gap-1 items-end pt-1">
                      <Badge variant="success">Document: {selectedPo.status}</Badge>
                      <Badge variant={selectedPo.paymentStatus === 'Paid' ? 'success' : 'warning'}>
                        Payment: {selectedPo.paymentStatus || 'Unpaid'}
                      </Badge>
                    </div>
                  </div>
                </div>

                <hr className="border-gray-150" />

                {/* Company and Vendor Details Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 text-xs leading-relaxed">
                  {/* Buyer details */}
                  <div className="space-y-2.5 bg-gray-50 p-5 rounded-2xl border border-gray-100">
                    <h3 className="font-extrabold text-gray-400 uppercase tracking-wider text-[10px] flex items-center gap-1.5">
                      <FiBriefcase className="text-[#C07A3D]" /> Sourcing Entity (Bill To)
                    </h3>
                    <div className="font-semibold text-gray-700 space-y-1">
                      <p className="font-black text-gray-900 text-sm">{selectedPo.companyDetails?.name}</p>
                      <p>{selectedPo.companyDetails?.address}</p>
                      <p>Phone: {selectedPo.companyDetails?.phone}</p>
                      <p>Email: {selectedPo.companyDetails?.email}</p>
                      {selectedPo.companyDetails?.gstin && (
                        <p className="pt-1 text-[10px] font-mono font-bold text-[#C07A3D]">GSTIN: {selectedPo.companyDetails?.gstin}</p>
                      )}
                    </div>
                  </div>

                  {/* Vendor details */}
                  <div className="space-y-2.5 bg-gray-50 p-5 rounded-2xl border border-gray-100">
                    <h3 className="font-extrabold text-gray-400 uppercase tracking-wider text-[10px] flex items-center gap-1.5">
                      <FiUser className="text-[#C07A3D]" /> Sourced Vendor (Ship From)
                    </h3>
                    <div className="font-semibold text-gray-700 space-y-1">
                      <p className="font-black text-gray-900 text-sm">{selectedPo.vendorDetails?.storeName}</p>
                      <p>Representative: {selectedPo.vendorDetails?.name}</p>
                      <p>Phone: {selectedPo.vendorDetails?.phone}</p>
                      <p>Email: {selectedPo.vendorDetails?.email}</p>
                    </div>
                  </div>
                </div>

                {/* Line Items Table */}
                <div className="space-y-3">
                  <h3 className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider">Line items</h3>
                  <div className="border border-gray-150 rounded-2xl overflow-hidden text-xs">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-gray-50 border-b border-gray-200 font-bold text-gray-650">
                          <th className="p-4">Item Name / Reference</th>
                          <th className="p-4 text-center">Quantity</th>
                          <th className="p-4 text-right">Contract Rate</th>
                          <th className="p-4 text-right">Subtotal</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="font-semibold text-gray-800 border-b border-gray-100 last:border-none">
                          <td className="p-4">
                            <span className="font-bold text-gray-900 text-sm block">{selectedPo.productDetails?.name}</span>
                            <span className="text-[10px] text-gray-400 mt-0.5">Ref ID: {selectedPo.productId || 'Custom Catalog Item'}</span>
                          </td>
                          <td className="p-4 text-center text-base font-black text-gray-800">{(selectedPo.productDetails?.qty ?? 0).toLocaleString()}</td>
                          <td className="p-4 text-right text-base font-extrabold text-gray-900">{formatPrice(selectedPo.productDetails?.unitPrice)}</td>
                          <td className="p-4 text-right text-base font-black text-gray-900">{formatPrice(selectedPo.pricing?.subtotal)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Financial Summary & Delivery Info Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
                  {/* Delivery specifications */}
                  <div className="space-y-3.5 text-xs font-semibold text-gray-650">
                    <div className="flex gap-2.5">
                      <FiTruck className="w-4 h-4 text-[#C07A3D] shrink-0 mt-0.5" />
                      <div>
                        <p className="font-extrabold text-[#C07A3D] uppercase text-[9px] tracking-wider">Shipment Destination Address</p>
                        <p className="mt-1 font-bold text-gray-800 leading-relaxed">{selectedPo.deliveryInformation?.shippingAddress}</p>
                      </div>
                    </div>
                    
                    <div className="flex gap-2.5">
                      <FiCalendar className="w-4 h-4 text-[#C07A3D] shrink-0 mt-0.5" />
                      <div>
                        <p className="font-extrabold text-[#C07A3D] uppercase text-[9px] tracking-wider">Target Sourcing Timeline</p>
                        <p className="mt-1 font-bold text-gray-850">
                          {selectedPo.deliveryInformation?.expectedDeliveryDate 
                            ? new Date(selectedPo.deliveryInformation?.expectedDeliveryDate).toLocaleDateString('en-IN', {
                                weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
                              })
                            : 'Flexible / Per Sourcing Bid Terms'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Pricing recap */}
                  <div className="bg-gray-50 rounded-2xl p-6 border border-gray-150 space-y-3.5 text-xs text-gray-650">
                    <div className="flex justify-between">
                      <span className="font-bold">Items subtotal:</span>
                      <span className="font-bold text-gray-900">{formatPrice(selectedPo.pricing?.subtotal)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-bold">Estimated Sourcing Tax (GST):</span>
                      <span className="font-bold text-gray-900">{formatPrice(selectedPo.pricing?.tax || 0)}</span>
                    </div>
                    <hr className="border-gray-200" />
                    <div className="flex justify-between text-base font-black text-gray-900">
                      <span>Total Contract Value:</span>
                      <span className="text-[#C07A3D]">{formatPrice(selectedPo.pricing?.total)}</span>
                    </div>
                    {selectedPo.paymentStatus === 'Paid' && selectedPo.paymentDetails && (
                      <div className="mt-4 p-4 bg-emerald-50 rounded-2xl border border-emerald-100 text-xs font-semibold text-emerald-900 space-y-1 text-left">
                        <p className="font-bold uppercase text-[9px] tracking-wide text-emerald-800">Payment Details</p>
                        <p>Status: <span className="font-bold">Success</span></p>
                        <p>Method: <span className="font-bold">{selectedPo.paymentMethod}</span></p>
                        <p>Txn ID: <span className="font-mono font-bold">{selectedPo.paymentDetails.transactionId}</span></p>
                        <p>Paid On: <span className="font-bold">{new Date(selectedPo.paymentDetails.paidAt).toLocaleString('en-IN')}</span></p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Sourcing Contract Terms */}
                <div className="border-t border-gray-150 pt-6 space-y-4 text-[10px] text-gray-500 leading-relaxed font-semibold">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                    <div>
                      <p className="font-bold text-gray-700 uppercase">Payment net terms</p>
                      <p className="mt-1">{selectedPo.terms?.paymentTerms || 'Full payment online'}</p>
                    </div>
                    <div>
                      <p className="font-bold text-gray-700 uppercase">Fulfillment Terms</p>
                      <p className="mt-1">{selectedPo.terms?.deliveryTerms || 'FOB Destination / Origin'}</p>
                    </div>
                    <div>
                      <p className="font-bold text-gray-700 uppercase">Vendor Warranty</p>
                      <p className="mt-1">{selectedPo.terms?.warranty || '1 Year Standard'}</p>
                    </div>
                  </div>

                  <div className="bg-amber-50/50 p-4 rounded-xl border border-amber-100 mt-2 text-amber-900">
                    <p className="font-bold uppercase text-[9px] tracking-wide">Purchase Agreement Terms</p>
                    <p className="mt-1 font-medium">
                      {selectedPo.terms?.termsConditions || 'This Order Confirmation represents a binding sourcing contract between the B2B Entity and the Vendor. Delivery timeline commitments, quality tolerances, and dispute resolution parameters default to terms agreed upon inside the RFQ selection sheet.'}
                    </p>
                  </div>
                </div>

                {/* QARPS Quality Assurance, Returns & Disputes Panel */}
                <div ref={qarpsSectionRef} className="border-t border-gray-150 pt-6 print:hidden space-y-2 scroll-mt-20">
                  {selectedPo.orderId ? (
                    <QarpsOrderPanel
                      key={typeof selectedPo.orderId === 'object' ? selectedPo.orderId._id : selectedPo.orderId}
                      order={{
                        _id: typeof selectedPo.orderId === 'object' ? selectedPo.orderId._id : selectedPo.orderId,
                        orderType: 'b2b',
                        companyId: selectedPo.companyId,
                        rfqId: selectedPo.rfqId,
                        multiRfqId: selectedPo.multiRfqId,
                        productRequestId: selectedPo.productRequestId,
                      }}
                      role="buyer"
                    />
                  ) : (
                    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                      <p className="font-bold text-slate-800">QARPS (Quality Assurance, Returns &amp; Disputes)</p>
                      <p className="mt-1">
                        QARPS tracking and return/dispute controls become available once this Purchase Order is linked to a fulfillment order.
                      </p>
                    </div>
                  )}
                </div>

              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Mock Payment Overlay Modal */}
      <AnimatePresence>
        {showPaymentModal && selectedPo && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <div className="fixed inset-0" onClick={() => setShowPaymentModal(false)} />
            
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl w-full max-w-md p-6 shadow-2xl relative z-10 border border-gray-150 space-y-6"
            >
              <div className="flex justify-between items-center pb-2 border-b border-gray-100">
                <div>
                  <h3 className="text-base font-black text-gray-900">Wholesale Payment</h3>
                  <p className="text-[10px] text-gray-400 font-bold mt-0.5">PO: {selectedPo.poNumber}</p>
                </div>
                <button
                  onClick={() => setShowPaymentModal(false)}
                  className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-400 hover:text-gray-650"
                >
                  <FiX className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-4">
                <div className="flex justify-between items-center bg-gray-50 p-4 rounded-2xl border border-gray-100 text-xs font-semibold">
                  <span className="font-bold text-gray-500">Contract Total:</span>
                  <span className="font-extrabold text-[#C07A3D] text-base">{formatPrice(selectedPo.pricing?.total)}</span>
                </div>

                <div className="flex gap-2 p-1 bg-gray-100 rounded-xl">
                  {['Card', 'UPI'].map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setPaymentMethod(method)}
                      className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${
                        paymentMethod === method ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-900'
                      }`}
                    >
                      {method === 'Card' ? 'Credit/Debit Card' : 'UPI Apps'}
                    </button>
                  ))}
                </div>

                <form onSubmit={handleMockPaymentSubmit} className="space-y-4">
                  {paymentMethod === 'Card' ? (
                    <div className="space-y-3.5 text-left">
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-gray-500 uppercase">Card Number</label>
                        <input
                          type="text"
                          required
                          value={mockCard.number}
                          onChange={(e) => setMockCard({ ...mockCard, number: e.target.value })}
                          className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs focus:outline-none focus:ring-2 focus:ring-[#D71920] font-mono font-bold"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-gray-500 uppercase">Expiry Date</label>
                          <input
                            type="text"
                            required
                            placeholder="MM/YY"
                            value={mockCard.expiry}
                            onChange={(e) => setMockCard({ ...mockCard, expiry: e.target.value })}
                            className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs focus:outline-none focus:ring-2 focus:ring-[#D71920] font-bold"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-gray-500 uppercase">CVV</label>
                          <input
                            type="password"
                            required
                            placeholder="***"
                            maxLength="3"
                            value={mockCard.cvv}
                            onChange={(e) => setMockCard({ ...mockCard, cvv: e.target.value })}
                            className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs focus:outline-none focus:ring-2 focus:ring-[#D71920] font-bold"
                          />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-gray-500 uppercase">Cardholder Name</label>
                        <input
                          type="text"
                          required
                          value={mockCard.name}
                          onChange={(e) => setMockCard({ ...mockCard, name: e.target.value })}
                          className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs focus:outline-none focus:ring-2 focus:ring-[#D71920] font-bold text-gray-700"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1.5 text-left">
                      <label className="text-[10px] font-bold text-gray-500 uppercase">UPI ID / VPA</label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. b2badmin@okaxis"
                        value={mockUpi}
                        onChange={(e) => setMockUpi(e.target.value)}
                        className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs focus:outline-none focus:ring-2 focus:ring-[#D71920] font-bold"
                      />
                      <span className="text-[9px] text-gray-400 font-bold block mt-1">Select simulated app auto-authorization on submission.</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={paying}
                    className="w-full py-3 bg-[#D71920] hover:bg-[#B51218] text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center shadow-sm disabled:opacity-50"
                  >
                    {paying ? (
                      <span className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full mr-2"></span>
                    ) : (
                      'Simulate Payment & Approve PO'
                    )}
                  </button>
                </form>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Print Styles */}
      <style>{`
        @media print {
          @page {
            margin: 0.5in;
            size: A4;
          }
          
          body, html, #root {
            background: white !important;
            height: auto !important;
            min-height: auto !important;
            overflow: visible !important;
          }
          
          table, tr, td {
            page-break-inside: avoid;
          }
          
          * {
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
        }
      `}</style>
    </motion.div>
  );
};

export default PurchaseOrders;
