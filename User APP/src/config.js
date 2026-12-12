/**
 * Where the API lives. The app always talks to production, the same server the
 * live website uses (frontend/.env.production). To point a debug build at a
 * local backend instead, set USE_LOCAL_API to true and, with the phone on USB,
 * forward the port once:  adb reverse tcp:5000 tcp:5000
 */
const USE_LOCAL_API = false;

export const PROD_ORIGIN = 'https://peoplesleagueofelectronics.com';
export const DEV_API_URL = 'http://localhost:5000/api';
export const PROD_API_URL = `${PROD_ORIGIN}/api`;

export const API_URL = __DEV__ && USE_LOCAL_API ? DEV_API_URL : PROD_API_URL;

/** Socket.IO server: the API's origin (the web's VITE_SOCKET_URL). */
export const SOCKET_URL = API_URL.replace(/\/api\/?$/, '');

/** Uploaded images and documents are served from the API's origin. */
export const IMAGE_BASE_URL = SOCKET_URL;

/** The public website: share links and anything opened in the browser point here. */
export const WEB_ORIGIN = PROD_ORIGIN;

/**
 * Razorpay public key id (the web's VITE_RAZORPAY_KEY_ID). It must belong to
 * the same Razorpay account as the server's key secret, or payment
 * verification fails. Kept equal to what the live website ships.
 */
export const RAZORPAY_KEY_ID = 'rzp_live_TOPF84sN8uyNlJ';

export const APP_NAME = 'PLE';
export const APP_VERSION = '2.0.0';
