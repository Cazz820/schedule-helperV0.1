// Time math, conflict detection, and the schedule generator.
//
// A section looks like:
//   { id, course: 'CSCI 2720', title, section, crn, instructor, seatsAvailable, maxSeats,
//     credits, meetings: [{ days: ['M','W'], start: 600, end: 650, location }] }
// start/end are minutes after midnight (600 = 10:00am). Online/async meetings use start: null.

export const DAYS = ['M', 'T', 'W', 'R', 'F', 'S', 'U'];
export const DAY_NAMES = { M: 'Mon', T: 'Tue', W: 'Wed', R: 'Thu', F: 'Fri', S: 'Sat', U: 'Sun' };

export function parseTime(s) {
  if (s == null || s === '') return null;
  if (typeof s === 'number') return s;
  const str = String(s).trim();
  let m = str.match(/^(\d{1,2}):?(\d{2})\s*([ap])\.?m?\.?$/i);
  if (m) {
    let h = Number(m[1]) % 12;
    if (/p/i.test(m[3])) h += 12;
    return h * 60 + Number(m[2]);
  }
  m = str.match(/^(\d{1,2}):?(\d{2})$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  return null;
}

export function fmtTime(min) {
  if (min == null) return '';
  const h = Math.floor(min / 60);
  const m = min % 60;
  const ap = h >= 12 ? 'pm' : 'am';
  const h12 = ((h + 11) % 12) + 1;
  return `${h12}:${String(m).padStart(2, '0')}${ap}`;
}

export function formatMeeting(mt) {
  if (mt.start == null || !mt.days?.length) return 'Online / TBA';
  return `${mt.days.join('')} ${fmtTime(mt.start)}–${fmtTime(mt.end)}`;
}

export function meetingsOverlap(a, b) {
  if (a.start == null || b.start == null) return false;
  if (!a.days.some((d) => b.days.includes(d))) return false;
  return a.start < b.end && b.start < a.end;
}

export function sectionsConflict(s1, s2) {
  return s1.meetings.some((a) => s2.meetings.some((b) => meetingsOverlap(a, b)));
}

/** Does a section pass the student's filters? */
export function fitsPrefs(section, prefs = {}, rating = null) {
  if (prefs.excluded?.includes(section.id)) return false;
  if (prefs.openOnly && section.seatsAvailable != null && section.seatsAvailable <= 0) return false;
  for (const mt of section.meetings) {
    if (mt.start == null) continue;
    if (prefs.earliest != null && mt.start < prefs.earliest) return false;
    if (prefs.latest != null && mt.end > prefs.latest) return false;
    if (prefs.daysOff?.length && mt.days.some((d) => prefs.daysOff.includes(d))) return false;
  }
  if (prefs.minRating && rating && rating.numRatings > 0 && rating.avgRating < prefs.minRating) return false;
  return true;
}

// How much one hour of gaps / one extra day on campus costs, in "rating points x10".
export const PRIORITY_WEIGHTS = {
  professors: { gap: 0.2, day: 0.3, label: 'Best professors' },
  balanced: { gap: 0.6, day: 0.6, label: 'Balanced' },
  compact: { gap: 1.5, day: 2, label: 'Compact schedule' },
};

/** Higher is better. Rewards highly rated professors, penalizes long gaps and extra days on campus. */
export function scoreSchedule(sections, ratingOf = () => null, prefs = {}) {
  const unknown = prefs.unknownRating ?? 3.0;
  const ratings = sections.map((s) => {
    const r = ratingOf(s);
    return r && r.numRatings > 0 ? r.avgRating : unknown;
  });
  const avgRating = ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : 0;

  const byDay = {};
  for (const s of sections) {
    for (const mt of s.meetings) {
      if (mt.start == null) continue;
      for (const d of mt.days) (byDay[d] ||= []).push(mt);
    }
  }
  let gapMinutes = 0;
  for (const list of Object.values(byDay)) {
    list.sort((a, b) => a.start - b.start);
    for (let i = 1; i < list.length; i++) gapMinutes += Math.max(0, list[i].start - list[i - 1].end);
  }
  const daysOnCampus = Object.keys(byDay).length;

  const w = PRIORITY_WEIGHTS[prefs.priority] || PRIORITY_WEIGHTS.professors;
  const score =
    avgRating * 10 -
    (gapMinutes / 60) * (prefs.gapWeight ?? w.gap) -
    daysOnCampus * (prefs.dayWeight ?? w.day);

  return { score, avgRating, gapMinutes, daysOnCampus };
}

/**
 * courses: [{ code, sections: [...] }]  — pick one section from each.
 * Returns the best non-conflicting combinations, ranked.
 */
export function generateSchedules(courses, { prefs = {}, ratingOf = () => null, limit = 25, maxResults = 5000 } = {}) {
  const filtered = courses.map((c) => ({
    code: c.code,
    sections: c.sections.filter((s) => fitsPrefs(s, prefs, ratingOf(s))),
  }));
  const unavailable = filtered.filter((c) => !c.sections.length).map((c) => c.code);
  // Fewest options first = much faster search.
  const usable = filtered.filter((c) => c.sections.length).sort((a, b) => a.sections.length - b.sections.length);

  const combos = [];
  const chosen = [];
  const walk = (i) => {
    if (combos.length >= maxResults) return;
    if (i === usable.length) {
      combos.push([...chosen]);
      return;
    }
    for (const s of usable[i].sections) {
      if (chosen.some((c) => c.id === s.id || c.course === s.course || sectionsConflict(c, s))) continue;
      chosen.push(s);
      walk(i + 1);
      chosen.pop();
    }
  };
  if (usable.length) walk(0);

  const schedules = combos
    .map((sections) => ({ sections, ...scoreSchedule(sections, ratingOf, prefs) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return {
    schedules,
    unavailable,
    truncated: combos.length >= maxResults,
    allConflict: usable.length > 0 && combos.length === 0,
  };
}
