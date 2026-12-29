import "../loadEnv.js";
import crypto from 'crypto';
import nodemailer from 'nodemailer';
import Settings from '../models/Settings.model.js';
import EmailLog from '../models/EmailLog.model.js';
import { getOrderStatusEmailTemplate } from '../utils/orderEmailTemplate.js';
import { getInvoiceEmailTemplate } from '../utils/invoiceEmailTemplate.js';
import { ORDER_STATUS_CONFIG } from '../constants/orderStatus.constants.js';

let cachedTransporter = null;
let cachedConfigKey = null;

// A 'pending' log older than this is treated as abandoned (e.g. the process died mid-send)
// and may be claimed again by a new send with the same idempotency key.
const STALE_PENDING_MS = 5 * 60 * 1000;

const PASSWORD_MASK = '••••••••';

const isGmailHost = (host) => typeof host === 'string' && host.toLowerCase().includes('gmail');

/**
 * Default SMTP port for a host: Gmail uses implicit TLS on 465, everything else STARTTLS on 587.
 */
export const defaultSmtpPort = (host) => (isGmailHost(host) ? 465 : 587);

const escapeHtml = (value) => String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/**
 * Mail "from" one domain but sent through an account on another usually fails the from-domain's
 * SPF/DKIM checks, so inboxes file it as spam. Returns a sentence to show, or null.
 */
export const senderMismatchWarning = (smtpUser, fromEmail) => {
    const domain = (address) => String(address || '').split('@')[1]?.trim().toLowerCase();
    const from = domain(fromEmail);
    const account = domain(smtpUser);
    if (!from || !account || from === account) return null;
    return `The "From" address is on ${from} but mail is sent through an account on ${account}. `
        + `It is likely to reach Spam. Send through a ${from} mailbox instead, or ask your mail `
        + `provider to add ${account}'s SPF and DKIM records to ${from}.`;
};

/**
 * Build nodemailer transport options. Certificate checks stay on unless the operator
 * explicitly opts out with SMTP_ALLOW_INSECURE_TLS=true (e.g. a local relay with a self-signed cert).
 */
const buildTransportOptions = ({ host, port, user, pass, pool = false, timeouts = {} }) => {
    const allowInsecureTls = process.env.SMTP_ALLOW_INSECURE_TLS === 'true';
    const secure = port === 465;
    return {
        host,
        port,
        secure,
        // On 587/25 refuse to continue if the server does not offer STARTTLS, so the
        // credentials are never sent in plain text after a downgrade.
        requireTLS: !secure && !allowInsecureTls,
        auth: { user, pass },
        tls: { rejectUnauthorized: !allowInsecureTls, servername: host },
        ...(pool ? { pool: true, maxConnections: 5, maxMessages: 100 } : {}),
        connectionTimeout: timeouts.connection ?? 10000,
        greetingTimeout: timeouts.greeting ?? 10000,
        socketTimeout: timeouts.socket ?? 15000,
    };
};

// Close a replaced transporter after a grace period, so messages already being sent
// through its pool can finish instead of being cut off.
const closeTransporter = (transporter) => {
    if (!transporter?.close) return;
    const timer = setTimeout(() => {
        try {
            transporter.close();
        } catch (err) {
            console.warn('[EmailService] Failed to close transporter:', err.message);
        }
    }, 30000);
    timer.unref?.();
};

/**
 * Clear the cached transporter (call after admin email settings are saved).
 * The pooled connections of the old transporter are closed.
 */
export const clearTransporterCache = () => {
    closeTransporter(cachedTransporter);
    cachedTransporter = null;
    cachedConfigKey = null;
    console.log('[EmailService] Transporter cache cleared.');
};

/**
 * Resolve effective SMTP configuration from DB Settings with environment variable fallbacks
 */
