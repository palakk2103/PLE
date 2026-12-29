// Usage (from /backend): node tests/vendorKycPdfSpecE2E.mjs
// End-to-end API verification for the 3 updated Vendor KYC PDFs:
// Sole Proprietorship, Partnership Firm, LLP, Bank Reverification, 9 Statuses & AuditLog.
import { createRequire } from 'module';
import { pathToFileURL, fileURLToPath } from 'url';
import http from 'http';
import path from 'path';

const BACKEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = `${BACKEND}/src`;
const reqB = createRequire(`${BACKEND}/package.json`);
const imp = (p) => import(pathToFileURL(`${SRC}/${p}`).href);

const { MongoMemoryReplSet } = reqB('mongodb-memory-server');
const mem = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
process.env.MONGO_URI = mem.getUri('ple_vendor_kyc_pdf_spec');
Object.assign(process.env, {
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: '1',
    SMTP_USER: 'x',
    SMTP_PASS: 'x',
    FIREBASE_SERVICE_ACCOUNT: '',
    SHIPROCKET_EMAIL: '',
    SHIPROCKET_PASSWORD: '',
    NODE_ENV: 'development',
});

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: cloudinary } = await imp('config/cloudinary.js');
let uploadCount = 0;
cloudinary.uploader.upload = async (filePath, opts) => {
    const id = `${opts.folder}/${opts.public_id || `f${uploadCount++}`}`;
    return { secure_url: `https://res.cloudinary.test/${id}`, public_id: id, resource_type: 'raw' };
};

