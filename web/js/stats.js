/**
 * Weekly estimated time-savings calculator for HUTECH BusMate.
 *
 * Rules:
 * - Compare best_option.total_minutes with the fastest backup option for the same trip.
 * - If faster: "Nhanh hơn X phút so với tuyến dự phòng nhanh nhất".
 * - If equal: "0 phút".
 * - If no comparable backup exists (walk_only, no route, or 0 backups): "Chưa đủ dữ liệu".
 * - Weekly total counts each unique session (by schedule_id) at most once and reports
 *   how many sessions had comparable data.
 * - Preserves isSampleData = true when results rely on MAU-01..MAU-06 or unverified data.
 */

const SAMPLE_ROUTE_RE = /^MAU-0[1-6]$/i;

function isOptionSampleData(option, session) {
  if (option?.is_sample_data === true) return true;
  if (option?.route_code && SAMPLE_ROUTE_RE.test(String(option.route_code).trim())) return true;
  if (option?.board_stop?.is_verified === false) return true;
  if (option?.alight_stop?.is_verified === false) return true;
  if (session?.destination_campus?.is_verified === false) return true;
  if (session?.origin?.is_verified === false) return true;
  return false;
}

/**
 * Computes estimated time saved for a single session recommendation.
 */
export function computeSessionSaving(session) {
  const best = session?.best_option;
  const backups = Array.isArray(session?.backup_options)
    ? session.backup_options.filter((b) => b && b.mode === 'bus' && Number.isFinite(b.total_minutes))
    : [];

  if (!best || best.mode !== 'bus' || !Number.isFinite(best.total_minutes) || backups.length === 0) {
    return {
      comparable: false,
      savedMinutes: null,
      fastestBackupCode: null,
      fastestBackupMinutes: null,
      bestMinutes: Number.isFinite(best?.total_minutes) ? best.total_minutes : null,
      label: 'Chưa đủ dữ liệu',
      isSampleData: isOptionSampleData(best, session)
    };
  }

  let fastestBackup = backups[0];
  for (let i = 1; i < backups.length; i++) {
    if (backups[i].total_minutes < fastestBackup.total_minutes) {
      fastestBackup = backups[i];
    }
  }

  const diff = Math.max(0, Math.round(fastestBackup.total_minutes - best.total_minutes));
  const sample = isOptionSampleData(best, session) || isOptionSampleData(fastestBackup, session);

  const label =
    diff > 0
      ? `Nhanh hơn ${diff} phút so với tuyến dự phòng nhanh nhất`
      : '0 phút so với tuyến dự phòng nhanh nhất';

  return {
    comparable: true,
    savedMinutes: diff,
    fastestBackupCode: fastestBackup.route_code || null,
    fastestBackupMinutes: fastestBackup.total_minutes,
    bestMinutes: best.total_minutes,
    label,
    isSampleData: sample
  };
}

/**
 * Aggregates estimated weekly savings across all day recommendation payloads.
 * Counts each unique schedule_id strictly once.
 */
export function computeWeeklySavings(dayPayloads) {
  const seenSessionIds = new Set();
  let totalSessions = 0;
  let comparableSessions = 0;
  let totalSavedMinutes = 0;
  let isSampleData = false;
  const items = [];

  for (const payload of dayPayloads || []) {
    const dayOfWeek = payload?.day_of_week ?? null;
    for (const session of payload?.sessions || []) {
      const dedupId =
        session?.schedule_id ||
        `${dayOfWeek}|${session?.subject_name}|${session?.start_time}|${session?.end_time}`;
      if (seenSessionIds.has(dedupId)) {
        continue;
      }
      seenSessionIds.add(dedupId);

      totalSessions++;
      const saving = computeSessionSaving(session);
      if (saving.isSampleData) {
        isSampleData = true;
      }
      if (saving.comparable) {
        comparableSessions++;
        totalSavedMinutes += saving.savedMinutes;
      }

      items.push({
        scheduleId: dedupId,
        dayOfWeek,
        subjectName: session.subject_name,
        startTime: session.start_time,
        bestRouteCode: session.best_option?.route_code || null,
        ...saving
      });
    }
  }

  return {
    totalSessions,
    comparableSessions,
    totalSavedMinutes,
    isSampleData,
    summaryLabel:
      comparableSessions > 0
        ? `${totalSavedMinutes} phút / tuần`
        : 'Chưa đủ dữ liệu',
    items
  };
}