export const getEffectiveEmailConfig = async () => {
    let dbConfig = null;
    try {
        const setting = await Settings.findOne({ key: 'email' }).lean();
        if (setting && setting.value && typeof setting.value === 'object') {
            dbConfig = setting.value;
        }
    } catch (err) {
        console.warn('[EmailService] Could not load email settings from DB, falling back to env:', err.message);
    }

    const cleanDbPass = dbConfig?.smtpPassword ? String(dbConfig.smtpPassword).replace(/\s+/g, '') : null;
    const cleanEnvPass = process.env.SMTP_PASS ? String(process.env.SMTP_PASS).replace(/\s+/g, '') : '';

    const host = dbConfig?.smtpHost || process.env.SMTP_HOST || 'smtp.gmail.com';
    const port = Number(dbConfig?.smtpPort) || Number(process.env.SMTP_PORT) || defaultSmtpPort(host);
    const user = dbConfig?.smtpUser || process.env.SMTP_USER || '';
    const pass = (cleanDbPass && cleanDbPass !== PASSWORD_MASK) ? cleanDbPass : cleanEnvPass;
    const fromName = dbConfig?.fromName || process.env.FROM_NAME || 'Peoples League of Electronics';
    const fromEmail = dbConfig?.fromEmail || process.env.FROM_EMAIL || user;
    const replyToEmail = dbConfig?.replyToEmail || process.env.REPLY_TO_EMAIL || fromEmail;
    const testMode = dbConfig?.testMode ?? (process.env.EMAIL_TEST_MODE === 'true' || process.env.NODE_ENV === 'test');
    const testRecipient = dbConfig?.testRecipient || process.env.EMAIL_TEST_RECIPIENT || null;

    return {
        host,
        port,
        user,
        pass,
        fromName,
        fromEmail,
        replyToEmail,
        testMode,
        testRecipient,
        isGmail: isGmailHost(host),
    };
};

/**
 * Get or initialize the cached nodemailer transporter.
 * The cache is keyed on the effective config, so a settings change made on any server
 * instance (or in the environment) is picked up on the next send without a restart.
 * @param {boolean} [forceRefresh]
 * @param {Object} [config] - Already-resolved config from getEffectiveEmailConfig (avoids a second DB read)
 */
export const getTransporter = async (forceRefresh = false, config = null) => {
    const effective = config || await getEffectiveEmailConfig();
    const passHash = crypto.createHash('sha256').update(effective.pass || '').digest('hex');
    const configFingerprint = `${effective.host}:${effective.port}:${effective.user}:${passHash}`;

    if (cachedTransporter && cachedConfigKey === configFingerprint && !forceRefresh) {
        return cachedTransporter;
    }

    const previous = cachedTransporter;
    cachedTransporter = nodemailer.createTransport(buildTransportOptions({
        host: effective.host,
        port: effective.port,
        user: effective.user,
        pass: effective.pass,
        pool: true,
    }));
    const warning = senderMismatchWarning(effective.user, effective.fromEmail);
    if (warning) console.warn(`[EmailService] ${warning}`);
    cachedConfigKey = configFingerprint;
    // Close the old pool so its connections (and stale credentials) are released
    if (previous && previous !== cachedTransporter) closeTransporter(previous);
    return cachedTransporter;
};

/**
 * Check if a specific notification type is enabled in Admin settings
 * @param {string} notificationType - e.g. 'orderConfirmation', 'shippingUpdate', 'deliveryUpdate'
 * @returns {Promise<boolean>}
 */
export const isNotificationEnabled = async (notificationType) => {
    try {
        const setting = await Settings.findOne({ key: 'notifications' }).lean();
        if (!setting || !setting.value) return true; // Default to enabled if not configured
        const emailNotifications = setting.value.email || {};
        if (notificationType in emailNotifications) {
            return emailNotifications[notificationType] !== false;
        }
        return true;
    } catch (err) {
        console.warn(`[EmailService] Failed to check notification toggle '${notificationType}':`, err.message);
        return true;
    }
};

/**
 * Test SMTP connection with provided or saved credentials
 * @param {Object} options - { smtpHost, smtpPort, smtpUser, smtpPassword, recipientEmail, fromName, fromEmail }
 */
