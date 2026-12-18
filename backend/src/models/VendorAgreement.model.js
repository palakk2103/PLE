import mongoose from 'mongoose';

/**
 * A published version of the PLE Vendor Agreement. Versions are never deleted: a vendor's signature
 * points at the exact file they signed. At most one version is active (the one offered for signing).
 */
const vendorAgreementSchema = new mongoose.Schema(
    {
        version: { type: Number, required: true, unique: true },
        title: { type: String, required: true, trim: true, maxlength: 200 },
        fileRef: { type: String, required: true },
        fileName: { type: String, default: '' },
        sha256: { type: String, required: true },
        active: { type: Boolean, default: false, index: true },
        publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
    },
    { timestamps: true }
);

export default mongoose.models.VendorAgreement || mongoose.model('VendorAgreement', vendorAgreementSchema);
