package com.nextgenminds.hutechbusmate;

import com.google.gson.Gson;
import com.nextgenminds.hutechbusmate.data.model.RecommendationModels;
import com.nextgenminds.hutechbusmate.util.TimeUtils;

import org.junit.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

/**
 * Unit tests verifying Android Gson DTO deserialization against the canonical
 * JSON fixtures in /docs/fixtures/ (derived from /docs/api.md v1) and TimeUtils rules.
 */
public class RecommendRoutesDtoTest {

    private final Gson gson = new Gson();

    private String readCanonicalFixture(String fileName) throws IOException {
        Path fromAppModule = Paths.get("..", "..", "docs", "fixtures", fileName);
        if (Files.exists(fromAppModule)) {
            return new String(Files.readAllBytes(fromAppModule), StandardCharsets.UTF_8);
        }
        Path fromAndroidRoot = Paths.get("..", "docs", "fixtures", fileName);
        return new String(Files.readAllBytes(fromAndroidRoot), StandardCharsets.UTF_8);
    }

    @Test
    public void parsesWithRoutesFixtureAndBackupOptions() throws Exception {
        String json = readCanonicalFixture("recommend_with_routes.json");
        RecommendationModels.RecommendRoutesResponse resp =
                gson.fromJson(json, RecommendationModels.RecommendRoutesResponse.class);

        assertEquals(1, resp.dayOfWeek);
        assertEquals("Asia/Ho_Chi_Minh", resp.timezone);
        assertEquals(10, resp.effectiveBufferMinutes);
        assertTrue(resp.hasDefaultHome);
        assertTrue(resp.directRoutesOnly);
        assertEquals(1, resp.sessions.size());

        RecommendationModels.SessionRecommendationDto s = resp.sessions.get(0);
        assertFalse(s.sameCampus);
        assertFalse(s.lateRiskWarning);
        assertNull(s.reason);
        assertEquals("07:25:00", s.latestDepartureTime);
        assertNotNull(s.bestOption);
        assertEquals("bus", s.bestOption.mode);
        assertEquals("MAU-01", s.bestOption.routeCode);
        assertTrue(s.bestOption.isSampleData);
        assertEquals(65, s.bestOption.totalMinutes);
        assertEquals(2, s.backupOptions.size());
        assertEquals("MAU-03", s.backupOptions.get(0).routeCode);
        assertEquals("MAU-02", s.backupOptions.get(1).routeCode);
    }

    @Test
    public void parsesSameCampusFixtureAsWalkOnly() throws Exception {
        String json = readCanonicalFixture("recommend_same_campus.json");
        RecommendationModels.RecommendRoutesResponse resp =
                gson.fromJson(json, RecommendationModels.RecommendRoutesResponse.class);

        assertEquals(2, resp.sessions.size());
        RecommendationModels.SessionRecommendationDto second = resp.sessions.get(1);
        assertTrue(second.sameCampus);
        assertFalse(second.lateRiskWarning);
        assertNotNull(second.bestOption);
        assertEquals("walk_only", second.bestOption.mode);
        assertEquals(5, second.bestOption.totalMinutes);
        assertTrue(second.backupOptions.isEmpty());
    }

    @Test
    public void parsesLateRiskAndNoDirectBusSessions() throws Exception {
        String json = readCanonicalFixture("recommend_late_risk_warning.json");
        RecommendationModels.RecommendRoutesResponse resp =
                gson.fromJson(json, RecommendationModels.RecommendRoutesResponse.class);

        assertEquals(3, resp.sessions.size());

        RecommendationModels.SessionRecommendationDto tightTransfer = resp.sessions.get(1);
        assertTrue(tightTransfer.lateRiskWarning);
        assertEquals(Integer.valueOf(15), tightTransfer.gapMinutes);
        assertEquals(Integer.valueOf(65), tightTransfer.requiredMinutes);

        RecommendationModels.SessionRecommendationDto noDirectBus = resp.sessions.get(2);
        assertTrue(noDirectBus.lateRiskWarning);
        assertNull(noDirectBus.bestOption);
        assertNull(noDirectBus.requiredMinutes);
        assertEquals("outside_operating_hours", noDirectBus.reason);
    }

    @Test
    public void parsesEmptyReasonFixturesWithoutErrors() throws Exception {
        RecommendationModels.RecommendRoutesResponse outside = gson.fromJson(
                readCanonicalFixture("recommend_outside_operating_hours.json"),
                RecommendationModels.RecommendRoutesResponse.class
        );
        assertNull(outside.sessions.get(0).bestOption);
        assertEquals("outside_operating_hours", outside.sessions.get(0).reason);

        RecommendationModels.RecommendRoutesResponse noRoute = gson.fromJson(
                readCanonicalFixture("recommend_no_route_found.json"),
                RecommendationModels.RecommendRoutesResponse.class
        );
        assertNull(noRoute.sessions.get(0).bestOption);
        assertEquals("no_route_found", noRoute.sessions.get(0).reason);

        RecommendationModels.RecommendRoutesResponse noHome = gson.fromJson(
                readCanonicalFixture("recommend_no_default_home.json"),
                RecommendationModels.RecommendRoutesResponse.class
        );
        assertFalse(noHome.hasDefaultHome);
        assertNull(noHome.sessions.get(0).origin);
        assertEquals("no_default_home", noHome.sessions.get(0).reason);
    }

    @Test
    public void clampsBufferMinutesAndFormatsPostgresTime() {
        assertEquals(5, TimeUtils.clampBufferMinutes(1));
        assertEquals(10, TimeUtils.clampBufferMinutes(10));
        assertEquals(20, TimeUtils.clampBufferMinutes(40));
        assertEquals("07:25", TimeUtils.formatHHMM("07:25:00"));
        assertEquals("08:30:00", TimeUtils.toPostgresTime("08:30"));
        assertEquals("--:--", TimeUtils.formatHHMM(null));
    }
}
