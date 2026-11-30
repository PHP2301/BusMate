import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { makeScheduleKey, parseAndValidateTimetableFile, parseCsvRows, stripBom } from '../js/importer.js';
import { computeSessionSaving, computeWeeklySavings } from '../js/stats.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WEB_DIR = path.resolve(__dirname, '..');

const CAMPUSES = JSON.parse(
  fs.readFileSync(path.join(WEB_DIR, 'fixtures', 'campuses.json'), 'utf8')
);

describe('Timetable CSV/JSON Importer (BOM, Vietnamese, Quoted Commas, Validation & Dedup)', () => {
  it('01. Parses sample CSV with UTF-8 BOM, Vietnamese text and subject containing commas', () => {
    const csvPath = path.join(WEB_DIR, 'samples', 'lich-hoc-mau.csv');
    const rawBuf = fs.readFileSync(csvPath);
    assert.equal(rawBuf[0], 0xef, 'Sample CSV should include UTF-8 BOM');

    const rawText = rawBuf.toString('utf8');
    const result = parseAndValidateTimetableFile('lich-hoc-mau.csv', rawText, CAMPUSES, []);
    assert.equal(result.fatalError, null);
    assert.equal(result.counts.total, 5);
    assert.equal(result.counts.validNew, 5);
    assert.equal(result.counts.errors, 0);
    assert.equal(result.counts.duplicates, 0);
    assert.equal(
      result.validNewItems[0].subject_name,
      'Phân tích, thiết kế hệ thống thông tin'
    );
    assert.equal(result.validNewItems[0].campus_code, 'THUDUC_E');
    assert.equal(result.validNewItems[0].start_time, '07:30:00');
  });

  it('02. Parses sample JSON (including UTF-8 BOM) cleanly', () => {
    const jsonText =
      '\uFEFF' + fs.readFileSync(path.join(WEB_DIR, 'samples', 'lich-hoc-mau.json'), 'utf8');
    const result = parseAndValidateTimetableFile('lich-hoc-mau.json', jsonText, CAMPUSES, []);
    assert.equal(result.fatalError, null);
    assert.equal(result.counts.total, 5);
    assert.equal(result.counts.validNew, 5);
    assert.equal(result.counts.errors, 0);
  });

  it('03. Reports line-by-line errors for invalid campus_code, day_of_week, missing fields, and start >= end', () => {
    const badCsv = [
      'subject_name,day_of_week,start_time,end_time,campus_code,room',
      '"Môn sai cơ sở",2,07:30,09:30,KHONG_TON_TAI,A-01',
      '"Môn sai giờ",3,10:00,09:00,SAIGON,A-02',
      '"Môn sai thứ",8,08:00,10:00,UVK,U-01',
      ',4,08:00,10:00,DBP_D,D-01',
      '"Môn hợp lệ, có phẩy",5,08:00,10:00,HITECH_R,R-01'
    ].join('\r\n');

    const res = parseAndValidateTimetableFile('bad.csv', badCsv, CAMPUSES, []);
    assert.equal(res.fatalError, null);
    assert.equal(res.counts.total, 5);
    assert.equal(res.counts.errors, 4);
    assert.equal(res.counts.validNew, 1);

    assert.equal(res.rows[0].lineNumber, 2);
    assert.equal(res.rows[0].status, 'error');
    assert.match(res.rows[0].errors[0], /KHONG_TON_TAI/);

    assert.equal(res.rows[1].lineNumber, 3);
    assert.match(res.rows[1].errors[0], /sớm hơn/);

    assert.equal(res.rows[2].lineNumber, 4);
    assert.match(res.rows[2].errors[0], /1 .* 7/);

    assert.equal(res.rows[3].lineNumber, 5);
    assert.match(res.rows[3].errors[0], /Thiếu tên môn/);

    assert.equal(res.rows[4].status, 'valid');
    assert.equal(res.rows[4].normalized.subject_name, 'Môn hợp lệ, có phẩy');
  });

  it('04. Deduplicates intra-file duplicates AND existing schedule entries on re-import', () => {
    const csv = [
      'subject_name,day_of_week,start_time,end_time,campus_code,room',
      '"Cơ sở dữ liệu",2,07:30,09:30,SAIGON,A-01',
      '"Cơ sở dữ liệu",2,07:30,09:30,SAIGON,A-01',
      '"Trí tuệ nhân tạo",2,13:00,15:00,THUDUC_E,E1-02'
    ].join('\n');

    // First import: line 3 duplicates line 2 inside file
    const first = parseAndValidateTimetableFile('dup.csv', csv, CAMPUSES, []);
    assert.equal(first.counts.validNew, 2);
    assert.equal(first.counts.duplicates, 1);
    assert.equal(first.rows[1].status, 'duplicate_in_file');

    // Re-importing the same file after saving yields 0 new items
    const second = parseAndValidateTimetableFile('dup.csv', csv, CAMPUSES, first.validNewItems);
    assert.equal(second.counts.validNew, 0);
    assert.equal(second.counts.duplicates, 3);
    assert.equal(second.rows[0].status, 'duplicate_existing');
  });

  it('05. Handles stripBom, escaped CSV quotes, and canonical schedule keys', () => {
    assert.equal(stripBom('\uFEFFabc'), 'abc');
    const parsed = parseCsvRows('\uFEFFa,b\n"Hello ""HUTECH"", VN",2');
    assert.equal(parsed[1].cells[0], 'Hello "HUTECH", VN');

    const k1 = makeScheduleKey({
      subject_name: '  Lập trình   Web ',
      day_of_week: 2,
      start_time: '07:30',
      end_time: '09:30',
      campus_id: 'C1'
    });
    const k2 = makeScheduleKey({
      subject_name: 'lập trình web',
      day_of_week: 2,
      start_time: '07:30:00',
      end_time: '09:30:00',
      campus_id: 'c1'
    });
    assert.equal(k1, k2);
  });
});

