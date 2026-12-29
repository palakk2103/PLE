import { useState } from 'react';
import { useForm } from 'react-hook-form';
import axios from 'axios';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Phone, 
  Mail, 
  ArrowRight, 
  ArrowLeft,
  AlertCircle, 
  MapPin, 
  Smartphone, 
  CheckCircle2,
  Monitor,
  LineChart,
  Target,
  FileSpreadsheet,
  Calculator,
  Check
} from 'lucide-react';
import { CONTACT_INFO } from '../constants';
import { API_BASE_URL } from '../../../shared/utils/constants';

// Inline premium custom SVG brand icons
const FacebookIcon = (props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
  </svg>
);

const InstagramIcon = (props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
    <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
  </svg>
);

const LinkedinIcon = (props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
    <rect width="4" height="12" x="2" y="9" />
    <circle cx="4" cy="4" r="2" />
  </svg>
);

const YoutubeIcon = (props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17" />
    <path d="m10 15 5-3-5-3z" />
  </svg>
);

const TwitterIcon = (props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M22 4s-.7 2.1-2 3.4c1.6 10-9.4 17.3-18 11.6 2.2.1 4.4-.6 6-2C3 15.5.5 9.6 3 5c2.2 2.6 5.6 4.1 9 4-.9-4.2 4-6.6 7-3.8 1.1 0 3-1.2 3-1.2z" />
  </svg>
);

// Services Data
const servicesOptions = [
  { id: 'website', label: 'Website Development', desc: 'Business / Ecommerce', icon: Monitor },
  { id: 'app', label: 'App Development', desc: 'Android / iOS / Flutter', icon: Smartphone },
  { id: 'digital_marketing', label: 'Digital Marketing', desc: 'SEO / Social / Content', icon: LineChart },
  { id: 'performance_marketing', label: 'Performance Marketing', desc: 'Google / Meta / PPC', icon: Target },
  { id: 'mis', label: 'MIS & Reporting', desc: 'Power BI / Excel', icon: FileSpreadsheet },
  { id: 'accounting', label: 'Accounting & Finance', desc: 'GST / Books / Payroll', icon: Calculator },
];

const timelineOptions = ['Immediately', 'Within 1 Month', '1-3 Months', 'Just Exploring'];

