import mongoose from 'mongoose';

/**
 * Append-only copy of every company PO history entry (spec section 14).
 * Entries are chained by hash, so a change made directly in the database can be detected.
 * The application has no way to update or delete them.
 */
const poAuditLogSchema = new mongoose.Schema(
    {
        companyId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
        poId: { type: mongoose.Schema.Types.ObjectId, required: true },
        seq: { type: Number, required: true },
        action: { type: String, required: true },
        actorId: String,
        actorRole: String,
        at: { type: Date, required: true },
        note: String,
        // before/after kept as text so the hashed bytes never change.
        details: String,
        prevHash: { type: String, default: '' },
        hash: { type: String, required: true },
    },
    { versionKey: false }
);

poAuditLogSchema.index({ poId: 1, seq: 1 }, { unique: true });

const refuse = function () {
    throw new Error('PO audit log entries cannot be changed or deleted.');
};
['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'deleteOne', 'deleteMany', 'findOneAndDelete', 'findOneAndReplace']
    .forEach((op) => poAuditLogSchema.pre(op, { document: false, query: true }, refuse));
poAuditLogSchema.pre('deleteOne', { document: true, query: false }, refuse);
poAuditLogSchema.pre('save', function (next) {
    if (!this.isNew) return next(new Error('PO audit log entries cannot be changed.'));
    return next();
});

const POAuditLog = mongoose.models.POAuditLog || mongoose.model('POAuditLog', poAuditLogSchema);
export default POAuditLog;
