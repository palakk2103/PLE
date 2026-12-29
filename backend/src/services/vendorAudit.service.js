import AuditLog from '../models/AuditLog.model.js';

/**
 * Records vendor onboarding, KYC review, status, and bank-detail actions in AuditLog.
 * Never throws so audit logging failures cannot break the primary user flow.
 */
export const logVendorAudit = async ({
    action,
    vendorId,
    description = '',
    actorUserId = null,
    actorName = '',
    actorRole = '',
    actorUserType = 'system',
    metadata = {},
    req = null,
}) => {
    try {
        await AuditLog.create({
            actorUserId: actorUserId || undefined,
            actorIdentityId: actorUserId ? String(actorUserId) : String(vendorId || ''),
            actorName: actorName || undefined,
            actorRole: actorRole || undefined,
            actorUserType,
            action,
            module: 'VENDOR_KYC',
            entityType: 'Vendor',
            entityId: vendorId ? String(vendorId) : undefined,
            description,
            ipAddress: req?.ip || undefined,
            userAgent: req?.get?.('user-agent') || undefined,
            status: 'SUCCESS',
            metadata,
        });
    } catch (err) {
        console.warn('[VendorAudit] Failed to write audit log:', err.message);
    }
};
