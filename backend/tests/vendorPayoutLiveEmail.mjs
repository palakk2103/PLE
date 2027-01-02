// Explicitly invoked SMTP delivery check. Sends one labelled test to the configured mailbox.
import '../src/loadEnv.js';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import EmailLog from '../src/models/EmailLog.model.js';
import { sendEmail } from '../src/services/email.service.js';
if (process.argv[2] !== '--send-to-sender') throw new Error('Use --send-to-sender to send this test email.');
const recipient = process.env.SMTP_USER?.trim();
if (!recipient || !process.env.SMTP_PASS) throw new Error('SMTP credentials are missing.');
process.env.EMAIL_TEST_MODE = 'true';
process.env.EMAIL_TEST_RECIPIENT = recipient;
const mongo = await MongoMemoryServer.create();
await mongoose.connect(mongo.getUri(), { dbName: 'payout_email_delivery_test' });
try {
  const result = await sendEmail({
    to: recipient, recipientType: 'vendor',
    subject: '[PLE Payouts] Test notification — no payment initiated',
    text: 'PLE Vendor Payouts & Settlements email delivery test. This is a test notification only. No bank transfer has been initiated. Eligible payouts remain subject to Accounts processing and confirmed bank credit.',
    html: '<p>PLE Vendor Payouts &amp; Settlements email delivery test.</p><p>This is a test notification only. No bank transfer has been initiated. Eligible payouts remain subject to Accounts processing and confirmed bank credit.</p>',
  });
  const log = await EmailLog.findById(result.emailLogId).lean();
  assert.equal(result.success, true);
  assert.ok(!result.mock && !result.skipped);
  assert.equal(log.status, 'sent');
  console.log('PASS Actual payout notification email accepted by SMTP server and logged as sent. Inbox receipt must be checked by the mailbox owner.');
} finally { await mongoose.disconnect(); await mongo.stop(); }
