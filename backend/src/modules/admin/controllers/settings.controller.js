import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import Settings from '../../../models/Settings.model.js';
import {
    clearTransporterCache,
    testSmtpConnection,
    getEffectiveEmailConfig,
    defaultSmtpPort,
} from '../../../services/email.service.js';

const PASSWORD_MASK = '••••••••';

const normalizeHost = (host) => String(host || '').trim().toLowerCase();
const normalizeUser = (user) => String(user || '').trim().toLowerCase();

/**
 * @desc    Get specific settings by key
 * @route   GET /api/admin/settings/:key
 * @access  Private (Admin)
 */
export const getSettings = asyncHandler(async (req, res) => {
    const { key } = req.params;
    
    const setting = await Settings.findOne({ key }).lean();
    let value = setting ? setting.value : null;

    // Secure handling of secrets: mask SMTP password when returning to admin frontend
    if (key === 'email' && value && typeof value === 'object') {
        value = { ...value };
        if (value.smtpPassword) {
            value.smtpPassword = '••••••••';
            value.hasPassword = true;
        } else {
            value.hasPassword = false;
        }
    }
    
    res.status(200).json(new ApiResponse(200, value, `Settings for ${key} fetched successfully.`));
});

/**
 * @desc    Update or create settings by key
 * @route   PUT /api/admin/settings/:key
 * @access  Private (Admin)
 */
export const updateSettings = asyncHandler(async (req, res) => {
    const { key } = req.params;
    let value = req.body.value !== undefined ? req.body.value : req.body;
    
    let setting = await Settings.findOne({ key });
    
    if (key === 'email' && value && typeof value === 'object') {
        value = { ...value };
        const existingVal = setting ? setting.value : {};
        if (value.clearSmtpPassword === true) {
            // Explicit removal: fall back to SMTP_PASS from the environment at send time
            value.smtpPassword = '';
        } else if (value.smtpPassword === PASSWORD_MASK || !value.smtpPassword) {
            // Masked or empty field means "unchanged": keep the stored password.
            // The env password is not copied into the DB; it is used as a fallback at send time.
            value.smtpPassword = existingVal?.smtpPassword || '';
        }
        delete value.clearSmtpPassword;
        delete value.hasPassword;
    }

    if (setting) {
        setting.value = value;
        await setting.save();
    } else {
        setting = await Settings.create({ key, value });
    }

    if (key === 'email') {
        // Cleared only after the save, so a send that races this request cannot
        // re-cache a transporter built from the old settings.
        clearTransporterCache();
    }
    
    // Return sanitized response with password masked
    let returnVal = setting.value;
    if (key === 'email' && returnVal && typeof returnVal === 'object') {
        returnVal = { ...returnVal };
        if (returnVal.smtpPassword) {
            returnVal.smtpPassword = PASSWORD_MASK;
            returnVal.hasPassword = true;
        } else {
            returnVal.hasPassword = false;
        }
    }
    
    res.status(200).json(new ApiResponse(200, returnVal, `Settings for ${key} updated successfully.`));
});

/**
 * @desc    Test SMTP email connection with provided or saved settings
 * @route   POST /api/admin/settings/email/test
 * @access  Private (Admin / Super Admin)
 */
export const testEmailSettings = asyncHandler(async (req, res) => {
    const { smtpHost, smtpPort, smtpUser, smtpPassword, testRecipient, fromEmail, fromName } = req.body;

    const saved = await getEffectiveEmailConfig();
    const host = String(smtpHost || saved.host || '').trim();
    const user = String(smtpUser || saved.user || '').trim();
    const port = Number(smtpPort) || (normalizeHost(host) === normalizeHost(saved.host) ? saved.port : defaultSmtpPort(host));

    let resolvedPassword = smtpPassword;
    if (!resolvedPassword || resolvedPassword === PASSWORD_MASK) {
        // The stored password may only be sent to the server and account it was saved for.
        // Otherwise a request with a different host would hand the secret to that host.
        const sameTarget = normalizeHost(host) === normalizeHost(saved.host)
            && normalizeUser(user) === normalizeUser(saved.user);
        if (!sameTarget) {
            return res.status(400).json(new ApiResponse(
                400,
                null,
                'SMTP host or username differs from the saved settings. Enter the password to test these settings.'
            ));
        }
        resolvedPassword = saved.pass;
    }

    const testConfig = {
        smtpHost: host,
        smtpPort: port,
        smtpUser: user,
        smtpPassword: resolvedPassword,
        fromEmail: fromEmail || saved.fromEmail || user,
        fromName: fromName || saved.fromName,
        recipientEmail: testRecipient || req.user?.email || user,
    };

    try {
        const result = await testSmtpConnection(testConfig);
        const message = 'SMTP configuration verified and test email dispatched successfully.';
        res.status(200).json(new ApiResponse(200, result, result.warning ? `${message} Warning: ${result.warning}` : message));
    } catch (testErr) {
        console.error('[SettingsController] SMTP Test Failed:', testErr.message);
        res.status(400).json(new ApiResponse(400, null, `SMTP Test Failed: ${testErr.message}`));
    }
});
