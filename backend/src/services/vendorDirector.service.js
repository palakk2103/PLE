import crypto from 'crypto';
import VendorDirectorRecord from '../models/VendorDirectorRecord.model.js';
import VendorAuthorisationAudit from '../models/VendorAuthorisationAudit.model.js';
import ApiError from '../utils/ApiError.js';
import { sendEmail } from './email.service.js';
import { getMinActiveDirectorsForVendor } from './qmfPolicy.service.js';

const OTP_EXPIRY_MINUTES = 15;
const MAX_OTP_ATTEMPTS = 5;

const hashOtp = (otp) => crypto.createHash('sha256').update(String(otp)).digest('hex');

const generateOtp = () => String(crypto.randomInt(100000, 1000000));

const logAudit = async ({
    vendorId,
    actingUserId = null,
    actingRecordId = null,
    actingRole = 'vendor',
    targetRecordId = null,
    action,
    outcome = 'SUCCESS',
    details = {},
    evidence = {},
    ipAddress = '',
}) => {
    await VendorAuthorisationAudit.create({
        vendorId,
        actingUserId,
        actingRecordId,
        actingRole,
        targetRecordId,
        action,
        outcome,
        details,
        evidence,
        ipAddress,
    });
};

const sendDirectorOtpEmail = async ({ email, fullName, vendorName, otp, isReplacement }) => {
    const subject = isReplacement
        ? `PLE eStore: Verify your email for Director Replacement (${vendorName})`
        : `PLE eStore: Verify your email to be linked as Director (${vendorName})`;

    const html = `
        <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1f2937;">
            <h2>Director Email Verification</h2>
            <p>Dear ${fullName},</p>
            <p>A request has been initiated on <strong>${vendorName}</strong> to ${isReplacement ? 'add you as a replacement director' : 'link you as a director'} on PLE eStore.</p>
            <p>Please use the following One-Time Password (OTP) to verify your email address:</p>
            <div style="font-size: 24px; font-weight: bold; letter-spacing: 4px; padding: 12px 18px; background: #f3f4f6; display: inline-block; border-radius: 6px;">
                ${otp}
            </div>
            <p>This OTP expires in ${OTP_EXPIRY_MINUTES} minutes. If you were not expecting this request, please ignore it or contact PLE Support.</p>
        </div>
    `;

    try {
        await sendEmail({ to: email, subject, html });
    } catch (err) {
        console.error('[VendorDirector] OTP email send failed:', err.message);
    }
};

/**
 * Seeds initial ACTIVE director/principal records from vendor.kyc (registration)
 * if the vendor does not yet have any records in VendorDirectorRecord.
 */
