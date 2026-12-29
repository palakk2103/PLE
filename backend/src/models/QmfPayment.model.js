import mongoose from 'mongoose';

const qmfPaymentSchema = new mongoose.Schema(
    {
        paymentRef: { type: String, required: true, unique: true, index: true },
        vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
        qmfoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Qmfo', required: true, index: true },
        liabilityType: {
            type: String,
            enum: ['QMFO', 'EMI_INSTALMENT'],
            required: true,
        },
        instalmentNumber: { type: Number, default: null, min: 1 },
        amount: { type: Number, required: true, min: 0 },
        status: {
            type: String,
            enum: ['PENDING', 'PAID', 'FAILED', 'RECONCILED'],
            default: 'PENDING',
            index: true,
        },
        paymentMethod: { type: String, default: 'ENACH', trim: true },
        providerRef: { type: String, default: '', trim: true },
        receiptNumber: { type: String, default: '', trim: true },
        failureReason: { type: String, default: '', trim: true },
        actualUserId: { type: mongoose.Schema.Types.ObjectId, default: null },
        authorisedRepresentative: {
            recordId: { type: mongoose.Schema.Types.ObjectId, ref: 'VendorDirectorRecord', default: null },
            mxBaId: { type: String, default: '' },
            fullName: { type: String, default: '' },
            designation: { type: String, default: '' },
        },
        paidAt: { type: Date, default: null },
        reconciledAt: { type: Date, default: null },
        reconciledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
        notes: { type: String, default: '', trim: true },
    },
    { timestamps: true }
);

qmfPaymentSchema.index({ qmfoId: 1, liabilityType: 1, instalmentNumber: 1 });

const QmfPayment = mongoose.models.QmfPayment || mongoose.model('QmfPayment', qmfPaymentSchema);
export default QmfPayment;
