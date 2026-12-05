import { IMAGE_BASE_URL } from '../../config';
/**
 * Format price with currency symbol
 */
export const formatPrice = (price, currency = "₹") => {
  const numPrice = Number(price ?? 0) || 0;
  // Money is shown to at most 2 decimals (avoids values like ₹6,189.333).
  // Whole rupees stay as ₹480; anything with paise always shows two digits (₹566.40, not ₹566.4).
  const hasPaise = Math.round(numPrice * 100) % 100 !== 0;
  return `${currency}${numPrice.toLocaleString("en-IN", {
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
};

/**
 * Product unit for display ("Piece", "Pair", "Kg"). A missing or numeric unit
 * (e.g. a vendor typed "1") shows as "Piece". plural=true gives "Pieces".
 */
export const unitLabel = (unit, plural = false) => {
  const raw = String(unit ?? "").trim();
  const name = !raw || /^[\d.,\s]+$/.test(raw) ? "Piece" : raw;
  return plural && !/s$/i.test(name) ? `${name}s` : name;
};

/**
 * Truncate text to specified length
 */
export const truncateText = (text, length = 50) => {
  if (text.length <= length) return text;
  return text.substring(0, length) + "...";
};

/**
 * Debounce function
 */
export const debounce = (func, wait) => {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
};

/**
 * Calculate discount percentage
 */
export const calculateDiscount = (originalPrice, discountedPrice) => {
  return Math.round(((originalPrice - discountedPrice) / originalPrice) * 100);
};

/**
 * Validate email
 */
export const isValidEmail = (email) => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
};

/**
 * Validate phone number (Indian format)
 */
export const isValidPhone = (phone) => {
  const phoneRegex = /^[6-9]\d{9}$/;
  return phoneRegex.test(phone.replace(/\D/g, ""));
};

/**
 * Get image URL (with fallback)
 */
export const getImageUrl = (image, fallback = "/placeholder.jpg") => {
  if (!image) return fallback;
  if (image.startsWith("http")) return image;
  return `${IMAGE_BASE_URL}${image}`;
};

const NO_IMAGE_SVG =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120"><rect width="120" height="120" fill="#f3f4f6"/><path d="M36 78l16-20 12 14 8-9 12 15H36z" fill="#d1d5db"/><circle cx="46" cy="44" r="7" fill="#d1d5db"/></svg>`
  );

/** <img onError={handleImageError}> - swaps a broken/missing image for a neutral placeholder (once). */
export const handleImageError = (e) => {
  const img = e.currentTarget;
  if (img.dataset.fallbackApplied) return;
  img.dataset.fallbackApplied = "1";
  img.src = NO_IMAGE_SVG;
};

export const NO_IMAGE_PLACEHOLDER = NO_IMAGE_SVG;

/**
 * Generate a placeholder image as SVG data URI
 * @param {number} width - Image width
 * @param {number} height - Image height
 * @param {string} text - Text to display on placeholder
 * @param {string} bgColor - Background color (hex or color name)
 * @param {string} textColor - Text color (hex or color name)
 * @returns {string} SVG data URI
 */
export const getPlaceholderImage = (
  width = 200,
  height = 200,
  text = "Image",
  bgColor = "#e5e7eb",
  textColor = "#9ca3af"
) => {
  const svg = `
    <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="${bgColor}"/>
      <text 
        x="50%" 
        y="50%" 
        font-family="Arial, sans-serif" 
        font-size="${Math.min(width, height) / 8}" 
        fill="${textColor}" 
        text-anchor="middle" 
        dominant-baseline="middle"
      >${text}</text>
    </svg>
  `.trim();

  return `data:image/svg+xml;base64,${btoa(svg)}`;
};