// Dynamic form configuration based on service
const serviceFormConfig = {
  website: {
    dropdowns: [
      { name: 'websiteType', label: 'Website Type', options: ['E-commerce', 'Corporate', 'Portfolio', 'Landing Page', 'Blog'] },
      { name: 'cmsPreference', label: 'CMS Preference', options: ['WordPress', 'Shopify', 'Custom (React/Next.js)', 'Not Sure'] }
    ],
    checkboxes: { name: 'websiteFeatures', label: 'Features Required', options: ['Contact Form', 'User Login', 'Payment Gateway', 'Booking System', 'Multilingual', 'Blog', 'SEO Setup', 'Live Chat'] },
    radios: [
      { name: 'existingWebsite', label: 'Existing website?', options: ['Yes - Redesign', 'No - Fresh'] },
      { name: 'domainHosting', label: 'Domain & Hosting?', options: ['Have it', 'Need it', 'Not Sure'] }
    ],
    textarea: { name: 'projectIdea', label: 'Describe Project Idea *' }
  },
  app: {
    dropdowns: [
      { name: 'platform', label: 'Platform *', options: ['iOS', 'Android', 'Flutter (Both)', 'Native Both'] },
      { name: 'appCategory', label: 'App Category', options: ['E-commerce', 'Social', 'Utility', 'Health & Fitness', 'Education', 'Other'] }
    ],
    checkboxes: { name: 'appFeatures', label: 'Features Required', options: ['User Login / Auth', 'Push Notifications', 'Payment Gateway', 'GPS / Maps', 'Admin Panel', 'Chat / Messaging', 'API Integration', 'Offline Mode'] },
    radios: [
      { name: 'existingApp', label: 'Existing app?', options: ['Yes - Redesign', 'No - Fresh'] },
      { name: 'backendNeeded', label: 'Backend needed?', options: ['Yes', 'No', 'Not Sure'] }
    ],
    textarea: { name: 'projectIdea', label: 'Describe App Idea *' }
  },
  digital_marketing: {
    subtitle: 'Tell us about your marketing goals',
    dropdowns: [
      { name: 'dmServiceNeeded', label: 'Service Needed *', options: ['SEO', 'Social Media Management', 'Content Marketing', 'Performance Marketing', 'All-in-one'] },
      { name: 'industry', label: 'Your Industry', options: ['E-commerce', 'Healthcare', 'Education', 'Real Estate', 'Technology', 'Other'] }
    ],
    radios: [
      { name: 'hasWebsite', label: 'Do you have a website?', options: ['YES', 'NO', 'IN PROGRESS'] },
      { name: 'monthlyBudget', label: 'Monthly Budget', options: ['BELOW 10K', '10K-30K', '30K-1L', 'ABOVE 1L'] },
      { name: 'projectBudget', label: 'Project Budget (INR)', options: ['BELOW 25K', '25K-75K', '75K-2L', '2L-5L', 'ABOVE 5L', 'NOT SURE'] }
    ],
    textarea: { name: 'projectIdea', label: 'Goals & Requirements *', placeholder: 'Describe target audience, current marketing, competitors, expected results...' }
  },
  performance_marketing: {
    subtitle: 'Tell us about your paid advertising goals',
    dropdowns: [
      { name: 'pmAdPlatform', label: 'Ad Platform *', options: ['Google Ads', 'Meta (FB/Insta)', 'LinkedIn', 'Twitter', 'Other'] },
      { name: 'pmMonthlySpend', label: 'Monthly Ad Spend', options: ['< $1000', '$1k - $5k', '$5k - $10k', '> $10k'] }
    ],
    radios: [
      { name: 'pmCurrentlyRunning', label: 'Currently running ads?', options: ['YES', 'NO'] },
      { name: 'pmPrimaryGoal', label: 'client-primary Goal', options: ['LEADS', 'SALES', 'AWARENESS', 'APP INSTALLS'] },
      { name: 'projectBudget', label: 'Project Budget (INR)', options: ['BELOW 25K', '25K-75K', '75K-2L', '2L-5L', 'ABOVE 5L', 'NOT SURE'] }
    ],
    inputs: [
      { name: 'landingPageUrl', label: 'Landing Page URL', type: 'url', placeholder: 'https://yoursite.com/landing-page' }
    ],
    textarea: { name: 'projectIdea', label: 'Describe Campaign Goals *', placeholder: 'Product/service, target audience, locations, expected CPC/CPL...' }
  },
  mis: {
    dropdowns: [
      { name: 'preferredTool', label: 'Preferred Tool', options: ['Power BI', 'Tableau', 'Excel', 'Google Data Studio', 'Custom Dashboard'] }
    ],
    checkboxes: { name: 'dataSources', label: 'Data Sources', options: ['Excel / CSV', 'SQL Database', 'Tally / ERP', 'Web APIs', 'Google Sheets'] },
    radios: [
      { name: 'reportFrequency', label: 'Report Frequency', options: ['Daily', 'Weekly', 'Monthly', 'Real-time'] },
      { name: 'existingMisSetup', label: 'Existing Setup?', options: ['Yes', 'No'] }
    ],
    textarea: { name: 'projectIdea', label: 'Describe Reporting Requirements *' }
  },
  accounting: {
    subtitle: 'Tell us about your accounting needs',
    dropdowns: [
      { name: 'accServiceRequired', label: 'Service Required *', options: ['Bookkeeping', 'GST Filing', 'Payroll Processing', 'Tax Returns', 'Virtual CFO', 'Full Suite'] },
      { name: 'businessType', label: 'Business Type', options: ['Pvt Ltd', 'LLP', 'Partnership', 'Proprietorship', 'Individual', 'Other'] },
      { name: 'monthlyTransactions', label: 'Monthly Transactions', options: ['< 100', '100 - 500', '500 - 2000', '> 2000'] },
      { name: 'numEmployees', label: 'Number of Employees', options: ['1-10', '11-50', '51-200', '200+'] }
    ],
    radios: [
      { name: 'gstRegistered', label: 'GST Registered?', options: ['YES', 'NO', 'NEED REGISTRATION'] },
      { name: 'currentSoftware', label: 'Current Software', options: ['TALLY', 'ZOHO', 'EXCEL', 'NONE'] },
      { name: 'projectBudget', label: 'Project Budget (INR)', options: ['BELOW 25K', '25K-75K', '75K-2L', '2L-5L', 'ABOVE 5L', 'NOT SURE'] }
    ],
    textarea: { name: 'projectIdea', label: 'Describe Requirements *', placeholder: 'Current setup, pain points, compliance issues...' }
  }
};

// The quote request is sent as a support enquiry, so it reaches the admin Support desk
const buildQuoteEnquiry = (data) => {
  const service = servicesOptions.find(s => s.id === data.service)?.label || data.service;
  const config = serviceFormConfig[data.service] || {};
  const name = `${data.firstName} ${data.lastName || ''}`.trim();
  const fields = [
    ['Name', name],
    ['Email', data.email],
    ['Phone', data.phone],
    ['Company', data.company],
    ['City', data.city],
    ['Heard about us from', data.source],
    ['Service', service],
    ['Timeline', data.timeline],
    ...[...(config.dropdowns || []), ...(config.radios || []), ...(config.inputs || [])]
      .map(f => [f.label, data[f.name]]),
    config.checkboxes && [config.checkboxes.label, (data[config.checkboxes.name] || []).join(', ')],
    config.textarea && [config.textarea.label, data[config.textarea.name]],
  ];
  return {
    name: name.slice(0, 100),
    email: data.email,
    phone: data.phone,
    category: 'Quote Request',
    subject: `Quote request: ${service}`.slice(0, 200),
    message: fields
      .filter(field => field && field[1])
      .map(([label, value]) => `${label.replace(/\s*\*$/, '')}: ${value}`)
      .join('\n')
      .slice(0, 5000),
  };
};

