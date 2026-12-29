import ApiError from './ApiError.js';

/** Today as YYYY-MM-DD in India, where the buyers are (the server may run in UTC). */
const todayInIndia = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

/** An expected delivery date is optional, but when given it must be a real date and not in the past. */
export const assertDeliveryDateNotPast = (value) => {
    if (value === undefined || value === null || value === '') return;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) throw new ApiError(400, 'Expected delivery date is not a valid date.');
    if (date.toISOString().slice(0, 10) < todayInIndia()) {
        throw new ApiError(400, 'Expected delivery date cannot be in the past. Please choose today or a later date.');
    }
};
