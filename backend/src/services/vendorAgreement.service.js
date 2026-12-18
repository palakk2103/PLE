import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import PDFDocument from 'pdfkit';
import ApiError from '../utils/ApiError.js';
import Vendor from '../models/Vendor.model.js';
import VendorAgreement from '../models/VendorAgreement.model.js';
import { sendEmail } from './email.service.js';
import { getOtpEmailTemplate } from '../utils/emailTemplates.js';
import { uploadKycFile } from './kycFiles.service.js';
import { cleanupLocalFile } from './upload.service.js';

/**
 * The PLE Vendor Agreement: the Admin publishes it as a PDF, and an applicant signs it either
 * online (typed name + a code emailed to them) or by uploading a signed copy. While no version
 * is published, nobody is asked to sign and approval does not wait for it.
 */

const TMP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../uploads/tmp');
const OTP_MINUTES = 10;
const OTP_MAX_ATTEMPTS = 5;

export const getActiveAgreement = () => VendorAgreement.findOne({ active: true }).sort({ version: -1 }).lean();

const sha256File = (filePath) => crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');

/** Publishes an uploaded PDF as the next version. The temp file is always removed. */
export const publishAgreement = async (file, title, adminId) => {
    try {
        const name = String(title || '').trim();
        if (!name) throw new ApiError(400, 'Enter a title for the agreement.');
        if (name.length > 200) throw new ApiError(400, 'The title can be at most 200 characters.');
        if (!file) throw new ApiError(400, 'Choose the agreement PDF.');
        if (fs.readFileSync(file.path).subarray(0, 1024).indexOf('%PDF-') === -1) throw new ApiError(400, 'This file is not a PDF.');

        const sha256 = sha256File(file.path);
        const last = await VendorAgreement.findOne().sort({ version: -1 }).select('version').lean();
        const version = (last?.version || 0) + 1;
        const uploaded = await uploadKycFile(file.path, '_agreement', `v${version}`);

        let created;
        try {
            created = await VendorAgreement.create({ version, title: name, fileRef: uploaded.url, fileName: file.originalname, sha256, publishedBy: adminId });
        } catch (err) {
            if (err?.code === 11000) throw new ApiError(409, 'Another version was published at the same moment. Refresh and try again.');
            throw err;
        }
        await VendorAgreement.updateMany({ _id: { $ne: created._id }, active: true }, { $set: { active: false } });
        created.active = true;
        await created.save();
        return created;
    } finally {
        await cleanupLocalFile(file?.path);
    }
};

/** The version the applicant says they read must still be the one on offer. */
export const assertCurrentAgreement = (agreement, agreementId) => {
    if (!agreement) throw new ApiError(400, 'There is no Vendor Agreement to sign at the moment.');
    if (String(agreement._id) !== String(agreementId || '')) {
        throw new ApiError(409, 'The Vendor Agreement has been updated. Refresh the page and read the new version before signing.');
    }
};

/** Who may sign: the representatives named at registration. Older applications have none listed. */
export const signersFor = (vendor) =>
    (vendor.kyc?.representatives || []).map((r) => ({ name: r.name, designation: r.designation }));

const otpHash = (vendorId, agreementId, code) =>
    crypto.createHmac('sha256', `vendor-agreement-otp|${process.env.JWT_SECRET}`).update(`${vendorId}|${agreementId}|${code}`).digest('hex');

export const sendSigningCode = async (vendor, agreement) => {
    const code = String(crypto.randomInt(100000, 1000000));
    await Vendor.updateOne({ _id: vendor._id }, { $set: { agreementOtp: {
        hash: otpHash(vendor._id, agreement._id, code),
        expiresAt: new Date(Date.now() + OTP_MINUTES * 60 * 1000),
        attempts: 0,
    } } });

    if (process.env.NODE_ENV !== 'production') console.log(`[OTP] vendor agreement signing for ${vendor.email}: ${code}`);
    try {
        await sendEmail({
            to: vendor.email,
            subject: 'Your code to sign the PLE Vendor Agreement',
            text: `Your code to sign the PLE Vendor Agreement is ${code}. It expires in ${OTP_MINUTES} minutes. If you are not signing the agreement, do not share this code.`,
            html: getOtpEmailTemplate({ otp: code, subtitle: 'Vendor Agreement signing', purpose: 'signing the PLE Vendor Agreement', expiryMinutes: OTP_MINUTES }),
            retryable: false,
        });
    } catch (err) {
        console.warn(`[Vendor agreement] code email failed for ${vendor.email}: ${err.message}`);
        if (process.env.NODE_ENV === 'production') {
            throw new ApiError(502, 'We could not email you the code. Please try again in a minute, or upload a signed copy instead.');
        }
    }
};

