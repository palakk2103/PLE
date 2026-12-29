import { useState, useEffect } from "react";
import { FiSave, FiImage, FiGlobe, FiShoppingBag, FiShield } from "react-icons/fi";
import { motion } from "framer-motion";
import { useVendorAuthStore } from "../../store/vendorAuthStore";
import AnimatedSelect from "../../../Admin/components/AnimatedSelect";
import StoreAppearance from "../../components/settings/StoreAppearance";
import OTPVerificationModal from "../../../../shared/components/OTPVerificationModal";
import toast from "react-hot-toast";
import { INDIAN_STATES, addressChanged, addressError, addressFields, addressPayload, savedAddress } from "../../utils/storeAddress";

const StoreSettings = () => {
  const { vendor, updateProfile, verifyProfileOTP, resendProfileOTP } = useVendorAuthStore();
  const [pendingUpdateId, setPendingUpdateId] = useState(null);
  const isManaged = vendor?.role === 'managed_vendor';
  const [formData, setFormData] = useState({});
  const [activeSection, setActiveSection] = useState("storefront");

  useEffect(() => {
    if (vendor) {
      setFormData({
        storeName: vendor.storeName || "",
        storeLogo: vendor.storeLogo || "",
        storeDescription: vendor.storeDescription || "",
        email: vendor.email || "",
        phone: vendor.phone || "",
        ...addressFields(savedAddress(vendor)),
        businessHours: vendor.businessHours || "Mon-Fri 9AM-6PM",
        timezone: vendor.timezone || "UTC",
        currency: vendor.currency || "INR",
        socialMedia: vendor.socialMedia || {
          facebook: "",
          instagram: "",
          twitter: "",
          linkedin: "",
        },
      });
    }
  }, [vendor]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData({ ...formData, [name]: value });
  };

  const handleSocialMediaChange = (platform, value) => {
    setFormData({
      ...formData,
      socialMedia: {
        ...formData.socialMedia,
        [platform]: value,
      },
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!vendor) return;

    try {
      // Checked only when edited, so an old address does not block saving other settings
      const editedAddress = addressChanged(formData, savedAddress(vendor));
      const problem = editedAddress ? addressError(formData) : '';
      if (problem) {
        toast.error(problem);
        return;
      }
      const phone = String(formData.phone || '').trim();
      if (phone !== String(vendor.phone || '').trim() && !/^\d{10}$/.test(phone)) {
        toast.error('Contact phone must be 10 digits.');
        return;
      }

      // Only send fields accepted by PUT /vendor/auth/profile
      const res = await updateProfile({
        storeName: formData.storeName,
        storeLogo: formData.storeLogo,
        storeDescription: formData.storeDescription,
        phone: formData.phone,
        ...(editedAddress && { address: addressPayload(formData) }),
      });
      // The server only applies these changes after the emailed code is entered
      if (res?.pendingUpdateId) {
        setPendingUpdateId(res.pendingUpdateId);
        toast.success("We emailed you a code. Enter it to save your changes.");
      } else {
        toast.success("Store settings saved successfully");
      }
    } catch {
      // api.js shows toast
    }
  };

  const sections = [
    { id: "storefront", label: "Storefront", icon: FiImage },
    { id: "identity", label: "Store Identity", icon: FiShoppingBag },
    { id: "contact", label: "Contact Info", icon: FiGlobe },
    { id: "social", label: "Social Media", icon: FiImage },
  ];

  if (!vendor) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-600 dark:text-gray-400">Loading vendor information...</p>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6 max-w-full overflow-x-hidden">
      <div className="lg:hidden">
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-800 dark:text-white mb-2">
          Store Settings
        </h1>
        <p className="text-sm sm:text-base text-gray-600 dark:text-gray-400">
          Configure your store identity and information
        </p>
      </div>

      {/* Section Tabs */}
      <div className="bg-white dark:bg-[#1A1A1A] rounded-xl shadow-sm border border-gray-200 dark:border-white/5 max-w-full overflow-x-hidden">
        <div className="border-b border-gray-200 dark:border-white/10 overflow-x-hidden">
          <div className="flex overflow-x-auto scrollbar-hide -mx-1 px-1">
            {sections.map((section) => {
              const Icon = section.icon;
              return (
                <button
                  key={section.id}
                  onClick={() => setActiveSection(section.id)}
                  className={`flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 md:px-6 py-3 sm:py-4 border-b-2 transition-colors whitespace-nowrap text-xs sm:text-sm cursor-pointer ${
                    activeSection === section.id
                      ? "border-purple-600 text-purple-600 dark:text-purple-400 font-semibold"
                      : "border-transparent text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200"
                  }`}>
                  <Icon className="text-base sm:text-lg" />
                  <span>{section.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {activeSection === "storefront" ? (
          <StoreAppearance isManaged={isManaged} />
        ) : (
        <form onSubmit={handleSubmit} className="p-3 sm:p-4 md:p-6">
          {isManaged && (
            <div className="mb-6 p-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/40 rounded-lg text-amber-800 dark:text-amber-200 flex items-start gap-3">
              <FiShield className="text-xl mt-0.5 flex-shrink-0 text-amber-600 dark:text-amber-400" />
              <div>
                <h4 className="font-semibold text-sm">Managed Store Notice</h4>
                <p className="text-xs sm:text-sm mt-1 text-amber-700 dark:text-amber-300">
                  Your store settings and identity are managed by the Shop Administrator. Editing is disabled for managed accounts.
                </p>
              </div>
            </div>
          )}

          {/* Store Identity Section */}
          {activeSection === "identity" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                    Store Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    name="storeName"
                    value={formData.storeName || ""}
                    onChange={handleChange}
                    required
                    disabled={isManaged}
                    className="w-full px-4 py-2 border border-gray-300 dark:border-white/10 dark:bg-[#222] dark:text-white rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                    Store Logo URL
                  </label>
                  <input
                    type="text"
                    name="storeLogo"
                    value={formData.storeLogo || ""}
                    onChange={handleChange}
                    disabled={isManaged}
                    className="w-full px-4 py-2 border border-gray-300 dark:border-white/10 dark:bg-[#222] dark:text-white rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 placeholder-gray-400 dark:placeholder-gray-500 disabled:opacity-60 disabled:cursor-not-allowed"
                    placeholder="data/logos/logo.png"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                    Store Description
                  </label>
                  <textarea
                    name="storeDescription"
                    value={formData.storeDescription || ""}
                    onChange={handleChange}
                    disabled={isManaged}
                    rows={3}
                    className="w-full px-4 py-2 border border-gray-300 dark:border-white/10 dark:bg-[#222] dark:text-white rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 placeholder-gray-400 dark:placeholder-gray-500 disabled:opacity-60 disabled:cursor-not-allowed"
                    placeholder="Brief description of your store"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                    Timezone
                  </label>
                  <AnimatedSelect
                    name="timezone"
                    value={formData.timezone || "UTC"}
                    onChange={handleChange}
                    disabled={isManaged}
                    options={[
                      { value: "UTC", label: "UTC" },
                      { value: "America/New_York", label: "Eastern Time" },
                      { value: "America/Chicago", label: "Central Time" },
                      { value: "America/Denver", label: "Mountain Time" },
                      { value: "America/Los_Angeles", label: "Pacific Time" },
                      { value: "Asia/Kolkata", label: "IST (India)" },
                    ]}
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                    Currency
                  </label>
                  <AnimatedSelect
                    name="currency"
                    value={formData.currency || "INR"}
                    onChange={handleChange}
                    disabled={isManaged}
                    options={[
                      { value: "INR", label: "INR (₹)" },
                      { value: "USD", label: "USD ($)" },
                      { value: "EUR", label: "EUR (€)" },
                      { value: "GBP", label: "GBP (£)" },
                    ]}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Contact Info Section */}
          {activeSection === "contact" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                    Contact Email <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="email"
                    name="email"
                    value={formData.email || ""}
                    onChange={handleChange}
                    required
                    disabled={isManaged}
                    className="w-full px-4 py-2 border border-gray-300 dark:border-white/10 dark:bg-[#222] dark:text-white rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                    Contact Phone <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="tel"
                    name="phone"
                    value={formData.phone || ""}
                    onChange={handleChange}
                    required
                    disabled={isManaged}
                    className="w-full px-4 py-2 border border-gray-300 dark:border-white/10 dark:bg-[#222] dark:text-white rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>

                <div className="md:col-span-2">
                  <p className="text-sm font-bold text-gray-800 dark:text-gray-100">Pickup address</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">The courier collects your parcels from this address.</p>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                    Address line 1 (shop / house no., road) *
                  </label>
                  <input
                    type="text"
                    name="street"
                    value={formData.street || ""}
                    onChange={handleChange}
                    disabled={isManaged}
                    maxLength={80}
                    placeholder="12 Commercial Street"
                    className="w-full px-4 py-2 border border-gray-300 dark:border-white/10 dark:bg-[#222] dark:text-white rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 placeholder-gray-400 dark:placeholder-gray-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                    Address line 2 / landmark
                  </label>
                  <input
                    type="text"
                    name="street2"
                    value={formData.street2 || ""}
                    onChange={handleChange}
                    disabled={isManaged}
                    maxLength={80}
                    placeholder="Near City Mall (optional)"
                    className="w-full px-4 py-2 border border-gray-300 dark:border-white/10 dark:bg-[#222] dark:text-white rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 placeholder-gray-400 dark:placeholder-gray-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                    City *
                  </label>
                  <input
                    type="text"
                    name="city"
                    value={formData.city || ""}
                    onChange={handleChange}
                    disabled={isManaged}
                    maxLength={60}
                    placeholder="Mumbai"
                    className="w-full px-4 py-2 border border-gray-300 dark:border-white/10 dark:bg-[#222] dark:text-white rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 placeholder-gray-400 dark:placeholder-gray-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                    State *
                  </label>
                  <AnimatedSelect
                    name="state"
                    value={formData.state || ""}
                    onChange={handleChange}
                    disabled={isManaged}
                    options={[{ value: "", label: "Select state" }, ...INDIAN_STATES.map((s) => ({ value: s, label: s }))]}
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                    PIN code *
                  </label>
                  <input
                    type="text"
                    name="zipCode"
                    value={formData.zipCode || ""}
                    onChange={handleChange}
                    disabled={isManaged}
                    maxLength={6}
                    inputMode="numeric"
                    placeholder="400001"
                    className="w-full px-4 py-2 border border-gray-300 dark:border-white/10 dark:bg-[#222] dark:text-white rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 placeholder-gray-400 dark:placeholder-gray-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                    Country
                  </label>
                  <input type="text" value="India" disabled className="w-full px-4 py-2 border border-gray-300 dark:border-white/10 dark:bg-[#222] dark:text-white rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 placeholder-gray-400 dark:placeholder-gray-500 disabled:opacity-60 disabled:cursor-not-allowed" />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                    Business Hours
                  </label>
                  <input
                    type="text"
                    name="businessHours"
                    value={formData.businessHours || ""}
                    onChange={handleChange}
                    disabled={isManaged}
                    placeholder="Mon-Fri 9AM-6PM"
                    className="w-full px-4 py-2 border border-gray-300 dark:border-white/10 dark:bg-[#222] dark:text-white rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 placeholder-gray-400 dark:placeholder-gray-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Social Media Section */}
          {activeSection === "social" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                    Facebook
                  </label>
                  <input
                    type="url"
                    value={formData.socialMedia?.facebook || ""}
                    onChange={(e) =>
                      handleSocialMediaChange("facebook", e.target.value)
                    }
                    disabled={isManaged}
                    placeholder="https://facebook.com/yourpage"
                    className="w-full px-4 py-2 border border-gray-300 dark:border-white/10 dark:bg-[#222] dark:text-white rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 placeholder-gray-400 dark:placeholder-gray-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                    Instagram
                  </label>
                  <input
                    type="url"
                    value={formData.socialMedia?.instagram || ""}
                    onChange={(e) =>
                      handleSocialMediaChange("instagram", e.target.value)
                    }
                    disabled={isManaged}
                    placeholder="https://instagram.com/yourpage"
                    className="w-full px-4 py-2 border border-gray-300 dark:border-white/10 dark:bg-[#222] dark:text-white rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 placeholder-gray-400 dark:placeholder-gray-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                    Twitter
                  </label>
                  <input
                    type="url"
                    value={formData.socialMedia?.twitter || ""}
                    onChange={(e) =>
                      handleSocialMediaChange("twitter", e.target.value)
                    }
                    disabled={isManaged}
                    placeholder="https://twitter.com/yourpage"
                    className="w-full px-4 py-2 border border-gray-300 dark:border-white/10 dark:bg-[#222] dark:text-white rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 placeholder-gray-400 dark:placeholder-gray-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                    LinkedIn
                  </label>
                  <input
                    type="url"
                    value={formData.socialMedia?.linkedin || ""}
                    onChange={(e) =>
                      handleSocialMediaChange("linkedin", e.target.value)
                    }
                    disabled={isManaged}
                    placeholder="https://linkedin.com/company/yourpage"
                    className="w-full px-4 py-2 border border-gray-300 dark:border-white/10 dark:bg-[#222] dark:text-white rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 placeholder-gray-400 dark:placeholder-gray-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>
              </div>
            </div>
          )}

          {!isManaged && (
            <div className="flex justify-end pt-4 sm:pt-6 border-t border-gray-200 dark:border-white/10 mt-4 sm:mt-6">
              <button
                type="submit"
                className="flex items-center gap-2 px-4 sm:px-6 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-all font-semibold text-sm sm:text-base w-full sm:w-auto justify-center cursor-pointer shadow-sm">
                <FiSave />
                Save Settings
              </button>
            </div>
          )}
        </form>
        )}
      </div>
      <OTPVerificationModal
        isOpen={!!pendingUpdateId}
        onClose={() => setPendingUpdateId(null)}
        email={vendor?.email}
        onVerify={async (otp) => {
          await verifyProfileOTP(pendingUpdateId, otp);
          setPendingUpdateId(null);
          toast.success("Store settings saved successfully");
        }}
        onResend={async () => {
          await resendProfileOTP(pendingUpdateId);
          toast.success("Code resent. Check your email.");
        }}
      />
    </motion.div>
  );
};

export default StoreSettings;
