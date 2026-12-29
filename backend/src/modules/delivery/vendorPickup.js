import crypto from 'crypto';
import Vendor from '../../models/Vendor.model.js';
import ApiError from '../../utils/ApiError.js';
import shiprocketClient from './providers/shiprocket/shiprocketClient.js';

const clean = (v) => String(v ?? '').trim();

/** The seller's pickup address: the store address, else the registered business address. */
const pickupAddress = (vendor) => {
    const a = vendor.address || {};
    const candidates = [
        { street: clean(a.street), street2: clean(a.street2), city: clean(a.city), state: clean(a.state), pincode: clean(a.zipCode) },
        { street: clean(vendor.businessAddress), city: clean(vendor.city), state: clean(vendor.state), pincode: clean(vendor.pincode) },
    ];
    return candidates.find((c) => c.street && c.city && c.state && /^[1-9]\d{5}$/.test(c.pincode)) || null;
};

const fetchPickupLocations = async () => {
    const res = await shiprocketClient.request('GET', '/settings/company/pickup');
    return Array.isArray(res?.data?.shipping_address) ? res.data.shipping_address : [];
};

const isRegistered = async (name) => {
    const locations = await fetchPickupLocations();
    return locations.some((p) => clean(p.pickup_location).toLowerCase() === name.toLowerCase());
};

// Some Shiprocket API users may create orders but not add pickup addresses. When that is refused,
// parcels go from a registered Shiprocket pickup location instead of failing, and we do not ask again for a while.
const DENIED_FOR_MS = 15 * 60 * 1000;
let deniedUntil = 0;
let fallbackPickupCache = { name: null, until: 0 };
const isPermissionError = (err) =>
    err?.code === 'UNAUTHORIZED' || [401, 403].includes(err?.httpStatus) || /unauthori[sz]ed|permission/i.test(String(err?.message || ''));

/**
 * Resolves a valid Shiprocket pickup location when per-vendor addpickup is unavailable or not applicable:
 * prefers SHIPROCKET_PICKUP_LOCATION if registered in Shiprocket, else Shiprocket's primary/active location.
 */
const resolveFallbackPickupLocation = async () => {
    if (Date.now() < fallbackPickupCache.until && fallbackPickupCache.name) {
        return fallbackPickupCache.name;
    }
    const configured = clean(process.env.SHIPROCKET_PICKUP_LOCATION || 'Primary');
    const locations = await fetchPickupLocations().catch(() => []);
    const matched = locations.find((p) => clean(p.pickup_location).toLowerCase() === configured.toLowerCase())
        || locations.find((p) => Number(p.is_primary_location) === 1 && clean(p.pickup_location))
        || locations.find((p) => Number(p.status) === 2 && clean(p.pickup_location))
        || locations.find((p) => clean(p.pickup_location));
    const chosen = clean(matched?.pickup_location) || configured || undefined;
    if (matched?.pickup_location) {
        fallbackPickupCache = { name: chosen, until: Date.now() + DENIED_FOR_MS };
    }
    return chosen;
};

/**
 * The Shiprocket pickup location for a seller's parcel, registered on first use. The name carries a
 * fingerprint of the address, so a seller who moves gets a new pickup location automatically.
 * Falls back to the account's registered Shiprocket pickup location for non-vendor shops and when
 * Shiprocket does not let the API user add pickup addresses.
 */
export const resolvePickupLocation = async (vendorId) => {
    if (Date.now() < deniedUntil) return await resolveFallbackPickupLocation();
    const vendor = await Vendor.findById(vendorId).lean();
    if (!vendor) return await resolveFallbackPickupLocation();

    const address = pickupAddress(vendor);
    const phone = clean(vendor.phone).replace(/\D/g, '').slice(-10);
    if (!address || phone.length !== 10) {
        throw new ApiError(400, 'Add your full pickup address (street, city, state, 6-digit PIN code) and a 10-digit phone number in Store Settings, then ship again.');
    }

    const fingerprint = crypto.createHash('sha1')
        .update(JSON.stringify([address, phone]).toLowerCase())
        .digest('hex').slice(0, 6);
    const name = `PLE-${String(vendor._id).slice(-6)}-${fingerprint}`;
    if (vendor.courierPickupName === name) return name;

    try {
        await shiprocketClient.request('POST', '/settings/company/addpickup', {
            pickup_location: name,
            name: clean(vendor.ownerName || vendor.name || vendor.storeName),
            email: vendor.email,
            phone,
            address: address.street.slice(0, 80),
            address_2: [address.street.slice(80), address.street2].filter(Boolean).join(', ').slice(0, 80),
            city: address.city,
            state: address.state,
            country: 'India',
            pin_code: address.pincode,
        });
    } catch (err) {
        if (isPermissionError(err)) {
            deniedUntil = Date.now() + DENIED_FOR_MS;
            const fallback = await resolveFallbackPickupLocation();
            console.warn(`[Shiprocket] Cannot add pickup addresses (${err.message}). Using '${fallback || 'Primary'}' for vendor ${vendor._id}.`);
            return fallback;
        }
        // Already added by an earlier attempt is fine; anything else is for the seller to see.
        if (!(await isRegistered(name).catch(() => false))) {
            const details = Object.values(err.details?.errors || {}).flat().join(' ');
            throw new ApiError(400, `Shiprocket did not accept your pickup address: ${details || err.message}`);
        }
    }
    await Vendor.updateOne({ _id: vendor._id }, { $set: { courierPickupName: name } });
    return name;
};
