import { useEffect, useRef, useState } from 'react';
import { Image, Linking, Pressable, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import {
  UploadCloud, Trash2, FileText, Download, Check, RefreshCw, Edit2, ArrowLeft, ArrowRight, Bookmark,
} from 'lucide-react-native';
import toast from 'react-hot-toast';
import api from '../../shared/utils/api';
import { useNavigate, useSearchParams } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, Checkbox } from '../../kit/web';
import { TextField, Select, RadioChip, pickDocument, filePart } from '../../kit/form';
import { useAuthStore } from '../../shared/store/authStore';
import { useB2bStore } from '../../shared/store/b2bStore';
import { useB2BAdminStore } from '../../modules/B2BAdmin/store/b2bAdminStore';
import { saveApplicationToken } from '../../shared/utils/b2bApplication';

/**
 * Port of UserApp/components/B2B/B2BRegistrationWizard.jsx (/b2b/register):
 * the business sign-up in eight pages (company, address, bank, GST and
 * agreement, signatory, admin, employees, review), with the same validation,
 * document uploads, drafts (save, resume by code or emailed link) and submit.
 * The web's desktop sidebar becomes the compact progress bar it shows on phones.
 */

const PAGES = [
  { key: 'company', step: 1, title: 'Company Details', subtitle: "Let's start with your business information." },
  { key: 'address', step: 1, title: 'Company Address', subtitle: 'Tell us where your business is located.' },
  { key: 'bank', step: 1, title: 'Bank Details', subtitle: 'The bank account used for payments and verification.' },
  { key: 'gst', step: 1, title: 'GST & Agreement', subtitle: 'GST registration details and your signed platform agreement.' },
  { key: 'signatory', step: 2, title: 'Authorised Signatory', subtitle: 'Who is authorised to sign on behalf of the business.' },
  { key: 'admin', step: 3, title: 'Admin Information', subtitle: 'Set up the primary administrator of this account.' },
  { key: 'employees', step: 4, title: 'Employees', subtitle: 'Add team members who can use this business account.' },
  { key: 'review', step: 5, title: 'Review & Submit', subtitle: 'Check everything you have entered before submitting.' },
];
const pagesOfStep = (st) => PAGES.map((p, i) => (p.step === st ? i : -1)).filter((i) => i >= 0);
const PAGE_BY_KEY = Object.fromEntries(PAGES.map((p, i) => [p.key, i]));

const SESSION_KEY = 'b2bDraftSession';
const MAX_DOC_BYTES = 5 * 1024 * 1024;
const DOC_MIMES = ['application/pdf', 'image/jpeg', 'image/png'];

const GST_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
const mobileOk = (v) => {
  const d = String(v || '').replace(/\D/g, '');
  return /^[6-9]\d{9}$/.test(d.length === 12 && d.startsWith('91') ? d.slice(2) : d);
};

const COMPANY_TYPE_DOC_CONFIG = {
  Proprietorship: { label: 'Business Registration Proof / Shop & Establishment Certificate', hint: 'Shop Act License, Udyam / MSME Registration, or Municipal Trade License' },
  'Partnership Firm': { label: 'Partnership Deed / Registration Certificate', hint: 'Registered / Notarized Partnership Deed or Registrar of Firms Certificate' },
  'LLP (Limited Liability Partnership)': { label: 'LLP Agreement / Certificate of Incorporation (LLPIN)', hint: 'LLP Agreement (Form 3) or MCA Certificate of Incorporation' },
  'Private Limited Company': { label: 'Certificate of Incorporation (CIN / COI)', hint: 'MCA Certificate of Incorporation (CIN) or MOA & AOA' },
  'Public Limited Company': { label: 'Certificate of Incorporation (CIN / COI)', hint: 'MCA Certificate of Incorporation (CIN) or Commencement Certificate' },
  'One Person Company (OPC)': { label: 'Certificate of Incorporation (COI)', hint: 'MCA Certificate of Incorporation (CIN)' },
  Other: { label: 'Company Registration / Incorporation Proof', hint: 'Official government/state business registration certificate' },
};

const initialForm = {
  companyName: '', businessType: '', companyRegistrationNumber: '', businessEmail: '', businessPhone: '', website: '',
  addrLine1: '', addrLine2: '', country: 'India', state: '', city: '', pincode: '',
  accountHolderName: '', bankName: '', accountNumber: '', confirmAccountNumber: '', ifscCode: '', branchName: '',
  accountType: 'Current', bankDocType: 'cancelled_cheque',
  gstRegistered: '', gstNumber: '', gstLegalName: '', gstRegType: '', gstState: '',
  sigName: '', sigDesignation: '', sigEmail: '', sigMobile: '', sigDeclaration: false, sigDeclaredAt: '',
  sameAsSignatory: false, adminName: '', adminEmail: '', adminPhone: '', adminDesignation: '',
  password: '', confirmPassword: '', secretKey: '', confirmSecretKey: '',
};

const Section = ({ title, children, first }) => (
  <View className={`gap-3 ${first ? '' : 'border-t border-gray-200 dark:border-zinc-800 pt-3'}`}>
    <Text className="text-xs font-bold text-[#AE020B] uppercase tracking-wide">{title}</Text>
    {children}
  </View>
);

const Field = ({ label, required, error, children, className }) => (
  <View className={className}>
    <Text className="text-xs font-semibold text-gray-700 dark:text-zinc-300 mb-1">
      {label} {required ? '*' : <Text className="font-normal text-gray-400">(Optional)</Text>}
    </Text>
    {children}
    {error ? <Text className="mt-1 text-[11px] text-red-600">{error}</Text> : null}
  </View>
);

