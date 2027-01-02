import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Admin from '../../../models/Admin.model.js';
import { logActivity } from '../../../services/auditLog.service.js';
import { sendSecurityAlert } from '../../../services/adminNotification.service.js';

const CLASS_PREFIX_MAP = {
    employee: 'PLE-EMP-',
    director: 'PLE-DIR-',
    consultant: 'PLE-CON-',
    intern: 'PLE-INT-',
    superadmin: 'PLE-SA-'
};

/**
 * Safely generate the next sequential unique Identity ID for a class
 */
export const generateUniqueIdentityId = async (identityClass = 'employee', role = 'account_team') => {
    let normalizedClass = String(identityClass || '').toLowerCase();
    if (role === 'superadmin' || role === 'admin' || normalizedClass === 'superadmin') {
        normalizedClass = 'superadmin';
    }
    const prefix = CLASS_PREFIX_MAP[normalizedClass] || 'PLE-EMP-';

    // Find the latest identity ID starting with this prefix
    const regex = new RegExp(`^${prefix}(\\d+)$`);
    const latestWithPrefix = await Admin.find({ identityId: regex })
        .sort({ identityId: -1 })
        .limit(10)
        .select('identityId')
        .lean();

    let maxNum = 0;
    for (const doc of latestWithPrefix) {
        const match = doc.identityId?.match(regex);
        if (match && match[1]) {
            const num = parseInt(match[1], 10);
            if (!isNaN(num) && num > maxNum) {
                maxNum = num;
            }
        }
    }

    let nextNum = maxNum + 1;
    let candidateId = `${prefix}${String(nextNum).padStart(6, '0')}`;

    // Verify uniqueness in case of gaps or concurrency
    let exists = await Admin.exists({ identityId: candidateId });
    while (exists) {
        nextNum += 1;
        candidateId = `${prefix}${String(nextNum).padStart(6, '0')}`;
        exists = await Admin.exists({ identityId: candidateId });
    }

    return candidateId;
};

// A plain admin must not take over or lock out a Super Admin account.
const assertCanManage = (actor, member) => {
    if (member.role === 'superadmin' && actor?.role !== 'superadmin') {
        throw new ApiError(403, 'Only a Super Admin can change another Super Admin account.');
    }
};

// GET /api/admin/account-team/next-id?class=employee&role=superadmin
export const getNextId = asyncHandler(async (req, res) => {
    const identityClass = req.query.class || (req.query.role === 'superadmin' ? 'superadmin' : 'employee');
    const role = req.query.role || (identityClass === 'superadmin' ? 'superadmin' : 'account_team');
    const nextId = await generateUniqueIdentityId(identityClass, role);
    return res.status(200).json(new ApiResponse(200, { nextId, identityClass, role }, 'Next Identity ID generated.'));
});

