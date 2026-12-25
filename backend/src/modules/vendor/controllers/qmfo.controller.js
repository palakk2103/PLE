import PDFDocument from 'pdfkit';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Qmfo from '../../../models/Qmfo.model.js';
import {
    submitQmfoDispute,
    optInZeroInterestInstalments,
} from '../../../services/qmfo.service.js';

export const listMyQmfos = asyncHandler(async (req, res) => {
    const filter = { vendorId: req.user.id, status: { $ne: 'DRAFT' } };
    if (req.query.status) filter.status = req.query.status;
    const qmfos = await Qmfo.find(filter).sort({ createdAt: -1 }).lean();
    return res.status(200).json(new ApiResponse(200, { qmfos }, 'QMFOs loaded.'));
});

export const getMyQmfoDetail = asyncHandler(async (req, res) => {
    const qmfo = await Qmfo.findOne({ _id: req.params.qmfoId, vendorId: req.user.id, status: { $ne: 'DRAFT' } }).lean();
    if (!qmfo) throw new ApiError(404, 'QMFO not found.');

    const now = Date.now();
    const endsAt = qmfo.noticeWindowEndsAt ? new Date(qmfo.noticeWindowEndsAt).getTime() : null;
    const remainingMs = endsAt ? Math.max(0, endsAt - now) : 0;

    return res.status(200).json(
        new ApiResponse(
            200,
            {
                qmfo,
                noticeWindow: {
                    startsAt: qmfo.noticeWindowStartsAt,
                    endsAt: qmfo.noticeWindowEndsAt,
                    remainingMs,
                    isOpen: Boolean(endsAt && now <= endsAt && qmfo.status === 'AWAITING_COLLECTION'),
                },
            },
            'QMFO detail loaded.'
        )
    );
});

export const raiseQmfoDispute = asyncHandler(async (req, res) => {
    const qmfo = await submitQmfoDispute({
        vendorId: req.user.id,
        userId: req.user.id,
        userRole: req.user.role,
        qmfoId: req.params.qmfoId,
        payload: req.body,
    });
    return res.status(200).json(new ApiResponse(200, { qmfo }, 'Dispute/appeal submitted and principal notified.'));
});

export const acceptZeroInterestInstalments = asyncHandler(async (req, res) => {
    const qmfo = await optInZeroInterestInstalments({
        vendorId: req.user.id,
        userId: req.user.id,
        qmfoId: req.params.qmfoId,
        acceptTerms: req.body.acceptTerms,
    });
    return res.status(200).json(new ApiResponse(200, { qmfo }, '3-month zero-interest instalment plan activated.'));
});

export const downloadMyQmfoPdf = asyncHandler(async (req, res) => {
    const qmfo = await Qmfo.findOne({ _id: req.params.qmfoId, vendorId: req.user.id, status: { $ne: 'DRAFT' } }).lean();
    if (!qmfo) throw new ApiError(404, 'QMFO not found.');

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${qmfo.qmfoNumber}.pdf"`);

    const doc = new PDFDocument({ margin: 48, size: 'A4' });
    doc.pipe(res);

    doc.fontSize(16).text('PEOPLES LEAGUE OF ELECTRONICS PRIVATE LIMITED', { align: 'center' });
    doc.fontSize(12).text('Consolidated Quarterly Maintenance Fee Order (QMFO)', { align: 'center' });
    doc.moveDown();

    doc.fontSize(10);
    doc.text(`QMFO Number: ${qmfo.qmfoNumber}`);
    doc.text(`Vendor Store: ${qmfo.vendorStoreName} (${qmfo.vendorLegalName})`);
    doc.text(`Billing Period: ${qmfo.billingPeriod}`);
    doc.text(`Turnover Category: ${qmfo.turnoverCategorySnapshot}`);
    if (qmfo.totalEligibleSales > 0) {
        doc.text(`Total Eligible Quarterly Sales: Rs. ${Number(qmfo.totalEligibleSales).toFixed(2)}`);
        doc.text(`Applicable Base QMF Slab: ${qmfo.baseQmfSlabRatePercent ?? 0}%`);
    }
    doc.text(`Status: ${qmfo.status}   |   Collection Status: ${qmfo.collectionStatus}`);
    if (qmfo.generatedAt) doc.text(`Generated At: ${new Date(qmfo.generatedAt).toLocaleString('en-IN')}`);
    if (qmfo.noticeWindowEndsAt) doc.text(`7-Day Dispute Window Ends: ${new Date(qmfo.noticeWindowEndsAt).toLocaleString('en-IN')}`);
    doc.moveDown();

    doc.fontSize(11).text('Itemised Assessment Breakdown:', { underline: true });
    doc.moveDown(0.5);
    doc.fontSize(10);
    (qmfo.components || []).forEach((c) => {
        doc.text(`• ${c.label}: Rs. ${Number(c.assessedAmount).toFixed(2)}`);
    });
    if (qmfo.previousAdjustmentsAmount) {
        doc.text(`• Previous Adjustments / Credits: Rs. ${Number(qmfo.previousAdjustmentsAmount).toFixed(2)}`);
    }
    if (qmfo.arcDetails?.applicable) {
        doc.text(`• Annual Running Cost (ARC): Rs. ${Number(qmfo.arcDetails.assessedAmount).toFixed(2)}`);
    }
    doc.moveDown();
    if (qmfo.taxAmount > 0) {
        doc.fontSize(10).text(`QMF Subtotal: Rs. ${Number(qmfo.subtotalAmount || (qmfo.totalAmount - qmfo.taxAmount)).toFixed(2)}`);
        doc.fontSize(10).text(`Tax / GST (${qmfo.taxRatePercent ?? 18}%): Rs. ${Number(qmfo.taxAmount).toFixed(2)}`);
    }
    doc.fontSize(12).text(`Total Payable Amount: Rs. ${Number(qmfo.totalAmount).toFixed(2)}`);

    if (qmfo.instalmentPlan?.optedIn) {
        doc.moveDown();
        doc.fontSize(11).text('3-Month Zero-Interest Instalment Schedule (0% Interest, Rs. 0 Hidden Fees):', { underline: true });
        doc.fontSize(10);
        (qmfo.instalmentPlan.schedule || []).forEach((s) => {
            doc.text(`  Instalment #${s.instalmentNumber}: Rs. ${Number(s.amount).toFixed(2)} — Due ${new Date(s.dueDate).toLocaleDateString('en-IN')} (${s.status})`);
        });
    }

    doc.end();
});