describe('Weekly Estimated Time Savings Calculator', () => {
  it('06. Computes positive saving, zero tie, and insufficient data accurately with sample flag', () => {
    const withRoutes = JSON.parse(
      fs.readFileSync(path.join(WEB_DIR, 'fixtures', 'recommend_with_routes.json'), 'utf8')
    );
    const s1 = computeSessionSaving(withRoutes.sessions[0]);
    // MAU-01 = 65 min vs fastest backup MAU-03 = 71 min -> faster by 6 min
    assert.equal(s1.comparable, true);
    assert.equal(s1.savedMinutes, 6);
    assert.equal(s1.label, 'Nhanh hơn 6 phút so với tuyến dự phòng nhanh nhất');
    assert.equal(s1.isSampleData, true);

    // Equal backup time -> 0 phút
    const tieSession = structuredClone(withRoutes.sessions[0]);
    tieSession.backup_options[0].total_minutes = 65;
    const sTie = computeSessionSaving(tieSession);
    assert.equal(sTie.comparable, true);
    assert.equal(sTie.savedMinutes, 0);
    assert.match(sTie.label, /^0 phút/);

    // Missing backup -> Chưa đủ dữ liệu
    const noBackupSession = structuredClone(withRoutes.sessions[0]);
    noBackupSession.backup_options = [];
    const sMissing = computeSessionSaving(noBackupSession);
    assert.equal(sMissing.comparable, false);
    assert.equal(sMissing.savedMinutes, null);
    assert.equal(sMissing.label, 'Chưa đủ dữ liệu');
  });

  it('07. Weekly total deduplicates by schedule_id and reports comparable session count', () => {
    const withRoutes = JSON.parse(
      fs.readFileSync(path.join(WEB_DIR, 'fixtures', 'recommend_with_routes.json'), 'utf8')
    );
    const sameCampus = JSON.parse(
      fs.readFileSync(path.join(WEB_DIR, 'fixtures', 'recommend_same_campus.json'), 'utf8')
    );

    // Pass withRoutes TWICE to verify weekly aggregator counts each schedule_id strictly once
    const weekly = computeWeeklySavings([withRoutes, withRoutes, sameCampus]);
    assert.equal(weekly.totalSessions, 3); // 1 unique from withRoutes + 2 unique from sameCampus
    assert.equal(weekly.comparableSessions, 1); // only withRoutes[0] has backup_options
    assert.equal(weekly.totalSavedMinutes, 6);
    assert.equal(weekly.summaryLabel, '6 phút / tuần');
    assert.equal(weekly.isSampleData, true);
  });
});
