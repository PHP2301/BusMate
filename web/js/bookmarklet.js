/**
 * HUTECH Timetable Sync Bookmarklet Generator
 * Extracts timetable entries directly from hocvudientu.hutech.edu.vn / daotao.hutech.edu.vn DOM
 * and forwards them seamlessly to HUTECH BusMate without credentials or CORS restrictions.
 */

const BOOKMARKLET_CODE = `(function(){
  try {
    var periodTimes = {
      1: { start: '06:45:00', end: '07:30:00' },
      2: { start: '07:30:00', end: '08:15:00' },
      3: { start: '08:25:00', end: '09:10:00' },
      4: { start: '09:20:00', end: '10:05:00' },
      5: { start: '10:05:00', end: '10:50:00' },
      6: { start: '10:50:00', end: '11:35:00' },
      7: { start: '12:30:00', end: '13:15:00' },
      8: { start: '13:15:00', end: '14:00:00' },
      9: { start: '14:10:00', end: '14:55:00' },
      10: { start: '15:05:00', end: '15:50:00' },
      11: { start: '15:50:00', end: '16:35:00' },
      12: { start: '16:35:00', end: '17:20:00' },
      13: { start: '17:30:00', end: '18:15:00' },
      14: { start: '18:15:00', end: '19:00:00' },
      15: { start: '19:10:00', end: '19:55:00' },
      16: { start: '19:55:00', end: '20:40:00' }
    };

    function resolveCampus(room) {
      if (!room) return 'SAIGON';
      var r = room.toUpperCase().trim();
      if (r.startsWith('A-') || r.startsWith('B-') || r.startsWith('A') || r.startsWith('B')) return 'SAIGON';
      if (r.startsWith('D-') || r.startsWith('D')) return 'DBP_D';
      if (r.startsWith('U-') || r.startsWith('U')) return 'UVK';
      if (r.startsWith('E1-') || r.startsWith('E-') || r.startsWith('E')) return 'THUDUC_E';
      if (r.startsWith('R-') || r.startsWith('R')) return 'HITECH_R';
      return 'SAIGON';
    }

    var schedule = [];

    // Parse Mode A: Grid Timetable (Thứ 2..Thứ 7 / CN)
    var tables = document.querySelectorAll('table');
    tables.forEach(function(tbl) {
      var headers = Array.from(tbl.querySelectorAll('th, tr:first-child td')).map(function(th){ return th.innerText.trim(); });
      var dayCols = {};
      headers.forEach(function(h, idx) {
        if (/thứ\\s*2|t2/i.test(h)) dayCols[idx] = 1;
        else if (/thứ\\s*3|t3/i.test(h)) dayCols[idx] = 2;
        else if (/thứ\\s*4|t4/i.test(h)) dayCols[idx] = 3;
        else if (/thứ\\s*5|t5/i.test(h)) dayCols[idx] = 4;
        else if (/thứ\\s*6|t6/i.test(h)) dayCols[idx] = 5;
        else if (/thứ\\s*7|t7/i.test(h)) dayCols[idx] = 6;
        else if (/chủ\\s*nhật|cn/i.test(h)) dayCols[idx] = 7;
      });

      if (Object.keys(dayCols).length > 0) {
        var rows = tbl.querySelectorAll('tr');
        rows.forEach(function(tr) {
          var cells = tr.querySelectorAll('td');
          cells.forEach(function(td, cIdx) {
            var dayNum = dayCols[cIdx];
            if (!dayNum) return;
            var text = td.innerText.trim();
            if (!text || text.length < 10) return;

            var roomMatch = text.match(/phòng[:\\s]*([a-zA-Z0-9_\\.\\-\\/]+)/i);
            var periodMatch = text.match(/tiết[:\\s]*(\\d+)\\s*[-– đến>]+\\s*(\\d+)/i);
            
            var room = roomMatch ? roomMatch[1] : '';
            var pStart = periodMatch ? parseInt(periodMatch[1], 10) : null;
            var pEnd = periodMatch ? parseInt(periodMatch[2], 10) : null;

            var lines = text.split('\\n').map(function(l){ return l.trim(); }).filter(Boolean);
            var subjectName = lines[0] || 'Môn học HUTECH';
            if (subjectName.length > 50) subjectName = subjectName.substring(0, 50);

            if (pStart && pEnd && periodTimes[pStart] && periodTimes[pEnd]) {
              schedule.push({
                subject_name: subjectName,
                day_of_week: dayNum,
                start_time: periodTimes[pStart].start,
                end_time: periodTimes[pEnd].end,
                campus_code: resolveCampus(room),
                room: room
              });
            }
          });
        });
      }
    });

    // Parse Mode B: List Table fallback
    if (schedule.length === 0) {
      var allRows = document.querySelectorAll('tr');
      allRows.forEach(function(tr) {
        var text = tr.innerText;
        if (/tiết/i.test(text) && (/phòng/i.test(text) || /[A-E]\\d?-\\d+/i.test(text))) {
          var cells = Array.from(tr.querySelectorAll('td')).map(function(td){ return td.innerText.trim(); });
          var subject = '';
          var day = null;
          var pStart = null;
          var pEnd = null;
          var room = '';

          cells.forEach(function(c) {
            if (/thứ\\s*(\\d)/i.test(c)) {
              var d = parseInt(c.match(/thứ\\s*(\\d)/i)[1], 10);
              day = d >= 2 && d <= 7 ? d - 1 : 1;
            } else if (/chủ nhật/i.test(c)) {
              day = 7;
            }
            var pM = c.match(/(\\d+)\\s*[-– đến>]+\\s*(\\d+)/);
            if (pM && parseInt(pM[1],10) <= 16 && parseInt(pM[2],10) <= 16) {
              pStart = parseInt(pM[1], 10);
              pEnd = parseInt(pM[2], 10);
            }
            var rM = c.match(/([A-E]\\d?-\\d{2}\\.[\\w\\.\\/]+)/i);
            if (rM) room = rM[1];
            if (c.length > 5 && !/\\d{2}\\/\\d{2}/.test(c) && !/tiết/i.test(c) && !subject) {
              subject = c;
            }
          });

          if (day && pStart && pEnd && periodTimes[pStart] && periodTimes[pEnd]) {
            schedule.push({
              subject_name: subject || 'Môn học HUTECH',
              day_of_week: day,
              start_time: periodTimes[pStart].start,
              end_time: periodTimes[pEnd].end,
              campus_code: resolveCampus(room),
              room: room
            });
          }
        }
      });
    }

    if (schedule.length === 0) {
      alert('Không tìm thấy bảng thời khóa biểu trên trang này. Bạn vui lòng mở đúng trang Thời khóa biểu trên cổng học vụ HUTECH rồi bấm lại nhé!');
      return;
    }

    var jsonStr = JSON.stringify(schedule);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(jsonStr);
      }
    } catch(e) {}

    var b64 = btoa(unescape(encodeURIComponent(jsonStr)));
    var targetUrl = 'https://hutech-busmate.vercel.app/#/schedule?sync=' + encodeURIComponent(b64);
    window.open(targetUrl, '_blank');
  } catch(err) {
    alert('Lỗi đọc thời khóa biểu: ' + err.message);
  }
})();`;

export const HUTECH_BOOKMARKLET_HREF = `javascript:${BOOKMARKLET_CODE.replace(/\s+/g, ' ')}`;
