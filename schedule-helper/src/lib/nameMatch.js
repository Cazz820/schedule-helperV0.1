// Matches an instructor name from a registration portal ("Smith, John A.")
// to a professor record from RateMyProfessors ({ firstName, lastName, ... }).

export function normalize(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // strip accents
    .toLowerCase()
    .replace(/[^a-z]/g, '');
}

/** "Smith, John A." / "Dr. John A. Smith (P)" -> { first: 'John', last: 'Smith' } */
export function parseFacultyName(raw) {
  if (!raw) return null;
  let s = String(raw)
    .replace(/\(.*?\)/g, '')
    .replace(/\b(dr|prof|professor|mr|mrs|ms)\.?\s+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s || /^(staff|tba|tbd|instructor|faculty|to be announced)$/i.test(s)) return null;

  let first;
  let last;
  if (s.includes(',')) {
    [last, first = ''] = s.split(',').map((x) => x.trim());
  } else {
    const parts = s.split(' ');
    last = parts.pop();
    // keep particles like "de", "van" with the last name
    while (parts.length > 1 && /^(de|da|van|von|der|del|la|le|di)$/i.test(parts[parts.length - 1])) {
      last = `${parts.pop()} ${last}`;
    }
    first = parts.join(' ');
  }
  first = (first || '').split(' ')[0].replace(/\.$/, '');
  return { first, last, full: `${first} ${last}`.trim() };
}

/** 0 = no match, ~1 = confident match */
export function matchScore(parsed, teacher) {
  const l = normalize(parsed.last);
  const tl = normalize(teacher.lastName);
  if (!l || !tl) return 0;

  let score;
  if (l === tl) score = 0.6;
  else if (tl.includes(l) || l.includes(tl)) score = 0.4; // hyphenated / double last names
  else return 0;

  const f = normalize(parsed.first);
  const tf = normalize(teacher.firstName);
  if (f && tf) {
    if (f === tf) score += 0.4;
    else if (tf.startsWith(f) || f.startsWith(tf)) score += 0.3; // initials, "Chris" vs "Christopher"
    else score -= 0.3;
  }
  return score;
}

/** Pick the best RMP teacher for a portal name, or null if nothing is a confident match. */
export function bestMatch(rawName, teachers) {
  const parsed = typeof rawName === 'string' ? parseFacultyName(rawName) : rawName;
  if (!parsed) return null;
  let best = null;
  let bestScore = 0;
  for (const t of teachers || []) {
    let s = matchScore(parsed, t);
    if (s <= 0) continue;
    s += Math.min(t.numRatings || 0, 50) / 1000; // tie-break toward profiles with more reviews
    if (s > bestScore) {
      best = t;
      bestScore = s;
    }
  }
  return bestScore >= 0.6 ? best : null;
}