export const testSmtpConnection = async ({ smtpHost, smtpPort, smtpUser, smtpPassword, recipientEmail, fromName, fromEmail }) => {
    const cleanPass = (smtpPassword || '').replace(/\s+/g, '');
    const port = Number(smtpPort) || defaultSmtpPort(smtpHost);

    const tempTransporter = nodemailer.createTransport(buildTransportOptions({
        host: smtpHost,
        port,
        user: smtpUser,
        pass: cleanPass,
        timeouts: { connection: 8000, greeting: 8000, socket: 10000 },
    }));

    let sendResult = null;
    try {
        // Verify SMTP handshake
        await tempTransporter.verify();

        if (recipientEmail) {
            const testFromName = fromName || 'Peoples League of Electronics (Test)';
            const testFromEmail = fromEmail || smtpUser;
            sendResult = await tempTransporter.sendMail({
                from: { name: testFromName, address: testFromEmail },
                to: recipientEmail,
                subject: '[PLE Store] SMTP Configuration Test Verification',
                text: `This is a test notification verifying that the PLE Store SMTP connection to ${smtpHost}:${port} is functioning correctly.`,
                html: `
                <div style="font-family: sans-serif; padding: 20px; border: 1px solid #e5e7eb; border-radius: 8px; max-width: 500px;">
                    <h2 style="color: #16a34a; margin-top: 0;">✓ SMTP Connected Successfully</h2>
                    <p>Your email service configuration on <strong>Peoples League of Electronics</strong> is operational.</p>
                    <ul style="color: #4b5563; font-size: 14px; line-height: 1.6;">
                        <li><strong>Host:</strong> ${escapeHtml(smtpHost)}</li>
                        <li><strong>Port:</strong> ${escapeHtml(port)}</li>
                        <li><strong>User:</strong> ${escapeHtml(smtpUser)}</li>
                        <li><strong>Timestamp:</strong> ${new Date().toISOString()}</li>
                    </ul>
                </div>
            `,
            });
        }
    } finally {
        tempTransporter.close();
    }

    return {
        verified: true,
        message: 'SMTP credentials verified successfully.',
        warning: senderMismatchWarning(smtpUser, fromEmail || smtpUser),
        messageId: sendResult?.messageId || null,
    };
};

/**
 * Send an email with delivery logging, idempotency, and non-blocking safety
 * @param {Object} options
 * @param {string} options.to - Recipient email
 * @param {string} options.subject - Email subject
 * @param {string} [options.html] - HTML content
 * @param {string} [options.text] - Plain text content
 * @param {Array} [options.attachments] - Array of attachments
 * @param {string} [options.recipientType] - 'customer' | 'vendor' | 'admin' | 'internal' | 'other'
 * @param {string} [options.template] - Template identifier
 * @param {string} [options.idempotencyKey] - Optional unique key to prevent duplicate sends
 * @param {Object} [options.metadata] - Optional business references (orderId, invoiceId, etc.)
 * @param {boolean} [options.throwOnError] - Whether to rethrow error or handle safely (default: false)
 * @param {boolean} [options.retryable] - Store the body on failure so it can be retried (default: true).
 *        Pass false for emails that contain secrets such as one-time codes.
 */
