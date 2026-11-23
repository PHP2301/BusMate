-- =============================================================================
-- Migration 0003: Row Level Security (RLS), Role Grants, and Auth Trigger
-- =============================================================================
-- Additive-only migration (no DROP statements).
-- Security rules:
--   - RLS enabled on every public table.
--   - User-owned tables allow SELECT/INSERT/UPDATE/DELETE only where owner = auth.uid().
--   - Catalog tables (campuses, bus_routes, bus_stops) allow SELECT for authenticated only;
--     clients cannot INSERT/UPDATE/DELETE.
--   - Auto-create profiles row on auth.users INSERT via SECURITY DEFINER with fixed search_path.
-- =============================================================================

-- Enable RLS on all tables
ALTER TABLE public.profiles        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campuses        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bus_routes      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bus_stops       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_schedule  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_places    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.favorite_routes ENABLE ROW LEVEL SECURITY;

-- Restrict base table privileges explicitly
REVOKE ALL ON TABLE public.profiles        FROM anon, authenticated;
REVOKE ALL ON TABLE public.campuses        FROM anon, authenticated;
REVOKE ALL ON TABLE public.bus_routes      FROM anon, authenticated;
REVOKE ALL ON TABLE public.bus_stops       FROM anon, authenticated;
REVOKE ALL ON TABLE public.class_schedule  FROM anon, authenticated;
REVOKE ALL ON TABLE public.saved_places    FROM anon, authenticated;
REVOKE ALL ON TABLE public.favorite_routes FROM anon, authenticated;

-- Authenticated users can read catalog tables only (no writes)
GRANT SELECT ON TABLE public.campuses   TO authenticated;
GRANT SELECT ON TABLE public.bus_routes TO authenticated;
GRANT SELECT ON TABLE public.bus_stops  TO authenticated;

-- Authenticated users can manage their own rows (enforced by RLS below)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profiles        TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.class_schedule  TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.saved_places    TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.favorite_routes TO authenticated;

-- =============================================================================
-- Policies: Catalog tables (authenticated SELECT only)
-- =============================================================================
CREATE POLICY campuses_select_authenticated
    ON public.campuses
    FOR SELECT
    TO authenticated
    USING (true);

CREATE POLICY bus_routes_select_authenticated
    ON public.bus_routes
    FOR SELECT
    TO authenticated
    USING (true);

CREATE POLICY bus_stops_select_authenticated
    ON public.bus_stops
    FOR SELECT
    TO authenticated
    USING (true);

-- =============================================================================
-- Policies: profiles (id = auth.uid())
-- =============================================================================
CREATE POLICY profiles_select_own
    ON public.profiles
    FOR SELECT
    TO authenticated
    USING (id = auth.uid());

CREATE POLICY profiles_insert_own
    ON public.profiles
    FOR INSERT
    TO authenticated
    WITH CHECK (id = auth.uid());

CREATE POLICY profiles_update_own
    ON public.profiles
    FOR UPDATE
    TO authenticated
    USING (id = auth.uid())
    WITH CHECK (id = auth.uid());

CREATE POLICY profiles_delete_own
    ON public.profiles
    FOR DELETE
    TO authenticated
    USING (id = auth.uid());

-- =============================================================================
-- Policies: class_schedule (user_id = auth.uid())
-- =============================================================================
CREATE POLICY class_schedule_select_own
    ON public.class_schedule
    FOR SELECT
    TO authenticated
    USING (user_id = auth.uid());

CREATE POLICY class_schedule_insert_own
    ON public.class_schedule
    FOR INSERT
    TO authenticated
    WITH CHECK (user_id = auth.uid());

CREATE POLICY class_schedule_update_own
    ON public.class_schedule
    FOR UPDATE
    TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

CREATE POLICY class_schedule_delete_own
    ON public.class_schedule
    FOR DELETE
    TO authenticated
    USING (user_id = auth.uid());

-- =============================================================================
-- Policies: saved_places (user_id = auth.uid())
-- =============================================================================
CREATE POLICY saved_places_select_own
    ON public.saved_places
    FOR SELECT
    TO authenticated
    USING (user_id = auth.uid());

CREATE POLICY saved_places_insert_own
    ON public.saved_places
    FOR INSERT
    TO authenticated
    WITH CHECK (user_id = auth.uid());

CREATE POLICY saved_places_update_own
    ON public.saved_places
    FOR UPDATE
    TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

CREATE POLICY saved_places_delete_own
    ON public.saved_places
    FOR DELETE
    TO authenticated
    USING (user_id = auth.uid());

-- =============================================================================
-- Policies: favorite_routes (user_id = auth.uid())
-- =============================================================================
CREATE POLICY favorite_routes_select_own
    ON public.favorite_routes
    FOR SELECT
    TO authenticated
    USING (user_id = auth.uid());

CREATE POLICY favorite_routes_insert_own
    ON public.favorite_routes
    FOR INSERT
    TO authenticated
    WITH CHECK (user_id = auth.uid());

CREATE POLICY favorite_routes_update_own
    ON public.favorite_routes
    FOR UPDATE
    TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

CREATE POLICY favorite_routes_delete_own
    ON public.favorite_routes
    FOR DELETE
    TO authenticated
    USING (user_id = auth.uid());

-- =============================================================================
-- Trigger: Auto-create profile row when a new user signs up in auth.users
-- =============================================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.profiles (id, full_name)
    VALUES (
        NEW.id,
        COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')
    )
    ON CONFLICT (id) DO NOTHING;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_trigger t
        JOIN pg_class c ON c.oid = t.tgrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE t.tgname = 'on_auth_user_created'
          AND n.nspname = 'auth'
          AND c.relname = 'users'
    ) THEN
        CREATE TRIGGER on_auth_user_created
            AFTER INSERT ON auth.users
            FOR EACH ROW
            EXECUTE FUNCTION public.handle_new_user();
    END IF;
END;
$$;
