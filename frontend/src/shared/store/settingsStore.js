import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import toast from "react-hot-toast";
import logoImage from "../../../data/logos/ChatGPT Image Dec 2, 2025, 03_01_19 PM.png";
import api from "../utils/api";
import { applyThemeToDom } from "../hooks/useDynamicTheme";

const defaultSettings = {
  general: {
    storeName: "People's League of Electronics",
    storeLogo: logoImage,
    favicon: logoImage,
    contactEmail: "contact@example.com",
    contactPhone: "+1234567890",
    address: "",
    businessHours: "Mon-Fri 9AM-6PM",
    timezone: "UTC",
    currency: "INR",
    language: "en",
    socialMedia: {
      facebook: "",
      instagram: "",
      twitter: "",
      linkedin: "",
    },
    accentColor: "#FFE11B",
    storeDescription: "",
  },
  payment: {
    paymentMethods: ["cod", "card", "wallet"],
    codEnabled: true,
    cardEnabled: true,
    walletEnabled: true,
    upiEnabled: false,
    paymentGateway: "stripe",
    stripePublicKey: "",
    stripeSecretKey: "",
    paymentFees: {
      cod: 0,
      card: 2.5,
      wallet: 1.5,
      upi: 0.5,
    },
  },
  shipping: {
    shippingZones: [],
    freeShippingThreshold: 100,
    defaultShippingRate: 5,
    shippingMethods: ["standard", "express"],
  },
  orders: {
    cancellationTimeLimit: 24, // hours
    minimumOrderValue: 0,
    orderTrackingEnabled: true,
    orderConfirmationEmail: true,
    orderStatuses: [
      "pending",
      "processing",
      "shipped",
      "delivered",
      "cancelled",
    ],
  },
  customers: {
    guestCheckoutEnabled: true,
    registrationRequired: false,
    emailVerificationRequired: false,
    customerAccountFeatures: {
      orderHistory: true,
      wishlist: true,
      addresses: true,
    },
  },
  products: {
    itemsPerPage: 12,
    gridColumns: 4,
    defaultSort: "popularity",
    lowStockThreshold: 10,
    outOfStockBehavior: "show", // 'hide' or 'show'
    stockAlertsEnabled: true,
  },
  tax: {
    defaultTaxRate: 18,
    taxCalculationMethod: "exclusive", // 'inclusive' or 'exclusive'
    priceDisplayFormat: "INR", // Currency format
  },
  content: {
    privacyPolicy: "",
    termsConditions: "",
    refundPolicy: "",
  },
  features: {
    wishlistEnabled: true,
    reviewsEnabled: true,
    flashSaleEnabled: true,
    dailyDealsEnabled: true,
    liveChatEnabled: true,
    couponCodesEnabled: true,
  },
  homepage: {
    heroBannerEnabled: true,
    sections: {
      mostPopular: { enabled: true, order: 1 },
      trending: { enabled: true, order: 2 },
      flashSale: { enabled: true, order: 3 },
      dailyDeals: { enabled: true, order: 4 },
      recommended: { enabled: true, order: 5 },
    },
  },
  reviews: {
    moderationMode: "manual", // 'auto' or 'manual'
    purchaseRequired: true,
    displaySettings: {
      showAll: true,
      verifiedOnly: false,
      withPhotosOnly: false,
    },
  },
  email: {
    smtpHost: "",
    smtpPort: 587,
    smtpUser: "",
    smtpPassword: "",
    fromEmail: "noreply@example.com",
    fromName: "PLE Store",
  },
  notifications: {
    email: {
      orderConfirmation: true,
      shippingUpdate: true,
      deliveryUpdate: true,
    },
    smsEnabled: false,
    pushEnabled: false,
    admin: {
      newOrders: true,
      lowStock: true,
    },
  },
  seo: {
    metaTitle: "People's League of Electronics - Shop Online",
    metaDescription: "Shop the latest trends and products",
    metaKeywords: "ecommerce, shopping, online store",
    ogImage: logoImage,
    canonicalUrl: "",
  },
  theme: {
    primaryColor: "#7B0A0A",
    secondaryColor: "#3B82F6",
    accentColor: "#FFE11B",
    fontFamily: "Inter",
  },
};

const SMTP_PASSWORD_MASK = "••••••••";

// The SMTP password must never be written to browser storage. Drop it from the
// email settings before anything is persisted; the backend keeps the real value.
const stripSecrets = (settings) => {
  if (!settings || typeof settings !== "object" || !settings.email) return settings;
  const { smtpPassword, ...email } = settings.email;
  return { ...settings, email: { ...email, smtpPassword: "" } };
};

const writeAdminSettings = (settings) => {
  try {
    localStorage.setItem("admin-settings", JSON.stringify(stripSecrets(settings)));
  } catch (_) {}
};

