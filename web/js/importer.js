import { parseTimeToMinutes, toPostgresTime } from './utils.js';

/**
 * Strips leading UTF-8 BOM if present.
 */
export function stripBom(text) {
  if (typeof text !== 'string') return '';
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * Computes a deterministic deduplication fingerprint for a class schedule entry.
 * Prevents duplicate entries across re-imports and double-submits.
 */
export function makeScheduleKey(item) {
  const subject = String(item.subject_name || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
  const day = Number(item.day_of_week);
  const start = toPostgresTime(item.start_time) || String(item.start_time || '').trim();
  const end = toPostgresTime(item.end_time) || String(item.end_time || '').trim();
  const campusId = String(item.campus_id || '').trim().toLowerCase();
  return `${subject}|${day}|${start}|${end}|${campusId}`;
}

/**
 * RFC 4180 compliant CSV parser supporting UTF-8 BOM, Vietnamese text,
 * quoted fields containing commas, escaped quotes (""), and CRLF/LF newlines.
 * Returns array of { lineNumber, cells }.
 */
export function parseCsvRows(rawText) {
  const text = stripBom(rawText);
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  let lineNumber = 1;
  let rowStartLine = 1;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        if (ch === '\n') lineNumber++;
        cell += ch;
      }
      continue;
    }

    if (ch === '"' && cell.length === 0) {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      rows.push({ lineNumber: rowStartLine, cells: row });
      row = [];
      cell = '';
      i++;
      lineNumber++;
      rowStartLine = lineNumber;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push({ lineNumber: rowStartLine, cells: row });
      row = [];
      cell = '';
      lineNumber++;
      rowStartLine = lineNumber;
    } else {
      cell += ch;
    }
  }

  if (inQuotes) {
    throw new Error(`CSV không hợp lệ: thiếu dấu ngoặc kép đóng ở dòng ${rowStartLine}.`);
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push({ lineNumber: rowStartLine, cells: row });
  }

  // Filter out completely blank lines
  return rows.filter((r) => r.cells.some((c) => c.trim() !== ''));
}

const REQUIRED_COLUMNS = ['subject_name', 'day_of_week', 'start_time', 'end_time', 'campus_code'];

/**
 * Parses and validates either a CSV or JSON timetable file against valid campuses
 * and the user's existing schedule.
 *
 * Returns:
 * {
 *   format: 'csv' | 'json',
 *   rows: Array<{ lineNumber, raw, normalized, status, errors }>,
 *   validNewItems: Array<normalized>,
 *   counts: { total, validNew, duplicates, errors },
 *   fatalError: string | null
 * }
 */
