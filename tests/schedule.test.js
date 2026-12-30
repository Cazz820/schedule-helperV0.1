import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTime, fmtTime, sectionsConflict, generateSchedules } from '../src/lib/schedule.js';
import { DEMO_SECTIONS, DEMO_TEACHERS } from '../demo/sample.js';
import { bestMatch } from '../src/lib/nameMatch.js';

const sec = (id, course, days, start, end, extra = {}) => ({ id, course, instructor: 'X', seatsAvailable: 5, meetings: [{ days: [...days], start, end }], ...extra });

test('time parsing and formatting', () => {
  assert.equal(parseTime('0930'), 570);
  assert.equal(parseTime('9:30 AM'), 570);
  assert.equal(parseTime('1:15pm'), 795);
  assert.equal(parseTime('12:00 PM'), 720);
  assert.equal(parseTime('12:30am'), 30);
  assert.equal(fmtTime(795), '1:15pm');
});

test('conflict detection', () => {
  assert.ok(sectionsConflict(sec('a', 'A', 'MW', 600, 650), sec('b', 'B', 'W', 640, 700)));
  assert.ok(!sectionsConflict(sec('a', 'A', 'MW', 600, 650), sec('b', 'B', 'W', 650, 700))); // back to back is fine
  assert.ok(!sectionsConflict(sec('a', 'A', 'MW', 600, 650), sec('b', 'B', 'TR', 600, 650)));
  assert.ok(!sectionsConflict(sec('a', 'A', '', null, null), sec('b', 'B', 'MW', 600, 650))); // online
});

test('generator respects prefs and never picks the same course twice', () => {
  const courses = Object.entries(DEMO_SECTIONS).map(([code, sections]) => ({ code, sections }));
  const ratingOf = (s) => bestMatch(s.instructor, DEMO_TEACHERS);
  const { schedules, unavailable } = generateSchedules(courses, { prefs: { openOnly: true, earliest: 540 }, ratingOf });
  assert.ok(schedules.length > 0);
  assert.deepEqual(unavailable, []);
  for (const sch of schedules) {
    const ids = sch.sections.map((s) => s.course);
    assert.equal(new Set(ids).size, ids.length);
    for (const s of sch.sections) {
      assert.ok(s.seatsAvailable > 0, 'open only');
      for (const m of s.meetings) if (m.start != null) assert.ok(m.start >= 540, 'earliest');
    }
    for (let i = 0; i < sch.sections.length; i++)
      for (let j = i + 1; j < sch.sections.length; j++) assert.ok(!sectionsConflict(sch.sections[i], sch.sections[j]));
  }
  for (let i = 1; i < schedules.length; i++) assert.ok(schedules[i - 1].score >= schedules[i].score, 'ranked');
});

test('reports courses that no section can satisfy', () => {
  const r = generateSchedules([{ code: 'A', sections: [sec('a', 'A', 'F', 600, 650)] }], { prefs: { daysOff: ['F'] } });
  assert.deepEqual(r.unavailable, ['A']);
  assert.equal(r.schedules.length, 0);
});