export const sendEmail = async ({
    to,
    subject,
    html,
    text,
    attachments = [],
    recipientType = 'customer',
    template = 'generic',
    idempotencyKey = null,
    metadata = {},
    throwOnError = false,
    retryable = true,
}) => {
    if (!to) {
        console.warn('[EmailService] sendEmail called without recipient email.');
        return { success: false, error: 'Recipient email is required.' };
    }

    // 1. Idempotency Check
    if (idempotencyKey) {
        try {
            const existingLog = await EmailLog.findOne({ idempotencyKey, status: 'sent' }).lean();
            if (existingLog) {
                console.log(`[EmailService] Idempotency match for key '${idempotencyKey}'. Email already sent. Skipping.`);
                return {
                    success: true,
                    alreadySent: true,
                    messageId: existingLog.messageId,
                    emailLogId: existingLog._id,
                };
            }
        } catch (dbErr) {
            console.warn('[EmailService] Idempotency lookup error:', dbErr.message);
        }
    }

    // 2. Resolve Config
    const config = await getEffectiveEmailConfig();
    let targetRecipient = to;
    const hasCredentials = Boolean(config.user && config.pass);
    const isMockSend = (process.env.NODE_ENV === 'test' || config.testMode) && !hasCredentials;

    // Test mode redirection
    if (config.testMode && config.testRecipient) {
        console.log(`[EmailService] Test mode active. Redirecting email from ${to} to test recipient: ${config.testRecipient}`);
        targetRecipient = config.testRecipient;
    }

    // Test mode with real credentials but nowhere safe to redirect: never email real recipients.
    const blockedByTestMode = config.testMode && !config.testRecipient && !isMockSend;

    // 3. Create or claim the EmailLog entry
    const logFields = {
        recipient: targetRecipient,
        recipientType,
        subject,
        template,
        status: 'pending',
        metadata: {
            ...metadata,
            originalRecipient: targetRecipient !== to ? to : undefined,
        },
    };

    let emailLog = null;
    try {
        emailLog = await EmailLog.create({ ...logFields, idempotencyKey: idempotencyKey || undefined });
    } catch (logErr) {
        if (idempotencyKey && logErr.code === 11000) {
            // Another send with this key exists. Take it over only if it failed or was abandoned;
            // the status check and the update are one atomic operation, so two concurrent
            // callers can never both win the claim.
            emailLog = await EmailLog.findOneAndUpdate(
                {
                    idempotencyKey,
                    $or: [
                        { status: 'failed' },
                        { status: 'skipped' },
                        { status: 'pending', updatedAt: { $lt: new Date(Date.now() - STALE_PENDING_MS) } },
                    ],
                },
                {
                    $set: { ...logFields, errorMessage: null },
                    $inc: { attempts: 1 },
                },
                { new: true }
            ).catch((claimErr) => {
                console.warn('[EmailService] Failed to claim EmailLog record:', claimErr.message);
                return null;
            });

            if (!emailLog) {
                const existing = await EmailLog.findOne({ idempotencyKey }).lean().catch(() => null);
                if (existing?.status === 'sent') {
                    console.log(`[EmailService] Idempotency match for key '${idempotencyKey}'. Email already sent. Skipping.`);
                    return { success: true, alreadySent: true, messageId: existing.messageId, emailLogId: existing._id };
                }
                console.log(`[EmailService] Email with key '${idempotencyKey}' is already being sent. Skipping duplicate.`);
                return { success: true, inFlight: true, emailLogId: existing?._id };
            }
        } else {
            console.warn('[EmailService] Failed to create EmailLog record:', logErr.message);
        }
    }

    // Mock dispatch in test environments with no credentials. Logged as 'skipped', not 'sent',
    // because nothing was actually delivered.
    if (isMockSend) {
        console.log(`[EmailService] [MOCK SEND] Email mock-delivered to ${targetRecipient}: ${subject}`);
        const mockMessageId = `<mock-${Date.now()}@ple-store.local>`;
        if (emailLog) {
            emailLog.status = 'skipped';
            emailLog.messageId = mockMessageId;
            emailLog.errorMessage = 'Mock send: SMTP credentials not configured (test mode)';
            await emailLog.save().catch(() => {});
        }
        return {
            success: true,
            messageId: mockMessageId,
            mock: true,
            emailLogId: emailLog?._id,
        };
    }

    if (blockedByTestMode) {
        console.warn(`[EmailService] Test mode is on but no test recipient is set. Not sending to ${to}: ${subject}`);
        if (emailLog) {
            emailLog.status = 'skipped';
            emailLog.errorMessage = 'Test mode is enabled without a test recipient; email not sent';
            await emailLog.save().catch(() => {});
        }
        return {
            success: false,
            skipped: true,
            error: 'Test mode is enabled without a test recipient.',
            emailLogId: emailLog?._id,
        };
    }

    // 4. Dispatch Email
    const hasAttachments = Array.isArray(attachments) && attachments.length > 0;
    const mailOptions = {
        from: { name: config.fromName, address: config.fromEmail },
        sender: config.fromEmail,
        replyTo: config.replyToEmail,
        to: targetRecipient,
        subject: config.testMode ? `[TEST] ${subject}` : subject,
        html,
        text,
        ...(hasAttachments ? { attachments } : {}),
    };

    try {
        const transporter = await getTransporter(false, config);
        const info = await transporter.sendMail(mailOptions);
        console.log(`[EmailService] Email sent successfully to ${targetRecipient}: ${info.messageId}`);

        if (emailLog) {
            emailLog.status = 'sent';
            emailLog.messageId = info.messageId;
            emailLog.sentAt = new Date();
            emailLog.errorMessage = null;
            emailLog.retryPayload = undefined;
            await emailLog.save().catch(() => {});
        }

        return {
            success: true,
            messageId: info.messageId,
            emailLogId: emailLog?._id,
        };
    } catch (error) {
        console.error(`[EmailService] Delivery failed for ${targetRecipient}:`, error.message);

        if (emailLog) {
            emailLog.status = 'failed';
            emailLog.errorMessage = error.message;
            // Keep the body only for failed emails so retryFailedEmail can resend it.
            // Attachments are not stored; such emails must be re-triggered from their source.
            // Emails carrying secrets (OTPs, codes) pass retryable: false and are never stored.
            if (retryable) {
                emailLog.retryPayload = { html: html || null, text: text || null, hasAttachments };
            }
            await emailLog.save().catch(() => {});
        }

        if (throwOnError) {
            throw error;
        }

        return {
            success: false,
            error: error.message,
            emailLogId: emailLog?._id,
        };
    }
};