const { default: app } = await imp('app.js');
const { signAccessToken } = await imp('config/jwt.js');
await mongoose.connect(process.env.MONGO_URI);
const server = http.createServer(app);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/api`;

const Vendor = (await imp('models/Vendor.model.js')).default;
const Admin = (await imp('models/Admin.model.js')).default;
const AuditLog = (await imp('models/AuditLog.model.js')).default;
const VendorWallet = (await imp('models/VendorWallet.model.js')).default;

let pass = 0;
let fail = 0;
const check = (name, cond, actual) => {
    cond ? pass++ : fail++;
    console.log(`${cond ? 'PASS' : 'FAIL'} ${name} -> ${typeof actual === 'string' ? actual : JSON.stringify(actual)}`);
};

const pdfBlob = () => new Blob([Buffer.from('%PDF-1.4\n%test\n')], { type: 'application/pdf' });

const call = async (token, method, p, { json, form } = {}) => {
    const headers = {};
    if (token) headers.authorization = `Bearer ${token}`;
    if (json) headers['content-type'] = 'application/json';
    const res = await fetch(`${BASE}${p}`, {
        method,
        headers,
        body: json ? JSON.stringify(json) : form,
    });
    const body = await res.json().catch(() => ({}));
    return { status: res.status, body };
};

let seq = 1;
const buildBaseForm = (businessType, overrides = {}) => {
    const n = seq++;
    const fd = new FormData();
    const fields = {
        name: `Test Owner ${n}`,
        email: `vendor${n}@example.com`,
        password: 'Password123',
        phone: `98765432${String(n).padStart(2, '0')}`,
        storeName: `PLE Store ${n}`,
        storeDescription: 'Electronics store',
        businessType,
        businessName: `Legal Business ${n}`,
        tradeName: `Trade ${n}`,
        gstNumber: '29ABCDE1234F1Z5',
        panNumber: 'ABCDE1234F',
        businessAddress: '123 Main Road',
        city: 'Belagavi',
        state: 'Karnataka',
        pincode: '590016',
        premisesType: 'owned',
        kycVersion: '2',
        bankAccountName: `Test Owner ${n}`,
        bankAccountNumber: '123456789012',
        bankName: 'HDFC Bank',
        bankIfscCode: 'HDFC0001234',
        bankAccountType: 'Current',
        bankProofType: 'cancelled_cheque',
        sellingCategories: '',
        sellingBrands: 'Sony, LG',
        otherAddresses: '[]',
        declareAccurate: 'true',
        declareAuthentic: 'true',
        acceptPolicies: 'true',
        acceptAgreement: 'true',
        ...overrides,
    };
    for (const [k, v] of Object.entries(fields)) {
        if (v !== undefined && v !== null) fd.append(k, String(v));
    }
    return fd;
};

const addBaseFiles = (fd, list) => {
    for (const key of list) fd.append(key, pdfBlob(), `${key}.pdf`);
};

try {
    const admin = await Admin.create({
        name: 'Super Admin',
        email: 'admin@ple.test',
        password: 'Password123',
        role: 'superadmin',
        isActive: true,
    });
    const adminToken = signAccessToken({ id: admin._id, role: 'superadmin' });

    // 1. Sole Proprietorship (Aadhaar removed, PAN Card ID reuse, Virtual Office, Proprietorship Declaration)
    {
        const fd = buildBaseForm('Proprietorship', {
            premisesType: 'virtual_office',
            otherAddresses: JSON.stringify([{
                type: 'operating',
                premisesType: 'shared',
                street: '45 Industrial Area',
                city: 'Belagavi',
                state: 'Karnataka',
                pincode: '590016',
            }]),
            representatives: JSON.stringify([{
                name: 'Ramesh Proprietor',
                designation: 'Proprietor',
                relationship: 'Proprietor',
                email: 'ramesh@example.com',
                phone: '9876543200',
                panNumber: 'ABCDE1234F',
                idProofType: 'PAN Card',
            }]),
        });
        addBaseFiles(fd, ['gstCertificate', 'bankProof', 'panCard', 'proprietorshipDeclaration', 'addressProof', 'addressProof_operating', 'rep0_pan']);
        const res = await call(null, 'POST', '/vendor/auth/register', { form: fd });
        check('Sole Proprietorship registration succeeds (PAN reuse, Virtual Office, Declaration)', res.status === 201, res.status);

        const vendor = await Vendor.findOne({ email: 'vendor1@example.com' }).select('+kyc');
        check('Application status starts at Email Verification Pending', vendor?.applicationStatus === 'Email Verification Pending', vendor?.applicationStatus);
        check('Proprietorship Declaration stored', Boolean(vendor?.kyc?.proprietorshipDeclaration?.url), vendor?.kyc?.proprietorshipDeclaration?.url);
        check('PAN Card ID proof reuses Personal PAN upload', vendor?.kyc?.representatives?.[0]?.idProof?.url === vendor?.kyc?.representatives?.[0]?.panCard?.url, 'reused');

        // Verify Email OTP -> status becomes Submitted
        const otpRes = await call(null, 'POST', '/vendor/auth/verify-otp', { json: { email: 'vendor1@example.com', otp: '123456' } });
        check('Email OTP verification succeeds', otpRes.status === 200, otpRes.status);
        const afterOtp = await Vendor.findById(vendor._id);
        check('Application status moves to Submitted after email OTP', afterOtp?.applicationStatus === 'Submitted', afterOtp?.applicationStatus);

        // Duplicate mobile check
        const dupFd = buildBaseForm('Proprietorship', {
            phone: '9876543201', // same as vendor1
            representatives: JSON.stringify([{
                name: 'Dup Owner',
                designation: 'Proprietor',
                relationship: 'Proprietor',
                email: 'dup@example.com',
                phone: '9876543200',
                panNumber: 'ABCDE1234F',
                idProofType: 'PAN Card',
            }]),
        });
        addBaseFiles(dupFd, ['gstCertificate', 'bankProof', 'panCard', 'proprietorshipDeclaration', 'addressProof', 'rep0_pan']);
        const dupRes = await call(null, 'POST', '/vendor/auth/register', { form: dupFd });
        check('Duplicate mobile number is blocked (409)', dupRes.status === 409, `${dupRes.status} ${dupRes.body?.message}`);
    }

    // 2. Partnership Firm (100% Profit Ratio + Partner Linking)
    {
        const badPartners = [
            { name: 'Partner A', designation: 'Managing Partner', email: 'pa@example.com', phone: '9876500001', panNumber: 'ABCDE1234F', idProofType: 'PAN Card', residentialAddress: 'Addr 1', profitSharingRatio: 60 },
            { name: 'Partner B', designation: 'Partner', email: 'pb@example.com', phone: '9876500002', panNumber: 'ABCDE1234G', idProofType: 'Passport', residentialAddress: 'Addr 2', profitSharingRatio: 30 },
        ];
        const badFd = buildBaseForm('Partnership', {
            declareAuthority: 'true',
            partners: JSON.stringify(badPartners),
            representatives: JSON.stringify([{ isExistingPartner: true, partnerIndex: 0 }]),
        });
        addBaseFiles(badFd, ['gstCertificate', 'bankProof', 'panCard', 'partnershipAgreement', 'addressProof', 'partner0_pan', 'partner1_pan', 'partner1_id']);
        const badRes = await call(null, 'POST', '/vendor/auth/register', { form: badFd });
        check('Partnership rejects profit-sharing total != 100%', badRes.status === 400, `${badRes.status} ${badRes.body?.message}`);

        badPartners[1].profitSharingRatio = 40;
        const goodFd = buildBaseForm('Partnership', {
            declareAuthority: 'true',
            partners: JSON.stringify(badPartners),
            representatives: JSON.stringify([{ isExistingPartner: true, partnerIndex: 0 }]),
        });
        addBaseFiles(goodFd, ['gstCertificate', 'bankProof', 'panCard', 'partnershipAgreement', 'addressProof', 'partner0_pan', 'partner1_pan', 'partner1_id']);
        const goodRes = await call(null, 'POST', '/vendor/auth/register', { form: goodFd });
        check('Partnership accepts 100% profit-sharing & linked partner rep', goodRes.status === 201, goodRes.status);
    }

    // 3. LLP (LLPIN, Date, Virtual Office blocked, 2 Designated Partners, DIN/DPIN, Residency, Linked Rep)
    {
        const llpPartners = [
            { name: 'DP One', email: 'dp1@example.com', phone: '9876500011', panNumber: 'ABCDE1234F', idProofType: 'PAN Card', residentialAddress: 'Addr 1', countryOfResidence: 'India', dinDpin: '12345678', consentToAct: true },
            { name: 'DP Two', email: 'dp2@example.com', phone: '9876500012', panNumber: 'ABCDE1234G', idProofType: 'Driving Licence', residentialAddress: 'Addr 2', countryOfResidence: 'India', dinDpin: '87654321', consentToAct: true },
        ];
        const voFd = buildBaseForm('LLP', {
            premisesType: 'virtual_office',
            llpin: 'AAA-1234',
            dateOfIncorporation: '2021-05-10',
            residencyFinancialYear: '2025-26',
            residencyPartnerIndex: '0',
            declareAuthority: 'true',
            declareLlpActive: 'true',
            declareVerificationConsent: 'true',
            partners: JSON.stringify(llpPartners),
            representatives: JSON.stringify([{ isExistingPartner: true, partnerIndex: 0 }]),
        });
        addBaseFiles(voFd, ['gstCertificate', 'bankProof', 'panCard', 'registrationProof', 'llpAgreement', 'addressProof', 'partner0_pan', 'partner1_pan', 'partner1_id']);
        const voRes = await call(null, 'POST', '/vendor/auth/register', { form: voFd });
        check('LLP rejects Virtual Office premises', voRes.status === 400, `${voRes.status} ${voRes.body?.message}`);

        const goodLlpFd = buildBaseForm('LLP', {
            premisesType: 'rented_leased',
            llpin: 'AAA-1234',
            dateOfIncorporation: '2021-05-10',
            residencyFinancialYear: '2025-26',
            residencyPartnerIndex: '0',
            declareAuthority: 'true',
            declareLlpActive: 'true',
            declareVerificationConsent: 'true',
            partners: JSON.stringify(llpPartners),
            representatives: JSON.stringify([{ isExistingPartner: true, partnerIndex: 0 }]),
        });
        addBaseFiles(goodLlpFd, ['gstCertificate', 'bankProof', 'panCard', 'registrationProof', 'llpAgreement', 'addressProof', 'partner0_pan', 'partner1_pan', 'partner1_id']);
        const llpRes = await call(null, 'POST', '/vendor/auth/register', { form: goodLlpFd });
        check('LLP registration succeeds with LLPIN, 2 Designated Partners, Residency & Linked Rep', llpRes.status === 201, llpRes.status);
    }

    // 3B. Private Limited (CIN, Date, Virtual Office blocked, min 1 Director, Board Resolution, Director-linked Rep)
    {
        const pvtDirectors = [
            { name: 'Director One', din: '12345678', designation: 'Managing Director', email: 'd1@example.com', phone: '9876500021', panNumber: 'ABCDE1234F', idProofType: 'PAN Card', residentialAddress: 'Addr 1' },
        ];
        const voPvtFd = buildBaseForm('Private Limited', {
            premisesType: 'virtual_office',
            cin: 'U26209KA2025PTC212469',
            dateOfIncorporation: '2022-03-15',
            declareAuthority: 'true',
            declareCompanyActive: 'true',
            declareVerificationConsent: 'true',
            directors: JSON.stringify(pvtDirectors),
            representatives: JSON.stringify([{ isExistingDirector: true, directorIndex: 0 }]),
        });
        addBaseFiles(voPvtFd, ['gstCertificate', 'bankProof', 'panCard', 'registrationProof', 'moa', 'aoa', 'boardResolution', 'addressProof', 'director0_pan']);
        const voPvtRes = await call(null, 'POST', '/vendor/auth/register', { form: voPvtFd });
        check('Private Limited rejects Virtual Office premises', voPvtRes.status === 400, `${voPvtRes.status} ${voPvtRes.body?.message}`);

        const goodPvtFd = buildBaseForm('Private Limited', {
            premisesType: 'owned',
            cin: 'U26209KA2025PTC212469',
            dateOfIncorporation: '2022-03-15',
            declareAuthority: 'true',
            declareCompanyActive: 'true',
            declareVerificationConsent: 'true',
            directors: JSON.stringify(pvtDirectors),
            representatives: JSON.stringify([{ isExistingDirector: true, directorIndex: 0 }]),
        });
        addBaseFiles(goodPvtFd, ['gstCertificate', 'bankProof', 'panCard', 'registrationProof', 'moa', 'aoa', 'boardResolution', 'addressProof', 'director0_pan']);
        const pvtRes = await call(null, 'POST', '/vendor/auth/register', { form: goodPvtFd });
        check('Private Limited succeeds with CIN, Board Resolution, 1 Director & Linked Rep', pvtRes.status === 201, pvtRes.status);
    }

    // 3C. Public Limited (min 2 Directors, Listed/Unlisted, Stock Exchange & Scrip Code)
    {
        const oneDir = [
            { name: 'Pub Dir 1', din: '12345678', designation: 'Managing Director', email: 'pd1@example.com', phone: '9876500031', panNumber: 'ABCDE1234F', idProofType: 'PAN Card', residentialAddress: 'Addr 1' },
        ];
        const twoDirs = [
            ...oneDir,
            { name: 'Pub Dir 2', din: '87654321', designation: 'Director', email: 'pd2@example.com', phone: '9876500032', panNumber: 'ABCDE1234G', idProofType: 'Passport', residentialAddress: 'Addr 2' },
        ];
        const minDirFd = buildBaseForm('Public Limited', {
            premisesType: 'owned',
            cin: 'L26209KA2020PLC212469',
            dateOfIncorporation: '2020-01-10',
            listingStatus: 'Unlisted',
            declareAuthority: 'true',
            declareCompanyActive: 'true',
            declareVerificationConsent: 'true',
            directors: JSON.stringify(oneDir),
            representatives: JSON.stringify([{ isExistingDirector: true, directorIndex: 0 }]),
        });
        addBaseFiles(minDirFd, ['gstCertificate', 'bankProof', 'panCard', 'registrationProof', 'moa', 'aoa', 'addressProof', 'director0_pan']);
        const minDirRes = await call(null, 'POST', '/vendor/auth/register', { form: minDirFd });
        check('Public Limited rejects < 2 directors', minDirRes.status === 400, `${minDirRes.status} ${minDirRes.body?.message}`);

        const listedNoScripFd = buildBaseForm('Public Limited', {
            premisesType: 'owned',
            cin: 'L26209KA2020PLC212469',
            dateOfIncorporation: '2020-01-10',
            listingStatus: 'Listed',
            declareAuthority: 'true',
            declareCompanyActive: 'true',
            declareVerificationConsent: 'true',
            directors: JSON.stringify(twoDirs),
            representatives: JSON.stringify([{ isExistingDirector: true, directorIndex: 0 }]),
        });
        addBaseFiles(listedNoScripFd, ['gstCertificate', 'bankProof', 'panCard', 'registrationProof', 'moa', 'aoa', 'addressProof', 'director0_pan', 'director1_pan', 'director1_id']);
        const listedNoScripRes = await call(null, 'POST', '/vendor/auth/register', { form: listedNoScripFd });
        check('Public Limited Listed rejects missing Stock Exchange / Scrip Code', listedNoScripRes.status === 400, `${listedNoScripRes.status} ${listedNoScripRes.body?.message}`);

        const goodPubFd = buildBaseForm('Public Limited', {
            premisesType: 'rented_leased',
            cin: 'L26209KA2020PLC212469',
            dateOfIncorporation: '2020-01-10',
            listingStatus: 'Listed',
            stockExchange: 'NSE',
            scripCode: 'PLETEST',
            declareAuthority: 'true',
            declareCompanyActive: 'true',
            declareVerificationConsent: 'true',
            directors: JSON.stringify(twoDirs),
            representatives: JSON.stringify([{ isExistingDirector: true, directorIndex: 0 }]),
        });
        addBaseFiles(goodPubFd, ['gstCertificate', 'bankProof', 'panCard', 'registrationProof', 'moa', 'aoa', 'boardResolution', 'addressProof', 'director0_pan', 'director1_pan', 'director1_id']);
        const pubRes = await call(null, 'POST', '/vendor/auth/register', { form: goodPubFd });
        check('Public Limited Listed succeeds with 2 Directors, Stock Exchange, Scrip Code & Linked Rep', pubRes.status === 201, pubRes.status);
    }

    // 3D. One Person Company (OPC) (CIN, Sole Member, Adult Nominee + Consent, Director sameAsSoleMember, Sole Member Rep)
    {
        const soleMember = {
            name: 'OPC Sole Member', capacity: 'Sole Member / Subscriber', email: 'sm@example.com', phone: '9876500041',
            panNumber: 'ABCDE1234F', idProofType: 'PAN Card', dateOfBirth: '1990-05-10',
            residentialAddress: '10 OPC Street', shareholding: '10000 Equity Shares', memberDeclaration: true,
        };
        const minorNominee = {
            name: 'Minor Nominee', indianCitizen: true, dateOfBirth: '2015-01-01', email: 'nom@example.com', phone: '9876500042',
            panNumber: 'ABCDE1234G', idProofType: 'PAN Card', residentialAddress: '11 OPC Street', nomineeDeclaration: true,
        };
        const minorFd = buildBaseForm('One Person Company (OPC)', {
            premisesType: 'owned',
            cin: 'U26209KA2023OPC212469',
            dateOfIncorporation: '2023-02-10',
            soleMember: JSON.stringify(soleMember),
            nominee: JSON.stringify(minorNominee),
            directors: JSON.stringify([{ sameAsSoleMember: true, din: '12345678', designation: 'Director' }]),
            representatives: JSON.stringify([{ isExistingSoleMember: true }]),
            declareAuthority: 'true',
            declareCompanyActive: 'true',
            declareVerificationConsent: 'true',
        });
        addBaseFiles(minorFd, ['gstCertificate', 'bankProof', 'panCard', 'registrationProof', 'moa', 'aoa', 'addressProof', 'soleMember_pan', 'nominee_pan', 'nominee_consent']);
        const minorRes = await call(null, 'POST', '/vendor/auth/register', { form: minorFd });
        check('OPC rejects minor nominee (<18 years old)', minorRes.status === 400, `${minorRes.status} ${minorRes.body?.message}`);

        const adultNominee = { ...minorNominee, name: 'Adult Nominee', dateOfBirth: '1995-01-01' };
        const goodOpcFd = buildBaseForm('One Person Company (OPC)', {
            premisesType: 'owned',
            cin: 'U26209KA2023OPC212469',
            dateOfIncorporation: '2023-02-10',
            soleMember: JSON.stringify(soleMember),
            nominee: JSON.stringify(adultNominee),
            directors: JSON.stringify([{ sameAsSoleMember: true, din: '12345678', designation: 'Director' }]),
            representatives: JSON.stringify([{ isExistingSoleMember: true }]),
            declareAuthority: 'true',
            declareCompanyActive: 'true',
            declareVerificationConsent: 'true',
        });
        addBaseFiles(goodOpcFd, ['gstCertificate', 'bankProof', 'panCard', 'registrationProof', 'moa', 'aoa', 'addressProof', 'soleMember_pan', 'nominee_pan', 'nominee_consent']);
        const opcRes = await call(null, 'POST', '/vendor/auth/register', { form: goodOpcFd });
        check('OPC registration succeeds with CIN, Sole Member, Adult Nominee, Reused Director & Rep', opcRes.status === 201, opcRes.status);
    }

    // 3E. Hindu Undivided Family (HUF) (HUF Declaration, Karta, Members/Coparceners, Karta Rep, No Virtual Office)
    {
        const karta = {
            name: 'Karta Sharma', email: 'karta@example.com', phone: '9876500051',
            panNumber: 'ABCDE1234F', idProofType: 'PAN Card', dateOfBirth: '1975-08-15',
            residentialAddress: '50 HUF Niwas', kartaDeclaration: true,
        };
        const hufMembers = [
            { name: 'Son Sharma', relationshipToKarta: 'Son', classification: 'Coparcener', dobOrAge: '25' },
        ];
        const voHufFd = buildBaseForm('Hindu Undivided Family (HUF)', {
            premisesType: 'virtual_office',
            karta: JSON.stringify(karta),
            hufMembers: JSON.stringify(hufMembers),
            representatives: JSON.stringify([{ isExistingKarta: true }]),
            declareAuthority: 'true',
            declareKartaCapacity: 'true',
            declareMembersList: 'true',
            declareVerificationConsent: 'true',
        });
        addBaseFiles(voHufFd, ['gstCertificate', 'bankProof', 'panCard', 'hufDeclaration', 'addressProof', 'karta_pan']);
        const voHufRes = await call(null, 'POST', '/vendor/auth/register', { form: voHufFd });
        check('HUF rejects Virtual Office premises', voHufRes.status === 400, `${voHufRes.status} ${voHufRes.body?.message}`);

        const goodHufFd = buildBaseForm('Hindu Undivided Family (HUF)', {
            premisesType: 'owned',
            hufFormationDate: '2010-04-01',
            karta: JSON.stringify(karta),
            hufMembers: JSON.stringify(hufMembers),
            representatives: JSON.stringify([{ isExistingKarta: true }]),
            declareAuthority: 'true',
            declareKartaCapacity: 'true',
            declareMembersList: 'true',
            declareVerificationConsent: 'true',
        });
        addBaseFiles(goodHufFd, ['gstCertificate', 'bankProof', 'panCard', 'hufDeclaration', 'addressProof', 'karta_pan']);
        const hufRes = await call(null, 'POST', '/vendor/auth/register', { form: goodHufFd });
        check('HUF registration succeeds with HUF Declaration, Karta, Coparceners & Linked Karta Rep', hufRes.status === 201, hufRes.status);
    }

    // 4. Bank Reverification & Admin Approval Gate + AuditLog
    {
        const v = await Vendor.findOne({ email: 'vendor1@example.com' });
        await Vendor.updateOne({ _id: v._id }, { $set: { status: 'approved', applicationStatus: 'Approved' } });
        await VendorWallet.create({ vendorId: v._id, available: 5000, reserved: 0, totalEarned: 5000 });
        const vendorToken = signAccessToken({ id: v._id, role: 'vendor' });

        // Add new preferred bank account (starts pending)
        const addRes = await call(vendorToken, 'POST', '/vendor/bank-accounts', {
            json: {
                label: 'New Current Account',
                accountName: 'Test Owner 1',
                accountNumber: '999988887777',
                bankName: 'ICICI Bank',
                ifscCode: 'ICIC0001234',
                accountType: 'Current',
                isPreferred: true,
            },
        });
        check('Vendor adds new payout bank account', addRes.status === 201, addRes.status);
        const newAccId = addRes.body?.data?.createdId;

        // Withdrawal must be blocked while bank account is pending admin approval
        const withdrawBlocked = await call(vendorToken, 'POST', '/vendor/finance/withdrawals', {
            json: { amount: 1000 },
        });
        check('Withdrawal is blocked until new/edited bank account is approved by admin', withdrawBlocked.status === 400, `${withdrawBlocked.status} ${withdrawBlocked.body?.message}`);

        // Attach proof & admin approves
        await Vendor.updateOne(
            { _id: v._id, 'bankAccounts._id': new mongoose.Types.ObjectId(newAccId) },
            { $set: { 'bankAccounts.$.proofUrl': 'https://res.cloudinary.test/fresh-proof.pdf', 'bankAccounts.$.proofType': 'cancelled_cheque' } },
        );
        const verifyRes = await call(adminToken, 'PATCH', `/admin/vendors/${v._id}/bank-accounts/${newAccId}/verify`, {
            json: { status: 'approved' },
        });
        check('Admin approves bank account after fresh proof', verifyRes.status === 200, verifyRes.status);

        const auditCount = await AuditLog.countDocuments({ module: 'VENDOR_KYC' });
        check('AuditLog recorded vendor KYC & bank events', auditCount >= 4, `count=${auditCount}`);
    }
} finally {
    server.close();
    await mongoose.disconnect();
    await mem.stop();
}

console.log(`\nSUMMARY: ${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
