-- =============================================================================
-- Migration 0004: RPC recommend_routes(p_day_of_week, p_buffer_minutes)
-- =============================================================================
-- Additive-only migration (no DROP statements).
-- Security:
--   - SECURITY INVOKER so PostgreSQL RLS policies remain strictly enforced.
--   - User identity comes exclusively from auth.uid() (never a client user_id).
--   - EXECUTE granted ONLY to role authenticated.
-- Scope note (MVP):
--   - Evaluates direct single-bus routes only (transfers are not calculated in v1).
--   - Uses constants from public.get_routing_config().
-- =============================================================================

CREATE OR REPLACE FUNCTION public.recommend_routes(
    p_day_of_week INTEGER,
    p_buffer_minutes INTEGER DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_user_id UUID;
    v_cfg RECORD;
    v_profile_buffer INTEGER;
    v_effective_buffer INTEGER;
    v_home RECORD;
    v_has_home BOOLEAN := false;
    v_class RECORD;
    v_prev_campus_id UUID := NULL;
    v_prev_campus_code TEXT := NULL;
    v_prev_campus_name TEXT := NULL;
    v_prev_campus_lat DOUBLE PRECISION := NULL;
    v_prev_campus_lng DOUBLE PRECISION := NULL;
    v_prev_campus_verified BOOLEAN := true;
    v_prev_end_time TIME := NULL;

    v_origin_type TEXT;
    v_origin_label TEXT;
    v_origin_lat DOUBLE PRECISION;
    v_origin_lng DOUBLE PRECISION;
    v_origin_is_verified BOOLEAN;

    v_class_start_min INTEGER;
    v_prev_end_min INTEGER;
    v_gap_minutes INTEGER;
    v_same_campus BOOLEAN;

    v_sessions JSONB := '[]'::JSONB;
    v_session_item JSONB;
    v_best_option JSONB;
    v_backup_options JSONB;
    v_best_total_min INTEGER;
    v_latest_departure_time TEXT;
    v_late_risk_warning BOOLEAN;
    v_required_minutes INTEGER;
    v_reason TEXT;
    v_nearby_candidate_count INTEGER;
    v_valid_options JSONB;
    v_walk_only_option JSONB;
BEGIN
    -- 1. Enforce authenticated caller via auth.uid()
    v_user_id := auth.uid();
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = '42501';
    END IF;

    -- 2. Validate day_of_week (1 = Monday .. 7 = Sunday)
    IF p_day_of_week IS NULL OR p_day_of_week < 1 OR p_day_of_week > 7 THEN
        RAISE EXCEPTION 'p_day_of_week must be an integer between 1 and 7'
            USING ERRCODE = '22023';
    END IF;

    -- 3. Load centralized routing constants
    SELECT * INTO v_cfg FROM public.get_routing_config() LIMIT 1;

    -- 4. Resolve and clamp buffer_minutes: param -> profiles.buffer_minutes -> 10, clamped to [5, 20]
    SELECT p.buffer_minutes
    INTO v_profile_buffer
    FROM public.profiles p
    WHERE p.id = v_user_id;

    v_effective_buffer := LEAST(
        v_cfg.max_buffer_minutes,
        GREATEST(
            v_cfg.min_buffer_minutes,
            COALESCE(p_buffer_minutes, v_profile_buffer, v_cfg.default_buffer_minutes)
        )
    );

    -- 5. Load default home origin from saved_places (RLS restricts to auth.uid())
    SELECT sp.id, sp.label, sp.address, sp.lat, sp.lng
    INTO v_home
    FROM public.saved_places sp
    WHERE sp.user_id = v_user_id
      AND sp.is_default = true
    LIMIT 1;

    v_has_home := FOUND;

    -- 6. Process each class session of the requested day ordered by start_time
    FOR v_class IN
        SELECT
            cs.id AS schedule_id,
            cs.subject_name,
            cs.day_of_week,
            cs.start_time,
            cs.end_time,
            cs.room,
            c.id AS campus_id,
            c.code AS campus_code,
            c.name AS campus_name,
            c.address AS campus_address,
            c.lat AS campus_lat,
            c.lng AS campus_lng,
            c.is_verified AS campus_is_verified
        FROM public.class_schedule cs
        JOIN public.campuses c ON c.id = cs.campus_id
        WHERE cs.user_id = v_user_id
          AND cs.day_of_week = p_day_of_week
        ORDER BY cs.start_time ASC, cs.end_time ASC, cs.id ASC
    LOOP
        v_best_option := NULL;
        v_backup_options := '[]'::JSONB;
        v_best_total_min := NULL;
        v_latest_departure_time := NULL;
        v_late_risk_warning := false;
        v_required_minutes := NULL;
        v_reason := NULL;
        v_same_campus := false;
        v_gap_minutes := NULL;

        v_class_start_min :=
            (EXTRACT(HOUR FROM v_class.start_time)::INTEGER * 60)
            + EXTRACT(MINUTE FROM v_class.start_time)::INTEGER;

        -- Determine origin: first class -> default home; subsequent -> previous class campus
        IF v_prev_campus_id IS NULL THEN
            v_origin_type := 'home';

            IF NOT v_has_home THEN
                v_session_item := jsonb_build_object(
                    'schedule_id', v_class.schedule_id,
                    'subject_name', v_class.subject_name,
                    'start_time', to_char(v_class.start_time, 'HH24:MI:SS'),
                    'end_time', to_char(v_class.end_time, 'HH24:MI:SS'),
                    'room', v_class.room,
                    'origin', NULL,
                    'destination_campus', jsonb_build_object(
                        'id', v_class.campus_id,
                        'code', v_class.campus_code,
                        'name', v_class.campus_name,
                        'address', v_class.campus_address,
                        'lat', v_class.campus_lat,
                        'lng', v_class.campus_lng,
                        'is_verified', v_class.campus_is_verified
                    ),
                    'same_campus', false,
                    'best_option', NULL,
                    'backup_options', '[]'::JSONB,
                    'latest_departure_time', NULL,
                    'late_risk_warning', false,
                    'gap_minutes', NULL,
                    'required_minutes', NULL,
                    'reason', 'no_default_home'
                );

                v_sessions := v_sessions || jsonb_build_array(v_session_item);

                v_prev_campus_id := v_class.campus_id;
                v_prev_campus_code := v_class.campus_code;
                v_prev_campus_name := v_class.campus_name;
                v_prev_campus_lat := v_class.campus_lat;
                v_prev_campus_lng := v_class.campus_lng;
                v_prev_campus_verified := v_class.campus_is_verified;
                v_prev_end_time := v_class.end_time;
                CONTINUE;
            END IF;

            v_origin_label := v_home.label;
            v_origin_lat := v_home.lat;
            v_origin_lng := v_home.lng;
            v_origin_is_verified := true;
        ELSE
            v_origin_type := 'previous_campus';
            v_origin_label := v_prev_campus_name;
            v_origin_lat := v_prev_campus_lat;
            v_origin_lng := v_prev_campus_lng;
            v_origin_is_verified := v_prev_campus_verified;

            v_prev_end_min :=
                (EXTRACT(HOUR FROM v_prev_end_time)::INTEGER * 60)
                + EXTRACT(MINUTE FROM v_prev_end_time)::INTEGER;
            v_gap_minutes := v_class_start_min - v_prev_end_min;

            IF v_prev_campus_id = v_class.campus_id THEN
                v_same_campus := true;
            END IF;
        END IF;

        -- Case A: Consecutive classes at the same campus -> walk only, no bus required
        IF v_same_campus THEN
            v_best_total_min := v_cfg.same_campus_walk_minutes;
            v_required_minutes := v_best_total_min;
            IF v_class_start_min - v_best_total_min >= 0 THEN
                v_latest_departure_time := to_char(
                    (TIME '00:00:00' + make_interval(mins => v_class_start_min - v_best_total_min)),
                    'HH24:MI:SS'
                );
            END IF;

            v_walk_only_option := jsonb_build_object(
                'mode', 'walk_only',
                'route_id', NULL,
                'route_code', NULL,
                'route_name', NULL,
                'source_note', NULL,
                'board_stop', NULL,
                'alight_stop', NULL,
                'walk_to_stop_minutes', 0,
                'wait_minutes', 0,
                'in_vehicle_minutes', 0,
                'walk_to_campus_minutes', v_cfg.same_campus_walk_minutes,
                'buffer_minutes', 0,
                'total_walk_minutes', v_cfg.same_campus_walk_minutes,
                'total_minutes', v_cfg.same_campus_walk_minutes,
                'is_sample_data', (NOT v_class.campus_is_verified)
            );

            v_best_option := v_walk_only_option;
            v_backup_options := '[]'::JSONB;
            v_late_risk_warning := false;
            v_reason := NULL;
        ELSE
            -- Case B: Direct bus route search (origin -> campus, max 800m walk at each end)
            WITH nearby_pairs AS (
                SELECT
                    br.id AS route_id,
                    br.route_code,
                    br.name AS route_name,
                    br.first_trip_time,
                    br.last_trip_time,
                    br.headway_minutes,
                    br.source_note,
                    bs_board.id AS board_stop_id,
                    bs_board.stop_order AS board_stop_order,
                    bs_board.name AS board_stop_name,
                    bs_board.lat AS board_stop_lat,
                    bs_board.lng AS board_stop_lng,
                    bs_board.is_verified AS board_stop_verified,
                    bs_alight.id AS alight_stop_id,
                    bs_alight.stop_order AS alight_stop_order,
                    bs_alight.name AS alight_stop_name,
                    bs_alight.lat AS alight_stop_lat,
                    bs_alight.lng AS alight_stop_lng,
                    bs_alight.is_verified AS alight_stop_verified,
                    public.haversine_distance_meters(
                        v_origin_lat, v_origin_lng, bs_board.lat, bs_board.lng
                    ) AS walk_to_stop_meters,
                    public.haversine_distance_meters(
                        bs_alight.lat, bs_alight.lng, v_class.campus_lat, v_class.campus_lng
                    ) AS walk_to_campus_meters
                FROM public.bus_routes br
                JOIN public.bus_stops bs_board
                    ON bs_board.route_id = br.id
                JOIN public.bus_stops bs_alight
                    ON bs_alight.route_id = br.id
                   AND bs_board.stop_order < bs_alight.stop_order
                WHERE public.haversine_distance_meters(
                          v_origin_lat, v_origin_lng, bs_board.lat, bs_board.lng
                      ) <= v_cfg.max_walk_to_stop_meters
                  AND public.haversine_distance_meters(
                          bs_alight.lat, bs_alight.lng, v_class.campus_lat, v_class.campus_lng
                      ) <= v_cfg.max_walk_to_campus_meters
            ),
            scored_pairs AS (
                SELECT
                    np.*,
                    GREATEST(
                        0,
                        CEIL(
                            ((np.walk_to_stop_meters * v_cfg.detour_factor) / 1000.0)
                            / v_cfg.walk_speed_kmh * 60.0
                        )::INTEGER
                    ) AS walk_to_stop_minutes,
                    CEIL(np.headway_minutes / 2.0)::INTEGER AS wait_minutes,
                    GREATEST(
                        1,
                        CEIL(
                            ((
                                COALESCE((
                                    SELECT SUM(
                                        public.haversine_distance_meters(
                                            s1.lat, s1.lng, s2.lat, s2.lng
                                        )
                                    )
                                    FROM public.bus_stops s1
                                    JOIN public.bus_stops s2
                                      ON s2.route_id = s1.route_id
                                     AND s2.stop_order = (
                                         SELECT MIN(s3.stop_order)
                                         FROM public.bus_stops s3
                                         WHERE s3.route_id = s1.route_id
                                           AND s3.stop_order > s1.stop_order
                                     )
                                    WHERE s1.route_id = np.route_id
                                      AND s1.stop_order >= np.board_stop_order
                                      AND s2.stop_order <= np.alight_stop_order
                                ), 0.0) * v_cfg.detour_factor
                            ) / 1000.0) / v_cfg.bus_speed_kmh * 60.0
                        )::INTEGER
                    ) AS in_vehicle_minutes,
                    GREATEST(
                        0,
                        CEIL(
                            ((np.walk_to_campus_meters * v_cfg.detour_factor) / 1000.0)
                            / v_cfg.walk_speed_kmh * 60.0
                        )::INTEGER
                    ) AS walk_to_campus_minutes,
                    (
                        (EXTRACT(HOUR FROM np.first_trip_time)::INTEGER * 60)
                        + EXTRACT(MINUTE FROM np.first_trip_time)::INTEGER
                    ) AS first_trip_min,
                    (
                        (EXTRACT(HOUR FROM np.last_trip_time)::INTEGER * 60)
                        + EXTRACT(MINUTE FROM np.last_trip_time)::INTEGER
                    ) AS last_trip_min
                FROM nearby_pairs np
            ),
            totals AS (
                SELECT
                    sp.*,
                    (sp.walk_to_stop_minutes + sp.walk_to_campus_minutes) AS total_walk_minutes,
                    (
                        sp.walk_to_stop_minutes
                        + sp.wait_minutes
                        + sp.in_vehicle_minutes
                        + sp.walk_to_campus_minutes
                        + v_effective_buffer
                    ) AS total_minutes,
                    (
                        v_class_start_min
                        - (
                            sp.walk_to_stop_minutes
                            + sp.wait_minutes
                            + sp.in_vehicle_minutes
                            + sp.walk_to_campus_minutes
                            + v_effective_buffer
                        )
                        + sp.walk_to_stop_minutes
                    ) AS est_board_min
                FROM scored_pairs sp
            ),
            operating_filtered AS (
                SELECT
                    t.*,
                    ROW_NUMBER() OVER (
                        PARTITION BY t.route_id
                        ORDER BY
                            t.total_minutes ASC,
                            t.total_walk_minutes ASC,
                            (t.walk_to_stop_meters + t.walk_to_campus_meters) ASC,
                            t.board_stop_order ASC
                    ) AS pair_rank
                FROM totals t
                WHERE t.est_board_min >= t.first_trip_min
                  AND t.est_board_min <= t.last_trip_min
                  AND (v_class_start_min - t.total_minutes) >= 0
            ),
            ranked_routes AS (
                SELECT
                    ofp.*,
                    ROW_NUMBER() OVER (
                        ORDER BY
                            ofp.total_minutes ASC,
                            ofp.total_walk_minutes ASC,
                            (ofp.walk_to_stop_meters + ofp.walk_to_campus_meters) ASC,
                            ofp.route_code ASC
                    ) AS route_rank
                FROM operating_filtered ofp
                WHERE ofp.pair_rank = 1
            )
            SELECT
                (SELECT COUNT(*) FROM nearby_pairs),
                COALESCE(
                    (
                        SELECT jsonb_agg(
                            jsonb_build_object(
                                'mode', 'bus',
                                'route_id', rr.route_id,
                                'route_code', rr.route_code,
                                'route_name', rr.route_name,
                                'source_note', rr.source_note,
                                'board_stop', jsonb_build_object(
                                    'id', rr.board_stop_id,
                                    'stop_order', rr.board_stop_order,
                                    'name', rr.board_stop_name,
                                    'lat', rr.board_stop_lat,
                                    'lng', rr.board_stop_lng,
                                    'distance_meters', ROUND(rr.walk_to_stop_meters::NUMERIC, 1),
                                    'is_verified', rr.board_stop_verified
                                ),
                                'alight_stop', jsonb_build_object(
                                    'id', rr.alight_stop_id,
                                    'stop_order', rr.alight_stop_order,
                                    'name', rr.alight_stop_name,
                                    'lat', rr.alight_stop_lat,
                                    'lng', rr.alight_stop_lng,
                                    'distance_meters', ROUND(rr.walk_to_campus_meters::NUMERIC, 1),
                                    'is_verified', rr.alight_stop_verified
                                ),
                                'walk_to_stop_minutes', rr.walk_to_stop_minutes,
                                'wait_minutes', rr.wait_minutes,
                                'in_vehicle_minutes', rr.in_vehicle_minutes,
                                'walk_to_campus_minutes', rr.walk_to_campus_minutes,
                                'buffer_minutes', v_effective_buffer,
                                'total_walk_minutes', rr.total_walk_minutes,
                                'total_minutes', rr.total_minutes,
                                'is_sample_data', (
                                    NOT rr.board_stop_verified
                                    OR NOT rr.alight_stop_verified
                                    OR NOT v_class.campus_is_verified
                                    OR NOT v_origin_is_verified
                                )
                            )
                            ORDER BY rr.route_rank ASC
                        )
                        FROM ranked_routes rr
                        WHERE rr.route_rank <= 3
                    ),
                    '[]'::JSONB
                )
            INTO v_nearby_candidate_count, v_valid_options;

            IF jsonb_array_length(v_valid_options) > 0 THEN
                v_best_option := v_valid_options -> 0;
                v_best_total_min := (v_best_option ->> 'total_minutes')::INTEGER;
                v_required_minutes := v_best_total_min;

                IF jsonb_array_length(v_valid_options) > 1 THEN
                    SELECT COALESCE(jsonb_agg(elem), '[]'::JSONB)
                    INTO v_backup_options
                    FROM (
                        SELECT elem
                        FROM jsonb_array_elements(v_valid_options) WITH ORDINALITY AS t(elem, ord)
                        WHERE ord > 1
                        ORDER BY ord ASC
                    ) sub;
                END IF;

                IF v_class_start_min - v_best_total_min >= 0 THEN
                    v_latest_departure_time := to_char(
                        (TIME '00:00:00' + make_interval(mins => v_class_start_min - v_best_total_min)),
                        'HH24:MI:SS'
                    );
                END IF;

                -- Late risk warning applies when transferring between two different campuses
                IF v_origin_type = 'previous_campus' THEN
                    v_late_risk_warning := (v_gap_minutes < v_required_minutes);
                ELSE
                    v_late_risk_warning := false;
                END IF;
            ELSE
                v_best_option := NULL;
                v_backup_options := '[]'::JSONB;
                v_latest_departure_time := NULL;
                v_required_minutes := NULL;

                IF v_nearby_candidate_count > 0 THEN
                    v_reason := 'outside_operating_hours';
                ELSE
                    v_reason := 'no_route_found';
                END IF;

                -- Unable to find a direct bus between two different campuses also signals late risk
                IF v_origin_type = 'previous_campus' THEN
                    v_late_risk_warning := true;
                ELSE
                    v_late_risk_warning := false;
                END IF;
            END IF;
        END IF;

        v_session_item := jsonb_build_object(
            'schedule_id', v_class.schedule_id,
            'subject_name', v_class.subject_name,
            'start_time', to_char(v_class.start_time, 'HH24:MI:SS'),
            'end_time', to_char(v_class.end_time, 'HH24:MI:SS'),
            'room', v_class.room,
            'origin', jsonb_build_object(
                'type', v_origin_type,
                'label', v_origin_label,
                'lat', v_origin_lat,
                'lng', v_origin_lng,
                'is_verified', v_origin_is_verified
            ),
            'destination_campus', jsonb_build_object(
                'id', v_class.campus_id,
                'code', v_class.campus_code,
                'name', v_class.campus_name,
                'address', v_class.campus_address,
                'lat', v_class.campus_lat,
                'lng', v_class.campus_lng,
                'is_verified', v_class.campus_is_verified
            ),
            'same_campus', v_same_campus,
            'best_option', v_best_option,
            'backup_options', v_backup_options,
            'latest_departure_time', v_latest_departure_time,
            'late_risk_warning', v_late_risk_warning,
            'gap_minutes', v_gap_minutes,
            'required_minutes', v_required_minutes,
            'reason', v_reason
        );

        v_sessions := v_sessions || jsonb_build_array(v_session_item);

        -- Advance previous class state
        v_prev_campus_id := v_class.campus_id;
        v_prev_campus_code := v_class.campus_code;
        v_prev_campus_name := v_class.campus_name;
        v_prev_campus_lat := v_class.campus_lat;
        v_prev_campus_lng := v_class.campus_lng;
        v_prev_campus_verified := v_class.campus_is_verified;
        v_prev_end_time := v_class.end_time;
    END LOOP;

    RETURN jsonb_build_object(
        'day_of_week', p_day_of_week,
        'timezone', v_cfg.app_timezone,
        'effective_buffer_minutes', v_effective_buffer,
        'has_default_home', v_has_home,
        'direct_routes_only', true,
        'sessions', v_sessions
    );
END;
$$;

COMMENT ON FUNCTION public.recommend_routes(INTEGER, INTEGER) IS
    'Computes optimal direct bus routes, latest departure times, backup options, and late-risk warnings for the authenticated student on a given day_of_week (1-7).';

-- Allow only authenticated role to execute recommend_routes
REVOKE ALL ON FUNCTION public.recommend_routes(INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recommend_routes(INTEGER, INTEGER) TO authenticated;

-- Utility functions needed by SECURITY INVOKER callers
REVOKE ALL ON FUNCTION public.get_routing_config() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_routing_config() TO authenticated;

REVOKE ALL ON FUNCTION public.haversine_distance_meters(DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.haversine_distance_meters(DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION) TO authenticated;