// POST /api/admin/account-team/provision
export const provisionMember = asyncHandler(async (req, res) => {
    const {
        role = 'account_team',
        identityClass = 'employee',
        identityId: requestedIdentityId,
        name,
        email,
        phone,
        department,
        designation,
        contractType = 'Full-Time',
        joiningDate,
        personalSecret,
        initialPassword
    } = req.body;

    if (!name || !name.trim()) throw new ApiError(400, 'Full Name is required.');
    if (!email || !email.trim()) throw new ApiError(400, 'Corporate Email is required.');
    if (!department || !department.trim()) throw new ApiError(400, 'Department is required.');
    if (!designation || !designation.trim()) throw new ApiError(400, 'Designation is required.');
    if (!personalSecret || String(personalSecret).trim().length < 4) {
        throw new ApiError(400, 'Personal Secret Code must be at least 4 characters.');
    }
    if (!initialPassword || String(initialPassword).length < 6) {
        throw new ApiError(400, 'Initial Domain Password must be at least 6 characters.');
    }

    const isSuperAdmin = role === 'superadmin' || role === 'admin';
    if (isSuperAdmin && req.user?.role !== 'superadmin') {
        throw new ApiError(403, 'Only a Super Admin can create another Super Admin.');
    }
    const finalRole = isSuperAdmin ? 'superadmin' : 'account_team';
    const finalUserType = isSuperAdmin ? 'superadmin' : 'account_team';
    const finalIdentityClass = isSuperAdmin ? 'superadmin' : (identityClass ? String(identityClass).toLowerCase() : 'employee');

    const normalizedEmail = email.trim().toLowerCase();

    // Check if email already exists
    const existing = await Admin.findOne({ email: normalizedEmail });
    if (existing) {
        throw new ApiError(409, `An account with email "${normalizedEmail}" already exists.`);
    }

    // Determine final Identity ID: Admin-specified or auto-generated
    let identityId;
    if (requestedIdentityId && requestedIdentityId.trim()) {
        identityId = requestedIdentityId.trim().toUpperCase();
        // Check uniqueness for custom identity ID
        const existingId = await Admin.findOne({ identityId });
        if (existingId) {
            throw new ApiError(409, `Identity ID "${identityId}" already exists. Please enter a different ID.`);
        }
    } else {
        identityId = await generateUniqueIdentityId(finalIdentityClass, finalRole);
    }

    // Hash personal secret securely
    const personalSecretHash = await Admin.hashPersonalSecret(personalSecret);

    // Create user
    const member = new Admin({
        name: name.trim(),
        email: normalizedEmail,
        password: initialPassword, // pre-save hook will hash this
        role: finalRole,
        userType: finalUserType,
        identityId,
        identityClass: finalIdentityClass,
        personalSecretHash,
        phone: phone ? phone.trim() : undefined,
        department: department.trim(),
        designation: designation.trim(),
        contractType,
        joiningDate: joiningDate ? new Date(joiningDate) : new Date(),
        status: 'active',
        isActive: true,
        createdBy: req.user?.id || null
    });

    await member.save();

    // Audit log
    await logActivity({
        actor: req.user,
        action: isSuperAdmin ? 'SUPER_ADMIN_PROVISIONED' : 'IDENTITY_PROVISIONED',
        module: 'ACCOUNT_TEAM',
        entityType: 'Admin',
        entityId: member._id,
        description: `Provisioned ${isSuperAdmin ? 'Super Administrator' : 'organizational identity'} ${identityId} for ${name.trim()} (${department.trim()} - ${designation.trim()})`,
        req,
        status: 'SUCCESS',
        metadata: {
            identityId,
            identityClass: finalIdentityClass,
            role: finalRole,
            name: member.name,
            email: member.email,
            department: member.department,
            designation: member.designation,
            contractType: member.contractType
        }
    });

    // Security Notification Item 188: Employee/Admin account created
    sendSecurityAlert({
        user: member,
        recipientEmail: member.email,
        eventType: isSuperAdmin ? 'admin_created' : 'employee_created',
        ipAddress: req.ip || req.connection?.remoteAddress,
        userAgent: req.headers['user-agent'] || 'Admin Console',
        details: [
            { label: 'Identity ID', value: identityId },
            { label: 'Role', value: isSuperAdmin ? 'Super Administrator' : 'Account Team Member' },
            { label: 'Department', value: member.department },
            { label: 'Designation', value: member.designation },
        ]
    }).catch(err => console.warn(`[SecurityAlert] Account created email failed: ${err.message}`));

    return res.status(201).json(new ApiResponse(201, {
        id: member._id,
        identityId: member.identityId,
        identityClass: member.identityClass,
        name: member.name,
        email: member.email,
        phone: member.phone,
        department: member.department,
        designation: member.designation,
        role: member.role,
        contractType: member.contractType,
        status: member.status,
        joiningDate: member.joiningDate,
        createdAt: member.createdAt
    }, `Organizational Identity ${identityId} successfully provisioned.`));
});

