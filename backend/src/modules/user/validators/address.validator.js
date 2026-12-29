import Joi from 'joi';
import { isIndianPincode } from '../../../utils/pincode.js';

const phoneSchema = Joi.string().pattern(/^[0-9]{10}$/).required();
const zipBase = Joi.string().trim().min(3).max(12);
// Indian addresses need a real-looking 6-digit PIN; other countries keep their own formats.
const zipRule = zipBase.when('country', {
    is: Joi.string().trim().pattern(/^(india|in)$/i).required(),
    then: Joi.string().custom((value, helpers) => (isIndianPincode(value) ? value : helpers.error('any.invalid')))
        .messages({ 'any.invalid': 'Enter a valid 6-digit PIN code' }),
});
const zipSchema = zipRule.required();

export const createAddressSchema = Joi.object({
    name: Joi.string().trim().min(2).max(50).required(),
    fullName: Joi.string().trim().min(2).max(80).required(),
    phone: phoneSchema,
    address: Joi.string().trim().min(5).max(200).required(),
    city: Joi.string().trim().min(2).max(80).required(),
    state: Joi.string().trim().min(2).max(80).required(),
    zipCode: zipSchema,
    country: Joi.string().trim().min(2).max(80).required(),
    isDefault: Joi.boolean().optional(),
});

export const updateAddressSchema = Joi.object({
    name: Joi.string().trim().min(2).max(50).optional(),
    fullName: Joi.string().trim().min(2).max(80).optional(),
    phone: Joi.string().pattern(/^[0-9]{10}$/).optional(),
    address: Joi.string().trim().min(5).max(200).optional(),
    city: Joi.string().trim().min(2).max(80).optional(),
    state: Joi.string().trim().min(2).max(80).optional(),
    zipCode: zipRule.optional(),
    country: Joi.string().trim().min(2).max(80).optional(),
    isDefault: Joi.boolean().optional(),
}).min(1);
