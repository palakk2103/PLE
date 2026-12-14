/**
 * Says why courier rates are not coming from Shiprocket. Run on the server, from backend/:
 *
 *   node scripts/checkShiprocket.mjs <pickup PIN> <delivery PIN>
 *
 * It logs in ONCE (Shiprocket blocks an account after repeated bad logins), asks which couriers
 * serve the two PINs, and prints the answer. It books nothing and prints no password or token.
 */
import 'dotenv/config';
import axios from 'axios';

const base = process.env.SHIPROCKET_BASE_URL || 'https://apiv2.shiprocket.in/v1/external';
const { SHIPROCKET_EMAIL: email, SHIPROCKET_PASSWORD: password } = process.env;
const [pickup = '110001', delivery = '560001'] = process.argv.slice(2);

const reason = (err) => (err.response
    ? `${err.response.status}: ${err.response.data?.message || JSON.stringify(err.response.data).slice(0, 300)}`
    : `no answer (${err.code || err.message})`);

const stop = (message) => { console.log(message); process.exit(1); };

if (!email || !password) stop('FAIL: SHIPROCKET_EMAIL or SHIPROCKET_PASSWORD is not set in this server\'s environment.');
console.log(`Logging in to ${base} as ${email.replace(/^(.{2}).*(@.*)$/, '$1***$2')}`);

let token;
try {
    const res = await axios.post(`${base}/auth/login`, { email, password }, { timeout: 20000 });
    token = res.data?.token;
    if (!token) stop('FAIL: Shiprocket answered the login without a token.');
    console.log('OK: login accepted.');
} catch (err) {
    stop(`FAIL: login refused. ${reason(err)}\n`
        + 'Use the email and password of an "API user" (Shiprocket panel > Settings > API), not the panel login.\n'
        + 'If the account is blocked after many attempts, wait or ask Shiprocket support before retrying.');
}

try {
    const res = await axios.get(`${base}/courier/serviceability/`, {
        params: { pickup_postcode: pickup, delivery_postcode: delivery, weight: 0.5, cod: 0 },
        headers: { Authorization: `Bearer ${token}` },
        timeout: 20000,
    });
    const couriers = res.data?.data?.available_courier_companies || [];
    if (!couriers.length) stop(`FAIL: no courier for ${pickup} -> ${delivery}. ${res.data?.message || ''}`);
    console.log(`OK: ${couriers.length} couriers serve ${pickup} -> ${delivery}, e.g. ${couriers[0].courier_name} at Rs ${couriers[0].rate}.`);
    console.log('Restart the backend so it stops using an older failed login.');
} catch (err) {
    stop(`FAIL: courier check refused. ${reason(err)}`);
}