// GET /api/admin/account-team
export const getTeamMembers = asyncHandler(async (req, res) => {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 15));
    const skip = (page - 1) * limit;

    const { q, status, department, identityClass, role } = req.query;
    const filter = {
        role: { $in: ['account_team', 'admin', 'superadmin'] }
    };

    if (role && role !== 'all') {
        if (role === 'superadmin' || role === 'admin') {
            filter.role = { $in: ['superadmin', 'admin'] };
        } else {
            filter.role = 'account_team';
        }
    }

    if (q) {
        const queryRegex = new RegExp(q.trim(), 'i');
        filter.$or = [
            { name: queryRegex },
            { email: queryRegex },
            { identityId: queryRegex },
            { department: queryRegex },
            { designation: queryRegex }
        ];
    }

    if (status && status !== 'all') {
        filter.status = status;
    }

    if (department && department !== 'all') {
        filter.department = new RegExp(`^${department.trim()}$`, 'i');
    }

    if (identityClass && identityClass !== 'all') {
        filter.identityClass = identityClass.toLowerCase();
    }

    const [members, total] = await Promise.all([
        Admin.find(filter)
            .select('-password -personalSecretHash -refreshTokenHash -twoFactorOtp')
            .populate('createdBy', 'name email identityId')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)
            .lean(),
        Admin.countDocuments(filter)
    ]);

    return res.status(200).json(new ApiResponse(200, {
        members,
        total,
        page,
        totalPages: Math.ceil(total / limit)
    }, 'Account team members fetched successfully.'));
});

// GET /api/admin/account-team/:id
export const getMemberById = asyncHandler(async (req, res) => {
    const member = await Admin.findById(req.params.id)
        .select('-password -personalSecretHash -refreshTokenHash -twoFactorOtp')
        .populate('createdBy', 'name email identityId')
        .lean();

    if (!member) throw new ApiError(404, 'Team member not found.');
    return res.status(200).json(new ApiResponse(200, member, 'Member details fetched.'));
});

// PATCH /api/admin/account-team/:id
export const updateMember = asyncHandler(async (req, res) => {
    const { name, phone, department, designation, contractType, joiningDate } = req.body;

    const member = await Admin.findById(req.params.id);
    if (!member) throw new ApiError(404, 'Team member not found.');
    assertCanManage(req.user, member);

    if (member.role === 'account_team' && typeof req.body.payoutManager === 'boolean') {
        member.payoutManager = req.body.payoutManager;
    }
    if (name) member.name = name.trim();
    if (phone !== undefined) member.phone = phone.trim();
    if (department) member.department = department.trim();
    if (designation) member.designation = designation.trim();
    if (contractType) member.contractType = contractType;
    if (joiningDate) member.joiningDate = new Date(joiningDate);

    await member.save();

    await logActivity({
        actor: req.user,
        action: 'IDENTITY_UPDATED',
        module: 'ACCOUNT_TEAM',
        entityType: 'Admin',
        entityId: member._id,
        description: `Updated profile details for team member ${member.name} (${member.identityId || member.email})`,
        req,
        status: 'SUCCESS',
        metadata: {
            identityId: member.identityId,
            name: member.name,
            department: member.department,
            payoutManager: member.payoutManager,
            designation: member.designation
        }
    });

    return res.status(200).json(new ApiResponse(200, member, 'Member details updated successfully.'));
});