/**
 * Retry a previously failed email log entry
 * @param {string} emailLogId
 */
export const retryFailedEmail = async (emailLogId) => {
    const existing = await EmailLog.findById(emailLogId).select('+retryPayload').lean();
    if (!existing) {
        throw new Error('Email log not found');
    }
    if (existing.status !== 'failed') {
        throw new Error(`Only failed emails can be retried (current status: ${existing.status}).`);
    }
    const payload = existing.retryPayload;
    if (!payload || (!payload.html && !payload.text)) {
        throw new Error('This email cannot be retried because its content was not stored.');
    }
    if (payload.hasAttachments) {
        throw new Error('This email had attachments and must be re-sent from its original source.');
    }

    // Atomically move failed -> pending so two concurrent retries cannot both send
    const log = await EmailLog.findOneAndUpdate(
        { _id: emailLogId, status: 'failed' },
        { $set: { status: 'pending' }, $inc: { attempts: 1 } },
        { new: true }
    ).select('+retryPayload');
    if (!log) {
        throw new Error('This email is already being retried.');
    }

    try {
        const config = await getEffectiveEmailConfig();
        const transporter = await getTransporter(true, config);
        const info = await transporter.sendMail({
            from: { name: config.fromName, address: config.fromEmail },
            sender: config.fromEmail,
            replyTo: config.replyToEmail,
            to: log.recipient,
            subject: config.testMode ? `[TEST] ${log.subject}` : log.subject,
            ...(payload.html ? { html: payload.html } : {}),
            ...(payload.text ? { text: payload.text } : {}),
        });

        log.status = 'sent';
        log.messageId = info.messageId;
        log.sentAt = new Date();
        log.errorMessage = null;
        log.retryPayload = undefined;
        await log.save();

        return { success: true, messageId: info.messageId };
    } catch (err) {
        log.status = 'failed';
        log.errorMessage = err.message;
        await log.save();
        throw err;
    }
};

/**
 * Send order status update email to customer with notification toggle checks and idempotency
 * @param {Object} params
 * @param {Object} params.order - The order document
 * @param {string} params.status - The new status
 * @param {string} params.recipientEmail - The customer email
 * @param {string} [params.customerName] - Optional customer name
 */
