-- =============================================================================
-- Migration 0001: Extensions, Routing Constants, and Haversine Utility
-- =============================================================================
-- Additive-only migration (no DROP statements).
-- Timezone convention: Asia/Ho_Chi_Minh; class/bus times stored as TIME.
-- =============================================================================

-- Enable pgcrypto when available on the host (e.g., Supabase Cloud).
-- PostgreSQL 13+ provides gen_random_uuid() natively in core, so environments
-- without contrib/pgcrypto (such as embedded PGlite) continue working cleanly.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pgcrypto') THEN
        CREATE EXTENSION IF NOT EXISTS pgcrypto;
    END IF;
END;
$$;

-- Centralized routing algorithm configuration.
-- Edit constants in this single function to tune route recommendations globally.
CREATE OR REPLACE FUNCTION public.get_routing_config()
RETURNS TABLE (
    walk_speed_kmh DOUBLE PRECISION,
    detour_factor DOUBLE PRECISION,
    bus_speed_kmh DOUBLE PRECISION,
    max_walk_to_stop_meters DOUBLE PRECISION,
    max_walk_to_campus_meters DOUBLE PRECISION,
    same_campus_walk_minutes INTEGER,
    default_buffer_minutes INTEGER,
    min_buffer_minutes INTEGER,
    max_buffer_minutes INTEGER,
    app_timezone TEXT
)
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT
        4.5::DOUBLE PRECISION    AS walk_speed_kmh,             -- Average student walking speed (km/h)
        1.3::DOUBLE PRECISION    AS detour_factor,              -- Urban road/sidewalk detour multiplier over straight line
        18.0::DOUBLE PRECISION   AS bus_speed_kmh,              -- Average HCMC urban bus speed including stops/traffic (km/h)
        800.0::DOUBLE PRECISION  AS max_walk_to_stop_meters,    -- Max straight-line distance from origin to boarding stop (m)
        800.0::DOUBLE PRECISION  AS max_walk_to_campus_meters,  -- Max straight-line distance from alighting stop to campus (m)
        5::INTEGER               AS same_campus_walk_minutes,   -- Walking time between rooms within the same campus (min)
        10::INTEGER              AS default_buffer_minutes,     -- Default arrival safety buffer (min)
        5::INTEGER               AS min_buffer_minutes,         -- Minimum allowed safety buffer (min)
        20::INTEGER              AS max_buffer_minutes,         -- Maximum allowed safety buffer (min)
        'Asia/Ho_Chi_Minh'::TEXT AS app_timezone;               -- Official HUTECH campus timezone
$$;

COMMENT ON FUNCTION public.get_routing_config() IS
    'Single source of truth for route recommendation constants (speeds, detour factor, walking radius, buffer bounds).';

-- Haversine great-circle distance in meters between two WGS84 coordinates.
CREATE OR REPLACE FUNCTION public.haversine_distance_meters(
    p_lat1 DOUBLE PRECISION,
    p_lng1 DOUBLE PRECISION,
    p_lat2 DOUBLE PRECISION,
    p_lng2 DOUBLE PRECISION
)
RETURNS DOUBLE PRECISION
LANGUAGE sql
IMMUTABLE
STRICT
AS $$
    SELECT
        2.0 * 6371000.0 * ASIN(
            SQRT(
                LEAST(
                    1.0,
                    POWER(SIN(RADIANS(p_lat2 - p_lat1) / 2.0), 2)
                    + COS(RADIANS(p_lat1)) * COS(RADIANS(p_lat2))
                    * POWER(SIN(RADIANS(p_lng2 - p_lng1) / 2.0), 2)
                )
            )
        );
$$;

COMMENT ON FUNCTION public.haversine_distance_meters(DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION) IS
    'Calculates great-circle distance in meters between two lat/lng points using the Haversine formula (R = 6,371,000 m).';

-- Trigger helper to maintain updated_at timestamps.
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$;
