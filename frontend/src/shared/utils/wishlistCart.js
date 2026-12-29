import api from './api';
import { getVariantSignature } from './variant';

const lookup = (map, key) => (key ? map?.[key] : undefined);

// Options the product requires that are missing from, or no longer match, the saved choice.
const isVariantIncomplete = (variants = {}, chosen = {}) => {
  const picked = new Map(getVariantSignature(chosen).split('|').filter(Boolean).map((p) => p.split('=')));
  const axes = (variants.attributes || [])
    .filter((a) => a?.values?.length)
    .map((a) => [a.name, a.values]);
  if (!axes.length) {
    if (variants.sizes?.length) axes.push(['size', variants.sizes]);
    if (variants.colors?.length) axes.push(['color', variants.colors]);
  }
  return axes.some(([name, values]) => {
    const value = picked.get(String(name || '').trim().toLowerCase().replace(/\s+/g, '_'));
    return !value || !values.some((v) => String(v).trim().toLowerCase() === value);
  });
};

/**
 * A wishlist entry has no stock, seller or tax details, so read the product again before it goes
 * back to the cart. Returns { needsVariant: true } when the customer still has to choose options.
 */
export const buildCartItemFromWishlist = async (entry) => {
  const res = await api.get(`/products/${entry.id}`);
  const product = res?.data ?? res;
  const variants = product?.variants || {};
  if (isVariantIncomplete(variants, entry.variant)) return { needsVariant: true };

  const key = getVariantSignature(entry.variant || {});
  const variantPrice = Number(lookup(variants.prices, key));
  const price = key && Number.isFinite(variantPrice) && variantPrice >= 0 ? variantPrice : Number(product.price);
  const variantStock = Number(lookup(variants.stockMap, key));
  const gst = product.gstRate !== undefined ? Number(product.gstRate) : undefined;
  const seller = product.vendorId;

  return {
    item: {
      id: entry.id,
      name: product.name || entry.name,
      image: variants.imageMap?.[key] || entry.image || product.image,
      unit: product.unit,
      price,
      b2bBasePrice: price,
      quantity: 1,
      variant: entry.variant,
      stockQuantity: key && Number.isFinite(variantStock) ? variantStock : product.stockQuantity,
      vendorId: seller?._id || seller,
      vendorName: seller?.storeName,
      gstRate: gst,
      taxRate: gst,
      taxIncluded: Boolean(product.taxIncluded),
    },
  };
};