export const sendOrderStatusEmail = async ({ order, status, recipientEmail, customerName }) => {
    if (!recipientEmail) {
        throw new Error('Recipient email is required to send order status notification.');
    }

    // Check notification toggle in admin settings
    const toggleMapping = {
        pending: 'orderConfirmation',
        processing: 'orderConfirmation',
        shipped: 'shippingUpdate',
        delivered: 'deliveryUpdate',
    };

    const toggleKey = toggleMapping[status];
    if (toggleKey) {
        const enabled = await isNotificationEnabled(toggleKey);
        if (!enabled) {
            console.log(`[EmailService] Notification toggle '${toggleKey}' is disabled in Admin settings. Skipping email for order ${order.orderId || order._id}.`);
            // Record skipped state in EmailLog
            await EmailLog.create({
                recipient: recipientEmail,
                recipientType: 'customer',
                subject: `Order #${order.orderId || order._id} Status Update [Skipped]`,
                template: 'order_status',
                status: 'skipped',
                errorMessage: `Notification type '${toggleKey}' disabled in admin settings`,
                metadata: { orderId: order.orderId || order._id, status },
            }).catch(() => {});

            return { skipped: true, reason: `Notification toggle '${toggleKey}' is disabled` };
        }
    }

    const orderId = order.orderId || order.id || order._id;
    const config = ORDER_STATUS_CONFIG[status];
    const subject = config?.emailSubject ? config.emailSubject(orderId) : `Update on your Order #${orderId}`;

    const html = getOrderStatusEmailTemplate({
        order,
        status,
        customerName: customerName || order.shippingAddress?.name || order.guestInfo?.name || 'Valued Customer',
        storeName: process.env.FROM_NAME || 'Peoples League of Electronics',
    });

    const text = `${config?.label || status}: ${config?.customerMessage || 'Your order status has changed'}. Order #${orderId}`;

    return await sendEmail({
        to: recipientEmail,
        subject,
        html,
        text,
        recipientType: 'customer',
        template: 'order_status',
        idempotencyKey: `order_status_${orderId}_${status}`,
        metadata: { orderId, status },
    });
};

export const sendOrderConfirmationEmail = async (order, userEmail) => {
    return await sendOrderStatusEmail({
        order,
        status: 'pending',
        recipientEmail: userEmail,
        customerName: order.shippingAddress?.name || order.guestInfo?.name,
    });
};

/**
 * Send customer order bill / tax invoice email with PDF attachment
 * @param {Object} params
 * @param {Object} params.order - The order document
 * @param {Object} params.invoice - The invoice document
 * @param {string} params.recipientEmail - The customer email
 * @param {string} [params.customerName] - Optional customer name
 * @param {Buffer} params.pdfBuffer - The binary PDF buffer of the invoice
 */
export const sendInvoiceEmail = async ({ order, invoice, recipientEmail, customerName, pdfBuffer }) => {
    if (!recipientEmail) {
        throw new Error('Recipient email is required to send invoice email.');
    }

    const orderId = order.orderId || order.id || order._id;
    const invoiceNumber = invoice?.invoiceNumber || `INV-${orderId}`;
    const subject = `Invoice for Your Order #${orderId} [${invoiceNumber}]`;

    const html = getInvoiceEmailTemplate({
        order,
        invoice,
        customerName: customerName || order.shippingAddress?.name || order.guestInfo?.name || 'Valued Customer',
        storeName: process.env.FROM_NAME || 'Peoples League of Electronics',
    });

    const text = `Thank you for your order #${orderId}. Your official tax invoice [${invoiceNumber}] for ₹${order.total || invoice?.financialSummary?.grandTotal || 0} is attached to this email as a PDF.`;

    const attachments = [];
    if (pdfBuffer && Buffer.isBuffer(pdfBuffer)) {
        attachments.push({
            filename: `Invoice-${invoiceNumber}.pdf`,
            content: pdfBuffer,
            contentType: 'application/pdf',
        });
    }

    return await sendEmail({
        to: recipientEmail,
        subject,
        html,
        text,
        attachments,
        recipientType: 'customer',
        template: 'tax_invoice',
        idempotencyKey: `invoice_${orderId}_${invoiceNumber}`,
        metadata: { orderId, invoiceNumber },
    });
};