export const useSettingsStore = create(
  persist(
    (set, get) => ({
      settings: defaultSettings,
      isLoading: false,

      // Initialize settings
      initialize: async () => {
        let loadedSettings = defaultSettings;
        try {
          const savedSettings = localStorage.getItem("admin-settings");
          if (savedSettings) {
            const parsed = JSON.parse(savedSettings);
            if (parsed && typeof parsed === "object") {
              loadedSettings = {
                ...defaultSettings,
                ...parsed,
                general: { ...defaultSettings.general, ...(parsed.general || {}) },
                payment: { ...defaultSettings.payment, ...(parsed.payment || {}) },
                shipping: { ...defaultSettings.shipping, ...(parsed.shipping || {}) },
                orders: { ...defaultSettings.orders, ...(parsed.orders || {}) },
                customers: { ...defaultSettings.customers, ...(parsed.customers || {}) },
                products: { ...defaultSettings.products, ...(parsed.products || {}) },
                tax: { ...defaultSettings.tax, ...(parsed.tax || {}) },
                content: { ...defaultSettings.content, ...(parsed.content || {}) },
                features: { ...defaultSettings.features, ...(parsed.features || {}) },
                homepage: { ...defaultSettings.homepage, ...(parsed.homepage || {}) },
                reviews: { ...defaultSettings.reviews, ...(parsed.reviews || {}) },
                email: { ...defaultSettings.email, ...(parsed.email || {}) },
                notifications: { ...defaultSettings.notifications, ...(parsed.notifications || {}) },
                seo: { ...defaultSettings.seo, ...(parsed.seo || {}) },
                theme: { ...defaultSettings.theme },
              };
            }
          }
        } catch (e) {
          console.warn("Failed to parse admin-settings from localStorage", e);
        }

        // Also scrubs any password saved by older versions of this page
        loadedSettings = stripSecrets(loadedSettings);
        set({ settings: loadedSettings });
        try {
          applyThemeToDom();
        } catch (_) {}

        writeAdminSettings(loadedSettings);

        // 2. Async fetch from backend to sync admin general, email, and notifications settings.
        // These endpoints are admin-only, so skip them for vendors / customers / guests (they would 401).
        let hasAdminSession = false;
        try {
          hasAdminSession = Boolean(localStorage.getItem('adminToken'));
        } catch (_) {}
        if (!hasAdminSession) return;
        try {
          const [generalRes, emailRes, notifRes] = await Promise.allSettled([
            api.get('/admin/settings/general'),
            api.get('/admin/settings/email'),
            api.get('/admin/settings/notifications'),
          ]);

          set((state) => {
            const updated = { ...state.settings };
            if (generalRes.status === 'fulfilled' && generalRes.value?.data) {
              updated.general = { ...updated.general, ...generalRes.value.data };
            }
            if (emailRes.status === 'fulfilled' && emailRes.value?.data) {
              updated.email = { ...updated.email, ...emailRes.value.data };
            }
            if (notifRes.status === 'fulfilled' && notifRes.value?.data) {
              updated.notifications = { ...updated.notifications, ...notifRes.value.data };
            }
            writeAdminSettings(updated);
            return { settings: updated };
          });
        } catch (error) {
          // Silent catch to handle guest page / unauthenticated states gracefully
          console.debug("Backend settings sync bypassed or unauthorized:", error.message);
        }
      },

      // Get settings
      getSettings: () => {
        const state = get();
        if (!state.settings) {
          state.initialize();
        }
        return get().settings;
      },

      // Update settings
      // options.silent: skip the per-call toast (the caller shows one message for a batch)
      updateSettings: async (category, settingsData, options = {}) => {
        const { silent = false } = options;
        set({ isLoading: true });
        try {
          let categoryValue = {
            ...get().settings[category],
            ...settingsData,
          };

          let saved = null;
          if (['general', 'email', 'notifications', 'seo'].includes(category)) {
            saved = await api.put(`/admin/settings/${category}`, categoryValue);
          }

          if (category === 'email') {
            // Keep only the mask in memory once the password has been saved.
            // The server's answer says whether a password is stored.
            const hasPassword = typeof saved?.data?.hasPassword === 'boolean'
              ? saved.data.hasPassword
              : Boolean(categoryValue.smtpPassword) && !categoryValue.clearSmtpPassword;
            const { clearSmtpPassword, ...rest } = categoryValue;
            categoryValue = {
              ...rest,
              smtpPassword: hasPassword ? SMTP_PASSWORD_MASK : "",
              hasPassword,
            };
          }

          // Merge into the latest state, not a snapshot taken before the request,
          // so several categories saved at the same time don't overwrite each other.
          let updatedSettings;
          set((state) => {
            updatedSettings = { ...state.settings, [category]: categoryValue };
            return { settings: updatedSettings, isLoading: false };
          });
          writeAdminSettings(updatedSettings);

          if (!silent) toast.success("Settings updated successfully");
          return updatedSettings;
        } catch (error) {
          set({ isLoading: false });
          if (!silent) toast.error("Failed to update settings");
          throw error;
        }
      },
    }),
    {
      name: "settings-storage",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ ...state, settings: stripSecrets(state.settings) }),
    }
  )
);
