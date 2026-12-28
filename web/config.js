/**
 * Centralized Web application configuration (Single Source of Truth).
 * To rename the application across the Web UI, update APP_NAME here only.
 *
 * Security: Only public client values (SUPABASE_URL, SUPABASE_ANON_KEY) belong here.
 * NEVER embed the Supabase service_role key in client-side files.
 */
const runtimeEnv = (typeof window !== 'undefined' && window.__BUSMATE_ENV__) || {};

function hasRealValue(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  const upper = value.toUpperCase();
  return (
    !upper.includes('YOUR_PROJECT_REF') &&
    !upper.includes('YOUR_SUPABASE_ANON_KEY') &&
    !upper.includes('PLACEHOLDER')
  );
}

const resolvedUrl = hasRealValue(runtimeEnv.SUPABASE_URL) ? runtimeEnv.SUPABASE_URL.trim() : '';
const resolvedAnonKey = hasRealValue(runtimeEnv.SUPABASE_ANON_KEY)
  ? runtimeEnv.SUPABASE_ANON_KEY.trim()
  : '';
const backendMode = runtimeEnv.BACKEND_MODE === 'xampp' ? 'xampp' : 'supabase';
const xamppApiUrl = runtimeEnv.XAMPP_API_URL || './api/index.php';
const isDemoMode =
  runtimeEnv.IS_DEMO_MODE === true ||
  (backendMode !== 'xampp' && (!resolvedUrl || !resolvedAnonKey));

export const APP_CONFIG = Object.freeze({
  APP_NAME: 'HUTECH BusMate',
  API_CONTRACT_VERSION: 'v1',
  BACKEND_MODE: backendMode,
  XAMPP_API_URL: xamppApiUrl,
  SUPABASE_URL: resolvedUrl,
  SUPABASE_ANON_KEY: resolvedAnonKey,
  IS_DEMO_MODE: isDemoMode,
  TIMEZONE: 'Asia/Ho_Chi_Minh',
  DEFAULT_BUFFER_MINUTES: 10,
  MIN_BUFFER_MINUTES: 5,
  MAX_BUFFER_MINUTES: 20,
  OSM_TILE_URL: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  OSM_ATTRIBUTION:
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  DEFAULT_MAP_CENTER: [10.801727, 106.714498],
  DEFAULT_MAP_ZOOM: 13
});
