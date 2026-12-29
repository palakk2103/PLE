import Notification from '../models/Notification.model.js';
import Settings from '../models/Settings.model.js';
import { sendEmail } from './email.service.js';
import { resolveAdminRecipients } from './adminNotification.service.js';
import { getDisplayChatCode } from '../utils/generateChatCode.js';

export const MODERATION_ROUTING_SETTINGS_KEY = 'chat_moderation_routing';

export const DEFAULT_ROUTING_CATEGORIES = [
    'CONTACT_SHARING',
    'PAYMENT_DIVERSION',
    'SCAM_FRAUD',
    'HARASSMENT',
    'ABUSE',
    'SPAM',
    'PHISHING',
    'PROHIBITED_CONTENT',
    'PHONE_NUMBER',
    'UPI_ID',
    'BANK_DETAILS',
    'EXTERNAL_CONTACT',
    'OTHER',
];

/**
 * Returns the configured category -> email list mapping from Settings.
 */
export const getModerationEmailRouting = async () => {
    try {
        const doc = await Settings.findOne({ key: MODERATION_ROUTING_SETTINGS_KEY }).lean();
        const val = doc?.value && typeof doc.value === 'object' ? doc.value : {};
        return {
            defaultEmails: Array.isArray(val.defaultEmails) ? val.defaultEmails : [],
            categoryEmails: val.categoryEmails && typeof val.categoryEmails === 'object' ? val.categoryEmails : {},
        };
    } catch {
        return { defaultEmails: [], categoryEmails: {} };
    }
};

/**
 * Resolves recipient emails for a specific moderation/report category.
 */
export const resolveModerationRecipients = async (category) => {
    const routing = await getModerationEmailRouting();
    const catKey = String(category || 'OTHER').toUpperCase();
    const specific = routing.categoryEmails?.[catKey];
    const list = Array.isArray(specific) && specific.length > 0
        ? specific
        : (routing.defaultEmails.length > 0 ? routing.defaultEmails : []);

    if (list.length > 0) {
        return [...new Set(list.map((e) => String(e).trim().toLowerCase()).filter(Boolean))];
    }
    return resolveAdminRecipients();
};

/**
 * Sends an admin panel notification + category-routed email when a user/vendor submits a chat report.
 */
export const notifyAdminOfChatReport = async ({ report, thread, vendorName, reporterName }) => {
    if (!report) return;
    const chatCode = getDisplayChatCode(thread);
    const reasonLabel = String(report.reason || 'OTHER').replace(/_/g, ' ');
    const storeLabel = vendorName || thread?.vendorId?.storeName || 'Store';

    // 1. Admin Panel Notification
    try {
        await Notification.create({
            recipientType: 'admin',
            title: `Chat Report (${chatCode || 'Thread'}): ${reasonLabel}`,
            message: `${reporterName || report.reporterType} reported ${report.reportedUserType} (${storeLabel}) for ${reasonLabel}.`,
            type: 'chat',
            data: {
                reportId: String(report._id),
                threadId: String(report.threadId || ''),
                chatCode: chatCode || '',
                reason: String(report.reason || ''),
                vendorId: String(thread?.vendorId?._id || thread?.vendorId || ''),
            },
        });
    } catch (err) {
        console.warn('Failed to create admin notification for chat report:', err.message);
    }

    // 2. Category-routed Email Alert (non-blocking)
    try {
        const recipients = await resolveModerationRecipients(report.reason);
        if (recipients.length > 0) {
            const subject = `[PLE Moderation] Chat Report ${chatCode ? `(${chatCode}) ` : ''}- ${reasonLabel}`;
            const html = `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e5e7eb; border-radius: 10px;">
                    <h2 style="color: #991b1b; margin-top: 0;">New Chat Abuse Report</h2>
                    <p><strong>Chat ID:</strong> ${chatCode || String(report.threadId || 'N/A')}</p>
                    <p><strong>Store / Vendor:</strong> ${storeLabel}</p>
                    <p><strong>Reason:</strong> ${reasonLabel}</p>
                    <p><strong>Reported By:</strong> ${reporterName || report.reporterType} (${report.reporterType})</p>
                    <p><strong>Reported User Type:</strong> ${report.reportedUserType}</p>
                    ${report.description ? `<p><strong>Details:</strong> ${report.description}</p>` : ''}
                    <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 16px 0;" />
                    <p style="font-size: 12px; color: #6b7280;">Please review this report in Admin Panel → Support Desk → Chat Moderation.</p>
                </div>
            `;
            await Promise.allSettled(recipients.map((to) => sendEmail({ to, subject, html })));
        }
    } catch (err) {
        console.warn('Failed to send moderation routing email:', err.message);
    }
};

/**
 * Sends an admin panel notification when an automated chat policy violation is triggered.
 */
export const notifyAdminOfChatViolation = async ({ violation, thread, vendorName }) => {
    if (!violation) return;
    const chatCode = getDisplayChatCode(thread);
    const catLabel = String(violation.category || 'POLICY').replace(/_/g, ' ');
    const storeLabel = vendorName || 'Store';

    try {
        await Notification.create({
            recipientType: 'admin',
            title: `Chat Policy ${violation.action}: ${catLabel} (${chatCode || 'Thread'})`,
            message: `${violation.senderType} attempted ${catLabel} in ${storeLabel} chat.`,
            type: 'chat',
            data: {
                violationId: String(violation._id),
                threadId: String(violation.threadId || ''),
                chatCode: chatCode || '',
                category: String(violation.category || ''),
                vendorId: String(violation.vendorId || ''),
            },
        });
    } catch (err) {
        console.warn('Failed to create admin notification for chat violation:', err.message);
    }
};
