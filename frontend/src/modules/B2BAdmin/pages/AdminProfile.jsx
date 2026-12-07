import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useB2BAdminStore } from '../store/b2bAdminStore';
import toast from 'react-hot-toast';
import { FiEye, FiEyeOff, FiLock, FiChevronRight } from 'react-icons/fi';
import { Link } from 'react-router-dom';
import OTPVerificationModal from '../../../shared/components/OTPVerificationModal';
import TwoFactorToggle from '../../../shared/components/TwoFactorToggle';

const AdminProfile = () => {
  const { adminProfile, fetchAdminProfile, updateAdminProfile, verifyAdminProfileOTP, resendAdminProfileOTP, isLoading } = useB2BAdminStore();
  const [showSecretKey, setShowSecretKey] = useState(false);
  const [showOtpModal, setShowOtpModal] = useState(false);
  const [pendingUpdateId, setPendingUpdateId] = useState(null);
  const [formData, setFormData] = useState({
    adminName: '',
    adminEmail: '',
    adminPhone: '',
    secretKey: ''
  });

  useEffect(() => {
    fetchAdminProfile();
  }, [fetchAdminProfile]);

  useEffect(() => {
    if (adminProfile) {
      setFormData(prev => ({
        ...prev,
        adminName: adminProfile.adminName || '',
        adminEmail: adminProfile.adminEmail || '',
        adminPhone: adminProfile.adminPhone || '',
        secretKey: ''
      }));
    }
  }, [adminProfile]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.secretKey) {
      toast.error('Company Owner Secret Key is required to save changes.');
      return;
    }
    const updateData = {
      adminName: formData.adminName,
      adminEmail: formData.adminEmail,
      adminPhone: formData.adminPhone,
      secretKey: formData.secretKey
    };
    const res = await updateAdminProfile(updateData);
    if (res?.success && res.pendingUpdateId) {
      setPendingUpdateId(res.pendingUpdateId);
      setShowOtpModal(true);
    }
  };

  if (isLoading && !adminProfile) {
    return <div className="flex justify-center items-center h-64"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div></div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6 max-w-3xl"
    >
      <div>
        <h1 className="text-2xl font-bold text-gray-800">Admin Profile</h1>
        <p className="text-gray-600 text-sm mt-1">Your own administrator identity. This is separate from the company's details (business email, GSTIN, logo), which live in <Link to="/b2b-dashboard/company-profile" className="text-[#D71920] font-medium hover:underline">Company Profile</Link>.</p>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Admin Name</label>
              <input type="text" value={formData.adminName} onChange={e => setFormData({...formData, adminName: e.target.value})} className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
            </div>
            
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Admin Email</label>
              <input type="email" value={formData.adminEmail} onChange={e => setFormData({...formData, adminEmail: e.target.value})} className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
              <p className="text-xs text-gray-500 mt-1">Used to sign in and for OTP, 2FA and password recovery. Changing it does not change the company's business email.</p>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Admin Phone</label>
              <input type="text" value={formData.adminPhone} onChange={e => setFormData({...formData, adminPhone: e.target.value})} className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#D71920] outline-none" />
            </div>
          </div>

          <div className="pt-6 border-t border-gray-100 bg-red-50/50 p-4 rounded-xl border border-red-100">
            <h3 className="text-lg font-medium text-red-800 mb-2">Company Owner Verification</h3>
            <p className="text-xs text-red-600 mb-4">To update your name, admin email or phone, you must enter the original <strong>Company Owner Secret Key</strong> created during registration.</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Owner Secret Key *</label>
                <div className="relative">
                  <input type={showSecretKey ? 'text' : 'password'} placeholder="Enter Owner Secret Key" value={formData.secretKey} onChange={e => setFormData({...formData, secretKey: e.target.value})} className="w-full px-4 py-2 border border-red-300 rounded-lg focus:ring-2 focus:ring-[#D71920] outline-none pr-10" />
                  <button type="button" onClick={() => setShowSecretKey(!showSecretKey)} className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400">
                    {showSecretKey ? <FiEyeOff size={18} /> : <FiEye size={18} />}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-4 border-t border-gray-100">
            <button type="submit" disabled={isLoading} className="px-6 py-2 bg-[#D71920] text-white rounded-lg hover:bg-[#B51218] font-medium disabled:opacity-50 flex items-center">
              {isLoading && <span className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full mr-2"></span>}
              Save Changes
            </button>
          </div>
        </form>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-5 flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="w-10 h-10 rounded-xl bg-red-50 text-[#D71920] flex items-center justify-center flex-shrink-0"><FiLock /></div>
        <div className="flex-1">
          <h3 className="text-base font-semibold text-gray-800">Password &amp; two-factor authentication</h3>
          <p className="text-xs text-gray-500 mt-0.5">Passwords are changed in one place: Account Settings. You will need your current password, the new password twice and the Owner Secret Key.</p>
        </div>
        <Link to="/settings?section=password" className="inline-flex items-center gap-1 px-4 py-2 bg-[#D71920] text-white rounded-lg hover:bg-[#B51218] text-sm font-medium whitespace-nowrap">
          Change password <FiChevronRight />
        </Link>
      </div>

      <div className="mt-6">
        <TwoFactorToggle apiPrefix="/b2b-user/auth" />
      </div>

      <OTPVerificationModal
        isOpen={showOtpModal}
        onClose={() => {
          setShowOtpModal(false);
          setPendingUpdateId(null);
        }}
        email={adminProfile?.adminEmail}
        onVerify={async (otp) => {
          const success = await verifyAdminProfileOTP(pendingUpdateId, otp);
          // The modal only shows an error when onVerify throws.
          if (!success) throw new Error(useB2BAdminStore.getState().error || 'Verification failed. Please try again.');
          if (success) {
            setFormData(prev => ({ ...prev, secretKey: '' }));
            setShowSecretKey(false);
            fetchAdminProfile();
          }
        }}
        onResend={async () => {
          await resendAdminProfileOTP(pendingUpdateId);
        }}
      />
    </motion.div>
  );
};

export default AdminProfile;

