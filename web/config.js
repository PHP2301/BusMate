/**
 * Centralized Web application configuration (Single Source of Truth).
 * To rename the application across the Web UI, update APP_NAME here only.
 *
 * Security: Only public client values (SUPABASE_URL, SUPABASE_ANON_KEY) belong here.
 * NEVER embed the Supabase service_role key in client-side files.
 */
const runtimeEnv = (typeof window !== 'undefined' && window.__BUSMATE_ENV__) || {};

export const APP_CONFIG = Object.freeze({
  APP_NAME: 'HUTECH BusMate',
  SUPABASE_URL: runtimeEnv.SUPABASE_URL || 'https://YOUR_PROJECT_REF.supabase.co',
  SUPABASE_ANON_KEY: runtimeEnv.SUPABASE_ANON_KEY || 'YOUR_SUPABASE_ANON_KEY',
  DEFAULT_BUFFER_MINUTES: 10,
  MIN_BUFFER_MINUTES: 5,
  MAX_BUFFER_MINUTES: 20,
  OSM_TILE_URL: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  OSM_ATTRIBUTION: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  DEFAULT_MAP_CENTER: [10.8017, 106.7145],
  DEFAULT_MAP_ZOOM: 13
});