/** Upload one registration document (PDF / JPG / PNG, max 5 MB). */
function DocUpload({ label, hint, doc, onChange, error, required = true }) {
  const [busy, setBusy] = useState(false);
  const [localErr, setLocalErr] = useState('');

  const choose = async () => {
    setLocalErr('');
    let file;
    try {
      file = await pickDocument(DOC_MIMES);
    } catch {
      setLocalErr('Could not open the file. Please try again.');
      return;
    }
    if (!file) return;
    if (!DOC_MIMES.includes(file.type)) {
      setLocalErr('Only PDF, JPG and PNG files are allowed.');
      return;
    }
    if (file.size > MAX_DOC_BYTES) {
      setLocalErr('Maximum file size is 5 MB.');
      return;
    }
    const fd = new FormData();
    fd.append('file', filePart(file));
    setBusy(true);
    try {
      const res = await api.post('/b2b-user/auth/upload-registration-doc', fd);
      const data = res?.data || res;
      if (!data?.url) throw new Error('Upload failed.');
      onChange(data);
    } catch (err) {
      setLocalErr(err?.response?.data?.message || err?.message || 'Upload failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const shownErr = localErr || error;
  return (
    <View className="p-3 bg-gray-50 dark:bg-zinc-900/60 rounded-xl border border-gray-200 dark:border-zinc-800 gap-2">
      <Text className="text-xs font-bold text-gray-800 dark:text-zinc-200">{label} {required ? '*' : '(Optional)'}</Text>
      {hint ? <Text className="text-[11px] text-gray-500 dark:text-zinc-400">{hint}</Text> : null}
      {!doc && !busy ? (
        <Pressable onPress={choose} className="w-full border-2 border-dashed border-gray-300 dark:border-zinc-700 rounded-xl p-3 items-center">
          <UploadCloud size={20} color="#9CA3AF" />
          <Text className="text-xs font-bold text-gray-700 dark:text-zinc-300 mt-1">Tap to upload</Text>
          <Text className="text-[10px] text-gray-400">PDF, JPG or PNG (Max 5 MB)</Text>
        </Pressable>
      ) : null}
      {busy ? <Text className="text-[11px] text-blue-500 font-semibold">Uploading...</Text> : null}
      {doc ? (
        <View className="bg-white dark:bg-zinc-950 p-2.5 rounded-lg border border-gray-200 dark:border-zinc-800 flex-row items-center justify-between gap-2">
          <View className="flex-row items-center gap-2 flex-1 min-w-0">
            {doc.mimeType?.startsWith('image/')
              ? <Image source={{ uri: doc.url }} className="w-10 h-10 rounded" />
              : <FileText size={18} color="#AE020B" />}
            <View className="flex-1 min-w-0">
              <Text numberOfLines={1} className="text-xs font-bold text-gray-800 dark:text-zinc-200">{doc.fileName}</Text>
              <View className="flex-row items-center gap-2">
                <Text onPress={() => Linking.openURL(doc.url).catch(() => {})} className="text-[10px] text-blue-600">Preview</Text>
                <Text className="text-[10px] text-emerald-600 font-semibold">✓ Uploaded</Text>
              </View>
            </View>
          </View>
          <View className="flex-row gap-1">
            <Pressable onPress={choose} accessibilityLabel="Replace" className="p-1.5"><RefreshCw size={15} color="#4B5563" /></Pressable>
            <Pressable onPress={() => onChange(null)} accessibilityLabel="Remove" className="p-1.5"><Trash2 size={15} color="#EF4444" /></Pressable>
          </View>
        </View>
      ) : null}
      {shownErr ? <Text className="text-[11px] text-red-600">{shownErr}</Text> : null}
    </View>
  );
}

const btnPrimary = 'bg-[#AE020B] active:bg-[#8d0208] py-3 rounded-xl flex-row items-center justify-center gap-2';
const btnSecondary = 'border-2 border-gray-200 dark:border-zinc-800 py-3 rounded-xl flex-row items-center justify-center gap-2';

export function B2BRegistrationWizard() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { register: registerB2BAdminAPI, login: loginB2B, isLoading } = useB2BAdminStore();
  const scrollRef = useRef(null);

  const [page, setPage] = useState(0);
  const [donePages, setDonePages] = useState([]);
  const { step } = PAGES[page];
  const current = PAGES[page];
  const completed = [1, 2, 3, 4].filter((st) => pagesOfStep(st).every((i) => donePages.includes(i)));
  const [form, setForm] = useState(initialForm);
  const [docs, setDocs] = useState({});
  const [employees, setEmployees] = useState([]);
  const [empInput, setEmpInput] = useState({ name: '', email: '', phone: '', designation: '', department: '', address: '', password: '' });
  const [empConfirm, setEmpConfirm] = useState('');
  const [errors, setErrors] = useState({});
  const [activeTemplate, setActiveTemplate] = useState(null);
  const [agreementUploading, setAgreementUploading] = useState(false);
  const [draftToken, setDraftToken] = useState('');
  const [savingDraft, setSavingDraft] = useState(false);
  const [lastSaved, setLastSaved] = useState(null);
  const [resume, setResume] = useState({ open: false, email: '', otp: '', sent: false, busy: false, msg: '' });

  const toTop = () => scrollRef.current?.scrollTo?.({ y: 0, animated: false });
  const set = (name, value) => {
    setForm((p) => ({ ...p, [name]: value }));
    setErrors((p) => (p[name] ? { ...p, [name]: undefined } : p));
  };
  const setDoc = (key) => (doc) => {
    setDocs((p) => ({ ...p, [key]: doc || undefined }));
    setErrors((p) => ({ ...p, [key]: undefined }));
  };
  const input = (name, extra = {}) => ({
    value: form[name],
    onChangeText: (t) => set(name, extra.upper ? t.toUpperCase() : t),
    error: errors[name],
    ...extra,
  });

  useEffect(() => {
    api.get('/agreement-template/active')
      .then((res) => {
        const t = res?.data || res;
        if (t && (t.url || t._id)) setActiveTemplate(t);
      })
      .catch(() => {});
  }, []);

  const applyDraft = (draft, token) => {
    setForm({ ...initialForm, ...(draft.data?.form || {}) });
    setDocs(draft.data?.docs || {});
    setEmployees(draft.data?.employees || []);
    const doneSteps = draft.completedSteps || [];
    setDonePages(doneSteps.flatMap((st) => pagesOfStep(st)));
    setPage(pagesOfStep(Math.min(Math.max(draft.currentStep || 1, 1), 4))[0] ?? 0);
    setDraftToken(token);
    setLastSaved(draft.updatedAt);
    try { localStorage.setItem(SESSION_KEY, JSON.stringify({ email: draft.email, token })); } catch { /* ignore */ }
  };

  function restoreSession() {
    let session = null;
    try { session = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch { /* ignore */ }
    if (!session?.email || !session?.token) return false;
    api.post('/b2b-user/auth/draft/load', { email: session.email, draftToken: session.token })
      .then((res) => {
        applyDraft(res.data, session.token);
        toast.success('Your saved registration was restored.');
      })
      .catch(() => { try { localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ } });
    return true;
  }

  // Resume from the emailed link (?resume=<token>&email=<email>), else this phone's saved draft.
  const linkHandled = useRef(false);
  useEffect(() => {
    const linkToken = searchParams.get('resume');
    const linkEmail = searchParams.get('email');
    if (!linkToken || !linkEmail) {
      restoreSession();
      return;
    }
    if (linkHandled.current) return;
    linkHandled.current = true;
    api.post('/b2b-user/auth/draft/resume-link', { email: linkEmail, token: linkToken })
      .then((res) => {
        applyDraft(res.data, res.data.draftToken);
        toast.success(`Welcome back! Continuing your registration at step ${res.data.currentStep || 1}. Re-enter passwords and secret keys when you get to them.`);
      })
      .catch((err) => {
        if (restoreSession()) return;
        toast.error(err?.response?.data?.message || 'This link is invalid or has expired.');
        setResume((r) => ({ ...r, open: true, email: linkEmail }));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ── validation (identical rules to the web) ── */
  const req = (v) => String(v ?? '').trim().length > 0;
  const validate = (key) => {
    const e = {};
    if (key === 'company') {
      if (!req(form.companyName)) e.companyName = 'Company name is required.';
      if (!req(form.businessType)) e.businessType = 'Business type is required.';
      if (!req(form.companyRegistrationNumber)) e.companyRegistrationNumber = 'Company Registration Number is required.';
      if (!EMAIL_REGEX.test(form.businessEmail.trim())) e.businessEmail = 'Enter a valid company email.';
      if (!mobileOk(form.businessPhone)) e.businessPhone = 'Enter a valid 10-digit contact number.';
      if (!docs.companyRegistrationProof) e.companyRegistrationProof = 'Registration proof is required.';
    }
    if (key === 'address') {
      if (!req(form.addrLine1)) e.addrLine1 = 'Address Line 1 is required.';
      if (!req(form.country)) e.country = 'Country is required.';
      if (!req(form.state)) e.state = 'State is required.';
      if (!req(form.city)) e.city = 'City is required.';
      if (!/^[1-9][0-9]{5}$/.test(form.pincode.trim())) e.pincode = 'Enter a valid 6-digit pincode.';
      if (!docs.addressProof) e.addressProof = 'Address proof is required.';
    }
    if (key === 'bank') {
      if (!req(form.accountHolderName)) e.accountHolderName = 'Account holder name is required.';
      if (!req(form.bankName)) e.bankName = 'Bank name is required.';
      if (!/^[0-9]{9,18}$/.test(form.accountNumber.trim())) e.accountNumber = 'Account number must be 9-18 digits.';
      if (form.accountNumber !== form.confirmAccountNumber) e.confirmAccountNumber = 'Account numbers do not match.';
      if (!IFSC_REGEX.test(form.ifscCode.trim().toUpperCase())) e.ifscCode = 'Invalid IFSC code (e.g. HDFC0001234).';
      if (!req(form.branchName)) e.branchName = 'Branch name is required.';
      if (!docs.bankDocument) e.bankDocument = `Upload your ${form.bankDocType === 'bank_statement' ? 'bank statement' : 'cancelled cheque'}.`;
    }
    if (key === 'gst') {
      if (form.gstRegistered === '') e.gstRegistered = 'Please select Yes or No.';
      if (form.gstRegistered === 'yes') {
        if (!GST_REGEX.test(form.gstNumber.trim().toUpperCase())) e.gstNumber = 'Enter a valid 15-character GSTIN.';
        if (!req(form.gstLegalName)) e.gstLegalName = 'Legal business name is required.';
        if (!docs.gstCertificate) e.gstCertificate = 'GST certificate is required.';
      }
      if (!docs.acceptanceExecutionDocument) e.acceptanceExecutionDocument = 'Upload the signed Acceptance & Execution Agreement.';
    }
    if (key === 'signatory') {
      if (!req(form.sigName)) e.sigName = 'Full legal name is required.';
      if (!req(form.sigDesignation)) e.sigDesignation = 'Designation is required.';
      if (!EMAIL_REGEX.test(form.sigEmail.trim())) e.sigEmail = 'Enter a valid official email.';
      if (!mobileOk(form.sigMobile)) e.sigMobile = 'Enter a valid 10-digit mobile number.';
      if (!docs.sigIdentity) e.sigIdentity = 'Identity document is required.';
      if (!docs.sigAuthorisation) e.sigAuthorisation = 'Authorisation document is required.';
      if (!form.sigDeclaration) e.sigDeclaration = 'You must accept the declaration to continue.';
    }
    if (key === 'admin') {
      if (!req(form.adminName)) e.adminName = 'Admin name is required.';
      if (!EMAIL_REGEX.test(form.adminEmail.trim())) e.adminEmail = 'Enter a valid admin email.';
      if (!mobileOk(form.adminPhone)) e.adminPhone = 'Enter a valid 10-digit mobile number.';
      if (!PASSWORD_REGEX.test(form.password)) e.password = 'Min 8 characters with upper-case, lower-case and a number.';
      if (form.password !== form.confirmPassword) e.confirmPassword = 'Passwords do not match.';
      if (form.secretKey.length < 6) e.secretKey = 'Secret key must be at least 6 characters.';
      if (form.secretKey !== form.confirmSecretKey) e.confirmSecretKey = 'Secret keys do not match.';
    }
    if (key === 'employees') {
      employees.forEach((emp, i) => {
        if (!emp.password || emp.password.length < 6) e[`emp${i}`] = 'Password required (min 6 characters).';
      });
    }
    setErrors(e);
    if (Object.keys(e).length) {
      toast.error('Please fix the highlighted fields.');
      return false;
    }
    return true;
  };

  const next = () => {
    if (!validate(current.key)) return;
    setDonePages((p) => [...new Set([...p, page])]);
    setPage(page + 1);
    toTop();
  };
  const back = () => { setErrors({}); setPage(Math.max(0, page - 1)); toTop(); };
  const maxReached = Math.max(page, ...donePages.map((i) => i + 1), 0);
  const goTo = (i) => {
    if (i > maxReached || i === page) return;
    setErrors({});
    setPage(i);
    toTop();
  };

  const chooseGst = (val) => {
    setForm((p) => ({ ...p, gstRegistered: val, ...(val === 'no' ? { gstNumber: '', gstLegalName: '', gstRegType: '', gstState: '' } : {}) }));
    if (val === 'no') setDocs((p) => ({ ...p, gstCertificate: undefined }));
    setErrors((p) => ({ ...p, gstRegistered: undefined, gstNumber: undefined, gstLegalName: undefined, gstCertificate: undefined }));
  };
  const toggleSame = (checked) => {
    setForm((p) => ({
      ...p,
      sameAsSignatory: checked,
      ...(checked ? { adminName: p.sigName, adminEmail: p.sigEmail, adminPhone: p.sigMobile, adminDesignation: p.sigDesignation } : {}),
    }));
  };
  const toggleDeclaration = (checked) => {
    setForm((p) => ({ ...p, sigDeclaration: checked, sigDeclaredAt: checked ? new Date().toISOString() : '' }));
    setErrors((p) => ({ ...p, sigDeclaration: undefined }));
  };

  // The signed agreement (PDF only, max 10 MB).
  const uploadAgreement = async () => {
    let file;
    try { file = await pickDocument(['application/pdf']); } catch { return; }
    if (!file) return;
    if (file.type !== 'application/pdf') { toast.error('Only PDF files are allowed.'); return; }
    if (file.size > 10 * 1024 * 1024) { toast.error('Maximum file size is 10 MB.'); return; }
    setAgreementUploading(true);
    const fd = new FormData();
    fd.append('file', filePart(file));
    try {
      const res = await api.post('/b2b-user/auth/upload-agreement', fd);
      const data = res?.data || res;
      if (!data?.url) throw new Error('Upload failed.');
      setDoc('acceptanceExecutionDocument')(data);
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to upload signed agreement.');
    } finally {
      setAgreementUploading(false);
    }
  };

  const addEmployee = () => {
    const emp = empInput;
    if (!emp.name || !emp.email || !emp.phone || !emp.designation || !emp.password) { toast.error('All employee fields including password are required.'); return; }
    if (!EMAIL_REGEX.test(emp.email)) { toast.error('Please enter a valid employee email.'); return; }
    if (emp.password !== empConfirm) { toast.error('Employee passwords do not match.'); return; }
    if (employees.some((x) => x.email.toLowerCase() === emp.email.toLowerCase())) { toast.error('Employee with this email already added.'); return; }
    setEmployees((p) => [...p, { ...emp }]);
    setEmpInput({ name: '', email: '', phone: '', designation: '', department: '', address: '', password: '' });
    setEmpConfirm('');
    toast.success('Employee added successfully!');
  };

  /* ── drafts ── */
  const saveDraft = async () => {
    if (!EMAIL_REGEX.test(form.businessEmail.trim())) {
      setErrors((p) => ({ ...p, businessEmail: 'Enter your company email to save a draft.' }));
      if (page !== 0) setPage(0);
      toast.error('Enter your company email (Step 1) to save a draft.');
      return;
    }
    setSavingDraft(true);
    try {
      const res = await api.post('/b2b-user/auth/draft/save', {
        email: form.businessEmail.trim().toLowerCase(),
        draftToken: draftToken || undefined,
        currentStep: Math.min(step, 4),
        completedSteps: completed,
        data: { form, docs, employees },
      });
      const d = res?.data || {};
      const token = d.draftToken || draftToken;
      setDraftToken(token);
      setLastSaved(d.updatedAt);
      try { localStorage.setItem(SESSION_KEY, JSON.stringify({ email: form.businessEmail.trim().toLowerCase(), token })); } catch { /* ignore */ }
      toast.success(d.resumeLinkSent
        ? `Draft saved. We emailed a link to ${form.businessEmail.trim()} so you can continue later from any device. Passwords and secret keys are not stored.`
        : 'Draft saved. Passwords and secret keys are not stored - re-enter them when you resume.', { duration: 6000 });
    } catch (err) {
      const msg = err?.response?.data?.message || err?.message || 'Could not save draft.';
      toast.error(msg);
      if (err?.response?.status === 409 && /draft already exists/i.test(msg)) {
        setResume((r) => ({ ...r, open: true, email: form.businessEmail.trim().toLowerCase() }));
      }
    } finally {
      setSavingDraft(false);
    }
  };

  const requestOtp = async () => {
    setResume((r) => ({ ...r, busy: true, msg: '' }));
    try {
      const res = await api.post('/b2b-user/auth/draft/request-otp', { email: resume.email });
      setResume((r) => ({ ...r, sent: true, busy: false, msg: res?.message || 'Code sent if a draft exists.' }));
    } catch (err) {
      setResume((r) => ({ ...r, busy: false, msg: err?.response?.data?.message || 'Could not send code.' }));
    }
  };
  const requestLink = async () => {
    setResume((r) => ({ ...r, busy: true, msg: '' }));
    try {
      const res = await api.post('/b2b-user/auth/draft/send-link', { email: resume.email });
      setResume((r) => ({ ...r, busy: false, msg: res?.message || 'If a saved registration exists, we emailed you a link.' }));
    } catch (err) {
      setResume((r) => ({ ...r, busy: false, msg: err?.response?.data?.message || 'Could not send the link.' }));
    }
  };
  const verifyOtp = async () => {
    setResume((r) => ({ ...r, busy: true, msg: '' }));
    try {
      const res = await api.post('/b2b-user/auth/draft/verify-otp', { email: resume.email, otp: resume.otp });
      applyDraft(res.data, res.data.draftToken);
      setResume({ open: false, email: '', otp: '', sent: false, busy: false, msg: '' });
      toast.success('Draft restored. Continue where you left off.');
    } catch (err) {
      setResume((r) => ({ ...r, busy: false, msg: err?.response?.data?.message || 'Invalid or expired code.' }));
    }
  };

  /* ── submit ── */
  const submit = async () => {
    if (isLoading) return;
    for (const k of ['company', 'address', 'bank', 'gst', 'signatory', 'admin', 'employees']) {
      if (!validate(k)) { setPage(PAGE_BY_KEY[k]); toTop(); return; }
    }
    const payload = {
      version: 2,
      draftToken: draftToken || undefined,
      companyData: {
        companyName: form.companyName.trim(),
        businessType: form.businessType,
        companyRegistrationNumber: form.companyRegistrationNumber.trim(),
        businessEmail: form.businessEmail.trim(),
        businessPhone: form.businessPhone.trim(),
        website: form.website.trim(),
        secretKey: form.secretKey,
        addressDetails: { line1: form.addrLine1.trim(), line2: form.addrLine2.trim(), country: form.country, state: form.state.trim(), city: form.city.trim(), pincode: form.pincode.trim() },
        addressProof: docs.addressProof,
        bankDetails: {
          accountHolderName: form.accountHolderName.trim(), bankName: form.bankName.trim(), accountNumber: form.accountNumber.trim(),
          ifscCode: form.ifscCode.trim().toUpperCase(), branchName: form.branchName.trim(), accountType: form.accountType,
        },
        bankDocumentType: form.bankDocType,
        bankDocument: docs.bankDocument,
        gstRegistered: form.gstRegistered === 'yes',
        ...(form.gstRegistered === 'yes'
          ? { gstNumber: form.gstNumber.trim().toUpperCase(), gstDetails: { legalName: form.gstLegalName.trim(), registrationType: form.gstRegType, state: form.gstState.trim() }, gstCertificate: docs.gstCertificate }
          : {}),
        companyRegistrationProof: docs.companyRegistrationProof,
        acceptanceExecutionDocument: docs.acceptanceExecutionDocument,
      },
      signatoryData: {
        fullName: form.sigName.trim(), designation: form.sigDesignation, email: form.sigEmail.trim(), mobile: form.sigMobile.trim(),
        identityDocument: docs.sigIdentity, authorisationDocument: docs.sigAuthorisation, declarationAccepted: form.sigDeclaration,
      },
      adminData: {
        adminName: form.adminName.trim(), adminEmail: form.adminEmail.trim(), adminPhone: form.adminPhone.trim(),
        designation: form.adminDesignation, sameAsSignatory: form.sameAsSignatory, password: form.password, confirmPassword: form.confirmPassword,
      },
      employees,
    };

    const success = await registerB2BAdminAPI(payload);
    if (!success) {
      toast.error(useB2BAdminStore.getState().error || 'Registration failed. Please try again.');
      return;
    }
    try { localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
    toast.success('Company Registration Successful!');
    const skipped = useB2BAdminStore.getState().lastRegistrationSkippedEmployees || [];
    if (skipped.length) {
      toast.error(`${skipped.length} employee(s) could not be added: ${skipped.map((x) => `${x.email} (${x.reason})`).join('; ')}. You can add them later from Employee Management.`, { duration: 10000 });
    }
    try {
      const loginResult = await loginB2B({ businessEmail: form.adminEmail, password: form.password });
      if (loginResult?.success || loginResult === true) {
        const { adminProfile } = useB2BAdminStore.getState();
        useB2bStore.getState().setUserRole('business_buyer');
        const token = localStorage.getItem('b2bAdminToken') || sessionStorage.getItem('b2bAdminToken');
        if (token) {
          localStorage.setItem('token', token);
          useAuthStore.setState({ isAuthenticated: true, token, user: adminProfile });
        }
        navigate('/home', { reset: true });
        return;
      }
      // Normal case right after registering: the company is waiting for approval.
      if (loginResult?.application) {
        saveApplicationToken(loginResult.application.applicationToken);
        navigate('/b2b/application-status', { replace: true });
        return;
      }
      if (loginResult?.error) toast(loginResult.error, { duration: 8000 });
    } catch {
      // fall through to the login page
    }
    navigate('/b2b/login', { replace: true });
  };

  /* ── render helpers ── */
  const typeCfg = COMPANY_TYPE_DOC_CONFIG[form.businessType];
  const docLink = (d) => (d ? `📄 ${d.fileName || 'Uploaded document'}` : '');
  const mask = (v) => (v ? `${'•'.repeat(Math.max(String(v).length - 4, 0))}${String(v).slice(-4)}` : '');

  const reviewBlock = (title, pageKey, rows) => (
    <View key={pageKey} className="rounded-2xl border border-gray-200 dark:border-zinc-800 bg-gray-50/60 dark:bg-zinc-900/60 overflow-hidden">
      <View className="flex-row items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-zinc-800">
        <Text className="text-sm font-bold text-gray-900 dark:text-zinc-100">{title}</Text>
        <Pressable onPress={() => goTo(PAGE_BY_KEY[pageKey])} className="flex-row items-center gap-1.5">
          <Edit2 size={12} color="#AE020B" />
          <Text className="text-xs font-bold text-[#AE020B]">Edit</Text>
        </Pressable>
      </View>
      <View className="p-4 gap-3">
        {rows.filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== false).map(([label, value]) => (
          <View key={label}>
            <Text className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-zinc-500">{label}</Text>
            <Text className="text-sm font-semibold text-gray-900 dark:text-zinc-100">{value}</Text>
          </View>
        ))}
      </View>
    </View>
  );

  return (
    <Screen className="bg-gray-50 dark:bg-[#09090b]">
      {/* Header */}
      <View className="h-14 px-3 flex-row items-center justify-between border-b border-gray-200 dark:border-white/10 bg-white dark:bg-[#09090b]">
        <View className="flex-row items-center gap-2.5 flex-1">
          <Pressable onPress={() => navigate(-1)} hitSlop={10} className="p-1.5" accessibilityLabel="Back">
            <ArrowLeft size={18} color="#374151" />
          </Pressable>
          <View className="w-8 h-8 rounded-lg bg-white p-1">
            <Image source={require('../../assets/web/PLEwhite.png')} className="w-full h-full" resizeMode="contain" />
          </View>
          <Text className="text-base font-extrabold text-gray-900 dark:text-white">PLE <Text className="font-semibold text-gray-600 dark:text-zinc-300">eStore</Text></Text>
        </View>
        <Pressable onPress={() => navigate('/b2b/login', { replace: true })} className="px-3.5 py-1.5 rounded-lg border border-[#AE020B]">
          <Text className="text-sm font-semibold text-[#AE020B] dark:text-white">Login</Text>
        </Pressable>
      </View>

      <KeyboardAwareScrollView ref={scrollRef} bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 12, paddingBottom: 40 }}>
        {/* Progress */}
        <View className="mb-4 rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-900/60 p-3">
          <View className="flex-row items-center justify-between mb-2">
            <Text className="text-xs font-semibold text-[#AE020B] dark:text-red-400">Step {Math.min(step, 4)} of 4{step === 5 ? ' · Final review' : ''}</Text>
            <Text className="text-xs text-gray-500 dark:text-zinc-400">{page + 1} / {PAGES.length}</Text>
          </View>
          <View className="h-1.5 rounded-full bg-gray-200 dark:bg-zinc-800 overflow-hidden">
            <View className="h-full bg-[#AE020B]" style={{ width: `${((page + 1) / PAGES.length) * 100}%` }} />
          </View>
        </View>

        <View className="rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-900/70 p-4">
          <Text className="text-xs font-bold text-[#AE020B] dark:text-red-400">
            {step === 5 ? 'Final step' : `Step ${step} of 4`}{step === 1 ? ` · Part ${page + 1} of ${pagesOfStep(1).length}` : ''}
          </Text>
          <Text className="mt-1 text-2xl font-bold text-gray-900 dark:text-white">{current.title}</Text>
          <Text className="mt-1 text-sm text-gray-600 dark:text-zinc-400">{current.subtitle}</Text>
          <View className="my-5 border-t border-gray-200 dark:border-white/10" />

          <View className="gap-4">
            <View className="flex-row items-center justify-between">
              <Text onPress={() => setResume((r) => ({ ...r, open: !r.open, email: r.email || form.businessEmail }))} className="text-[11px] text-[#AE020B] dark:text-red-400 font-bold">
                Resume a saved registration
              </Text>
              {lastSaved ? <Text className="text-[11px] text-gray-400">Draft saved {new Date(lastSaved).toLocaleTimeString()}</Text> : null}
            </View>

            {resume.open ? (
              <View className="p-3 border border-gray-200 dark:border-zinc-800 rounded-xl gap-2 bg-gray-50 dark:bg-zinc-900">
                <TextField value={resume.email} onChangeText={(t) => setResume((r) => ({ ...r, email: t }))} placeholder="Company email used for the draft" keyboardType="email-address" autoCapitalize="none" />
                {!resume.sent ? (
                  <View className="flex-row gap-2">
                    <Pressable disabled={resume.busy || !EMAIL_REGEX.test(resume.email)} onPress={requestOtp} className={`${btnPrimary} flex-1 ${resume.busy || !EMAIL_REGEX.test(resume.email) ? 'opacity-50' : ''}`}>
                      <Text className="text-white font-bold text-xs">{resume.busy ? 'Sending...' : 'Send verification code'}</Text>
                    </Pressable>
                    <Pressable disabled={resume.busy || !EMAIL_REGEX.test(resume.email)} onPress={requestLink} className={`${btnSecondary} flex-1 ${resume.busy || !EMAIL_REGEX.test(resume.email) ? 'opacity-50' : ''}`}>
                      <Text className="text-gray-700 dark:text-zinc-200 font-bold text-xs">Email me a link</Text>
                    </Pressable>
                  </View>
                ) : (
                  <>
                    <TextField value={resume.otp} onChangeText={(t) => setResume((r) => ({ ...r, otp: t.replace(/\D/g, '').slice(0, 6) }))} placeholder="6-digit code" keyboardType="number-pad" maxLength={6} />
                    <View className="flex-row gap-2">
                      <Pressable disabled={resume.busy || resume.otp.length !== 6} onPress={verifyOtp} className={`${btnPrimary} flex-1 ${resume.busy || resume.otp.length !== 6 ? 'opacity-50' : ''}`}>
                        <Text className="text-white font-bold text-xs">{resume.busy ? 'Verifying...' : 'Verify & resume'}</Text>
                      </Pressable>
                      <Pressable disabled={resume.busy} onPress={requestOtp} className={`${btnSecondary} flex-1`}>
                        <Text className="text-gray-700 dark:text-zinc-200 font-bold text-xs">Resend code</Text>
                      </Pressable>
                    </View>
                  </>
                )}
                {resume.msg ? <Text className="text-[11px] text-gray-600 dark:text-zinc-400">{resume.msg}</Text> : null}
              </View>
            ) : null}

            {page === 0 ? (
              <Section first title="Basic Company Information">
                <Field label="Company / Business Name" required error={errors.companyName}><TextField {...input('companyName')} placeholder="Apex General Enterprises" /></Field>
                <Field label="Business Type" required error={errors.businessType}>
                  <Select value={form.businessType} onChange={(v) => set('businessType', v)} options={Object.keys(COMPANY_TYPE_DOC_CONFIG)} placeholder="Select Business Type" error={errors.businessType} />
                </Field>
                {form.businessType ? (
                  <DocUpload label={typeCfg?.label || 'Company Registration Proof'} hint={typeCfg?.hint} doc={docs.companyRegistrationProof} onChange={setDoc('companyRegistrationProof')} error={errors.companyRegistrationProof} />
                ) : null}
                <Field label="Company Registration Number" required error={errors.companyRegistrationNumber}><TextField {...input('companyRegistrationNumber')} placeholder="CIN / LLPIN / Registration No." autoCapitalize="characters" /></Field>
                <Field label="Company Email" required error={errors.businessEmail}><TextField {...input('businessEmail')} placeholder="procurement@apexenterprises.in" keyboardType="email-address" autoCapitalize="none" /></Field>
                <Field label="Company Contact Number" required error={errors.businessPhone}><TextField {...input('businessPhone')} placeholder="9876543210" keyboardType="phone-pad" /></Field>
                <Field label="Website"><TextField {...input('website')} placeholder="https://apexenterprises.in" keyboardType="url" autoCapitalize="none" /></Field>
              </Section>
            ) : null}

            {page === 1 ? (
              <Section first title="Company Address">
                <Field label="Address Line 1" required error={errors.addrLine1}><TextField {...input('addrLine1')} placeholder="404 Business Hub" /></Field>
                <Field label="Address Line 2"><TextField {...input('addrLine2')} placeholder="BKC" /></Field>
                <View className="flex-row gap-3">
                  <Field className="flex-1" label="Country" required error={errors.country}><TextField {...input('country')} /></Field>
                  <Field className="flex-1" label="State" required error={errors.state}><TextField {...input('state')} placeholder="Maharashtra" /></Field>
                </View>
                <View className="flex-row gap-3">
                  <Field className="flex-1" label="City" required error={errors.city}><TextField {...input('city')} placeholder="Mumbai" /></Field>
                  <Field className="flex-1" label="Pincode" required error={errors.pincode}><TextField {...input('pincode')} placeholder="400051" keyboardType="number-pad" maxLength={6} /></Field>
                </View>
                <DocUpload label="Address Proof" hint="Utility bill, rent agreement, or any official address proof" doc={docs.addressProof} onChange={setDoc('addressProof')} error={errors.addressProof} />
              </Section>
            ) : null}

            {page === 2 ? (
              <Section first title="Bank Details">
                <Field label="Account Holder Name" required error={errors.accountHolderName}><TextField {...input('accountHolderName')} /></Field>
                <Field label="Bank Name" required error={errors.bankName}><TextField {...input('bankName')} /></Field>
                <Field label="Account Number" required error={errors.accountNumber}><TextField {...input('accountNumber')} keyboardType="number-pad" /></Field>
                <Field label="Confirm Account Number" required error={errors.confirmAccountNumber}><TextField {...input('confirmAccountNumber')} keyboardType="number-pad" contextMenuHidden /></Field>
                <View className="flex-row gap-3">
                  <Field className="flex-1" label="IFSC Code" required error={errors.ifscCode}><TextField {...input('ifscCode', { upper: true })} maxLength={11} placeholder="HDFC0001234" autoCapitalize="characters" /></Field>
                  <Field className="flex-1" label="Account Type" required>
                    <Select value={form.accountType} onChange={(v) => set('accountType', v)} options={['Current', 'Savings', 'Other']} title="Account Type" />
                  </Field>
                </View>
                <Field label="Branch Name" required error={errors.branchName}><TextField {...input('branchName')} /></Field>
                <View>
                  <Text className="text-xs font-semibold text-gray-700 dark:text-zinc-300 mb-1">Bank Document *</Text>
                  <View className="flex-row flex-wrap gap-2 mb-2">
                    <RadioChip label="Cancelled Cheque" checked={form.bankDocType === 'cancelled_cheque'} onPress={() => { set('bankDocType', 'cancelled_cheque'); setDoc('bankDocument')(null); }} />
                    <RadioChip label="Bank Statement" checked={form.bankDocType === 'bank_statement'} onPress={() => { set('bankDocType', 'bank_statement'); setDoc('bankDocument')(null); }} />
                  </View>
                  <DocUpload label={form.bankDocType === 'bank_statement' ? 'Upload Bank Statement' : 'Upload Cancelled Cheque'} doc={docs.bankDocument} onChange={setDoc('bankDocument')} error={errors.bankDocument} />
                </View>
              </Section>
            ) : null}

            {page === 3 ? (
              <>
                <Section first title="GST Details">
                  <View>
                    <Text className="text-xs font-semibold text-gray-700 dark:text-zinc-300 mb-1">Do you have GST registration? *</Text>
                    <View className="flex-row flex-wrap gap-2">
                      <RadioChip label="Yes, I have GST." checked={form.gstRegistered === 'yes'} onPress={() => chooseGst('yes')} />
                      <RadioChip label="No, I don't have GST." checked={form.gstRegistered === 'no'} onPress={() => chooseGst('no')} />
                    </View>
                    {errors.gstRegistered ? <Text className="mt-1 text-[11px] text-red-600">{errors.gstRegistered}</Text> : null}
                  </View>
                  {form.gstRegistered === 'yes' ? (
                    <>
                      <Field label="GST Number" required error={errors.gstNumber}><TextField {...input('gstNumber', { upper: true })} maxLength={15} placeholder="27AAPCG9838F1Z1" autoCapitalize="characters" /></Field>
                      <Field label="Legal Business Name" required error={errors.gstLegalName}><TextField {...input('gstLegalName')} /></Field>
                      <View className="flex-row gap-3">
                        <Field className="flex-1" label="GST Registration Type">
                          <Select value={form.gstRegType} onChange={(v) => set('gstRegType', v)} options={[{ value: '', label: 'Select' }, 'Regular', 'Composition', 'Other']} title="GST Registration Type" />
                        </Field>
                        <Field className="flex-1" label="State / Jurisdiction"><TextField {...input('gstState')} /></Field>
                      </View>
                      <DocUpload label="GST Certificate" doc={docs.gstCertificate} onChange={setDoc('gstCertificate')} error={errors.gstCertificate} />
                    </>
                  ) : null}
                </Section>
                <Section title="Acceptance & Execution Agreement">
                  <Text className="text-[11px] text-gray-500 dark:text-zinc-400">Download the Platform Agreement template, sign it with your company seal, and upload the signed PDF.</Text>
                  {activeTemplate ? (
                    <Pressable onPress={() => Linking.openURL(activeTemplate.url).catch(() => {})} className="self-start flex-row items-center gap-1 bg-[#AE020B] px-3 py-1.5 rounded-lg">
                      <Download size={13} color="#FFFFFF" />
                      <Text className="text-xs font-bold text-white">Download template</Text>
                    </Pressable>
                  ) : (
                    <Text className="text-[11px] text-amber-600 font-semibold">Platform Agreement template is not configured yet. Please contact support.</Text>
                  )}
                  <View className="p-3 bg-gray-50 dark:bg-zinc-900/60 rounded-xl border border-gray-200 dark:border-zinc-800 gap-2">
                    {!docs.acceptanceExecutionDocument ? (
                      <Pressable onPress={uploadAgreement} disabled={agreementUploading} className="w-full border-2 border-dashed border-gray-300 dark:border-zinc-700 rounded-xl p-3 items-center">
                        <Text className="text-xs font-bold text-gray-700 dark:text-zinc-300">{agreementUploading ? 'Uploading...' : 'Upload signed agreement (PDF, max 10 MB)'}</Text>
                      </Pressable>
                    ) : (
                      <View className="flex-row items-center justify-between gap-2">
                        <View className="flex-row items-center gap-1.5 flex-1">
                          <FileText size={14} color="#AE020B" />
                          <Text numberOfLines={1} className="text-xs font-bold flex-1">{docs.acceptanceExecutionDocument.fileName}</Text>
                        </View>
                        <Pressable onPress={() => setDoc('acceptanceExecutionDocument')(null)} className="p-1.5" accessibilityLabel="Remove"><Trash2 size={15} color="#EF4444" /></Pressable>
                      </View>
                    )}
                    {errors.acceptanceExecutionDocument ? <Text className="text-[11px] text-red-600">{errors.acceptanceExecutionDocument}</Text> : null}
                  </View>
                </Section>
              </>
            ) : null}

            {page === 4 ? (
              <>
                <Section first title="A. Personal Information">
                  <Field label="Full Legal Name" required error={errors.sigName}><TextField {...input('sigName')} /></Field>
                  <Field label="Designation" required error={errors.sigDesignation}>
                    <Select value={form.sigDesignation} onChange={(v) => set('sigDesignation', v)} placeholder="Select designation" error={errors.sigDesignation}
                      options={['Director', 'Partner', 'Proprietor', 'Managing Director', 'Authorised Representative', 'Other']} />
                  </Field>
                  <Field label="Official Email" required error={errors.sigEmail}><TextField {...input('sigEmail')} keyboardType="email-address" autoCapitalize="none" /></Field>
                  <Field label="Mobile Number" required error={errors.sigMobile}><TextField {...input('sigMobile')} placeholder="9876543210" keyboardType="phone-pad" /></Field>
                </Section>
                <Section title="B. Identity Verification">
                  <DocUpload label="Upload PAN / Accepted Government Identity Document" doc={docs.sigIdentity} onChange={setDoc('sigIdentity')} error={errors.sigIdentity} />
                </Section>
                <Section title="C. Authorisation Document">
                  <DocUpload label="Upload Board Resolution / Authorisation Letter / Applicable Authority Proof" doc={docs.sigAuthorisation} onChange={setDoc('sigAuthorisation')} error={errors.sigAuthorisation} />
                </Section>
                <Section title="D. Declaration">
                  <Pressable onPress={() => toggleDeclaration(!form.sigDeclaration)} className="flex-row items-start gap-2">
                    <Checkbox checked={form.sigDeclaration} onChange={toggleDeclaration} className="mt-0.5" />
                    <Text className="flex-1 text-xs text-gray-700 dark:text-zinc-300">I confirm that I am authorised to represent this business and execute agreements on its behalf.</Text>
                  </Pressable>
                  {errors.sigDeclaration ? <Text className="text-[11px] text-red-600">{errors.sigDeclaration}</Text> : null}
                </Section>
              </>
            ) : null}

            {page === 5 ? (
              <>
                <Section first title="Admin Information">
                  <Pressable onPress={() => toggleSame(!form.sameAsSignatory)} className="flex-row items-center gap-2">
                    <Checkbox checked={form.sameAsSignatory} onChange={toggleSame} />
                    <Text className="text-xs font-semibold text-gray-700 dark:text-zinc-300">Same as Authorised Signatory</Text>
                  </Pressable>
                  <Field label="Admin Name" required error={errors.adminName}><TextField {...input('adminName')} /></Field>
                  <Field label="Admin Email" required error={errors.adminEmail}><TextField {...input('adminEmail')} keyboardType="email-address" autoCapitalize="none" /></Field>
                  <Field label="Admin Mobile" required error={errors.adminPhone}><TextField {...input('adminPhone')} keyboardType="phone-pad" /></Field>
                  <Field label="Designation"><TextField {...input('adminDesignation')} /></Field>
                </Section>
                <Section title="Account Security">
                  <Field label="Password" required error={errors.password}><TextField {...input('password')} secure placeholder="Create admin password" /></Field>
                  <Field label="Confirm Password" required error={errors.confirmPassword}><TextField {...input('confirmPassword')} secure placeholder="Confirm admin password" /></Field>
                  <Field label="Company Owner Secret Key" required error={errors.secretKey}><TextField {...input('secretKey')} secure placeholder="Min 6 characters (for handover protection)" /></Field>
                  <Field label="Confirm Secret Key" required error={errors.confirmSecretKey}><TextField {...input('confirmSecretKey')} secure placeholder="Confirm secret key" /></Field>
                </Section>
              </>
            ) : null}

            {page === 6 ? (
              <View className="gap-3.5">
                <Text className="text-[11px] text-gray-500">Adding employees is optional.</Text>
                <View className="border border-gray-200 dark:border-zinc-800 p-3.5 rounded-xl bg-gray-50 dark:bg-zinc-900 gap-2.5">
                  <Text className="font-bold text-xs text-gray-800 dark:text-zinc-100">Add Employee</Text>
                  {[['name', 'Employee Name *', 'default'], ['email', 'Employee Email *', 'email-address'], ['phone', 'Employee Phone *', 'phone-pad'], ['designation', 'Designation *', 'default'], ['department', 'Department', 'default']].map(([n, l, kb]) => (
                    <View key={n}>
                      <Text className="text-xs font-semibold text-gray-600 dark:text-zinc-400 mb-1">{l}</Text>
                      <TextField value={empInput[n]} onChangeText={(t) => setEmpInput((p) => ({ ...p, [n]: t }))} keyboardType={kb} autoCapitalize={n === 'email' ? 'none' : 'sentences'} />
                    </View>
                  ))}
                  <View>
                    <Text className="text-xs font-semibold text-gray-600 dark:text-zinc-400 mb-1">Address</Text>
                    <TextField multiline value={empInput.address} onChangeText={(t) => setEmpInput((p) => ({ ...p, address: t }))} />
                  </View>
                  <View>
                    <Text className="text-xs font-semibold text-gray-600 dark:text-zinc-400 mb-1">Password *</Text>
                    <TextField secure value={empInput.password} onChangeText={(t) => setEmpInput((p) => ({ ...p, password: t }))} placeholder="Employee password" />
                  </View>
                  <View>
                    <Text className="text-xs font-semibold text-gray-600 dark:text-zinc-400 mb-1">Confirm Password *</Text>
                    <TextField secure value={empConfirm} onChangeText={setEmpConfirm} placeholder="Confirm password" />
                  </View>
                  <Pressable onPress={addEmployee} className="w-full py-2.5 bg-gray-800 active:bg-gray-900 rounded-lg items-center">
                    <Text className="text-white font-bold text-xs">Add to Team</Text>
                  </Pressable>
                </View>
                {employees.length > 0 ? (
                  <View className="gap-2">
                    <Text className="font-bold text-xs text-gray-800 dark:text-zinc-100">Added Team Members ({employees.length})</Text>
                    <View className="border border-gray-200 dark:border-zinc-800 rounded-xl bg-white dark:bg-zinc-950">
                      {employees.map((emp, i) => (
                        <View key={emp.email} className={`p-3 gap-1.5 ${i > 0 ? 'border-t border-gray-100 dark:border-zinc-800' : ''}`}>
                          <View className="flex-row justify-between items-center">
                            <View className="flex-1">
                              <Text className="font-bold text-xs text-gray-800 dark:text-zinc-100">{emp.name}</Text>
                              <Text className="text-xs text-gray-500">{emp.email} - {emp.designation}</Text>
                            </View>
                            <Text onPress={() => setEmployees((p) => p.filter((_, x) => x !== i))} className="text-xs text-red-600 font-bold">Remove</Text>
                          </View>
                          {!emp.password ? (
                            <View>
                              <TextField secure placeholder="Re-enter employee password (not stored in drafts)" onChangeText={(t) => setEmployees((p) => p.map((x, xi) => (xi === i ? { ...x, password: t } : x)))} />
                              {errors[`emp${i}`] ? <Text className="text-[11px] text-red-600">{errors[`emp${i}`]}</Text> : null}
                            </View>
                          ) : null}
                        </View>
                      ))}
                    </View>
                  </View>
                ) : null}
              </View>
            ) : null}

            {page === 7 ? (
              <View className="gap-4">
                {reviewBlock('Company Details', 'company', [
                  ['Company / Business Name', form.companyName], ['Business Type', form.businessType],
                  ['Registration Number', form.companyRegistrationNumber], ['Company Email', form.businessEmail],
                  ['Contact Number', form.businessPhone], ['Website', form.website],
                  ['Registration Proof', docLink(docs.companyRegistrationProof)],
                ])}
                {reviewBlock('Company Address', 'address', [
                  ['Address Line 1', form.addrLine1], ['Address Line 2', form.addrLine2],
                  ['City', form.city], ['State', form.state], ['Pincode', form.pincode], ['Country', form.country],
                  ['Address Proof', docLink(docs.addressProof)],
                ])}
                {reviewBlock('Bank Details', 'bank', [
                  ['Account Holder', form.accountHolderName], ['Bank Name', form.bankName],
                  ['Account Number', mask(form.accountNumber)], ['IFSC Code', form.ifscCode],
                  ['Account Type', form.accountType], ['Branch', form.branchName],
                  [form.bankDocType === 'bank_statement' ? 'Bank Statement' : 'Cancelled Cheque', docLink(docs.bankDocument)],
                ])}
                {reviewBlock('GST & Agreement', 'gst', [
                  ['GST Registered', form.gstRegistered === 'yes' ? 'Yes' : form.gstRegistered === 'no' ? 'No' : ''],
                  ['GST Number', form.gstNumber], ['Legal Business Name', form.gstLegalName],
                  ['Registration Type', form.gstRegType], ['State / Jurisdiction', form.gstState],
                  ['GST Certificate', docLink(docs.gstCertificate)],
                  ['Signed Agreement', docLink(docs.acceptanceExecutionDocument)],
                ])}
                {reviewBlock('Authorised Signatory', 'signatory', [
                  ['Full Legal Name', form.sigName], ['Designation', form.sigDesignation],
                  ['Official Email', form.sigEmail], ['Mobile Number', form.sigMobile],
                  ['Identity Document', docLink(docs.sigIdentity)], ['Authorisation Document', docLink(docs.sigAuthorisation)],
                  ['Declaration', form.sigDeclaration ? 'Accepted' : ''],
                ])}
                {reviewBlock('Admin Information', 'admin', [
                  ['Admin Name', form.adminName], ['Admin Email', form.adminEmail],
                  ['Admin Mobile', form.adminPhone], ['Designation', form.adminDesignation],
                  ['Same as Signatory', form.sameAsSignatory ? 'Yes' : ''],
                  ['Password', form.password ? '••••••••' : ''],
                  ['Owner Secret Key', form.secretKey ? '••••••' : ''],
                ])}
                {reviewBlock(`Employees (${employees.length})`, 'employees', employees.length
                  ? employees.map((emp, i) => [`${i + 1}. ${emp.name}`, [emp.email, emp.phone, emp.designation, emp.department].filter(Boolean).join(' · ')])
                  : [['Team members', 'No employees added']])}
                <Text className="text-[11px] text-gray-500 dark:text-zinc-500 leading-relaxed">
                  By submitting, you agree to our{' '}
                  <Text onPress={() => navigate('/terms-and-conditions')} className="text-[#AE020B] dark:text-red-400 font-bold underline">Terms & Conditions</Text> and{' '}
                  <Text onPress={() => navigate('/privacy-policy')} className="text-[#AE020B] dark:text-red-400 font-bold underline">Privacy Policy</Text>.
                </Text>
              </View>
            ) : null}

            {/* Navigation */}
            <View className="gap-3 pt-5 mt-2 border-t border-gray-200 dark:border-zinc-800">
              {page < 7 ? (
                <Pressable onPress={next} className={btnPrimary}>
                  <Text className="text-white font-bold text-xs">{page === 6 ? 'Review Details' : 'Continue to Next Step'}</Text>
                  <ArrowRight size={14} color="#FFFFFF" />
                </Pressable>
              ) : (
                <Pressable onPress={submit} disabled={isLoading} className={`${btnPrimary} ${isLoading ? 'opacity-50' : ''}`}>
                  <Text className="text-white font-bold text-xs">{isLoading ? 'Registering...' : 'Submit Registration'}</Text>
                </Pressable>
              )}
              <Pressable onPress={saveDraft} disabled={savingDraft} className={`${btnSecondary} ${savingDraft ? 'opacity-50' : ''}`}>
                <Bookmark size={14} color="#374151" />
                <Text className="text-gray-700 dark:text-zinc-200 font-bold text-xs">{savingDraft ? 'Saving...' : 'Save & Continue Later'}</Text>
              </Pressable>
              {page > 0 ? (
                <Pressable onPress={back} className={btnSecondary}>
                  <ArrowLeft size={14} color="#374151" />
                  <Text className="text-gray-700 dark:text-zinc-200 font-bold text-xs">Previous</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        </View>
        {/* The web's step sidebar, condensed: completed groups (tap to revisit). */}
        <View className="mt-4 flex-row flex-wrap gap-2">
          {[1, 2, 3, 4, 5].map((g) => {
            const idx = g === 5 ? [PAGE_BY_KEY.review] : pagesOfStep(g);
            const active = idx.includes(page);
            const done = g !== 5 && idx.every((i) => donePages.includes(i));
            const reachable = idx[0] <= maxReached;
            return (
              <Pressable key={g} disabled={!reachable} onPress={() => goTo(idx[0])}
                className={`flex-row items-center gap-1.5 px-2.5 py-1.5 rounded-full border ${active ? 'border-[#AE020B] bg-red-50' : done ? 'border-emerald-300 bg-emerald-50' : 'border-gray-200 bg-white'} ${reachable ? '' : 'opacity-50'}`}>
                {done && !active ? <Check size={11} color="#059669" /> : <Text className="text-[10px] font-bold text-gray-600">{g}</Text>}
                <Text className="text-[10px] font-semibold text-gray-700">{['Company', 'Signatory', 'Admin', 'Employees', 'Review'][g - 1]}</Text>
              </Pressable>
            );
          })}
        </View>
      </KeyboardAwareScrollView>
    </Screen>
  );
}

export default B2BRegistrationWizard;
