import mongoose from 'mongoose';

const b2cPreDispatchEvidenceSchema = new mongoose.Schema(
  {
    evidenceId: { type: String, required: true, unique: true, index: true },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    quantity: { type: Number, default: 1, min: 1 },
    dispatchReference: { type: String, default: '', trim: true },
    zipFileUrl: { type: String, required: true, trim: true },
    zipFileName: { type: String, default: 'pre-dispatch-evidence.zip' },
    photos: [{ type: String }],
    videos: [{ type: String }],
    uploadedAt: { type: Date, default: Date.now },
    isOriginal: { type: Boolean, default: true },
    version: { type: Number, default: 1 },
    lockedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

const B2cPreDispatchEvidence =
  mongoose.models.B2cPreDispatchEvidence ||
  mongoose.model('B2cPreDispatchEvidence', b2cPreDispatchEvidenceSchema);

export default B2cPreDispatchEvidence;