/** Uses up the emailed code. Every try is counted before the code is compared. */
export const consumeSigningCode = async (vendorId, agreement, code) => {
    const counted = await Vendor.findOneAndUpdate(
        { _id: vendorId, 'agreementOtp.expiresAt': { $gt: new Date() }, 'agreementOtp.attempts': { $lt: OTP_MAX_ATTEMPTS } },
        { $inc: { 'agreementOtp.attempts': 1 } },
        { new: true },
    ).select('+agreementOtp').lean();
    if (!counted) throw new ApiError(400, 'This code has expired or was tried too many times. Ask for a new code.');

    const expected = Buffer.from(counted.agreementOtp.hash);
    const given = Buffer.from(otpHash(vendorId, agreement._id, String(code || '').trim()));
    if (!crypto.timingSafeEqual(expected, given)) throw new ApiError(400, 'That code is not correct.');

    const used = await Vendor.updateOne({ _id: vendorId, 'agreementOtp.hash': counted.agreementOtp.hash }, { $unset: { agreementOtp: 1 } });
    if (!used.modifiedCount) throw new ApiError(400, 'This code has already been used. Ask for a new code.');
};

const sameName = (a, b) => {
    const norm = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-IN');
    return norm(a) === norm(b) && norm(a) !== '';
};

/** Checks the signing form and returns who is signing. Run before the code is used up. */
export const parseSigner = (vendor, body) => {
    if (body.agree !== true) throw new ApiError(400, 'Tick the box to confirm that you have read and accept the agreement.');
    const listed = signersFor(vendor);
    let name = String(body.signerName || '').trim();
    let designation = String(body.designation || '').trim();
    if (listed.length) {
        const match = listed.find((s) => sameName(s.name, name));
        if (!match) throw new ApiError(400, 'Choose who is signing from the representatives named in your application.');
        ({ name, designation } = match);
    } else if (name.length < 2 || name.length > 100 || designation.length < 2 || designation.length > 100) {
        throw new ApiError(400, 'Enter the full name and designation of the person signing.');
    }
    if (!sameName(body.signature, name)) throw new ApiError(400, `Type the signature exactly as the name: ${name}`);
    if (!/^\d{6}$/.test(String(body.otp || '').trim())) throw new ApiError(400, 'Enter the 6-digit code we emailed you.');
    return { name, designation };
};

const istDateTime = (date) => `${new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'long', timeStyle: 'medium', timeZone: 'Asia/Kolkata',
}).format(date)} IST`;

const writeRecordPdf = (filePath, rows) => new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 56, size: 'A4' });
    const out = fs.createWriteStream(filePath);
    out.on('finish', resolve);
    out.on('error', reject);
    doc.pipe(out);
    doc.font('Helvetica-Bold').fontSize(16).text('PLE Vendor Agreement - Record of Electronic Signature');
    doc.moveDown(0.6).font('Helvetica').fontSize(10).fillColor('#444444')
        .text('The person named below read the agreement identified in this record, accepted it, and signed it electronically by typing their name and entering a one-time code sent to the email address registered for the application.');
    for (const [label, value] of rows) {
        doc.moveDown(0.9).font('Helvetica-Bold').fontSize(9).fillColor('#666666').text(label.toUpperCase());
        doc.moveDown(0.15).font('Helvetica').fontSize(11).fillColor('#111111').text(String(value || '-'));
    }
    doc.end();
});

/** Builds the signed record as a PDF in the temp folder; shaped like a multer file for replaceDocument(). */
export const buildSignatureRecord = async (vendor, agreement, signer, { ip, referenceNumber, signedAt }) => {
    const filePath = path.join(TMP_DIR, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}-agreement-record.pdf`);
    try {
        await writeRecordPdf(filePath, [
            ['Agreement', `${agreement.title} (version ${agreement.version})`],
            ['SHA-256 of the agreement file', agreement.sha256],
            ['Application reference number', referenceNumber],
            ['Business', vendor.businessName || vendor.storeName],
            ['Store', vendor.storeName],
            ['GSTIN', vendor.gstNumber],
            ['Signed by', `${signer.name}, ${signer.designation}`],
            ['Signature (typed)', signer.name],
            ['Date and time', istDateTime(signedAt)],
            ['Code sent to and confirmed from', vendor.email],
            ['IP address', ip],
        ]);
    } catch (err) {
        await cleanupLocalFile(filePath);
        throw err;
    }
    return { path: filePath, originalname: `Signed Vendor Agreement v${agreement.version}.pdf` };
};
