import { useState, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { FiMail, FiLock, FiEye, FiEyeOff, FiUser, FiPhone, FiShoppingBag, FiMapPin, FiArrowLeft, FiArrowRight, FiCheck, FiFileText, FiUsers, FiCreditCard, FiShield, FiSun, FiMoon } from 'react-icons/fi';
import { motion } from 'framer-motion';
import { useVendorAuthStore } from "../store/vendorAuthStore";
import { useThemeStore } from "../../../shared/store/themeStore";
import toast from 'react-hot-toast';
import api from '../../../shared/utils/api';
import { getDownloadUrl } from '../../../shared/utils/documentUrl';
import SellingFields from '../components/registration/SellingFields';
import PasswordChecklist from '../components/PasswordChecklist';
import { passwordProblem } from '../utils/vendorPasswordRules';
import VendorDraftBar, { clearVendorDraftSession } from '../components/VendorDraftBar';
import { TaxAndCompanyDocuments, AddressVerification, PartnersSection, OpcMemberAndNomineeSection, HufKartaAndMembersSection, DirectorsSection, Representatives, Declarations } from '../components/registration/KycFields';
import {
  BUSINESS_TYPES, initialKyc, validateKyc, appendKyc, registrationProofFor,
  needsBusinessLetter, businessLetterLabel, needsPartnershipDocument, partnershipDocumentLabel, needsVendorContract,
} from '../utils/vendorKycRules';

const WIZARD_STEPS = [
  { id: 1, title: 'Personal & Type', subtitle: 'Your contact info and business constitution', icon: FiUser },
  { id: 2, title: 'Business & Tax', subtitle: 'Legal identity, GST, PAN and company documents', icon: FiFileText },
  { id: 3, title: 'Addresses', subtitle: 'Registered office and additional premises', icon: FiMapPin },
  { id: 4, title: 'People & KYC', subtitle: 'Owners, directors, partners and representatives', icon: FiUsers },
  { id: 5, title: 'Bank & Store', subtitle: 'Settlement account and store information', icon: FiCreditCard },
  { id: 6, title: 'Security & Submit', subtitle: 'Account password, declarations and submission', icon: FiShield },
];

const VendorRegister = () => {
  const navigate = useNavigate();
  const { register: registerVendor, isLoading } = useVendorAuthStore();
  const { theme, toggleTheme } = useThemeStore();
  const [step, setStep] = useState(1);
  const cardRef = useRef(null);

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
    storeName: '',
    storeDescription: '',
    businessType: '',
    alternatePhone: '',
    premisesType: '',
    sellingCategories: '',
    sellingBrands: '',
    declaredMonthlyTurnoverBand: '',
    businessName: '',
    tradeName: '',
    gstNumber: '',
    panNumber: '',
    ownerName: '',
    businessAddress: '',
    city: '',
    state: '',
    pincode: '',
    bankAccountName: '',
    bankAccountNumber: '',
    confirmAccountNumber: '',
    bankName: '',
    bankIfscCode: '',
    bankBranchName: '',
    bankAccountType: 'Current',
    bankUpiId: '',
    bankProofType: 'cancelled_cheque',
    address: {
      street: '',
      city: '',
      state: '',
      zipCode: '',
      country: 'India',
    },
  });

  const [kyc, setKyc] = useState(initialKyc);
  const [categories, setCategories] = useState([]);

  useEffect(() => {
    api.get('/categories', { skipErrorToast: true })
      .then((res) => {
        const list = res?.data ?? res;
        if (Array.isArray(list)) setCategories([...new Set(list.filter((c) => !c.parentId).map((c) => c.name))]);
      })
      .catch(() => {});
  }, []);

  const [gstCertificateFile, setGstCertificateFile] = useState(null);
  const [msmeCertificateFile, setMsmeCertificateFile] = useState(null);
  const [registrationProofFile, setRegistrationProofFile] = useState(null);
  const [uploadProgress, setUploadProgress] = useState(0);

  const [generalSettings, setGeneralSettings] = useState(null);
  const [businessLetterFile, setBusinessLetterFile] = useState(null);
  const [businessLetterProgress, setBusinessLetterProgress] = useState(0);

  const [bankProofFile, setBankProofFile] = useState(null);

  const handleBankProofChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const fileExt = file.name.split('.').pop().toLowerCase();
    if (!['pdf', 'jpg', 'jpeg', 'png'].includes(fileExt)) {
      toast.error('Invalid file type. Only PDF, JPG, JPEG, and PNG are allowed.');
      e.target.value = '';
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error('File size exceeds the 10MB limit.');
      e.target.value = '';
      return;
    }
    setBankProofFile(file);
  };

  const [partnershipAgreementFile, setPartnershipAgreementFile] = useState(null);
  const [partnershipAgreementProgress, setPartnershipAgreementProgress] = useState(0);

  const handlePartnershipAgreementChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const allowedTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/jpg'];
    const fileExt = file.name.split('.').pop().toLowerCase();
    const allowedExts = ['pdf', 'jpg', 'jpeg', 'png'];
    if (!allowedTypes.includes(file.mimetype || file.type) && !allowedExts.includes(fileExt)) {
      toast.error('Invalid file type. Only PDF, JPG, JPEG, and PNG are allowed.');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      toast.error('File size exceeds the 10MB limit.');
      return;
    }

    setPartnershipAgreementFile(file);
    setPartnershipAgreementProgress(10);
    const interval = setInterval(() => {
      setPartnershipAgreementProgress((prev) => {
        if (prev >= 100) {
          clearInterval(interval);
          return 100;
        }
        return prev + 20;
      });
    }, 100);
  };

  const handleRemovePartnershipAgreement = () => {
    setPartnershipAgreementFile(null);
    setPartnershipAgreementProgress(0);
  };

  useEffect(() => {
    const fetchGeneralSettings = async () => {
      try {
        const res = await api.get('/settings/general');
        if (res?.data) {
          setGeneralSettings(res.data);
        }
      } catch (err) {
        console.error("Failed to load general settings:", err);
      }
    };
    fetchGeneralSettings();
  }, []);

  const handleBusinessLetterChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const allowedTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/jpg'];
    const fileExt = file.name.split('.').pop().toLowerCase();
    const allowedExts = ['pdf', 'jpg', 'jpeg', 'png'];
    if (!allowedTypes.includes(file.mimetype || file.type) && !allowedExts.includes(fileExt)) {
      toast.error('Invalid file type. Only PDF, JPG, JPEG, and PNG are allowed.');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      toast.error('File size exceeds the 10MB limit.');
      return;
    }

    setBusinessLetterFile(file);
    setBusinessLetterProgress(10);
    const interval = setInterval(() => {
      setBusinessLetterProgress((prev) => {
        if (prev >= 100) {
          clearInterval(interval);
          return 100;
        }
        return prev + 20;
      });
    }, 100);
  };

  const handleRemoveBusinessLetter = () => {
    setBusinessLetterFile(null);
    setBusinessLetterProgress(0);
  };

  const handleRegistrationProofChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    // Validate type
    const allowedTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/jpg'];
    const fileExt = file.name.split('.').pop().toLowerCase();
    const allowedExts = ['pdf', 'jpg', 'jpeg', 'png'];
    if (!allowedTypes.includes(file.mimetype || file.type) && !allowedExts.includes(fileExt)) {
      toast.error('Invalid file type. Only PDF, JPG, JPEG, and PNG are allowed.');
      return;
    }

    // Validate size (10MB)
    if (file.size > 10 * 1024 * 1024) {
      toast.error('File size exceeds the 10MB limit.');
      return;
    }

    setRegistrationProofFile(file);

    // Simulate progress
    setUploadProgress(10);
    const interval = setInterval(() => {
      setUploadProgress((prev) => {
        if (prev >= 100) {
          clearInterval(interval);
          return 100;
        }
        return prev + 15;
      });
    }, 100);
  };

  const handleRemoveRegistrationProof = () => {
    setRegistrationProofFile(null);
    setUploadProgress(0);
  };

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;

    if (name.startsWith('address.')) {
      const addressField = name.split('.')[1];
      setFormData({
        ...formData,
        address: {
          ...formData.address,
          [addressField]: value,
        },
      });
    } else {
      setFormData({
        ...formData,
        [name]: value,
      });
    }
  };

  const goToStep = (next) => {
    setStep(next);
    if (cardRef.current) cardRef.current.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNext = () => {
    if (step === 1) {
      if (!formData.name.trim() || !formData.email.trim() || !formData.phone.trim()) {
        return toast.error('Please fill in your name, email, and phone number.');
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(formData.email.trim())) {
        return toast.error('Please enter a valid email address.');
      }
      if (!/^\d{10}$/.test(formData.phone.trim().replace(/[\s-]/g, '').replace(/^(\+?91|0)(?=\d{10}$)/, ''))) {
        return toast.error('Please enter a valid 10-digit phone number.');
      }
      if (!formData.businessType) {
        return toast.error('Select your business constitution.');
      }
    }
    if (step === 2) {
      if (!formData.businessName.trim() || !formData.gstNumber.trim() || !formData.panNumber.trim()) {
        return toast.error('Business Legal Name, GSTIN, and PAN are mandatory.');
      }
      if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(formData.gstNumber.trim().toUpperCase())) {
        return toast.error('Invalid GST Number format.');
      }
      if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(formData.panNumber.trim().toUpperCase())) {
        return toast.error('Enter a valid PAN, for example ABCDE1234F.');
      }
      if (!gstCertificateFile) return toast.error('Please upload your GST Certificate.');
      if (!kyc.files.panCard) return toast.error('Please upload the business PAN card.');
      const proof = registrationProofFor(formData.businessType);
      if (proof.required && !registrationProofFile) return toast.error(`Please upload the ${proof.label}.`);
      if (needsPartnershipDocument(formData.businessType, generalSettings) && !partnershipAgreementFile) {
        return toast.error(`Please upload the ${partnershipDocumentLabel(formData.businessType)}.`);
      }
      if (needsBusinessLetter(formData.businessType, generalSettings) && !businessLetterFile) {
        return toast.error(`Please upload the ${businessLetterLabel(formData.businessType)}.`);
      }
    }
    if (step === 3) {
      if (!formData.businessAddress.trim() || !formData.city.trim() || !formData.state.trim()) {
        return toast.error('Enter the business address, city and state.');
      }
      if (!/^[1-9]\d{5}$/.test(formData.pincode.trim())) {
        return toast.error('Enter a valid 6-digit PIN code for the business address.');
      }
      if (!formData.premisesType) return toast.error('Select the type of business premises.');
      if (!kyc.files.addressProof) return toast.error('Please upload the business address proof.');
    }
    if (step === 5) {
      if (!formData.bankAccountName.trim() || !formData.bankName.trim()) {
        return toast.error('Account holder name and bank name are required.');
      }
      if (!/^\d{9,18}$/.test(formData.bankAccountNumber.trim())) {
        return toast.error('Account number must be 9 to 18 digits.');
      }
      if (formData.bankAccountNumber.trim() !== formData.confirmAccountNumber.trim()) {
        return toast.error('Account numbers do not match.');
      }
      if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(formData.bankIfscCode.trim().toUpperCase())) {
        return toast.error('Invalid IFSC code format.');
      }
      if (!bankProofFile) return toast.error('Please upload a bank statement or cancelled cheque.');
      if (!formData.storeName.trim()) return toast.error('Store Name is required.');
      if (categories.length && !formData.sellingCategories) {
        return toast.error('Select at least one product category that you sell.');
      }
      if (!formData.declaredMonthlyTurnoverBand) {
        return toast.error('Please declare your approximate monthly sales turnover.');
      }
    }
    goToStep(Math.min(step + 1, WIZARD_STEPS.length));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    // Validation
    if (!formData.name || !formData.email || !formData.phone || !formData.password || !formData.storeName) {
      toast.error('Please fill in all required fields');
      return;
    }

    if (formData.password !== formData.confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }

    const weakPassword = passwordProblem(formData.password);
    if (weakPassword) {
      toast.error(weakPassword);
      return;
    }

    // GST registration is mandatory for every vendor
    if (!formData.businessName || !formData.gstNumber || !formData.panNumber) {
      toast.error('Business Legal Name, GSTIN, and PAN are mandatory.');
      return;
    }
    const gstRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
    if (!gstRegex.test(formData.gstNumber.trim().toUpperCase())) {
      toast.error('Invalid GST Number format.');
      return;
    }
    if (!gstCertificateFile) {
      toast.error('Please upload your GST Certificate.');
      return;
    }

    // Bank details validation
    if (!formData.bankAccountName.trim() || !formData.bankName.trim()) {
      toast.error('Account holder name and bank name are required.');
      return;
    }
    if (!/^\d{9,18}$/.test(formData.bankAccountNumber.trim())) {
      toast.error('Account number must be 9 to 18 digits.');
      return;
    }
    if (formData.bankAccountNumber.trim() !== formData.confirmAccountNumber.trim()) {
      toast.error('Account numbers do not match.');
      return;
    }
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(formData.bankIfscCode.trim().toUpperCase())) {
      toast.error('Invalid IFSC code format.');
      return;
    }
    if (!bankProofFile) {
      toast.error('Please upload a bank statement or cancelled cheque.');
      return;
    }

    // Company documents, PAN, TAN, premises, representatives and declarations
    const kycError = validateKyc({
      form: formData,
      kyc,
      files: { registrationProof: registrationProofFile, businessLetter: businessLetterFile, partnershipAgreement: partnershipAgreementFile },
      settings: generalSettings,
    });
    if (kycError) {
      toast.error(kycError);
      return;
    }
    if (categories.length && !formData.sellingCategories) {
      toast.error('Select at least one product category that you sell.');
      return;
    }
    if (!formData.declaredMonthlyTurnoverBand) {
      toast.error('Please declare your approximate monthly sales turnover.');
      return;
    }

    // Build multipart Form Data
    const data = new FormData();
    data.append('name', formData.name.trim());
    data.append('email', formData.email.trim().toLowerCase());
    data.append('password', formData.password);
    data.append('phone', formData.phone.trim());
    data.append('storeName', formData.storeName.trim());
    data.append('storeDescription', formData.storeDescription.trim());
    data.append('businessType', formData.businessType);
    data.append('declaredMonthlyTurnoverBand', formData.declaredMonthlyTurnoverBand);
    data.append('address', JSON.stringify({
      street: formData.businessAddress || formData.address.street,
      city: formData.city || formData.address.city,
      state: formData.state || formData.address.state,
      zipCode: formData.pincode || formData.address.zipCode,
      country: 'India'
    }));

    data.append('gstRegistered', 'true');
    data.append('businessName', formData.businessName.trim());
    data.append('tradeName', formData.tradeName.trim());
    data.append('gstNumber', formData.gstNumber.trim().toUpperCase());
    data.append('panNumber', formData.panNumber.trim().toUpperCase());
    data.append('ownerName', formData.ownerName.trim());
    data.append('businessAddress', formData.businessAddress.trim());
    data.append('city', formData.city.trim());
    data.append('state', formData.state.trim());
    data.append('pincode', formData.pincode.trim());

    data.append('gstCertificate', gstCertificateFile);
    if (msmeCertificateFile) {
      data.append('msmeCertificate', msmeCertificateFile);
    }

    data.append('bankAccountName', formData.bankAccountName.trim());
    data.append('bankAccountNumber', formData.bankAccountNumber.trim());
    data.append('bankName', formData.bankName.trim());
    data.append('bankIfscCode', formData.bankIfscCode.trim().toUpperCase());
    data.append('bankBranchName', formData.bankBranchName.trim());
    data.append('bankAccountType', formData.bankAccountType);
    data.append('bankUpiId', formData.bankUpiId.trim());
    data.append('bankProofType', formData.bankProofType);
    data.append('bankProof', bankProofFile);

    if (registrationProofFile) {
      data.append('registrationProof', registrationProofFile);
    }

    // Only send what applies to the selected business type
    if (businessLetterFile && needsBusinessLetter(formData.businessType, generalSettings)) {
      data.append('businessLetter', businessLetterFile);
    }

    if (partnershipAgreementFile && needsPartnershipDocument(formData.businessType, generalSettings)) {
      data.append('partnershipAgreement', partnershipAgreementFile);
    }

    appendKyc(data, { form: formData, kyc });

    try {
      const result = await registerVendor(data);
      toast.success(result.message || 'Registration successful!');
      clearVendorDraftSession();
      navigate('/vendor/verification', { state: { email: formData.email, referenceNumber: result.referenceNumber || result.data?.referenceNumber } });
    } catch (error) {
      const errorMsg = error.response?.data?.message || error.message || 'Registration failed. Please try again.';
      toast.error(errorMsg);
    }
  };

  return (
    <div className="min-h-screen bg-white flex items-center justify-center p-2 sm:p-4 md:p-6">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-6xl bg-white border border-gray-200 rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col md:flex-row md:h-[90vh]"
      >
        {/* Left Vertical Stepper Sidebar (Distinct PLE Crimson Pattern) */}
        <aside className="md:w-72 lg:w-80 bg-gradient-to-b from-[#D49253] via-[#C07A3D] to-[#A4612B] text-white p-5 sm:p-6 flex flex-col justify-between shrink-0">
          <div>
            <div className="flex items-center justify-between mb-5">
              <button
                type="button"
                onClick={() => navigate(-1)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/85 hover:text-white bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-full transition-colors"
                title="Go Back"
              >
                <FiArrowLeft /> Back
              </button>
              <span className="text-[11px] font-bold uppercase tracking-wider bg-white/15 px-2.5 py-1 rounded-full">
                PLE eStore
              </span>
            </div>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-11 h-11 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
                <FiShoppingBag className="text-white text-xl" />
              </div>
              <div>
                <h1 className="text-lg sm:text-xl font-extrabold leading-tight text-white">PLE Vendor Registration Form</h1>
                <p className="text-[11px] text-white/75 mt-0.5">Seller KYC &amp; Onboarding</p>
              </div>
            </div>

            {/* Mobile horizontal numbered pill stepper (distinct from B2B segmented bar) */}
            <div className="md:hidden mt-3">
              <div className="flex items-center justify-between gap-1.5 mb-2">
                {WIZARD_STEPS.map((s) => {
                  const active = s.id === step;
                  const done = s.id < step;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => { if (done) goToStep(s.id); }}
                      disabled={!done && !active}
                      className={`flex-1 h-8 rounded-lg text-xs font-bold flex items-center justify-center transition-all ${
                        active
                          ? 'bg-white text-[#8C4E1F] shadow-sm font-extrabold'
                          : done
                            ? 'bg-emerald-400 text-[#064E3B] cursor-pointer'
                            : 'bg-white/20 text-white/85'
                      }`}
                    >
                      {done ? <FiCheck /> : s.id}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] font-semibold text-white/95">
                Step {step} of {WIZARD_STEPS.length}: <span className="text-white font-bold">{WIZARD_STEPS[step - 1].title}</span>
              </p>
            </div>

            {/* Desktop Vertical Stepper */}
            <nav className="hidden md:flex flex-col gap-1.5 mt-6" data-testid="vendor-wizard-stepper">
              {WIZARD_STEPS.map((s) => {
                const active = s.id === step;
                const done = s.id < step;
                const Icon = s.icon;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => { if (done) goToStep(s.id); }}
                    disabled={!done && !active}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-left transition-all ${
                      active
                        ? 'bg-white text-[#8C4E1F] shadow-md'
                        : done
                          ? 'bg-white/15 text-white hover:bg-white/25 cursor-pointer'
                          : 'text-white/70 cursor-not-allowed'
                    }`}
                  >
                    <span className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm shrink-0 ${
                      active
                        ? 'bg-[#C07A3D] text-white'
                        : done
                          ? 'bg-emerald-400 text-[#064E3B] font-bold'
                          : 'bg-white/15 text-white/80'
                    }`}>
                      {done ? <FiCheck /> : <Icon />}
                    </span>
                    <div className="min-w-0">
                      <p className={`text-xs font-bold truncate ${active ? 'text-[#8C4E1F]' : 'text-white'}`}>
                        {s.id}. {s.title}
                      </p>
                      <p className={`text-[10px] truncate ${active ? 'text-gray-600' : 'text-white/80'}`}>
                        {s.subtitle}
                      </p>
                    </div>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="hidden md:block pt-4 border-t border-white/15">
            <div className="flex items-center justify-between text-xs text-white/85 mb-1.5">
              <span>Progress</span>
              <span className="font-bold">{Math.round((step / WIZARD_STEPS.length) * 100)}%</span>
            </div>
            <div className="w-full h-1.5 bg-white/20 rounded-full overflow-hidden">
              <div className="h-full bg-white rounded-full transition-all duration-300" style={{ width: `${(step / WIZARD_STEPS.length) * 100}%` }} />
            </div>
          </div>
        </aside>

        {/* Right Form Panel */}
        <div ref={cardRef} className="flex-1 overflow-y-auto p-4 sm:p-6 md:p-8 flex flex-col">
          <div className="mb-5 pb-4 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#C07A3D]">
                Step {step} of {WIZARD_STEPS.length}
              </span>
              <h2 className="text-xl sm:text-2xl font-extrabold text-gray-900">{WIZARD_STEPS[step - 1].title}</h2>
              <p className="text-xs sm:text-sm text-gray-500">{WIZARD_STEPS[step - 1].subtitle}</p>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="self-start sm:self-auto inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 text-xs font-semibold text-gray-700 transition-colors shrink-0"
            >
              {theme === 'dark' ? <FiSun className="text-amber-400 text-sm" /> : <FiMoon className="text-gray-600 text-sm" />}
              <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
            </button>
          </div>

          {/* Save as draft / resume (emailed link or code) */}
          <VendorDraftBar
            formData={formData}
            onRestore={(saved) => setFormData((prev) => ({
              ...prev,
              ...saved,
              address: { ...prev.address, ...(saved.address || {}) },
              // never restored: re-entered by the vendor
              password: '', confirmPassword: '', bankAccountNumber: '', confirmAccountNumber: '',
            }))}
          />

          {/* Registration Form */}
          {/* noValidate: handleSubmit reports what is missing, in the order of the form */}
          <form onSubmit={handleSubmit} noValidate className="space-y-6 flex-1 flex flex-col justify-between">
          {/* Step 1: Personal Information & Business Constitution */}
          <div className={step === 1 ? 'space-y-6' : 'hidden'}>
          <div>
            <h3 className="text-lg font-semibold text-gray-800 mb-4">Personal Information</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Full Legal Name <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <FiUser className="absolute left-4 top-1/2 transform -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    name="name"
                    value={formData.name}
                    onChange={handleChange}
                    placeholder="John Doe"
                    className="w-full pl-12 pr-4 py-3 bg-white border-2 border-gray-200 rounded-xl focus:outline-none focus:border-primary-500 text-gray-800 placeholder:text-gray-400"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Email Address <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <FiMail className="absolute left-4 top-1/2 transform -translate-y-1/2 text-gray-400" />
                  <input
                    type="email"
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    placeholder="vendor@example.com"
                    className="w-full pl-12 pr-4 py-3 bg-white border-2 border-gray-200 rounded-xl focus:outline-none focus:border-primary-500 text-gray-800 placeholder:text-gray-400"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Phone Number <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <FiPhone className="absolute left-4 top-1/2 transform -translate-y-1/2 text-gray-400" />
                  <input
                    type="tel"
                    name="phone"
                    value={formData.phone}
                    onChange={handleChange}
                    placeholder="9876543210"
                    className="w-full pl-12 pr-4 py-3 bg-white border-2 border-gray-200 rounded-xl focus:outline-none focus:border-primary-500 text-gray-800 placeholder:text-gray-400"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Alternate Contact Number (Optional)
                </label>
                <div className="relative">
                  <FiPhone className="absolute left-4 top-1/2 transform -translate-y-1/2 text-gray-400" />
                  <input
                    type="tel"
                    name="alternatePhone"
                    value={formData.alternatePhone}
                    onChange={handleChange}
                    placeholder="9876543210"
                    className="w-full pl-12 pr-4 py-3 bg-white border-2 border-gray-200 rounded-xl focus:outline-none focus:border-primary-500 text-gray-800 placeholder:text-gray-400"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Business Type & GST Verification Details */}
          <div>
            <h3 className="text-lg font-semibold text-gray-800 mb-4">Business Constitution</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Business Constitution <span className="text-red-500">*</span>
                </label>
                <select
                  name="businessType"
                  value={formData.businessType}
                  onChange={handleChange}
                  className="w-full px-4 py-3 bg-white border-2 border-gray-200 rounded-xl focus:outline-none focus:border-primary-500 text-gray-800"
                  required
                >
                  <option value="">Select business constitution</option>
                  {BUSINESS_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
            </div>
          </div>
          </div>

          {/* Step 2: Business Verification & Tax Documents */}
          <div className={step === 2 ? 'space-y-4' : 'hidden'}>
            <h3 className="text-lg font-semibold text-gray-800 mb-2">Business Verification Details</h3>
            <div className="space-y-4">

              {/* Dynamic Registration Proof Upload Field */}
              {formData.businessType && (
                <div className="bg-gray-50/50 p-4 rounded-2xl border-2 border-dashed border-gray-200">
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    {registrationProofFor(formData.businessType).label}{' '}
                    {registrationProofFor(formData.businessType).required && <span className="text-red-500">*</span>}
                  </label>
                  
                  {registrationProofFile ? (
                    <div className="flex items-center justify-between bg-white p-3 rounded-xl border border-gray-200">
                      <div className="flex flex-col min-w-0 mr-4">
                        <span className="text-sm font-medium text-gray-800 truncate">
                          {registrationProofFile.name}
                        </span>
                        <span className="text-xs text-gray-500">
                          {(registrationProofFile.size / (1024 * 1024)).toFixed(2)} MB
                        </span>
                        {uploadProgress > 0 && (
                          <div className="w-full bg-gray-200 rounded-full h-1.5 mt-2">
                            <div 
                              className="bg-primary-600 h-1.5 rounded-full transition-all duration-300" 
                              style={{ width: `${uploadProgress}%` }}
                            ></div>
                          </div>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <label className="cursor-pointer text-xs font-semibold text-primary-600 hover:text-primary-700">
                          Replace File
                          <input
                            type="file"
                            accept="application/pdf,image/jpeg,image/png,image/jpg"
                            onChange={handleRegistrationProofChange}
                            className="hidden"
                          />
                        </label>
                        <span className="text-gray-300 text-xs">|</span>
                        <button
                          type="button"
                          onClick={handleRemoveRegistrationProof}
                          className="text-xs font-semibold text-red-600 hover:text-red-700"
                        >
                          Remove File
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="relative">
                      <input
                        type="file"
                        accept="application/pdf,image/jpeg,image/png,image/jpg"
                        onChange={handleRegistrationProofChange}
                        className="w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-primary-50 file:text-primary-700 hover:file:bg-primary-100"
                        required={registrationProofFor(formData.businessType).required}
                      />
                      <p className="text-[11px] text-gray-500 mt-1">
                        Accepted formats: PDF, JPG, JPEG, PNG (Max size: 10MB)
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Signed Business Declaration Letter Upload Field */}
              {needsBusinessLetter(formData.businessType, generalSettings) && (
                <div className="bg-gray-50/50 p-4 rounded-2xl border-2 border-dashed border-gray-200 space-y-3">
                  <div className="flex flex-col gap-1">
                    <label className="block text-sm font-semibold text-gray-700">
                      {businessLetterLabel(formData.businessType)} <span className="text-red-500">*</span>
                    </label>
                    <p className="text-[11px] text-gray-500">
                      As a {formData.businessType}, you must upload a signed & stamped declaration letter.
                    </p>
                  </div>

                  {generalSettings?.businessLetterTemplateUrl ? (
                    <div className="bg-primary-50/50 p-3 rounded-xl border border-primary-100 flex items-center justify-between text-xs">
                      <span className="text-gray-700 font-medium">Declaration Template:</span>
                      <a
                        href={getDownloadUrl(generalSettings.businessLetterTemplateUrl)}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary-700 font-bold hover:underline"
                      >
                        Download Template ({generalSettings.businessLetterTemplateName || "Download"})
                      </a>
                    </div>
                  ) : (
                    <div className="bg-yellow-50 p-3 rounded-xl border border-yellow-100 text-xs text-yellow-800">
                      Warning: Template file is not set by admin. Please contact support, or upload your own letter.
                    </div>
                  )}

                  {businessLetterFile ? (
                    <div className="flex items-center justify-between bg-white p-3 rounded-xl border border-gray-200">
                      <div className="flex flex-col min-w-0 mr-4">
                        <span className="text-sm font-medium text-gray-800 truncate">
                          {businessLetterFile.name}
                        </span>
                        <span className="text-xs text-gray-500">
                          {(businessLetterFile.size / (1024 * 1024)).toFixed(2)} MB
                        </span>
                        {businessLetterProgress > 0 && (
                          <div className="w-full bg-gray-200 rounded-full h-1.5 mt-2">
                            <div 
                              className="bg-primary-600 h-1.5 rounded-full transition-all duration-300" 
                              style={{ width: `${businessLetterProgress}%` }}
                            ></div>
                          </div>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <label className="cursor-pointer text-xs font-semibold text-primary-600 hover:text-primary-700">
                          Replace File
                          <input
                            type="file"
                            accept="application/pdf,image/jpeg,image/png,image/jpg"
                            onChange={handleBusinessLetterChange}
                            className="hidden"
                          />
                        </label>
                        <span className="text-gray-300 text-xs">|</span>
                        <button
                          type="button"
                          onClick={handleRemoveBusinessLetter}
                          className="text-xs font-semibold text-red-600 hover:text-red-700"
                        >
                          Remove File
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="relative">
                      <input
                        type="file"
                        accept="application/pdf,image/jpeg,image/png,image/jpg"
                        onChange={handleBusinessLetterChange}
                        className="w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-primary-50 file:text-primary-700 hover:file:bg-primary-100"
                        required
                      />
                      <p className="text-[11px] text-gray-500 mt-1">
                        Accepted formats: PDF, JPG, JPEG, PNG (Max size: 10MB)
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Partnership Deed (for Partnership) or PLE Vendor Contract (for other configured types) */}
              {needsPartnershipDocument(formData.businessType, generalSettings) && (
                <div className="bg-gray-50/50 p-4 rounded-2xl border-2 border-dashed border-gray-200 space-y-3">
                  <div className="flex flex-col gap-1">
                    <label className="block text-sm font-semibold text-gray-700">
                      {partnershipDocumentLabel(formData.businessType)} <span className="text-red-500">*</span>
                    </label>
                    <p className="text-[11px] text-gray-500">
                      {formData.businessType === 'Partnership'
                        ? 'As a Partnership, you must upload a signed & stamped copy of your Partnership Deed.'
                        : `As a ${formData.businessType}, you must upload a signed & sealed/stamped copy of the PLE Vendor Contract.`}
                    </p>
                  </div>

                  {formData.businessType !== 'Partnership' && (
                    generalSettings?.partnershipAgreementTemplateUrl ? (
                      <div className="bg-primary-50/50 p-3 rounded-xl border border-primary-100 flex items-center justify-between text-xs">
                        <span className="text-gray-700 font-medium">PLE Vendor Contract Template:</span>
                        <a
                          href={getDownloadUrl(generalSettings.partnershipAgreementTemplateUrl)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-primary-700 font-bold hover:underline"
                        >
                          Download Template ({generalSettings.partnershipAgreementTemplateName || "Download"})
                        </a>
                      </div>
                    ) : (
                      <div className="bg-yellow-50 p-3 rounded-xl border border-yellow-100 text-xs text-yellow-800">
                        Warning: Template file is not set by admin. Please contact support, or upload your own signed contract.
                      </div>
                    )
                  )}

                  {partnershipAgreementFile ? (
                    <div className="flex items-center justify-between bg-white p-3 rounded-xl border border-gray-200">
                      <div className="flex flex-col min-w-0 mr-4">
                        <span className="text-sm font-medium text-gray-800 truncate">
                          {partnershipAgreementFile.name}
                        </span>
                        <span className="text-xs text-gray-500">
                          {(partnershipAgreementFile.size / (1024 * 1024)).toFixed(2)} MB
                        </span>
                        {partnershipAgreementProgress > 0 && (
                          <div className="w-full bg-gray-200 rounded-full h-1.5 mt-2">
                            <div 
                              className="bg-primary-600 h-1.5 rounded-full transition-all duration-300" 
                              style={{ width: `${partnershipAgreementProgress}%` }}
                            ></div>
                          </div>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <label className="cursor-pointer text-xs font-semibold text-primary-600 hover:text-primary-700">
                          Replace File
                          <input
                            type="file"
                            accept="application/pdf,image/jpeg,image/png,image/jpg"
                            onChange={handlePartnershipAgreementChange}
                            className="hidden"
                          />
                        </label>
                        <span className="text-gray-300 text-xs">|</span>
                        <button
                          type="button"
                          onClick={handleRemovePartnershipAgreement}
                          className="text-xs font-semibold text-red-600 hover:text-red-700"
                        >
                          Remove File
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="relative">
                      <input
                        type="file"
                        accept="application/pdf,image/jpeg,image/png,image/jpg"
                        onChange={handlePartnershipAgreementChange}
                        className="w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-primary-50 file:text-primary-700 hover:file:bg-primary-100"
                        required
                      />
                      <p className="text-[11px] text-gray-500 mt-1">
                        Accepted formats: PDF, JPG, JPEG, PNG (Max size: 10MB)
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Separate PLE Vendor Contract field for Partnership (since Partnership Deed uses partnershipAgreement above) */}
              {formData.businessType === 'Partnership' && needsVendorContract(formData.businessType, generalSettings) && (
                <div className="bg-gray-50/50 p-4 rounded-2xl border-2 border-dashed border-gray-200 space-y-3">
                  <div className="flex flex-col gap-1">
                    <label className="block text-sm font-semibold text-gray-700">
                      PLE Vendor Contract <span className="text-red-500">*</span>
                    </label>
                    <p className="text-[11px] text-gray-500">
                      As a Partnership, you must also upload a signed &amp; sealed/stamped copy of the PLE Vendor Contract.
                    </p>
                  </div>

                  {generalSettings?.partnershipAgreementTemplateUrl ? (
                    <div className="bg-primary-50/50 p-3 rounded-xl border border-primary-100 flex items-center justify-between text-xs">
                      <span className="text-gray-700 font-medium">PLE Vendor Contract Template:</span>
                      <a
                        href={getDownloadUrl(generalSettings.partnershipAgreementTemplateUrl)}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary-700 font-bold hover:underline"
                      >
                        Download Template ({generalSettings.partnershipAgreementTemplateName || "Download"})
                      </a>
                    </div>
                  ) : (
                    <div className="bg-yellow-50 p-3 rounded-xl border border-yellow-100 text-xs text-yellow-800">
                      Warning: Template file is not set by admin. Please contact support, or upload your own signed contract.
                    </div>
                  )}

                  {kyc.files?.vendorContract ? (
                    <div className="flex items-center justify-between bg-white p-3 rounded-xl border border-gray-200">
                      <div className="flex flex-col min-w-0 mr-4">
                        <span className="text-sm font-medium text-gray-800 truncate">
                          {kyc.files.vendorContract.name}
                        </span>
                        <span className="text-xs text-gray-500">
                          {(kyc.files.vendorContract.size / (1024 * 1024)).toFixed(2)} MB
                        </span>
                      </div>
                      <div className="flex gap-2">
                        <label className="cursor-pointer text-xs font-semibold text-primary-600 hover:text-primary-700">
                          Replace File
                          <input
                            type="file"
                            accept="application/pdf,image/jpeg,image/png,image/jpg"
                            onChange={(e) => {
                              const file = e.target.files[0];
                              e.target.value = '';
                              if (!file) return;
                              const ext = file.name.split('.').pop().toLowerCase();
                              if (!['pdf', 'jpg', 'jpeg', 'png'].includes(ext)) return toast.error('Invalid file type. Only PDF, JPG, JPEG, and PNG are allowed.');
                              if (file.size > 10 * 1024 * 1024) return toast.error('File size exceeds the 10MB limit.');
                              setKyc((k) => ({ ...k, files: { ...k.files, vendorContract: file } }));
                            }}
                            className="hidden"
                          />
                        </label>
                        <span className="text-gray-300 text-xs">|</span>
                        <button
                          type="button"
                          onClick={() => setKyc((k) => ({ ...k, files: { ...k.files, vendorContract: null } }))}
                          className="text-xs font-semibold text-red-600 hover:text-red-700"
                        >
                          Remove File
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="relative">
                      <input
                        type="file"
                        accept="application/pdf,image/jpeg,image/png,image/jpg"
                        onChange={(e) => {
                          const file = e.target.files[0];
                          e.target.value = '';
                          if (!file) return;
                          const ext = file.name.split('.').pop().toLowerCase();
                          if (!['pdf', 'jpg', 'jpeg', 'png'].includes(ext)) return toast.error('Invalid file type. Only PDF, JPG, JPEG, and PNG are allowed.');
                          if (file.size > 10 * 1024 * 1024) return toast.error('File size exceeds the 10MB limit.');
                          setKyc((k) => ({ ...k, files: { ...k.files, vendorContract: file } }));
                        }}
                        className="w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-primary-50 file:text-primary-700 hover:file:bg-primary-100"
                        required
                      />
                      <p className="text-[11px] text-gray-500 mt-1">
                        Accepted formats: PDF, JPG, JPEG, PNG (Max size: 10MB)
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* GST registration is mandatory for every vendor */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-gray-50/50 p-4 rounded-2xl border-2 border-dashed border-gray-200">
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-2">
                      Business Legal Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      name="businessName"
                      value={formData.businessName}
                      onChange={handleChange}
                      placeholder="As per GST registry"
                      className="w-full px-4 py-2.5 bg-white border-2 border-gray-200 rounded-xl focus:outline-none focus:border-primary-500 text-gray-800 text-sm"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-2">Trade Name</label>
                    <input
                      type="text"
                      name="tradeName"
                      value={formData.tradeName}
                      onChange={handleChange}
                      placeholder="e.g. Brand Name"
                      className="w-full px-4 py-2.5 bg-white border-2 border-gray-200 rounded-xl focus:outline-none focus:border-primary-500 text-gray-800 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-2">
                      GST Number <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      name="gstNumber"
                      value={formData.gstNumber}
                      onChange={handleChange}
                      placeholder="15-digit GSTIN"
                      className="w-full px-4 py-2.5 bg-white border-2 border-gray-200 rounded-xl focus:outline-none focus:border-primary-500 text-gray-800 text-sm font-mono"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-2">
                      PAN Number <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      name="panNumber"
                      value={formData.panNumber}
                      onChange={handleChange}
                      placeholder="10-digit PAN"
                      className="w-full px-4 py-2.5 bg-white border-2 border-gray-200 rounded-xl focus:outline-none focus:border-primary-500 text-gray-800 text-sm font-mono"
                      required
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-sm font-semibold text-gray-700 mb-2">
                      GST Certificate (PDF/Image) <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="file"
                      accept="application/pdf,image/*"
                      onChange={(e) => setGstCertificateFile(e.target.files[0])}
                      className="w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-primary-50 file:text-primary-700 hover:file:bg-primary-100"
                      required
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-sm font-semibold text-gray-700 mb-2">
                      MSME Certificate (Optional)
                    </label>
                    <input
                      type="file"
                      accept="application/pdf,image/*"
                      onChange={(e) => setMsmeCertificateFile(e.target.files[0])}
                      className="w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-primary-50 file:text-primary-700 hover:file:bg-primary-100"
                    />
                  </div>
                </div>

              {formData.businessType && (
                <TaxAndCompanyDocuments businessType={formData.businessType} kyc={kyc} setKyc={setKyc} />
              )}
            </div>
          </div>

          {/* Step 3: Registered & Additional Addresses */}
          <div className={step === 3 ? 'space-y-4' : 'hidden'}>
            <h3 className="text-lg font-semibold text-gray-800 mb-2">Registered Office &amp; Additional Addresses</h3>
            <div className="space-y-4">
              {/* Address details */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-gray-50/30 p-4 rounded-2xl border border-gray-150">
                <div className="md:col-span-2">
                  <label className="block text-sm font-semibold text-gray-700 mb-2">Business / Registered Office Address <span className="text-red-500">*</span></label>
                  <input
                    type="text"
                    name="businessAddress"
                    value={formData.businessAddress}
                    onChange={handleChange}
                    placeholder="Street, locality"
                    className="w-full px-4 py-2.5 bg-white border-2 border-gray-200 rounded-xl focus:outline-none focus:border-primary-500 text-gray-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">City <span className="text-red-500">*</span></label>
                  <input
                    type="text"
                    name="city"
                    value={formData.city}
                    onChange={handleChange}
                    placeholder="City"
                    className="w-full px-4 py-2.5 bg-white border-2 border-gray-200 rounded-xl focus:outline-none focus:border-primary-500 text-gray-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">State <span className="text-red-500">*</span></label>
                  <input
                    type="text"
                    name="state"
                    value={formData.state}
                    onChange={handleChange}
                    placeholder="State"
                    className="w-full px-4 py-2.5 bg-white border-2 border-gray-200 rounded-xl focus:outline-none focus:border-primary-500 text-gray-800 text-sm"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-sm font-semibold text-gray-700 mb-2">Pincode <span className="text-red-500">*</span></label>
                  <input
                    type="text"
                    name="pincode"
                    value={formData.pincode}
                    onChange={handleChange}
                    placeholder="Pincode"
                    className="w-full px-4 py-2.5 bg-white border-2 border-gray-200 rounded-xl focus:outline-none focus:border-primary-500 text-gray-800 text-sm"
                  />
                </div>
              </div>
              <AddressVerification
                businessType={formData.businessType}
                premisesType={formData.premisesType}
                onPremisesType={(v) => setFormData((prev) => ({ ...prev, premisesType: v }))}
                kyc={kyc}
                setKyc={setKyc}
              />
            </div>
          </div>

          {/* Step 4: Owners / Partners / Directors / Representatives */}
          <div className={step === 4 ? 'space-y-6' : 'hidden'}>
            <PartnersSection businessType={formData.businessType} kyc={kyc} setKyc={setKyc} />
            <OpcMemberAndNomineeSection businessType={formData.businessType} kyc={kyc} setKyc={setKyc} />
            <HufKartaAndMembersSection businessType={formData.businessType} kyc={kyc} setKyc={setKyc} />
            <DirectorsSection businessType={formData.businessType} kyc={kyc} setKyc={setKyc} />
            <Representatives businessType={formData.businessType} kyc={kyc} setKyc={setKyc} />
          </div>

          {/* Step 5: Bank Details & Store Information */}
          <div className={step === 5 ? 'space-y-6' : 'hidden'}>

          {/* Bank Details */}
          <div>
            <h3 className="text-lg font-semibold text-gray-800 mb-4">Bank Details</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-gray-50/50 p-4 rounded-2xl border-2 border-dashed border-gray-200">
              {[
                { name: 'bankAccountName', label: 'Account Holder Name', placeholder: 'As per bank records', required: true },
                { name: 'bankName', label: 'Bank Name', placeholder: 'e.g. HDFC Bank', required: true },
                { name: 'bankAccountNumber', label: 'Account Number', placeholder: '9-18 digit account number', required: true, mono: true },
                { name: 'confirmAccountNumber', label: 'Confirm Account Number', placeholder: 'Re-enter account number', required: true, mono: true },
                { name: 'bankIfscCode', label: 'IFSC Code', placeholder: 'e.g. HDFC0001234', required: true, mono: true },
                { name: 'bankBranchName', label: 'Branch Name', placeholder: 'Branch name' },
              ].map((f) => (
                <div key={f.name}>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    {f.label} {f.required && <span className="text-red-500">*</span>}
                  </label>
                  <input
                    type="text"
                    name={f.name}
                    value={formData[f.name]}
                    onChange={handleChange}
                    placeholder={f.placeholder}
                    className={`w-full px-4 py-2.5 bg-white border-2 border-gray-200 rounded-xl focus:outline-none focus:border-primary-500 text-gray-800 text-sm ${f.mono ? 'font-mono' : ''}`}
                    required={f.required}
                  />
                </div>
              ))}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Account Type <span className="text-red-500">*</span>
                </label>
                <select
                  name="bankAccountType"
                  value={formData.bankAccountType}
                  onChange={handleChange}
                  className="w-full px-4 py-2.5 bg-white border-2 border-gray-200 rounded-xl focus:outline-none focus:border-primary-500 text-gray-800 text-sm"
                >
                  <option value="Current">Current</option>
                  <option value="Savings">Savings</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">UPI ID (Optional)</label>
                <input
                  type="text"
                  name="bankUpiId"
                  value={formData.bankUpiId}
                  onChange={handleChange}
                  placeholder="name@bank"
                  className="w-full px-4 py-2.5 bg-white border-2 border-gray-200 rounded-xl focus:outline-none focus:border-primary-500 text-gray-800 text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Bank Proof Document <span className="text-red-500">*</span>
                </label>
                <div className="flex gap-4 mb-3">
                  {[
                    { value: 'cancelled_cheque', label: 'Cancelled Cheque' },
                    { value: 'bank_statement', label: 'Bank Statement' },
                  ].map((o) => (
                    <label key={o.value} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="bankProofType"
                        value={o.value}
                        checked={formData.bankProofType === o.value}
                        onChange={handleChange}
                        className="w-4 h-4 text-primary-600"
                      />
                      <span className="text-sm font-semibold text-gray-700">{o.label}</span>
                    </label>
                  ))}
                </div>
                <input
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/jpg"
                  onChange={handleBankProofChange}
                  className="w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-primary-50 file:text-primary-700 hover:file:bg-primary-100"
                  required={!bankProofFile}
                />
                {bankProofFile && (
                  <p className="text-xs text-gray-600 mt-1">Selected: {bankProofFile.name}</p>
                )}
                <p className="text-[11px] text-gray-500 mt-1">
                  Accepted formats: PDF, JPG, JPEG, PNG (Max size: 10MB)
                </p>
              </div>
            </div>
          </div>

          {/* Store Information */}
          <div>
            <h3 className="text-lg font-semibold text-gray-800 mb-4">Store Information</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Store Name <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <FiShoppingBag className="absolute left-4 top-1/2 transform -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    name="storeName"
                    value={formData.storeName}
                    onChange={handleChange}
                    placeholder="My Awesome Store"
                    className="w-full pl-12 pr-4 py-3 bg-white border-2 border-gray-200 rounded-xl focus:outline-none focus:border-primary-500 text-gray-800 placeholder:text-gray-400"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Store Description
                </label>
                <textarea
                  name="storeDescription"
                  value={formData.storeDescription}
                  onChange={handleChange}
                  placeholder="Describe your store and products..."
                  rows={3}
                  className="w-full px-4 py-3 bg-white border-2 border-gray-200 rounded-xl focus:outline-none focus:border-primary-500 text-gray-800 placeholder:text-gray-400"
                />
              </div>

              <SellingFields
                categories={categories}
                value={formData.sellingCategories}
                onChange={(v) => setFormData((prev) => ({ ...prev, sellingCategories: v }))}
                brands={formData.sellingBrands}
                onBrands={(v) => setFormData((prev) => ({ ...prev, sellingBrands: v }))}
              />

              {/* Section 3: Monthly Sales Turnover Declaration */}
              <div className="p-4 rounded-2xl border-2 border-gray-200 bg-gray-50/60 space-y-3">
                <label className="block text-sm font-semibold text-gray-800">
                  What is your approximate monthly sales turnover across all your sales channels and marketplaces? *
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className={`flex items-start gap-2.5 p-3 rounded-xl border-2 cursor-pointer transition ${formData.declaredMonthlyTurnoverBand === 'BELOW_5_CR' ? 'border-primary-500 bg-white' : 'border-gray-200 bg-white'}`}>
                    <input
                      type="radio"
                      name="declaredMonthlyTurnoverBand"
                      value="BELOW_5_CR"
                      checked={formData.declaredMonthlyTurnoverBand === 'BELOW_5_CR'}
                      onChange={handleChange}
                      className="mt-1"
                    />
                    <div>
                      <div className="text-sm font-semibold text-gray-900">Below ₹5 crore per month</div>
                      <div className="text-xs text-gray-500">Standard Category (Exempt from ARC)</div>
                    </div>
                  </label>
                  <label className={`flex items-start gap-2.5 p-3 rounded-xl border-2 cursor-pointer transition ${formData.declaredMonthlyTurnoverBand === '5_CR_AND_ABOVE' ? 'border-primary-500 bg-white' : 'border-gray-200 bg-white'}`}>
                    <input
                      type="radio"
                      name="declaredMonthlyTurnoverBand"
                      value="5_CR_AND_ABOVE"
                      checked={formData.declaredMonthlyTurnoverBand === '5_CR_AND_ABOVE'}
                      onChange={handleChange}
                      className="mt-1"
                    />
                    <div>
                      <div className="text-sm font-semibold text-gray-900">₹5 crore or above per month</div>
                      <div className="text-xs text-gray-500">High-Volume Category (ARC Applicable)</div>
                    </div>
                  </label>
                </div>
              </div>
            </div>
          </div>
          </div>

          {/* Step 6: Account Security, Declarations & Submit */}
          <div className={step === 6 ? 'space-y-6' : 'hidden'}>

          {/* Password */}
          <div>
            <h3 className="text-lg font-semibold text-gray-800 mb-4">Account Security</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Password <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <FiLock className="absolute left-4 top-1/2 transform -translate-y-1/2 text-gray-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    value={formData.password}
                    onChange={handleChange}
                    placeholder="At least 8 characters"
                    className="w-full pl-12 pr-12 py-3 bg-white border-2 border-gray-200 rounded-xl focus:outline-none focus:border-primary-500 text-gray-800 placeholder:text-gray-400"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-4 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  >
                    {showPassword ? <FiEyeOff /> : <FiEye />}
                  </button>
                </div>
                <PasswordChecklist value={formData.password} />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Confirm Password <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <FiLock className="absolute left-4 top-1/2 transform -translate-y-1/2 text-gray-400" />
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    name="confirmPassword"
                    value={formData.confirmPassword}
                    onChange={handleChange}
                    placeholder="Re-enter password"
                    className="w-full pl-12 pr-12 py-3 bg-white border-2 border-gray-200 rounded-xl focus:outline-none focus:border-primary-500 text-gray-800 placeholder:text-gray-400"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="absolute right-4 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  >
                    {showConfirmPassword ? <FiEyeOff /> : <FiEye />}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <Declarations businessType={formData.businessType} kyc={kyc} setKyc={setKyc} />

          {/* Info Message */}
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
            <p className="text-sm text-blue-800">
              <strong>Note:</strong> You must verify your email first, then your registration will be reviewed by admin.
              You will receive an email when your account is approved or rejected.
            </p>
          </div>
          </div>

          {/* Wizard Navigation */}
          <div className="pt-4 mt-6 border-t border-gray-100 space-y-4">
            <div className="flex items-center justify-between gap-3">
              {step > 1 ? (
                <button
                  type="button"
                  onClick={() => goToStep(step - 1)}
                  className="flex items-center gap-2 px-5 py-3 rounded-xl border-2 border-gray-200 text-gray-700 font-semibold hover:bg-gray-50 transition-all"
                >
                  <FiArrowLeft /> Previous
                </button>
              ) : <div />}

              {step < WIZARD_STEPS.length ? (
                <button
                  type="button"
                  onClick={handleNext}
                  className="flex items-center gap-2 px-6 py-3 rounded-xl bg-[#C07A3D] hover:bg-[#A6652E] text-white font-semibold shadow-sm transition-all ml-auto"
                >
                  Next Step <FiArrowRight />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={isLoading}
                  className="flex-1 bg-[#C07A3D] hover:bg-[#A6652E] text-white py-3 rounded-xl font-semibold shadow-sm transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isLoading ? 'Registering...' : 'Register as Vendor'}
                </button>
              )}
            </div>

            {/* Login Link */}
            <div className="text-center">
              <p className="text-sm text-gray-600">
                Already have an account?{' '}
                <Link
                  to="/vendor/login"
                  className="text-[#C07A3D] hover:underline font-semibold"
                >
                  Login
                </Link>
              </p>
            </div>
          </div>
        </form>
        </div>
      </motion.div>
    </div>
  );
};

export default VendorRegister;
