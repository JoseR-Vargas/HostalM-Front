// Fixed electricity price per kWh used by the meter calculator.
export const PRICE_PER_KWH = 439.26;

// Meter photos: image/* up to 5MB each.
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

// Voucher images: total upload (all images together) up to 50MB.
export const MAX_VOUCHERS_TOTAL_BYTES = 50 * 1024 * 1024;

// Admin token key (shared with the original app): sessionStorage in the browser, localStorage in the installed app.
export const TOKEN_STORAGE_KEY = 'mayelewoo_admin_token';

export const HOSTAL_NAME = 'Hostal Mayelewoo';
export const WHATSAPP_NUMBER = '5493516664584';

// PWA install banner (SPEC 04): date of the last «Ahora no», per app, in localStorage.
export const PWA_DISMISSED_KEYS = {
  inquilinos: 'mayelewoo_pwa_dismissed_inquilinos',
  admin: 'mayelewoo_pwa_dismissed_admin',
};
export const PWA_DISMISS_DAYS = 7;
