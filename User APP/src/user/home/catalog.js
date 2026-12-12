/**
 * The storefront's product / vendor / brand normalisers (from Home.jsx), shared
 * by every native listing so API records look the same everywhere: plain
 * string ids, vendor / brand / category names pulled out of populated refs,
 * the first image as `image`, numbers as numbers.
 */
export const normalizeId = (value) => String(value ?? '').trim();
export const toNumber = (value, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

const ref = (a, b) => (a && typeof a === 'object' ? a : b && typeof b === 'object' ? b : null);

export function normalizeProduct(raw) {
  const vendorObj = ref(raw?.vendor, raw?.vendorId);
  const brandObj = ref(raw?.brand, raw?.brandId);
  const categoryObj = ref(raw?.category, raw?.categoryId);
  const id = normalizeId(raw?.id || raw?._id);
  const image = raw?.image || raw?.images?.[0] || '';
  return {
    ...raw,
    id,
    _id: id,
    vendorId: normalizeId(vendorObj?._id || vendorObj?.id || raw?.vendorId),
    vendorName: raw?.vendorName || vendorObj?.storeName || vendorObj?.name || '',
    brandId: normalizeId(brandObj?._id || brandObj?.id || raw?.brandId),
    brandName: raw?.brandName || brandObj?.name || '',
    categoryId: normalizeId(categoryObj?._id || categoryObj?.id || raw?.categoryId),
    categoryName: raw?.categoryName || categoryObj?.name || '',
    image,
    images: Array.isArray(raw?.images) ? raw.images : image ? [image] : [],
    price: toNumber(raw?.price, 0),
    originalPrice: raw?.originalPrice !== undefined ? toNumber(raw.originalPrice, undefined) : undefined,
    rating: toNumber(raw?.rating, 0),
    reviewCount: toNumber(raw?.reviewCount, 0),
    isActive: raw?.isActive !== false,
    flashSale: !!raw?.flashSale,
    isNew: !!raw?.isNewArrival,
  };
}

export const normalizeVendor = (raw) => ({
  ...raw,
  id: normalizeId(raw?.id || raw?._id),
  _id: normalizeId(raw?.id || raw?._id),
  isVerified: !!raw?.isVerified,
  rating: toNumber(raw?.rating, 0),
  reviewCount: toNumber(raw?.reviewCount, 0),
  status: raw?.status || 'approved',
});

export const normalizeBrand = (raw) => ({
  ...raw,
  id: normalizeId(raw?.id || raw?._id),
  _id: normalizeId(raw?.id || raw?._id),
  name: raw?.name || '',
  logo: raw?.logo || '',
});