export default function GetQuote() {
  const [step, setStep] = useState(1);
  const [isSubmitSuccess, setIsSubmitSuccess] = useState(false);
  const [submittedData, setSubmittedData] = useState(null);
  const [isSending, setIsSending] = useState(false);
  const [submitError, setSubmitError] = useState('');
  
  // Custom states for checkbox groups to work easily without complex react-hook-form setups
  const [checkboxState, setCheckboxState] = useState({});

  const {
    register,
    handleSubmit,
    formState: { errors },
    trigger,
    watch,
    setValue,
    getValues,
    reset
  } = useForm({
    defaultValues: {
      firstName: '',
      lastName: '',
      company: '',
      email: '',
      phone: '',
      city: '',
      source: '',
      service: '',
      timeline: '',
      projectIdea: '',
      platform: ''
    }
  });

  const selectedService = watch('service');

  const onSubmitForm = async (data) => {
    // Pressing Enter on an earlier step moves forward instead of sending a half-filled request
    if (step < 4) return nextStep();

    // Combine react-hook-form data with our custom checkbox states
    const finalData = { ...data, ...checkboxState };
    setSubmitError('');
    setIsSending(true);
    try {
      await axios.post(`${API_BASE_URL}/support/contact`, buildQuoteEnquiry(finalData));
      setSubmittedData(finalData);
      setIsSubmitSuccess(true);
      reset();
      setCheckboxState({});
      setStep(1);
    } catch (err) {
      setSubmitError(err.response?.data?.message || 'Could not send your request. Please try again.');
    } finally {
      setIsSending(false);
    }
  };

  const nextStep = async () => {
    let isValid = false;
    if (step === 1) {
      isValid = await trigger(['firstName', 'lastName', 'email', 'phone']);
    } else if (step === 2) {
      isValid = await trigger(['service']);
      if (!selectedService) {
        // Validation handled by required rules mostly, but forcing check
        return;
      }
      isValid = true;
    } else if (step === 3) {
      if (selectedService === 'app') {
        isValid = await trigger(['projectIdea', 'platform']);
      } else {
        isValid = await trigger(['projectIdea']);
      }
    }
    
    if (isValid) {
      setStep((prev) => prev + 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const prevStep = () => {
    setStep((prev) => prev - 1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCheckboxToggle = (groupName, option) => {
    setCheckboxState(prev => {
      const group = prev[groupName] || [];
      if (group.includes(option)) {
        return { ...prev, [groupName]: group.filter(i => i !== option) };
      } else {
        return { ...prev, [groupName]: [...group, option] };
      }
    });
  };

  const staggerContainer = {
    hidden: {},
    visible: { transition: { staggerChildren: 0.1 } }
  };
  const scrollFadeUp = {
    hidden: { opacity: 0, y: 20 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.5 } }
  };
  const scrollFadeRight = {
    hidden: { opacity: 0, x: 45 },
    visible: { opacity: 1, x: 0, transition: { duration: 0.8, ease: [0.16, 1, 0.3, 1] } }
  };

  const renderStepIndicator = () => (
    <div className="flex items-center justify-center space-x-2 sm:space-x-4 mb-6 w-full max-w-xl mx-auto">
      {[1, 2, 3, 4].map((s) => (
        <div key={s} className="flex items-center">
          <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-medium transition-colors duration-300 ${
            step === s ? 'bg-client-primary text-black shadow-[0_0_15px_rgba(215,25,32,0.4)]' : 
            step > s ? 'bg-client-primary/20 text-client-primary border border-client-primary/30' : 
            'bg-app-border/20 text-app-text-muted border border-app-border/50'
          }`}>
            {step > s ? <Check className="w-3 h-3" /> : s}
          </div>
          {s < 4 && (
            <div className={`w-8 sm:w-16 h-1 rounded-full mx-1 sm:mx-2 transition-colors duration-300 ${
              step > s ? 'bg-client-primary/50' : 'bg-app-border/30'
            }`} />
          )}
        </div>
      ))}
    </div>
  );

  const renderDynamicFields = () => {
    if (!selectedService) return null;
    const config = serviceFormConfig[selectedService];
    if (!config) return null;

    return (
      <div className="space-y-4">
        <div className="mb-4">
          <h3 className="text-xl font-black font-heading text-client-primary uppercase">
            {servicesOptions.find(s => s.id === selectedService)?.label}
          </h3>
          <p className="text-sm text-app-text-muted mt-1">
            {config.subtitle || `Details for ${servicesOptions.find(s => s.id === selectedService)?.label}`}
          </p>
        </div>

        {/* Dropdowns */}
        {config.dropdowns && config.dropdowns.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {config.dropdowns.map((dd, idx) => (
              <div key={idx} className="space-y-1.5 text-left relative group">
                <label className="text-[10px] font-extrabold text-app-text-muted/70 uppercase tracking-widest block">
                  {dd.label}
                </label>
                <select
                  className={`w-full bg-transparent border-b-2 py-2.5 text-app-text focus:outline-none focus:border-client-primary transition-colors text-sm font-bold appearance-none ${
                    errors[dd.name] ? 'border-red-500/50' : 'border-app-border/70'
                  }`}
                  {...register(dd.name, { required: dd.label.includes('*') ? 'This field is required' : false })}
                >
                  <option value="" className="bg-app-bg text-app-text-muted">Select {dd.label.replace('*', '').trim()}</option>
                  {dd.options.map(opt => <option key={opt} value={opt} className="bg-app-bg text-app-text">{opt}</option>)}
                </select>
                {errors[dd.name] && <span className="text-[10px] text-red-500">{errors[dd.name].message}</span>}
              </div>
            ))}
          </div>
        )}

        {/* Checkboxes */}
        {config.checkboxes && (
          <div className="space-y-3 text-left">
            <label className="text-[10px] font-extrabold text-app-text-muted/70 uppercase tracking-widest block">
              {config.checkboxes.label}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {config.checkboxes.options.map(opt => (
                <label key={opt} className="flex items-center gap-3 cursor-pointer group">
                  <input 
                    type="checkbox" 
                    className="hidden"
                    checked={(checkboxState[config.checkboxes.name] || []).includes(opt)}
                    onChange={() => handleCheckboxToggle(config.checkboxes.name, opt)}
                  />
                  <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${
                    (checkboxState[config.checkboxes.name] || []).includes(opt) ? 'bg-client-primary border-client-primary' : 'border-app-border/70 group-hover:border-client-primary/50'
                  }`}>
                    {(checkboxState[config.checkboxes.name] || []).includes(opt) && <Check className="w-3.5 h-3.5 text-black" />}
                  </div>
                  <span className="text-sm font-bold text-app-text-muted group-hover:text-app-text transition-colors">{opt}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Radios */}
        {config.radios && config.radios.length > 0 && (
          <div className="space-y-4">
            {config.radios.map((r, idx) => (
              <div key={idx} className="space-y-2 text-left">
                <label className="text-[10px] font-extrabold text-app-text-muted/70 uppercase tracking-widest block">
                  {r.label}
                </label>
                <div className="flex flex-wrap gap-2.5">
                  {r.options.map(opt => (
                    <label key={opt} className="flex items-center cursor-pointer group">
                      <input
                        type="radio"
                        value={opt}
                        {...register(r.name)}
                        className="hidden"
                      />
                      <div className={`px-3 py-1.5 rounded-full border flex items-center justify-center transition-colors text-[10px] font-extrabold tracking-wider ${
                        watch(r.name) === opt ? 'border-app-text text-app-text bg-app-border/20' : 'border-app-border/70 text-app-text-muted group-hover:border-client-primary/50 group-hover:text-app-text'
                      }`}>
                        {opt}
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Inputs */}
        {config.inputs && config.inputs.length > 0 && (
          <div className="space-y-4">
            {config.inputs.map((inp, idx) => (
              <div key={idx} className="space-y-1 text-left relative group">
                <label className="text-[10px] font-extrabold text-app-text-muted/70 uppercase tracking-widest block">
                  {inp.label}
                </label>
                <input
                  type={inp.type || "text"}
                  placeholder={inp.placeholder}
                  className={`w-full bg-transparent border-b-2 py-1.5 text-app-text focus:outline-none focus:border-client-primary transition-colors text-sm font-bold ${
                    errors[inp.name] ? 'border-red-500/50' : 'border-app-border/70'
                  }`}
                  {...register(inp.name, { required: inp.label.includes('*') ? 'This field is required' : false })}
                />
                {errors[inp.name] && <span className="text-[10px] text-red-500">{errors[inp.name].message}</span>}
              </div>
            ))}
          </div>
        )}

        {/* Textarea */}
        {config.textarea && (
          <div className="space-y-1.5 text-left relative group">
            <label className="text-[10px] font-extrabold text-app-text-muted/70 uppercase tracking-widest block transition-colors group-focus-within:text-client-primary">
              {config.textarea.label}
            </label>
            <textarea
              rows="3"
              placeholder={config.textarea.placeholder || "Tell us about your requirements..."}
              className={`w-full bg-transparent border-b-2 py-2.5 text-app-text focus:outline-none focus:border-client-primary transition-all resize-none text-sm font-bold placeholder:text-app-text-muted/20 ${
                errors.projectIdea ? 'border-red-500/50' : 'border-app-border/70'
              }`}
              {...register('projectIdea', { required: 'Please provide some details' })}
            />
            {errors.projectIdea && (
              <div className="flex items-center gap-1 text-[11px] text-red-500 mt-1">
                <AlertCircle className="w-3.5 h-3.5" />
                <span>{errors.projectIdea.message}</span>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-app-bg text-app-text relative pt-36 pb-20 px-4 sm:px-6 lg:px-8 overflow-hidden">
      
      {/* Universal Floating Particles Grid Backdrop */}
      <div className="absolute inset-0 mesh-grid opacity-35 pointer-events-none z-0" />

      {/* Decorative Orbs */}
      <div className="absolute -top-20 -left-20 w-[450px] h-[450px] bg-client-primary/5 rounded-full filter blur-[150px] pointer-events-none z-0" />
      <div className="absolute -bottom-40 right-20 w-96 h-96 bg-client-primary/4 rounded-full filter blur-[150px] pointer-events-none z-0" />

      <div className="max-w-6xl mx-auto relative z-10">
        
        {/* Title Block removed as requested */}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-16 lg:gap-24 items-start">
          
          {/* Left Column: Contact Form Multi-Step */}
          <motion.div 
            initial="hidden"
            animate="visible"
            variants={staggerContainer}
            className="lg:col-span-7"
          >
            {!isSubmitSuccess && renderStepIndicator()}
            <AnimatePresence mode="wait">
              {!isSubmitSuccess ? (
                <motion.div
                  key="form-container"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="bg-app-card/30 border border-app-border/50 backdrop-blur-md rounded-3xl p-6 sm:p-8 shadow-2xl relative overflow-hidden"
                >

                  <form onSubmit={handleSubmit(onSubmitForm)} className="space-y-6">
                    
                    {/* STEP 1: Contact Info */}
                    {step === 1 && (
                      <motion.div key="step1" variants={scrollFadeUp} initial="hidden" animate="visible" exit={{ opacity: 0, x: -20 }} className="space-y-4">
                        <h3 className="text-xl font-black font-heading text-client-primary mb-3">Contact Information</h3>
                        
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="space-y-1 text-left relative group">
                            <label className="text-[10px] font-extrabold text-app-text-muted/70 uppercase tracking-widest block">
                              First Name <span className="text-client-primary">*</span>
                            </label>
                            <input
                              type="text"
                              placeholder="e.g. Rajesh"
                              className={`w-full bg-transparent border-b-2 py-1.5 text-app-text focus:outline-none focus:border-client-primary transition-colors text-sm font-bold ${errors.firstName ? 'border-red-500/50' : 'border-app-border/70'}`}
                              {...register('firstName', { required: 'First name is required' })}
                            />
                            {errors.firstName && <span className="text-[10px] text-red-500">{errors.firstName.message}</span>}
                          </div>

                          <div className="space-y-1 text-left relative group">
                            <label className="text-[10px] font-extrabold text-app-text-muted/70 uppercase tracking-widest block">
                              Last Name
                            </label>
                            <input
                              type="text"
                              placeholder="e.g. Sharma"
                              className="w-full bg-transparent border-b-2 py-1.5 text-app-text focus:outline-none focus:border-client-primary transition-colors text-sm font-bold border-app-border/70"
                              {...register('lastName')}
                            />
                          </div>
                        </div>

                        <div className="space-y-1 text-left relative group">
                          <label className="text-[10px] font-extrabold text-app-text-muted/70 uppercase tracking-widest block">
                            Company Name
                          </label>
                          <input
                            type="text"
                            placeholder="Your Company Pvt Ltd"
                            className="w-full bg-transparent border-b-2 py-1.5 text-app-text focus:outline-none focus:border-client-primary transition-colors text-sm font-bold border-app-border/70"
                            {...register('company')}
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="space-y-1 text-left relative group">
                            <label className="text-[10px] font-extrabold text-app-text-muted/70 uppercase tracking-widest block">
                              Email Address <span className="text-client-primary">*</span>
                            </label>
                            <input
                              type="email"
                              placeholder="you@company.com"
                              className={`w-full bg-transparent border-b-2 py-1.5 text-app-text focus:outline-none focus:border-client-primary transition-colors text-sm font-bold ${errors.email ? 'border-red-500/50' : 'border-app-border/70'}`}
                              {...register('email', { required: 'Email is required', pattern: { value: /^\S+@\S+$/i, message: 'Invalid email' } })}
                            />
                            {errors.email && <span className="text-[10px] text-red-500">{errors.email.message}</span>}
                          </div>

                          <div className="space-y-1 text-left relative group">
                            <label className="text-[10px] font-extrabold text-app-text-muted/70 uppercase tracking-widest block">
                              Phone Number <span className="text-client-primary">*</span>
                            </label>
                            <input
                              type="tel"
                              placeholder="+91 98765 43210"
                              className={`w-full bg-transparent border-b-2 py-1.5 text-app-text focus:outline-none focus:border-client-primary transition-colors text-sm font-bold ${errors.phone ? 'border-red-500/50' : 'border-app-border/70'}`}
                              {...register('phone', { required: 'Phone is required' })}
                            />
                            {errors.phone && <span className="text-[10px] text-red-500">{errors.phone.message}</span>}
                          </div>
                        </div>
                        
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="space-y-1 text-left relative group">
                            <label className="text-[10px] font-extrabold text-app-text-muted/70 uppercase tracking-widest block">
                              City
                            </label>
                            <select
                              className="w-full bg-transparent border-b-2 py-1.5 text-app-text focus:outline-none focus:border-client-primary transition-colors text-sm font-bold border-app-border/70 appearance-none"
                              {...register('city')}
                            >
                              <option value="" className="bg-app-bg">Select city</option>
                              <option value="Mumbai" className="bg-app-bg">Mumbai</option>
                              <option value="Delhi" className="bg-app-bg">Delhi</option>
                              <option value="Bangalore" className="bg-app-bg">Bangalore</option>
                              <option value="Hyderabad" className="bg-app-bg">Hyderabad</option>
                              <option value="Pune" className="bg-app-bg">Pune</option>
                              <option value="Other" className="bg-app-bg">Other</option>
                            </select>
                          </div>

                          <div className="space-y-1 text-left relative group">
                            <label className="text-[10px] font-extrabold text-app-text-muted/70 uppercase tracking-widest block">
                              How did you find us?
                            </label>
                            <select
                              className="w-full bg-transparent border-b-2 py-1.5 text-app-text focus:outline-none focus:border-client-primary transition-colors text-sm font-bold border-app-border/70 appearance-none"
                              {...register('source')}
                            >
                              <option value="" className="bg-app-bg">Select source</option>
                              <option value="Google Search" className="bg-app-bg">Google Search</option>
                              <option value="Social Media" className="bg-app-bg">Social Media</option>
                              <option value="Referral" className="bg-app-bg">Referral</option>
                              <option value="Advertisement" className="bg-app-bg">Advertisement</option>
                              <option value="Other" className="bg-app-bg">Other</option>
                            </select>
                          </div>
                        </div>

                      </motion.div>
                    )}

                    {/* STEP 2: Service Selection */}
                    {step === 2 && (
                      <motion.div key="step2" variants={scrollFadeUp} initial="hidden" animate="visible" exit={{ opacity: 0, x: -20 }} className="space-y-6">
                        <div className="mb-4">
                          <h3 className="text-xl font-black font-heading text-client-primary mb-2">Select Your Service</h3>
                          <p className="text-sm text-app-text-muted mt-1">Choose the service — questions will adjust automatically</p>
                        </div>
                        
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {servicesOptions.map(svc => {
                            const Icon = svc.icon;
                            const isSelected = selectedService === svc.id;
                            return (
                              <div 
                                key={svc.id}
                                onClick={() => {
                                  setValue('service', svc.id);
                                  trigger('service');
                                }}
                                className={`p-4 rounded-xl border-2 cursor-pointer transition-all duration-300 flex items-start gap-4 ${
                                  isSelected 
                                    ? 'border-client-primary bg-client-primary/10 shadow-[0_4px_20px_rgba(215,25,32,0.15)]' 
                                    : 'border-app-border/50 bg-app-bg/50 hover:border-client-primary/50'
                                }`}
                              >
                                <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${isSelected ? 'bg-client-primary text-black' : 'bg-app-border/20 text-app-text-muted'}`}>
                                  <Icon className="w-5 h-5" />
                                </div>
                                <div>
                                  <h4 className="font-bold text-sm text-app-text">{svc.label}</h4>
                                  <p className="text-xs text-app-text-muted mt-0.5">{svc.desc}</p>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                        {errors.service && <span className="text-[10px] text-red-500 block">Please select a service</span>}

                        <div className="pt-4">
                          <label className="text-[10px] font-extrabold text-app-text-muted/70 uppercase tracking-widest block mb-3">
                            When do you want to start?
                          </label>
                          <div className="grid grid-cols-2 gap-3">
                            {timelineOptions.map(opt => (
                              <label key={opt} className={`cursor-pointer text-center p-3 rounded-lg border transition-all text-sm font-bold ${
                                watch('timeline') === opt ? 'border-client-primary bg-client-primary/10 text-client-primary' : 'border-app-border/50 text-app-text-muted hover:border-client-primary/50'
                              }`}>
                                <input type="radio" value={opt} {...register('timeline')} className="hidden" />
                                {opt}
                              </label>
                            ))}
                          </div>
                        </div>

                      </motion.div>
                    )}

                    {/* STEP 3: Details */}
                    {step === 3 && (
                      <motion.div key="step3" variants={scrollFadeUp} initial="hidden" animate="visible" exit={{ opacity: 0, x: -20 }}>
                        {renderDynamicFields()}
                      </motion.div>
                    )}

                    {/* STEP 4: Review */}
                    {step === 4 && (
                      <motion.div key="step4" variants={scrollFadeUp} initial="hidden" animate="visible" exit={{ opacity: 0, x: -20 }} className="space-y-5">
                        <h3 className="text-xl font-black font-heading text-app-text mb-1">Review & Submit</h3>
                        <p className="text-sm text-app-text-muted mb-4">Please review your information before submitting.</p>
                        
                        <div className="bg-app-bg border border-app-border/50 rounded-xl p-5 space-y-5 text-sm">
                          <div>
                            <h4 className="text-[10px] font-extrabold text-client-primary uppercase tracking-widest mb-2">Contact Info</h4>
                            <div className="grid grid-cols-2 gap-2 text-app-text-muted">
                              <div><strong>Name:</strong> {getValues('firstName')} {getValues('lastName')}</div>
                              <div><strong>Email:</strong> {getValues('email')}</div>
                              <div><strong>Phone:</strong> {getValues('phone')}</div>
                              {getValues('company') && <div><strong>Company:</strong> {getValues('company')}</div>}
                            </div>
                          </div>
                          
                          <div className="h-px w-full bg-app-border/50" />

                          <div>
                            <h4 className="text-[10px] font-extrabold text-client-primary uppercase tracking-widest mb-2">Project Summary</h4>
                            <div className="grid grid-cols-2 gap-2 text-app-text-muted">
                              <div><strong>Service:</strong> {servicesOptions.find(s => s.id === selectedService)?.label}</div>
                              {getValues('timeline') && <div><strong>Timeline:</strong> {getValues('timeline')}</div>}
                            </div>
                          </div>

                          <div className="h-px w-full bg-app-border/50" />
                          
                          <div>
                            <h4 className="text-[10px] font-extrabold text-client-primary uppercase tracking-widest mb-2">Details</h4>
                            <p className="text-app-text-muted text-xs italic">All your provided details will be attached to the estimate request.</p>
                          </div>
                        </div>
                      </motion.div>
                    )}

                    {/* Navigation Buttons */}
                    {submitError && (
                      <p role="alert" className="text-sm font-bold text-red-500 text-center">{submitError}</p>
                    )}

                    <div className="pt-6 flex items-center justify-between border-t border-app-border/30 mt-6">
                      {step > 1 ? (
                        <button
                          type="button"
                          onClick={prevStep}
                          className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-widest text-app-text-muted hover:text-client-primary transition-colors"
                        >
                          <ArrowLeft className="w-4 h-4" />
                          Back
                        </button>
                      ) : (
                        <div /> // Placeholder for flex spacing
                      )}

                      {step < 4 ? (
                        <button
                          key="next"
                          type="button"
                          onClick={nextStep}
                          className="relative inline-flex items-center justify-between pl-6 pr-1.5 py-1.5 bg-client-primary hover:bg-client-primary-hover text-black font-extrabold text-xs uppercase tracking-widest rounded-full transition-all duration-300 group shadow-[0_10px_25px_rgba(215,25,32,0.22)] hover:shadow-[0_12px_35px_rgba(215,25,32,0.45)] hover:-translate-y-0.5 w-32"
                        >
                          <span>Next</span>
                          <div className="w-7 h-7 rounded-full bg-black/10 flex items-center justify-center text-black group-hover:bg-black/20 transition-all duration-300">
                            <ArrowRight className="w-3.5 h-3.5 transition-transform duration-300 group-hover:translate-x-0.5" />
                          </div>
                        </button>
                      ) : (
                        <button
                          key="submit"
                          type="submit"
                          disabled={isSending}
                          className="relative inline-flex items-center justify-between pl-6 pr-1.5 py-1.5 bg-client-primary hover:bg-client-primary-hover text-black font-extrabold text-xs uppercase tracking-widest rounded-full transition-all duration-300 group shadow-[0_10px_25px_rgba(215,25,32,0.22)] hover:shadow-[0_12px_35px_rgba(215,25,32,0.45)] hover:-translate-y-0.5 w-36 disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                          <span>{isSending ? 'Sending' : 'Submit'}</span>
                          <div className="w-7 h-7 rounded-full bg-black/10 flex items-center justify-center text-black group-hover:bg-black/20 transition-all duration-300">
                            <ArrowRight className="w-3.5 h-3.5 transition-transform duration-300 group-hover:translate-x-0.5" />
                          </div>
                        </button>
                      )}
                    </div>
                  </form>
                </motion.div>
              ) : (
                /* Interactive Success Overlay Card */
                <motion.div
                  key="contact-success-box"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  className="glass-panel rounded-3xl p-8 md:p-10 text-center space-y-6 flex flex-col items-center border border-client-primary/20 bg-app-card/85 shadow-2xl relative overflow-hidden"
                >
                  <div className="w-16 h-16 rounded-full bg-client-primary/10 border border-client-primary/20 text-client-primary flex items-center justify-center shadow-[0_0_35px_rgba(215,25,32,0.25)]">
                    <CheckCircle2 className="w-9 h-9 animate-bounce" />
                  </div>
                  
                  <div className="space-y-2">
                    <h3 className="text-xl md:text-2xl font-black font-heading text-app-text">Quote Request Submitted!</h3>
                    <p className="text-xs md:text-sm text-app-text-muted leading-relaxed max-w-sm">
                      Thank you for reaching out, <strong className="text-app-text">{submittedData?.firstName}</strong>. Our domain expert will review your project requirements and respond with an estimate in under 4 hours!
                    </p>
                  </div>

                  <button
                    onClick={() => setIsSubmitSuccess(false)}
                    className="px-6 py-2.5 bg-client-primary/10 hover:bg-client-primary/20 border border-client-primary/30 text-client-primary hover:text-white rounded-full text-xs font-extrabold uppercase tracking-widest transition-all flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Submit New Inquiry</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>

          {/* Right Column: Organic Floating Pebble Card inside Liquid Vector Wave */}
          <div className="lg:col-span-5 relative flex items-center justify-center min-h-[500px] w-full z-10 select-none hidden lg:flex">
            
            {/* Liquid Flowing Background Waves */}
            <svg 
              className="absolute inset-0 w-[140%] h-[140%] -translate-x-[20%] -translate-y-[20%] pointer-events-none z-0 opacity-100" 
              viewBox="0 0 600 600" 
              fill="none" 
              xmlns="http://www.w3.org/2000/svg"
            >
              <defs>
                <linearGradient id="organicLiquidGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#D71920" stopOpacity="0.9" />
                  <stop offset="65%" stopColor="#EA580C" stopOpacity="0.75" />
                  <stop offset="100%" stopColor="#9333EA" stopOpacity="0.9" />
                </linearGradient>
                <linearGradient id="organicLiquidBack" x1="100%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.3" />
                  <stop offset="100%" stopColor="#D71920" stopOpacity="0.1" />
                </linearGradient>
              </defs>

              <motion.path 
                d="M480,180 C540,280 500,420 380,480 C260,540 140,500 100,380 C60,260 120,140 240,100 C360,60 420,80 480,180 Z" 
                fill="url(#organicLiquidGrad)"
                animate={{
                  d: [
                    "M480,180 C540,280 500,420 380,480 C260,540 140,500 100,380 C60,260 120,140 240,100 C360,60 420,80 480,180 Z",
                    "M460,200 C520,310 520,390 400,460 C280,530 110,480 80,360 C50,240 140,120 260,90 C380,60 400,90 460,200 Z",
                    "M480,180 C540,280 500,420 380,480 C260,540 140,500 100,380 C60,260 120,140 240,100 C360,60 420,80 480,180 Z"
                  ]
                }}
                transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
              />

              <motion.path 
                d="M430,150 C490,240 470,360 360,420 C250,480 150,440 110,330 C70,220 130,120 230,90 C330,60 370,60 430,150 Z" 
                fill="url(#organicLiquidBack)"
                animate={{
                  d: [
                    "M430,150 C490,240 470,360 360,420 C250,480 150,440 110,330 C70,220 130,120 230,90 C330,60 370,60 430,150 Z",
                    "M450,130 C510,220 450,380 340,440 C230,500 170,410 130,310 C90,210 110,140 210,110 C310,80 390,40 450,130 Z",
                    "M430,150 C490,240 470,360 360,420 C250,480 150,440 110,330 C70,220 130,120 230,90 C330,60 370,60 430,150 Z"
                  ]
                }}
                transition={{ duration: 12, repeat: Infinity, ease: "easeInOut", delay: 0.5 }}
              />

              <motion.circle 
                cx="150" cy="110" r="22" 
                className="fill-client-primary/65 dark:fill-client-primary/45" 
                animate={{ y: [0, -12, 0] }}
                transition={{ duration: 5, repeat: Infinity, ease: "easeInOut" }}
              />
            </svg>

            {/* Floating Glassmorphic Pebble-Shaped Contact Information Card */}
            <motion.div
              initial="hidden"
              animate="visible"
              variants={scrollFadeRight}
              className="relative z-10 w-full max-w-[440px] aspect-[4/5] bg-app-card text-app-text rounded-[50%_40%_60%_40%_/_40%_60%_40%_60%] p-10 md:p-12 flex flex-col justify-center items-start shadow-3xl border border-app-border"
            >
              <div className="space-y-1 mb-8 text-left">
                <div className="w-12 h-[3px] bg-client-primary rounded-full mb-3" />
                <h3 className="text-3xl font-black font-heading tracking-wider uppercase text-zinc-950 dark:text-white leading-none">
                  PLE
                </h3>
              </div>

              <div className="space-y-6 text-left w-full">
                <div className="flex gap-4 items-start">
                  <div className="w-10 h-10 rounded-full bg-client-primary/10 border border-client-primary/20 text-client-primary flex items-center justify-center shrink-0">
                    <MapPin className="w-4.5 h-4.5" />
                  </div>
                    <p className="text-xs font-bold font-sans text-zinc-800 dark:text-zinc-200 leading-relaxed">
                      SHOP NO.25, R S NO.1045/3, 2ND CROSS,<br />
                      UJWAL NAGAR, Belgaum Fort,<br />
                      Karnataka, India - 590016
                    </p>
                </div>

                <div className="flex gap-4 items-start">
                  <div className="w-10 h-10 rounded-full bg-client-primary/10 border border-client-primary/20 text-client-primary flex items-center justify-center shrink-0">
                    <Smartphone className="w-4.5 h-4.5" />
                  </div>
                  <div>
                    <a href={`tel:${CONTACT_INFO.phone}`} className="text-sm font-black text-zinc-950 dark:text-white hover:text-client-primary transition-colors font-sans">
                      {CONTACT_INFO.phoneDisplay}
                    </a>
                  </div>
                </div>

                <div className="flex gap-4 items-start">
                  <div className="w-10 h-10 rounded-full bg-client-primary/10 border border-client-primary/20 text-client-primary flex items-center justify-center shrink-0">
                    <Mail className="w-4.5 h-4.5" />
                  </div>
                  <div>
                    <a href={`mailto:${CONTACT_INFO.email}`} className="text-sm font-black text-zinc-950 dark:text-white hover:text-client-primary transition-colors font-sans">
                      {CONTACT_INFO.email}
                    </a>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3.5 mt-10">
                {[
                  { icon: FacebookIcon, href: 'https://www.facebook.com/share/1EaNrat2yr/' },
                  { icon: InstagramIcon, href: 'https://www.instagram.com/peoplesleagueofelectronics?igsh=MWdtbTNzajdqMGV4cQ==' },
                  { icon: TwitterIcon, href: 'https://x.com/PeoplesE9405' },
                  { icon: LinkedinIcon, href: 'https://www.linkedin.com/company/ple-electronics' },
                  { icon: YoutubeIcon, href: 'https://www.youtube.com/@ple' }
                ].map((social, idx) => (
                  <a 
                    key={idx} href={social.href} target="_blank" rel="noopener noreferrer"
                    className={`w-10 h-10 rounded-full bg-zinc-100 hover:bg-client-primary border border-zinc-200 hover:border-client-primary text-zinc-700 hover:text-black flex items-center justify-center shadow-md transition-all duration-300 hover:-translate-y-1 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-client-primary dark:hover:text-black ${idx === 0 ? 'ml-3.5' : ''}`}
                  >
                    <social.icon className="w-4 h-4" />
                  </a>
                ))}
              </div>
            </motion.div>
          </div>
        </div>
      </div>
    </div>
  );
}




