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

const isRegistered = async (name) => {
    const res = await shiprocketClient.request('GET', '/settings/company/pickup');
    return (res?.data?.shipping_address || []).some((p) => clean(p.pickup_location).toLowerCase() === name.toLowerCase());
};

/**
 * The Shiprocket pickup location for a seller's parcel, registered on first use. The name carries a
 * fingerprint of the address, so a seller who moves gets a new pickup location automatically.
 * Returns undefined for sellers that are not vendor accounts (PLE's own shops): those parcels
 * use SHIPROCKET_PICKUP_LOCATION.
 */
export const resolvePickupLocation = async (vendorId) => {
    const vendor = await Vendor.findById(vendorId).lean();
    if (!vendor) return undefined;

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
        // Already added by an earlier attempt is fine; anything else is for the seller to see.
        if (!(await isRegistered(name).catch(() => false))) {
            const details = Object.values(err.details?.errors || {}).flat().join(' ');
            throw new ApiError(400, `Shiprocket did not accept your pickup address: ${details || err.message}`);
        }
    }
    await Vendor.updateOne({ _id: vendor._id }, { $set: { courierPickupName: name } });
    return name;
};