// PATCH /api/admin/account-team/:id/status
export const toggleMemberStatus = asyncHandler(async (req, res) => {
    const { status } = req.body;
    if (!status || !['active', 'inactive'].includes(status)) {
        throw new ApiError(400, 'Valid status ("active" or "inactive") is required.');
    }

    const member = await Admin.findById(req.params.id);
    if (!member) throw new ApiError(404, 'Team member not found.');
    assertCanManage(req.user, member);

    // Prevent deactivating own Super Admin account
    if (String(member._id) === String(req.user.id)) {
        throw new ApiError(400, 'You cannot deactivate your own account.');
    }

    member.status = status;
    member.isActive = status === 'active';
    await member.save();

    await logActivity({
        actor: req.user,
        action: status === 'active' ? 'IDENTITY_ACTIVATED' : 'IDENTITY_DEACTIVATED',
        module: 'ACCOUNT_TEAM',
        entityType: 'Admin',
        entityId: member._id,
        description: `${status === 'active' ? 'Activated' : 'Deactivated'} account for ${member.name} (${member.identityId || member.email})`,
        req,
        status: 'SUCCESS',
        metadata: {
            identityId: member.identityId,
            newStatus: status
        }
    });

    // Security Notification Item 189: Employee account disabled
    if (status === 'inactive') {
        sendSecurityAlert({
            user: member,
            recipientEmail: member.email,
            eventType: 'employee_disabled',
            ipAddress: req.ip || req.connection?.remoteAddress,
            userAgent: req.headers['user-agent'] || 'Admin Console',
            details: [
                { label: 'Identity ID', value: member.identityId || 'N/A' },
                { label: 'Deactivated By', value: req.user?.name || req.user?.email || 'Super Admin' },
            ]
        }).catch(err => console.warn(`[SecurityAlert] Employee disabled email failed: ${err.message}`));
    }

    return res.status(200).json(new ApiResponse(200, {
        id: member._id,
        status: member.status,
        isActive: member.isActive
    }, `Team member marked as ${status}.`));
});

// POST /api/admin/account-team/:id/reset-credentials
export const resetCredentials = asyncHandler(async (req, res) => {
    const { newPassword, newPersonalSecret } = req.body;

    if (!newPassword && !newPersonalSecret) {
        throw new ApiError(400, 'Please provide at least a new password or a new personal secret code.');
    }

    const member = await Admin.findById(req.params.id);
    if (!member) throw new ApiError(404, 'Team member not found.');
    assertCanManage(req.user, member);

    const changes = [];

    if (newPassword) {
        if (String(newPassword).length < 6) {
            throw new ApiError(400, 'New password must be at least 6 characters.');
        }
        // Plain text here: the Admin model's pre-save hook hashes it (hashing twice made the new password unusable).
        member.password = String(newPassword);
        changes.push('password');
    }

    if (newPersonalSecret) {
        if (String(newPersonalSecret).length < 4) {
            throw new ApiError(400, 'New personal secret code must be at least 4 characters.');
        }
        member.personalSecretHash = await Admin.hashPersonalSecret(newPersonalSecret);
        changes.push('personalSecret');
    }

    await member.save();

    await logActivity({
        actor: req.user,
        action: 'CREDENTIAL_RESET',
        module: 'ACCOUNT_TEAM',
        entityType: 'Admin',
        entityId: member._id,
        description: `Reset credentials (${changes.join(', ')}) for ${member.name} (${member.identityId || member.email})`,
        req,
        status: 'SUCCESS',
        metadata: {
            identityId: member.identityId,
            credentialsChanged: changes
        }
    });

    // Security Notification Item 169: Password changed
    if (changes.includes('password')) {
        sendSecurityAlert({
            user: member,
            recipientEmail: member.email,
            eventType: 'password_changed',
            ipAddress: req.ip || req.connection?.remoteAddress,
            userAgent: req.headers['user-agent'] || 'Admin Console',
            details: [
                { label: 'Updated Credentials', value: changes.join(', ') },
                { label: 'Action By', value: req.user?.name || req.user?.email || 'Super Admin' }
            ]
        }).catch(err => console.warn(`[SecurityAlert] Password changed email failed: ${err.message}`));
    }

    return res.status(200).json(new ApiResponse(200, null, 'Credentials successfully reset.'));
});

export default {
    getNextId,
    provisionMember,
    getTeamMembers,
    getMemberById,
    updateMember,
    toggleMemberStatus,
    resetCredentials
};