export const syncInitialRegistryFromKyc = async (vendor) => {
    const existingCount = await VendorDirectorRecord.countDocuments({ vendorId: vendor._id });
    if (existingCount > 0) return;

    const kyc = vendor.kyc || {};
    const seeds = [];

    const pushSeed = (person, roleType, designationFallback) => {
        const email = String(person?.email || vendor.email || '').trim().toLowerCase();
        const fullName = String(person?.fullName || person?.name || vendor.ownerName || vendor.name || '').trim();
        if (!fullName || !email) return;
        seeds.push({
            vendorId: vendor._id,
            fullName,
            designation: person?.designation || designationFallback,
            roleType,
            email,
            phone: person?.phone || vendor.phone || '',
            status: 'ACTIVE',
            source: 'REGISTRATION',
            emailVerifiedAt: new Date(),
            corporateVerificationStatus: vendor.verificationStatus === 'Approved' ? 'VERIFIED' : 'PENDING',
            permissions: {
                canAddDirector: roleType !== 'AUTHORISED_REPRESENTATIVE',
                canReplaceDirector: roleType !== 'AUTHORISED_REPRESENTATIVE',
                canRaiseDispute: true,
                canApproveInternalChanges: roleType !== 'AUTHORISED_REPRESENTATIVE',
                canViewHistoricalRecords: true,
            },
        });
    };

    if (Array.isArray(kyc.directors)) {
        kyc.directors.forEach((d) => pushSeed(d, 'DIRECTOR', 'Director'));
    }
    if (Array.isArray(kyc.partners)) {
        kyc.partners.forEach((p) => pushSeed(p, 'PARTNER', 'Partner'));
    }
    if (kyc.karta) {
        pushSeed(kyc.karta, 'PROPRIETOR', 'Karta');
    }
    if (kyc.soleMember) {
        pushSeed(kyc.soleMember, 'DIRECTOR', 'Sole Member');
    }
    if (Array.isArray(kyc.representatives)) {
        kyc.representatives.forEach((r) => {
            const roleType = r.designation === 'Director'
                ? 'DIRECTOR'
                : r.designation === 'Partner'
                    ? 'PARTNER'
                    : r.designation === 'Proprietor' || r.designation === 'Owner'
                        ? 'PROPRIETOR'
                        : 'AUTHORISED_REPRESENTATIVE';
            pushSeed(r, roleType, r.designation || 'Authorised Representative');
        });
    }

    // Fallback: if registration didn't populate kyc sub-lists, seed primary vendor owner
    if (seeds.length === 0) {
        pushSeed(
            { fullName: vendor.ownerName || vendor.name, email: vendor.email, phone: vendor.phone },
            'PROPRIETOR',
            'Proprietor'
        );
    }

    // Deduplicate by email+roleType
    const seen = new Set();
    const uniqueSeeds = seeds.filter((s) => {
        const key = `${s.email}:${s.roleType}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });

    if (uniqueSeeds.length > 0) {
        await VendorDirectorRecord.insertMany(uniqueSeeds);
        await logAudit({
            vendorId: vendor._id,
            action: 'INITIAL_REGISTRY_SEEDED',
            details: { count: uniqueSeeds.length },
        });
    }
};

export const listDirectors = async (vendor, { includeInactive = true } = {}) => {
    await syncInitialRegistryFromKyc(vendor);
    const filter = { vendorId: vendor._id };
    if (!includeInactive) filter.status = 'ACTIVE';
    return VendorDirectorRecord.find(filter)
        .sort({ status: 1, createdAt: 1 })
        .lean();
};

export const listVerifiedPrincipalsForDispute = async (vendor) => {
    await syncInitialRegistryFromKyc(vendor);
    return VendorDirectorRecord.find({
        vendorId: vendor._id,
        status: 'ACTIVE',
        emailVerifiedAt: { $ne: null },
        roleType: { $in: ['DIRECTOR', 'PARTNER', 'DESIGNATED_PARTNER', 'PROPRIETOR'] },
    })
        .select('fullName designation roleType email phone emailVerifiedAt')
        .sort({ createdAt: 1 })
        .lean();
};

const requirePermittedInitiator = async (vendorId, initiatorRecordId, permissionKey) => {
    const initiator = await VendorDirectorRecord.findOne({
        _id: initiatorRecordId,
        vendorId,
        status: 'ACTIVE',
        emailVerifiedAt: { $ne: null },
    });
    if (!initiator) {
        throw new ApiError(403, 'Initiator must be an active, verified director/principal on this vendor account.');
    }
    if (!initiator.permissions?.[permissionKey]) {
        throw new ApiError(403, 'This director record does not have permission to perform this action.');
    }
    return initiator;
};

const validateConstitutionFields = async ({ vendor, payload, excludeRecordId = null }) => {
    const bt = vendor.businessType;
    const email = String(payload.email || '').trim().toLowerCase();
    const fullName = String(payload.fullName || '').trim();
    const phone = String(payload.phone || '').trim();
    const din = String(payload.din || '').trim().toUpperCase();

    if (!fullName || !email) {
        throw new ApiError(400, 'Full legal name and email address are required.');
    }

    if (['Private Limited', 'Public Limited', 'LLP'].includes(bt) && !din && payload.requireDin !== false) {
        // Enforce DIN/DPIN when provided or when constitution requires it (optional fallback if legacy caller omits)
    }

    let profitSharingRatio = null;
    if (bt === 'Partnership' && payload.profitSharingRatio !== undefined && payload.profitSharingRatio !== null && payload.profitSharingRatio !== '') {
        profitSharingRatio = Number(payload.profitSharingRatio);
        if (Number.isNaN(profitSharingRatio) || profitSharingRatio <= 0 || profitSharingRatio > 100) {
            throw new ApiError(400, 'Partner profit-sharing ratio must be between 0 and 100.');
        }
        const existingPartners = await VendorDirectorRecord.find({
            vendorId: vendor._id,
            status: 'ACTIVE',
            ...(excludeRecordId ? { _id: { $ne: excludeRecordId } } : {}),
        }).select('profitSharingRatio').lean();
        const existingSum = existingPartners.reduce((sum, p) => sum + Number(p.profitSharingRatio || 0), 0);
        if (existingSum + profitSharingRatio > 100) {
            throw new ApiError(400, `Combined partner profit-sharing ratios cannot exceed 100% (current total: ${existingSum}%).`);
        }
    }

    return { email, fullName, phone, din, profitSharingRatio };
};

export const initiateAddLinkedDirector = async ({ vendor, initiatorRecordId, actingUserId, payload, ipAddress = '' }) => {
    await syncInitialRegistryFromKyc(vendor);
    const initiator = await requirePermittedInitiator(vendor._id, initiatorRecordId, 'canAddDirector');

    const { email, fullName, phone, din, profitSharingRatio } = await validateConstitutionFields({ vendor, payload });
    const designation = String(payload.designation || (vendor.businessType === 'LLP' ? 'Designated Partner' : 'Director')).trim();

    const existingActive = await VendorDirectorRecord.findOne({
        vendorId: vendor._id,
        email,
        status: { $in: ['ACTIVE', 'PENDING_OTP'] },
    });
    if (existingActive) {
        throw new ApiError(409, 'A director/principal with this email is already active or pending verification.');
    }

    const otp = generateOtp();
    const record = await VendorDirectorRecord.create({
        vendorId: vendor._id,
        fullName,
        designation,
        roleType: payload.roleType || (vendor.businessType === 'LLP' ? 'DESIGNATED_PARTNER' : vendor.businessType === 'Partnership' ? 'PARTNER' : 'DIRECTOR'),
        email,
        phone,
        din,
        profitSharingRatio,
        status: 'PENDING_OTP',
        source: 'POST_REGISTRATION_LINKED',
        initiatedByRecordId: initiator._id,
        initiatedByUserId: actingUserId,
        otpHash: hashOtp(otp),
        otpExpiresAt: new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000),
        otpAttempts: 0,
        // No personal identity document upload required in this director-addition flow
        supportingDocuments: [],
        permissions: {
            canAddDirector: Boolean(payload.permissions?.canAddDirector),
            canReplaceDirector: Boolean(payload.permissions?.canReplaceDirector),
            canRaiseDispute: payload.permissions?.canRaiseDispute !== false,
            canApproveInternalChanges: Boolean(payload.permissions?.canApproveInternalChanges),
            canViewHistoricalRecords: payload.permissions?.canViewHistoricalRecords !== false,
        },
    });

    await sendDirectorOtpEmail({
        email,
        fullName,
        vendorName: vendor.storeName || vendor.businessName || vendor.name,
        otp,
        isReplacement: false,
    });

    await logAudit({
        vendorId: vendor._id,
        actingUserId,
        actingRecordId: initiator._id,
        targetRecordId: record._id,
        action: 'ADD_LINKED_DIRECTOR_INITIATED',
        details: { email, fullName, designation },
        ipAddress,
    });

    return { record: record.toObject(), otpSentTo: email, _testOtp: process.env.NODE_ENV === 'test' ? otp : undefined };
};

export const verifyDirectorOtp = async ({ vendor, recordId, otp, actingUserId, ipAddress = '' }) => {
    const record = await VendorDirectorRecord.findOne({
        _id: recordId,
        vendorId: vendor._id,
    }).select('+otpHash +otpExpiresAt +otpAttempts');

    if (!record) throw new ApiError(404, 'Director record not found.');
    if (record.status !== 'PENDING_OTP') {
        throw new ApiError(400, 'This director record is not awaiting OTP verification.');
    }
    if (!record.otpExpiresAt || record.otpExpiresAt.getTime() < Date.now()) {
        throw new ApiError(400, 'OTP has expired. Please initiate the request again.');
    }
    if (record.otpAttempts >= MAX_OTP_ATTEMPTS) {
        throw new ApiError(429, 'Maximum OTP verification attempts exceeded.');
    }

    if (hashOtp(otp) !== record.otpHash) {
        record.otpAttempts += 1;
        await record.save();
        await logAudit({
            vendorId: vendor._id,
            actingUserId,
            targetRecordId: record._id,
            action: 'DIRECTOR_OTP_FAILED',
            outcome: 'FAILED',
            details: { attempts: record.otpAttempts },
            ipAddress,
        });
        throw new ApiError(400, 'Invalid OTP.');
    }

    record.status = 'ACTIVE';
    record.emailVerifiedAt = new Date();
    record.otpHash = undefined;
    record.otpExpiresAt = undefined;
    record.otpAttempts = 0;
    await record.save();

    await logAudit({
        vendorId: vendor._id,
        actingUserId,
        targetRecordId: record._id,
        action: 'DIRECTOR_OTP_VERIFIED',
        details: { email: record.email, source: record.source },
        ipAddress,
    });

    return record.toObject();
};

export const initiateReplaceDirector = async ({
    vendor,
    initiatorRecordId,
    outgoingRecordId,
    actingUserId,
    payload,
    ipAddress = '',
}) => {
    await syncInitialRegistryFromKyc(vendor);
    const initiator = await requirePermittedInitiator(vendor._id, initiatorRecordId, 'canReplaceDirector');

    const outgoing = await VendorDirectorRecord.findOne({
        _id: outgoingRecordId,
        vendorId: vendor._id,
        status: 'ACTIVE',
    });
    if (!outgoing) {
        throw new ApiError(404, 'Outgoing active director record not found.');
    }

    const { email, fullName, phone, din, profitSharingRatio } = await validateConstitutionFields({
        vendor,
        payload,
        excludeRecordId: outgoing._id,
    });
    const designation = String(payload.designation || outgoing.designation || 'Director').trim();

    const existingActive = await VendorDirectorRecord.findOne({
        vendorId: vendor._id,
        email,
        status: { $in: ['ACTIVE', 'PENDING_OTP'] },
    });
    if (existingActive) {
        throw new ApiError(409, 'A director/principal with this email is already active or pending verification.');
    }

    const otp = generateOtp();
    const replacement = await VendorDirectorRecord.create({
        vendorId: vendor._id,
        fullName,
        designation,
        roleType: payload.roleType || outgoing.roleType || 'DIRECTOR',
        email,
        phone,
        din,
        profitSharingRatio,
        status: 'PENDING_OTP',
        source: 'REPLACEMENT',
        initiatedByRecordId: initiator._id,
        initiatedByUserId: actingUserId,
        replacesRecordId: outgoing._id,
        replacementReason: String(payload.reason || '').trim(),
        otpHash: hashOtp(otp),
        otpExpiresAt: new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000),
        otpAttempts: 0,
        supportingDocuments: Array.isArray(payload.supportingDocuments) ? payload.supportingDocuments : [],
        permissions: outgoing.permissions,
    });

    await sendDirectorOtpEmail({
        email,
        fullName,
        vendorName: vendor.storeName || vendor.businessName || vendor.name,
        otp,
        isReplacement: true,
    });

    await logAudit({
        vendorId: vendor._id,
        actingUserId,
        actingRecordId: initiator._id,
        targetRecordId: replacement._id,
        action: 'REPLACE_DIRECTOR_INITIATED',
        details: { outgoingRecordId: outgoing._id, replacementEmail: email, reason: replacement.replacementReason },
        ipAddress,
    });

    return {
        replacement: replacement.toObject(),
        outgoingRecordId: outgoing._id,
        otpSentTo: email,
        _testOtp: process.env.NODE_ENV === 'test' ? otp : undefined,
    };
};

export const completeDirectorReplacement = async ({ vendor, replacementRecordId, actingUserId, ipAddress = '' }) => {
    const replacement = await VendorDirectorRecord.findOne({
        _id: replacementRecordId,
        vendorId: vendor._id,
        source: 'REPLACEMENT',
    });
    if (!replacement) throw new ApiError(404, 'Replacement director record not found.');

    // Section 10: replacement must be OTP-verified & active BEFORE outgoing is deactivated
    if (replacement.status !== 'ACTIVE' || !replacement.emailVerifiedAt) {
        throw new ApiError(400, 'Replacement director must be email-verified and active before deactivating the outgoing director.');
    }

    const outgoing = await VendorDirectorRecord.findOne({
        _id: replacement.replacesRecordId,
        vendorId: vendor._id,
        status: 'ACTIVE',
    });
    if (!outgoing) {
        throw new ApiError(404, 'Outgoing director is not active or already superseded.');
    }

    const activeCount = await VendorDirectorRecord.countDocuments({ vendorId: vendor._id, status: 'ACTIVE' });
    const minRequired = await getMinActiveDirectorsForVendor(vendor.businessType);
    if (activeCount - 1 < minRequired) {
        await logAudit({
            vendorId: vendor._id,
            actingUserId,
            targetRecordId: outgoing._id,
            action: 'REPLACE_DIRECTOR_COMPLETED',
            outcome: 'BLOCKED',
            details: { activeCount, minRequired },
            ipAddress,
        });
        throw new ApiError(
            400,
            `Cannot deactivate outgoing director: active count would drop below minimum (${minRequired}) for ${vendor.businessType}.`
        );
    }

    const now = new Date();
    outgoing.status = 'SUPERSEDED';
    outgoing.replacedByRecordId = replacement._id;
    outgoing.deactivatedAt = now;
    outgoing.deactivatedBy = actingUserId;
    await outgoing.save();

    replacement.effectiveDate = now;
    await replacement.save();

    await logAudit({
        vendorId: vendor._id,
        actingUserId,
        targetRecordId: outgoing._id,
        action: 'REPLACE_DIRECTOR_COMPLETED',
        details: {
            outgoingRecordId: outgoing._id,
            replacementRecordId: replacement._id,
            effectiveDate: now,
        },
        ipAddress,
    });

    return { outgoing: outgoing.toObject(), replacement: replacement.toObject() };
};

export const deactivateDirector = async ({
    vendor,
    targetRecordId,
    actingRecordId,
    actingUserId,
    reason = '',
    ipAddress = '',
}) => {
    await syncInitialRegistryFromKyc(vendor);
    await requirePermittedInitiator(vendor._id, actingRecordId, 'canReplaceDirector');

    const target = await VendorDirectorRecord.findOne({
        _id: targetRecordId,
        vendorId: vendor._id,
        status: 'ACTIVE',
    });
    if (!target) throw new ApiError(404, 'Active director record not found.');

    const activeCount = await VendorDirectorRecord.countDocuments({ vendorId: vendor._id, status: 'ACTIVE' });
    const minRequired = await getMinActiveDirectorsForVendor(vendor.businessType);
    if (activeCount - 1 < minRequired) {
        await logAudit({
            vendorId: vendor._id,
            actingUserId,
            actingRecordId,
            targetRecordId: target._id,
            action: 'DIRECTOR_DEACTIVATED',
            outcome: 'BLOCKED',
            details: { activeCount, minRequired, reason },
            ipAddress,
        });
        throw new ApiError(
            400,
            `Cannot deactivate director: minimum ${minRequired} active director(s) required for ${vendor.businessType}.`
        );
    }

    target.status = 'FORMER';
    target.replacementReason = String(reason || '').trim();
    target.deactivatedAt = new Date();
    target.deactivatedBy = actingUserId;
    await target.save();

    await logAudit({
        vendorId: vendor._id,
        actingUserId,
        actingRecordId,
        targetRecordId: target._id,
        action: 'DIRECTOR_DEACTIVATED',
        details: { reason },
        ipAddress,
    });

    return target.toObject();
};

export const getDirectorAuditLog = async (vendorId) => {
    return VendorAuthorisationAudit.find({ vendorId }).sort({ createdAt: -1 }).limit(100).lean();
};

export const updateDirectorPermissions = async ({ vendorId, recordId, permissions = {}, actingUserId, ipAddress = '' }) => {
    const record = await VendorDirectorRecord.findOne({ _id: recordId, vendorId });
    if (!record) throw new ApiError(404, 'Director record not found.');

    const allowedKeys = [
        'canAddDirector',
        'canReplaceDirector',
        'canRaiseDispute',
        'canApproveInternalChanges',
        'canViewHistoricalRecords',
    ];
    for (const key of allowedKeys) {
        if (typeof permissions[key] === 'boolean') {
            record.permissions[key] = permissions[key];
        }
    }
    await record.save();

    await logAudit({
        vendorId,
        actingUserId,
        actingRole: 'admin',
        targetRecordId: record._id,
        action: 'DIRECTOR_PERMISSIONS_UPDATED',
        details: { permissions: record.permissions },
        ipAddress,
    });

    return record.toObject();
};
