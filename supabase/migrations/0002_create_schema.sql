-- =============================================================================
-- Migration 0002: Core Tables, Constraints, Foreign Keys, and Indexes
-- =============================================================================
-- Additive-only migration (no DROP statements).
-- Tables: profiles, campuses, bus_routes, bus_stops, class_schedule,
--         saved_places, favorite_routes.
-- =============================================================================

-- 1. User profiles extending auth.users
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL DEFAULT '',
    student_code TEXT,
    buffer_minutes INTEGER NOT NULL DEFAULT 10
        CONSTRAINT chk_profiles_buffer_minutes CHECK (buffer_minutes BETWEEN 5 AND 20),
    dark_mode BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.profiles IS 'Student profile and personal routing preferences.';
COMMENT ON COLUMN public.profiles.buffer_minutes IS 'Personal safety buffer in minutes (default 10, range 5-20).';

-- 2. HUTECH campuses
CREATE TABLE IF NOT EXISTS public.campuses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    address TEXT NOT NULL,
    lat DOUBLE PRECISION NOT NULL
        CONSTRAINT chk_campuses_lat CHECK (lat BETWEEN -90 AND 90),
    lng DOUBLE PRECISION NOT NULL
        CONSTRAINT chk_campuses_lng CHECK (lng BETWEEN -180 AND 180),
    is_verified BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.campuses IS 'Official HUTECH campus locations; is_verified=false indicates approximate sample coordinates.';

-- 3. Bus routes
CREATE TABLE IF NOT EXISTS public.bus_routes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    route_code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    first_trip_time TIME NOT NULL,
    last_trip_time TIME NOT NULL,
    headway_minutes INTEGER NOT NULL
        CONSTRAINT chk_bus_routes_headway CHECK (headway_minutes > 0),
    source_note TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_bus_routes_operating_hours CHECK (first_trip_time < last_trip_time)
);

COMMENT ON TABLE public.bus_routes IS 'Bus route definitions and operating schedules; source_note documents sample/official status.';

-- 4. Ordered bus stops belonging to a bus route
CREATE TABLE IF NOT EXISTS public.bus_stops (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    route_id UUID NOT NULL REFERENCES public.bus_routes(id) ON DELETE CASCADE,
    stop_order INTEGER NOT NULL
        CONSTRAINT chk_bus_stops_order CHECK (stop_order > 0),
    name TEXT NOT NULL,
    lat DOUBLE PRECISION NOT NULL
        CONSTRAINT chk_bus_stops_lat CHECK (lat BETWEEN -90 AND 90),
    lng DOUBLE PRECISION NOT NULL
        CONSTRAINT chk_bus_stops_lng CHECK (lng BETWEEN -180 AND 180),
    is_verified BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_bus_stops_route_order UNIQUE (route_id, stop_order)
);

COMMENT ON TABLE public.bus_stops IS 'Ordered stops along each bus route; is_verified=false indicates unverified sample coordinates.';

-- 5. Student class schedule
CREATE TABLE IF NOT EXISTS public.class_schedule (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    subject_name TEXT NOT NULL,
    day_of_week SMALLINT NOT NULL
        CONSTRAINT chk_class_schedule_day CHECK (day_of_week BETWEEN 1 AND 7),
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    campus_id UUID NOT NULL REFERENCES public.campuses(id) ON DELETE RESTRICT,
    room TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_class_schedule_time CHECK (start_time < end_time)
);

COMMENT ON TABLE public.class_schedule IS 'Weekly student timetable entries; day_of_week uses ISO 1 (Monday) through 7 (Sunday).';

-- 6. Saved places (e.g., student home / boarding origins)
CREATE TABLE IF NOT EXISTS public.saved_places (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    address TEXT,
    lat DOUBLE PRECISION NOT NULL
        CONSTRAINT chk_saved_places_lat CHECK (lat BETWEEN -90 AND 90),
    lng DOUBLE PRECISION NOT NULL
        CONSTRAINT chk_saved_places_lng CHECK (lng BETWEEN -180 AND 180),
    is_default BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.saved_places IS 'User-saved origins such as home or dormitory; at most one default origin per user.';

-- 7. Favorite bus routes per user
CREATE TABLE IF NOT EXISTS public.favorite_routes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    route_id UUID NOT NULL REFERENCES public.bus_routes(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_favorite_routes_user_route UNIQUE (user_id, route_id)
);

COMMENT ON TABLE public.favorite_routes IS 'Student-bookmarked bus routes.';

-- =============================================================================
-- Indexes for common query patterns
-- =============================================================================
CREATE INDEX IF NOT EXISTS idx_class_schedule_user_day_time
    ON public.class_schedule (user_id, day_of_week, start_time);

CREATE INDEX IF NOT EXISTS idx_class_schedule_campus_id
    ON public.class_schedule (campus_id);

CREATE INDEX IF NOT EXISTS idx_bus_stops_route_order
    ON public.bus_stops (route_id, stop_order);

CREATE INDEX IF NOT EXISTS idx_saved_places_user_id
    ON public.saved_places (user_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_saved_places_default_per_user
    ON public.saved_places (user_id)
    WHERE is_default = true;

CREATE INDEX IF NOT EXISTS idx_favorite_routes_user_id
    ON public.favorite_routes (user_id);

-- =============================================================================
-- updated_at triggers
-- =============================================================================
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger WHERE tgname = 'trg_profiles_updated_at'
    ) THEN
        CREATE TRIGGER trg_profiles_updated_at
            BEFORE UPDATE ON public.profiles
            FOR EACH ROW
            EXECUTE FUNCTION public.set_updated_at();
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger WHERE tgname = 'trg_class_schedule_updated_at'
    ) THEN
        CREATE TRIGGER trg_class_schedule_updated_at
            BEFORE UPDATE ON public.class_schedule
            FOR EACH ROW
            EXECUTE FUNCTION public.set_updated_at();
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger WHERE tgname = 'trg_saved_places_updated_at'
    ) THEN
        CREATE TRIGGER trg_saved_places_updated_at
            BEFORE UPDATE ON public.saved_places
            FOR EACH ROW
            EXECUTE FUNCTION public.set_updated_at();
    END IF;
END;
$$;