export function parseAndValidateTimetableFile(fileName, rawText, campuses, existingSchedule = []) {
  const lowerName = String(fileName || '').toLowerCase();
  const cleanText = stripBom(rawText).trim();
  const format = lowerName.endsWith('.json') || cleanText.startsWith('[') || cleanText.startsWith('{')
    ? 'json'
    : 'csv';

  const campusByCode = new Map(
    (campuses || []).map((c) => [String(c.code || '').trim().toUpperCase(), c])
  );
  const validCodesText = Array.from(campusByCode.keys()).join(', ');

  const existingKeys = new Set((existingSchedule || []).map(makeScheduleKey));
  const seenInFile = new Map();

  let rawEntries = [];

  try {
    if (!cleanText) {
      return emptyFatalResult(format, 'Tệp trống, không có dữ liệu thời khóa biểu.');
    }

    if (format === 'json') {
      const parsed = JSON.parse(cleanText);
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.sessions)
          ? parsed.sessions
          : Array.isArray(parsed?.schedule)
            ? parsed.schedule
            : null;
      if (!list) {
        return emptyFatalResult(
          format,
          'JSON phải là một mảng các buổi học (ví dụ: [{"subject_name": ..., "day_of_week": 2, ...}]).'
        );
      }
      rawEntries = list.map((obj, idx) => ({
        lineNumber: idx + 1,
        record: obj && typeof obj === 'object' ? obj : {}
      }));
    } else {
      const parsedRows = parseCsvRows(rawText);
      if (parsedRows.length < 2) {
        return emptyFatalResult(format, 'CSV cần ít nhất 1 dòng tiêu đề và 1 dòng dữ liệu buổi học.');
      }

      const headers = parsedRows[0].cells.map((h) => h.trim().toLowerCase());
      const missingHeaders = REQUIRED_COLUMNS.filter((col) => !headers.includes(col));
      if (missingHeaders.length > 0) {
        return emptyFatalResult(
          format,
          `Thiếu cột bắt buộc trong dòng tiêu đề CSV: ${missingHeaders.join(', ')}.`
        );
      }

      rawEntries = parsedRows.slice(1).map((r) => {
        const record = {};
        headers.forEach((h, idx) => {
          record[h] = (r.cells[idx] ?? '').trim();
        });
        return { lineNumber: r.lineNumber, record };
      });
    }
  } catch (err) {
    return emptyFatalResult(format, `Không thể đọc tệp ${format.toUpperCase()}: ${err.message}`);
  }

  const rows = [];
  const validNewItems = [];
  let duplicateCount = 0;
  let errorCount = 0;

  for (const { lineNumber, record } of rawEntries) {
    const errors = [];

    const subjectName = String(record.subject_name ?? '').trim();
    if (!subjectName) {
      errors.push('Thiếu tên môn học (subject_name).');
    }

    const dayRaw = record.day_of_week;
    const dayNum = Number(dayRaw);
    if (
      dayRaw === '' ||
      dayRaw === null ||
      dayRaw === undefined ||
      !Number.isInteger(dayNum) ||
      dayNum < 1 ||
      dayNum > 7
    ) {
      errors.push('Thứ trong tuần (day_of_week) phải là số nguyên ISO từ 1 (Thứ 2) đến 7 (Chủ nhật).');
    }

    const startRaw = String(record.start_time ?? '').trim();
    const endRaw = String(record.end_time ?? '').trim();
    const startMin = parseTimeToMinutes(startRaw);
    const endMin = parseTimeToMinutes(endRaw);
    if (startMin === null) {
      errors.push('Giờ bắt đầu (start_time) không hợp lệ (dùng định dạng HH:mm, ví dụ 07:30).');
    }
    if (endMin === null) {
      errors.push('Giờ kết thúc (end_time) không hợp lệ (dùng định dạng HH:mm, ví dụ 09:30).');
    }
    if (startMin !== null && endMin !== null && startMin >= endMin) {
      errors.push('Giờ bắt đầu phải sớm hơn giờ kết thúc.');
    }

    const campusCodeRaw = String(record.campus_code ?? '').trim().toUpperCase();
    const matchedCampus = campusByCode.get(campusCodeRaw);
    if (!campusCodeRaw) {
      errors.push('Thiếu mã cơ sở (campus_code).');
    } else if (!matchedCampus) {
      errors.push(`Mã cơ sở "${campusCodeRaw}" không hợp lệ (hợp lệ: ${validCodesText}).`);
    }

    const room = String(record.room ?? '').trim();

    if (errors.length > 0) {
      errorCount++;
      rows.push({
        lineNumber,
        raw: {
          subject_name: subjectName || '(Trống)',
          day_of_week: dayRaw ?? '',
          start_time: startRaw,
          end_time: endRaw,
          campus_code: campusCodeRaw || '(Trống)',
          room
        },
        normalized: null,
        status: 'error',
        errors
      });
      continue;
    }

    const normalized = {
      subject_name: subjectName,
      day_of_week: dayNum,
      start_time: toPostgresTime(startRaw),
      end_time: toPostgresTime(endRaw),
      campus_id: matchedCampus.id,
      campus_code: matchedCampus.code,
      campus_name: matchedCampus.name,
      room
    };

    const key = makeScheduleKey(normalized);

    if (seenInFile.has(key)) {
      duplicateCount++;
      const firstLine = seenInFile.get(key);
      rows.push({
        lineNumber,
        raw: normalized,
        normalized,
        status: 'duplicate_in_file',
        errors: [`Trùng lặp với dòng ${firstLine} trong cùng tệp — sẽ tự bỏ qua.`]
      });
      continue;
    }

    seenInFile.set(key, lineNumber);

    if (existingKeys.has(key)) {
      duplicateCount++;
      rows.push({
        lineNumber,
        raw: normalized,
        normalized,
        status: 'duplicate_existing',
        errors: ['Buổi học này đã tồn tại trong thời khóa biểu — sẽ tự bỏ qua để tránh nhân đôi.']
      });
      continue;
    }

    validNewItems.push(normalized);
    rows.push({
      lineNumber,
      raw: normalized,
      normalized,
      status: 'valid',
      errors: []
    });
  }

  return {
    format,
    rows,
    validNewItems,
    counts: {
      total: rows.length,
      validNew: validNewItems.length,
      duplicates: duplicateCount,
      errors: errorCount
    },
    fatalError: null
  };
}

function emptyFatalResult(format, message) {
  return {
    format,
    rows: [],
    validNewItems: [],
    counts: { total: 0, validNew: 0, duplicates: 0, errors: 1 },
    fatalError: message
  };
}
