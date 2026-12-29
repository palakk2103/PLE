import PasswordChecklist from '../../components/PasswordChecklist';
import { passwordProblem } from '../../utils/vendorPasswordRules';
import { useState, useEffect } from 'react';
import { FiSave, FiUser, FiLock, FiShield, FiTrash2, FiAlertTriangle, FiClock } from 'react-icons/fi';
import { motion, AnimatePresence } from 'framer-motion';
import { useVendorAuthStore } from "../../store/vendorAuthStore";
import toast from 'react-hot-toast';
import OTPVerificationModal from '../../../../shared/components/OTPVerificationModal';
import TwoFactorToggle from '../../../../shared/components/TwoFactorToggle';
import { requestChangePasswordOTP, verifyChangePasswordOTP } from '../../services/vendorService';
import api from '../../../../shared/utils/api';
import WithdrawDeletionModal from '../../../../shared/components/WithdrawDeletionModal';

const ProfileSettings = () => {
  const { vendor, updateProfile, verifyProfileOTP, resendProfileOTP, logout } = useVendorAuthStore();
  const [showOtpModal, setShowOtpModal] = useState(false);
  const [pendingUpdateId, setPendingUpdateId] = useState(null);
  const [showPasswordOtpModal, setShowPasswordOtpModal] = useState(false);
  const [passwordOtpEmail, setPasswordOtpEmail] = useState('');
  const [isRequestingPasswordOtp, setIsRequestingPasswordOtp] = useState(false);

  // Delete Account States
  const [deletionData, setDeletionData] = useState({ deletionStatus: 'NONE', request: null });
  const [isLoadingDeletionStatus, setIsLoadingDeletionStatus] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteReason, setDeleteReason] = useState('Closing business / Changing platform');
  const [additionalFeedback, setAdditionalFeedback] = useState('');
  const [isSubmittingDeleteRequest, setIsSubmittingDeleteRequest] = useState(false);
  const [isCancellingDeleteRequest, setIsCancellingDeleteRequest] = useState(false);
  const [dismissRejectionAlert, setDismissRejectionAlert] = useState(false);

  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    email: '',
    companyName: '',
    gstNumber: '',
    address: '',
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [activeSection, setActiveSection] = useState('profile');

  const formatAddress = (addr) => {
    if (!addr) return '';
    if (typeof addr === 'string') return addr;
    if (typeof addr === 'object') {
      const parts = [addr.street, addr.city, addr.state, addr.zipCode, addr.country].filter(Boolean);
      return parts.join(', ');
    }
    return String(addr);
  };

  useEffect(() => {
    if (vendor) {
      setFormData((prev) => ({
        ...prev,
        name: vendor.name || '',
        phone: vendor.phone || '',
        email: vendor.email || vendor.username || '',
        companyName: vendor.companyName || '',
        gstNumber: vendor.gstNumber || '',
        address: formatAddress(vendor.address),
      }));
    }
  }, [vendor]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData({ ...formData, [name]: value });
  };

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    if (!vendor) return;

    try {
      const payload = {
        name: formData.name,
        phone: formData.phone,
      };
      if (vendor.role === 'managed_vendor') {
        payload.companyName = formData.companyName;
        payload.gstNumber = formData.gstNumber;
        payload.address = formData.address;
      }
      const res = await updateProfile(payload);
      if (res?.success && res.pendingUpdateId) {
        setPendingUpdateId(res.pendingUpdateId);
        setShowOtpModal(true);
      } else {
        toast.success('Profile updated successfully');
      }
    } catch (err) {
      toast.error(err.message || 'Failed to update profile');
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    if (!vendor) return;

    if (!formData.currentPassword) {
      toast.error('Please enter your current password');
      return;
    }

    const weakPassword = passwordProblem(formData.newPassword);
    if (weakPassword) {
      toast.error(weakPassword);
      return;
    }

    if (formData.newPassword !== formData.confirmPassword) {
      toast.error('New passwords do not match');
      return;
    }

    setIsRequestingPasswordOtp(true);
    try {
      const res = await requestChangePasswordOTP(formData.currentPassword, formData.newPassword);
      const email = res?.data?.email || vendor?.email || vendor?.username;
      setPasswordOtpEmail(email);
      setShowPasswordOtpModal(true);
      toast.success(res?.message || `Verification OTP sent to ${email}`);
    } catch (error) {
      toast.error(error?.response?.data?.message || error?.message || 'Failed to request password change OTP');
    } finally {
      setIsRequestingPasswordOtp(false);
    }
  };

  const fetchDeletionStatus = async () => {
    try {
      setIsLoadingDeletionStatus(true);
      const res = await api.get('/vendor/account-deletion-request/status');
      if (res?.data) {
        setDeletionData(res.data);
      }
    } catch (err) {
      // Non-blocking
    } finally {
      setIsLoadingDeletionStatus(false);
    }
  };

  useEffect(() => {
    if (vendor) {
      fetchDeletionStatus();
    }
  }, [vendor]);

  const [showWithdraw, setShowWithdraw] = useState(false);

  const handleSubmitDeleteRequest = async () => {
    if (!deletePassword.trim()) {
      toast.error('Please enter your vendor account password to confirm.');
      return;
    }
    if (!deleteReason.trim()) {
      toast.error('Please select a reason for account deletion.');
      return;
    }
    setIsSubmittingDeleteRequest(true);
    try {
      const res = await api.post('/vendor/account-deletion-request', {
        password: deletePassword,
        reason: deleteReason,
        additionalFeedback: additionalFeedback.trim(),
      });
      toast.success(res?.message || 'Vendor deletion request submitted to Admin for review!');
      setShowDeleteModal(false);
      setDeletePassword('');
      setAdditionalFeedback('');
      await fetchDeletionStatus();
    } catch (error) {
      toast.error(error?.response?.data?.message || error?.message || 'Failed to submit vendor deletion request');
    } finally {
      setIsSubmittingDeleteRequest(false);
    }
  };

  const handleCancelDeleteRequest = async (reason) => {
    setIsCancellingDeleteRequest(true);
    try {
      await api.post('/vendor/account-deletion-request/cancel', { reason });
      toast.success('Deletion request withdrawn. Your store is active again.');
      setShowWithdraw(false);
      await fetchDeletionStatus();
    } catch (error) {
      toast.error(error?.response?.data?.message || error?.message || 'Failed to cancel deletion request');
    } finally {
      setIsCancellingDeleteRequest(false);
    }
  };

  const sections = [
    { id: 'profile', label: 'Profile Info', icon: FiUser },
    { id: 'password', label: 'Change Password', icon: FiLock },
    { id: 'security', label: 'Security', icon: FiShield },
  ];

  if (!vendor) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-600">Loading vendor information...</p>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6 max-w-full overflow-x-hidden"
    >
      <div className="lg:hidden">
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-800 mb-2">Profile Settings</h1>
        <p className="text-sm sm:text-base text-gray-600">Manage your profile and account security</p>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 max-w-full overflow-x-hidden">
        <div className="border-b border-gray-200 overflow-x-hidden">
          <div className="flex overflow-x-auto scrollbar-hide -mx-1 px-1">
            {sections.map((section) => {
              const Icon = section.icon;
              return (
                <button
                  key={section.id}
                  onClick={() => setActiveSection(section.id)}
                  className={`flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 md:px-6 py-3 sm:py-4 border-b-2 transition-colors whitespace-nowrap text-xs sm:text-sm ${activeSection === section.id
                    ? 'border-purple-600 text-purple-600 font-semibold'
                    : 'border-transparent text-gray-600 hover:text-gray-800'
                    }`}
                >
                  <Icon className="text-base sm:text-lg" />
                  <span>{section.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-3 sm:p-4 md:p-6">
          {vendor?.role === 'managed_vendor' && (
            <div className="mb-6 p-4 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 flex items-start gap-3">
              <FiShield className="text-xl mt-0.5 flex-shrink-0 text-amber-600" />
              <div>
                <h4 className="font-semibold text-sm">Managed Account Notice</h4>
                <p className="text-xs sm:text-sm mt-1 text-amber-700">
                  Your profile and account credentials are managed by the Shop Administrator. Direct profile edits and password changes are disabled. Please contact your Administrator for updates.
                </p>
              </div>
            </div>
          )}

          {/* Profile Info Section */}
          {activeSection === 'profile' && (
            <div className="space-y-8">
              <form onSubmit={handleProfileSubmit} className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-2">
                      Full Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      name="name"
                      value={formData.name}
                      onChange={handleChange}
                      disabled={vendor?.role === 'managed_vendor'}
                      required
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 disabled:bg-gray-50 disabled:cursor-not-allowed"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-2">
                      Email / Username <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      name="email"
                      value={formData.email}
                      disabled
                      className="w-full px-4 py-2 border border-gray-300 bg-gray-50 rounded-lg focus:outline-none disabled:opacity-75 cursor-not-allowed"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-2">
                      Phone Number <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="tel"
                      name="phone"
                      value={formData.phone}
                      onChange={handleChange}
                      disabled={vendor?.role === 'managed_vendor'}
                      required
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 disabled:bg-gray-50 disabled:cursor-not-allowed"
                    />
                  </div>

                  {vendor?.role === 'managed_vendor' && (
                    <>
                      <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                          Company Name
                        </label>
                        <input
                          type="text"
                          name="companyName"
                          value={formData.companyName}
                          onChange={handleChange}
                          disabled
                          className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 disabled:bg-gray-50 disabled:cursor-not-allowed"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                          GST Number
                        </label>
                        <input
                          type="text"
                          name="gstNumber"
                          value={formData.gstNumber}
                          onChange={handleChange}
                          disabled
                          className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 disabled:bg-gray-50 disabled:cursor-not-allowed"
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                          Address
                        </label>
                        <textarea
                          name="address"
                          value={formData.address}
                          onChange={handleChange}
                          disabled
                          rows={2}
                          className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 disabled:bg-gray-50 disabled:cursor-not-allowed"
                        />
                      </div>
                    </>
                  )}
                </div>

                {vendor?.role !== 'managed_vendor' && (
                  <div className="flex justify-end pt-4 border-t border-gray-200">
                    <button
                      type="submit"
                      className="flex items-center gap-2 px-4 sm:px-6 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-all font-semibold text-sm sm:text-base shadow-sm"
                    >
                      <FiSave />
                      Save Profile
                    </button>
                  </div>
                )}
              </form>

              {/* Danger Zone: Delete Vendor Account */}
              {(deletionData?.deletionStatus === 'PENDING' || deletionData?.request?.status === 'PENDING') ? (
              <div className="pt-6 border-t border-amber-200">
                <div role="status" className="border-2 border-amber-300 bg-amber-50 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div>
                    <h4 className="font-bold text-amber-900 text-sm flex items-center gap-2"><FiClock /> Store Account Deletion Request Under Admin Review</h4>
                    <p className="text-xs text-amber-800 mt-1 max-w-xl">
                      You can finish existing orders and withdraw your earnings, but you cannot add products or take new orders. Your account is closed only after the admin approves.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isCancellingDeleteRequest}
                    onClick={() => setShowWithdraw(true)}
                    className="px-4 py-2.5 bg-white hover:bg-gray-50 text-amber-900 border border-amber-300 font-bold rounded-xl text-xs transition-colors self-start sm:self-center shrink-0 disabled:opacity-50"
                  >
                    Withdraw request
                  </button>
                </div>
              </div>
              ) : (
              <div className="pt-6 border-t border-red-200">
                <h3 className="text-red-700 font-bold text-base mb-2 flex items-center gap-2">
                  <FiAlertTriangle className="text-red-600" /> Danger Zone
                </h3>
                <div className="border border-red-200 bg-red-50/40 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div>
                    <h4 className="font-bold text-gray-900 text-sm">Delete Vendor Account</h4>
                    <p className="text-xs text-gray-500 mt-1 max-w-xl">
                      Request to close your store. New business is paused until the admin has checked your orders, returns and payouts. You can withdraw the request before it is approved.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowDeleteModal(true)}
                    className="flex items-center gap-2 px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl text-xs transition-colors shadow-sm self-start sm:self-center shrink-0"
                  >
                    <FiTrash2 />
                    <span>Delete Account</span>
                  </button>
                </div>
              </div>
              )}
            </div>
          )}

          {/* Change Password Section */}
          {activeSection === 'password' && (
            <form onSubmit={handlePasswordSubmit} className="space-y-6">
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    Current Password <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="password"
                    name="currentPassword"
                    value={formData.currentPassword}
                    onChange={handleChange}
                    disabled={vendor?.role === 'managed_vendor'}
                    required
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 disabled:bg-gray-50 disabled:cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    New Password <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="password"
                    name="newPassword"
                    value={formData.newPassword}
                    onChange={handleChange}
                    disabled={vendor?.role === 'managed_vendor'}
                    required
                    minLength={8}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 disabled:bg-gray-50 disabled:cursor-not-allowed"
                  />
                  <PasswordChecklist value={formData.newPassword} />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    Confirm New Password <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="password"
                    name="confirmPassword"
                    value={formData.confirmPassword}
                    onChange={handleChange}
                    disabled={vendor?.role === 'managed_vendor'}
                    required
                    minLength={8}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 disabled:bg-gray-50 disabled:cursor-not-allowed"
                  />
                </div>
              </div>

              {vendor?.role !== 'managed_vendor' && (
                <div className="flex justify-end pt-4 border-t border-gray-200">
                  <button
                    type="submit"
                    disabled={isRequestingPasswordOtp}
                    className="flex items-center gap-2 px-4 sm:px-6 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-all font-semibold text-sm sm:text-base disabled:opacity-50"
                  >
                    <FiSave />
                    {isRequestingPasswordOtp ? 'Sending OTP...' : 'Change Password'}
                  </button>
                </div>
              )}
            </form>
          )}

          {/* Security Section */}
          {activeSection === 'security' && (
            <div className="space-y-6">
              <TwoFactorToggle apiPrefix="/vendor/auth" />
              
              <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
                <h3 className="text-sm font-semibold text-blue-800 mb-2">Account Status</h3>
                <div className="space-y-2 text-sm text-blue-700">
                  <div className="flex items-center justify-between">
                    <span>Status:</span>
                    <span className="font-semibold capitalize">{vendor.status || 'pending'}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Verified:</span>
                    <span className="font-semibold">{vendor.isVerified ? 'Yes' : 'No'}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Joined:</span>
                    <span className="font-semibold">{new Date(vendor.joinDate).toLocaleDateString()}</span>
                  </div>
                </div>
              </div>

              <div className="p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
                <h3 className="text-sm font-semibold text-yellow-800 mb-2">Security Recommendations</h3>
                <ul className="text-sm text-yellow-700 space-y-1 list-disc list-inside">
                  <li>Use a strong, unique password</li>
                  <li>Enable two-factor authentication when available</li>
                  <li>Never share your login credentials</li>
                  <li>Log out from shared devices</li>
                </ul>
              </div>

              {/* Deletion Request Status Banner */}
              {(deletionData?.deletionStatus === 'PENDING' || deletionData?.request?.status === 'PENDING') ? (
                <div className="p-4 bg-amber-50 border-2 border-amber-300 rounded-xl space-y-3">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2.5 text-amber-900">
                      <span className="p-2 rounded-lg bg-amber-200/70 text-amber-800 text-lg">
                        <FiClock />
                      </span>
                      <div>
                        <h4 className="font-bold text-amber-900 text-sm">Store Account Deletion Request Under Admin Review</h4>
                        <p className="text-xs text-amber-700">
                          Submitted on: {deletionData?.request?.createdAt ? new Date(deletionData.request.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Recently'}
                        </p>
                      </div>
                    </div>
                    <span className="px-3 py-1 bg-amber-200 text-amber-900 font-bold text-[10px] rounded-full uppercase tracking-wider">
                      Pending Admin Review
                    </span>
                  </div>

                  <div className="bg-white/80 rounded-lg p-2.5 border border-amber-200 text-xs space-y-1">
                    <p className="text-gray-700"><strong className="text-gray-900">Reason:</strong> {deletionData?.request?.reason || 'Not specified'}</p>
                    {deletionData?.request?.additionalFeedback && (
                      <p className="text-gray-600"><strong className="text-gray-900">Notes:</strong> {deletionData.request.additionalFeedback}</p>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
                    <p className="text-xs text-amber-800">
                      Your request has been sent to the admin. You can finish existing orders and withdraw your earnings, but you cannot add products or take new orders. Your account is closed only after approval.
                    </p>
                    <button
                      type="button"
                      disabled={isCancellingDeleteRequest}
                      onClick={() => setShowWithdraw(true)}
                      className="px-4 py-1.5 bg-white hover:bg-gray-50 text-amber-900 border border-amber-300 font-bold rounded-lg text-xs transition-colors shrink-0 disabled:opacity-50"
                    >
                      {isCancellingDeleteRequest ? 'Withdrawing...' : 'Withdraw request'}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {deletionData?.request?.status === 'REJECTED' && !dismissRejectionAlert && (
                    <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 text-rose-800 font-bold text-sm">
                          <FiAlertTriangle className="text-rose-600" />
                          <span>Previous Deletion Request Declined by Admin</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setDismissRejectionAlert(true)}
                          className="text-rose-500 hover:text-rose-700 text-xs font-bold"
                        >
                          ✕ Dismiss
                        </button>
                      </div>
                      <p className="text-xs text-rose-700">
                        <strong>Admin Remarks:</strong> {deletionData.request.adminRemarks || 'Declined by Admin.'}
                      </p>
                      <p className="text-[11px] text-gray-500">
                        Your vendor account is active. Once the requirements are met, you can submit a new request.
                      </p>
                    </div>
                  )}

                  <div className="pt-4 border-t border-gray-200 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={logout}
                      className="px-6 py-2.5 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-all font-semibold text-sm"
                    >
                      Logout
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowDeleteModal(true)}
                      className="flex items-center gap-2 px-4 py-2.5 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-all font-semibold text-sm shadow-sm"
                    >
                      <FiTrash2 />
                      <span>Request Account Deletion</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <WithdrawDeletionModal
        open={showWithdraw}
        busy={isCancellingDeleteRequest}
        onSubmit={handleCancelDeleteRequest}
        onClose={() => setShowWithdraw(false)}
      />

      {/* Delete Vendor Account Request Modal */}
      <AnimatePresence>
        {showDeleteModal && (
          <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-3 sm:p-4 backdrop-blur-sm overflow-y-auto">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-2xl p-4 sm:p-6 shadow-2xl max-w-md w-full border border-gray-200 space-y-4 max-h-[90vh] overflow-y-auto my-auto"
            >
              <div className="text-center space-y-2">
                <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto text-2xl font-bold">
                  <FiAlertTriangle />
                </div>
                <h3 className="text-lg font-bold text-gray-900">Request Store Deletion</h3>
                <p className="text-xs text-gray-500 leading-relaxed">
                  Notice: Your vendor account and store will <strong className="text-gray-700">not be deleted immediately</strong>. A formal request will be sent to the PLE Admin team for verification and approval.
                </p>
              </div>

              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-start gap-2">
                <FiClock className="text-amber-700 text-base shrink-0 mt-0.5" />
                <span>
                  Admin will review your pending orders, inventory, and settlements before approving deletion.
                </span>
              </div>

              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-gray-700">Reason for deleting store <span className="text-red-500">*</span></label>
                  <select
                    value={deleteReason}
                    onChange={(e) => setDeleteReason(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-red-500 text-xs sm:text-sm bg-white font-medium"
                  >
                    <option value="Closing business / Changing platform">Closing business / Changing platform</option>
                    <option value="Low sales / High fees">Low sales / High fees</option>
                    <option value="Operational difficulties">Operational difficulties</option>
                    <option value="Switching to physical retail only">Switching to physical retail only</option>
                    <option value="Other reason">Other reason</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-gray-700">Additional Feedback (Optional)</label>
                  <textarea
                    rows={2}
                    placeholder="Provide additional details or feedback for admin..."
                    value={additionalFeedback}
                    onChange={(e) => setAdditionalFeedback(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-red-500 text-xs bg-white resize-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-gray-700">Enter your password to confirm <span className="text-red-500">*</span></label>
                  <input
                    type="password"
                    placeholder="Account password"
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-red-500 text-sm bg-white"
                  />
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    disabled={!deletePassword.trim() || isSubmittingDeleteRequest}
                    onClick={handleSubmitDeleteRequest}
                    className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-xs sm:text-sm rounded-xl shadow-md transition-colors flex items-center justify-center gap-1.5"
                  >
                    <FiTrash2 />
                    <span>{isSubmittingDeleteRequest ? 'Submitting...' : 'Submit Deletion Request'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSubmittingDeleteRequest}
                    onClick={() => {
                      setShowDeleteModal(false);
                      setDeletePassword('');
                      setAdditionalFeedback('');
                    }}
                    className="flex-1 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs sm:text-sm rounded-xl transition-colors text-center"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      
      <OTPVerificationModal
        isOpen={showOtpModal}
        onClose={() => {
          setShowOtpModal(false);
          setPendingUpdateId(null);
        }}
        email={vendor?.email}
        onVerify={async (otp) => {
          await verifyProfileOTP(pendingUpdateId, otp);
          toast.success('Profile updated successfully');
        }}
        onResend={async () => {
          await resendProfileOTP(pendingUpdateId);
          toast.success('OTP resent successfully');
        }}
      />

      <OTPVerificationModal
        isOpen={showPasswordOtpModal}
        onClose={() => {
          setShowPasswordOtpModal(false);
        }}
        email={passwordOtpEmail}
        onVerify={async (otp) => {
          await verifyChangePasswordOTP(otp);
          toast.success('Password changed successfully');
          setShowPasswordOtpModal(false);
          setFormData((prev) => ({
            ...prev,
            currentPassword: '',
            newPassword: '',
            confirmPassword: '',
          }));
        }}
        onResend={async () => {
          const res = await requestChangePasswordOTP(formData.currentPassword, formData.newPassword);
          toast.success(res?.message || 'OTP resent successfully');
        }}
      />
    </motion.div>
  );
};

export default ProfileSettings;


