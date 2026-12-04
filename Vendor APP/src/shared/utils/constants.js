// API Configuration: the app always talks to the server in src/config.js.
import { API_URL } from '../../config';

export const API_BASE_URL = API_URL;
export const AUTH_REDIRECT_LOCK_KEY = 'auth-redirect-lock';
export const AUTH_REDIRECT_LOCK_MS = 1500;

// App Constants
export const APP_NAME = 'PLE multi vendor E-commerce';
export const APP_DESCRIPTION = 'Multi Vendor E-commerce Platform';

// Animation Durations
export const ANIMATION_DURATION = {
  FAST: 0.3,
  NORMAL: 0.5,
  SLOW: 0.8,
};

// Breakpoints (matching Tailwind)
export const BREAKPOINTS = {
  xs: 375,
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
  '2xl': 1536,
};

