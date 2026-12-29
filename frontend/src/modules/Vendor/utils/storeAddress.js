// The store address, in the fields Shiprocket asks for when it registers a pickup address.
export const INDIAN_STATES = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh',
  'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana',
  'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep',
  'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry',
  'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand',
  'West Bengal',
];

const FIELDS = ['street', 'street2', 'city', 'state', 'zipCode'];

/** The vendor's saved store address; falls back to the address given at registration, which shipping also uses. */
export const savedAddress = (vendor) => {
  const a = vendor?.address;
  if (typeof a === 'object' && a && String(a.street || '').trim()) return a;
  if (typeof a === 'string' && a.trim()) return a;
  return {
    street: vendor?.businessAddress || '',
    city: vendor?.city || '',
    state: vendor?.state || '',
    zipCode: vendor?.pincode || '',
  };
};

/** Saved address -> form fields. */
export const addressFields = (address) => {
  const a = typeof address === 'string' ? { street: address } : address || {};
  const fields = Object.fromEntries(FIELDS.map((k) => [k, String(a[k] || '').trim()]));
  fields.state = INDIAN_STATES.find((s) => s.toLowerCase() === fields.state.toLowerCase()) || '';
  return fields;
};

/** True when the seller edited any address field, so an old address never blocks saving other settings. */
export const addressChanged = (form, saved) => {
  const before = addressFields(saved);
  return FIELDS.some((k) => String(form[k] || '').trim() !== before[k]);
};

/** The first problem with the address, or '' when Shiprocket can use it. */
export const addressError = (form) => {
  const street = String(form.street || '').trim();
  if (street.length < 10 || street.length > 80) return 'Address line 1 must be 10 to 80 characters.';
  if (!/\d/.test(street)) return 'Address line 1 must have a shop, house, plot or road number.';
  if (String(form.street2 || '').trim().length > 80) return 'Address line 2 can be at most 80 characters.';
  if (!String(form.city || '').trim()) return 'Enter the city.';
  if (!form.state) return 'Select the state.';
  if (!/^[1-9]\d{5}$/.test(String(form.zipCode || '').trim())) return 'Enter a 6-digit PIN code.';
  return '';
};

export const addressPayload = (form) => ({
  ...Object.fromEntries(FIELDS.map((k) => [k, String(form[k] || '').trim()])),
  country: 'India',
});
