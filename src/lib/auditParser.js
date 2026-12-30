// Turns degree-audit text into a list of "still needed" requirements.
//
// Works with DegreeWorks-style text ("Still needed: 1 Class in CSCI 3410 or 3420")
// and, as a fallback, with any plain list of course codes ("CSCI 1301, MATH 2250").
//
// A requirement looks like:
//   { id, label, text, count, unit, mode: 'any'|'all', options: [{ subject, number }] }
// `number` may be exact ("1301"), a wildcard ("3@" = any 3000-level), or a range ("3000:3999").

const STOP = new Set(['OR', 'AND', 'IN', 'CLASS', 'CLASSES', 'CREDIT', 'CREDITS', 'HOURS', 'EXCEPT', 'WITH', 'GPA', 'THE', 'OF', 'TO',
  'FALL', 'SPRING', 'SUMMER', 'WINTER', 'TERM', 'IP']);
// Subject codes: 2–5 letters (CSCI) or a cross-registration code like R510. Numbers: 101, 125A, 2** / 2@ (wildcards), 343:351 (range).
const SUBJ = String.raw`\bR\d{3}\b|\b[A-Z]{2,5}\b`;
const TOKEN_RE = new RegExp(String.raw`${SUBJ}|\d{3,4}:\d{3,4}|\b\d{3,4}[A-Z]?@?|\b\d{1,2}\*+|\b\d@|@`, 'g');
const isSubject = (t) => /^(R\d{3}|[A-Z]{2,5})$/.test(t) && !STOP.has(t);
export function optionCode(opt) {
  return `${opt.subject} ${opt.number}`;
}

export function parseCode(code) {
  const [subject, number = '@'] = String(code).trim().toUpperCase().split(/\s+/);
  return { subject, number };
}

export function isExactNumber(number) {
  return /^\d{3,4}[A-Z]?$/.test(number);
}

/** Friendly label: "CSCI 3@" -> "CSCI 3000-level (any)" */
export function describeOption(opt) {
  const n = opt.number;
  if (n === '@') return `Any ${opt.subject} course`;
  if (/^\d+@$/.test(n)) return `Any ${opt.subject} course starting with ${n.slice(0, -1)}`;
  if (n.includes(':')) return `${opt.subject} ${n.replace(':', '–')} (any)`;
  return optionCode(opt);
}

/** Does a real course (subject + number) satisfy a requirement option? */
export function matchesOption(opt, subject, number) {
  if (String(subject).toUpperCase() !== opt.subject) return false;
  const num = String(number).toUpperCase();
  const n = opt.number;
  if (n === '@') return true;
  if (n.endsWith('@')) return num.startsWith(n.slice(0, -1));
  if (n.includes(':')) {
    const [lo, hi] = n.split(':').map(Number);
    const v = parseInt(num, 10);
    return v >= lo && v <= hi;
  }
  return num === n;
}

/** Parse the part after "Still needed:" */
export function parseNeedClause(body) {
  if (!body) return null;
  let count = 1;
  let unit = 'classes';
  let rest = body;
  const cm = body.match(/(\d+(?:\.\d+)?)\s+(class(?:es)?|credits?|hours?|courses?)\s+in\s+(.*)/i);
  if (cm) {
    count = parseFloat(cm[1]);
    unit = /cred|hour/i.test(cm[2]) ? 'credits' : 'classes';
    rest = cm[3];
  }
  // Drop "Except ..." and trailing qualifiers like "with a minimum grade of C"
  rest = rest.split(/\bexcept\b/i)[0].split(/\bwith\b/i)[0];
  const mode = /\band\b/i.test(rest) && !/\bor\b/i.test(rest) ? 'all' : 'any';

  const options = [];
  let subject = null;
  for (let tok of rest.match(TOKEN_RE) || []) {
    if (/^[A-Z]/.test(tok)) {
      if (isSubject(tok)) subject = tok;
      continue;
    }
    if (!subject) continue; // "@ @" = any course: too broad to plan, so skipped
    if (tok.includes('*')) tok = tok.replace(/\*+$/, '@');
    options.push({ subject, number: tok });
  }
  return { count, unit, mode, options: dedupeOptions(options) };
}

function dedupeOptions(options) {
  const seen = new Set();
  return options.filter((o) => {
    const k = optionCode(o);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

let idCounter = 0;
const newId = () => `req-${Date.now().toString(36)}-${(idCounter++).toString(36)}`;

const NEED_START = /^(\d+(?:\.\d+)?)\s+(class(?:es)?|credits?|hours?|courses?)\s+in\b/i;
// A line that only continues a course list: "or", "201", "HUM 2**", "and 125A", "R510 201", "343:351" ...
const CONTINUATION = /^(?:\s|,|;|\(|\)|or\b|and\b|except\b|R\d{3}\b|[A-Z]{2,5}\b|\d{3,4}:\d{3,4}|\d{3,4}[A-Z]?@?|\d{1,2}\*+|\d@|@)+$/;
const STATUS = String.raw`Not complete|Requirement is complete|When the in-progress classes are completed this requirement should be complete`;
const DOUBLED = new RegExp(String.raw`^(.+?)\s*(?:${STATUS})\s*\1$`, 'i'); // "Physics I + Lab Not completePhysics I + Lab"
const HEADING = new RegExp(String.raw`^(.+?)\s+(?:${STATUS})$`, 'i'); // "Introduction to Computer Science Not complete"
const STILL = /^still\s+needed\s*:?\s*(.*)$/i;

/**
 * Main entry point: degree-audit text (pasted, or read from the page) -> requirements[].
 * Handles DegreeWorks layouts where "Still needed:" and each course code sit on separate lines,
 * "Choose from N of the following" / "complete all of the following" option groups,
 * 2** wildcards and cross-registration codes (R510).
 */
export function parseAuditText(text, source = 'paste') {
  const raw = String(text || '');
  const lines = raw.split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const reqs = [];
  let label = '';
  let group = null; // { label, note }
  let prevPlain = '';

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];

    if (/^course\s+title\s+grade/i.test(line)) {
      group = null;
      continue;
    }
    let m;
    if ((m = line.match(DOUBLED))) {
      label = m[1].trim();
      prevPlain = '';
      continue;
    }
    if ((m = line.match(HEADING))) {
      label = m[1].trim();
      group = null;
      prevPlain = '';
      continue;
    }
    if ((m = line.match(STILL))) {
      group = null;
      if (prevPlain) label = prevPlain; // simple layout: "Data Structures" / "Still needed: 1 Class in CSCI 2720"
      prevPlain = '';
      if (!m[1]) continue;
      line = m[1];
    }
    if ((m = line.match(/choose from (\d+) of the following/i))) {
      group = { label, note: `Pick ${m[1]} of these options` };
      continue;
    }
    if (/you must complete all of the following/i.test(line)) {
      group = { label, note: 'All of these are required' };
      continue;
    }
    if (NEED_START.test(line)) {
      // Join the course list when the page put each code on its own line.
      let body = line;
      while (i + 1 < lines.length && CONTINUATION.test(lines[i + 1]) && !NEED_START.test(lines[i + 1])) body += ' ' + lines[++i];
      const parsed = parseNeedClause(body);
      if (parsed?.options.length) {
        reqs.push({ id: newId(), label: label || 'Requirement', group: group?.label || '', groupNote: group?.note || '', text: body, source, ...parsed });
      }
      prevPlain = '';
      continue;
    }
    prevPlain = line.length < 80 && !/^\d/.test(line) ? line : '';
  }

  if (reqs.length) return dedupeReqs(reqs);

  // A degree audit with nothing left to take: don't guess from completed courses.
  if (/still\s+needed|requirement|degree|audit|credits/i.test(raw)) return [];

  // Otherwise treat it as a plain list of course codes, one requirement per code.
  return parseCourseList(raw).map((code) => {
    const opt = parseCode(code);
    return { id: newId(), label: '', group: '', groupNote: '', text: code, source, count: 1, unit: 'classes', mode: 'any', options: [opt] };
  });
}

function dedupeReqs(reqs) {
  const seen = new Set();
  return reqs.filter((r) => {
    const k = r.label + '#' + r.options.map(optionCode).join('|') + '#' + r.count;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** "hist 213, CS-280 and math211" -> ['HIST 213', 'CS 280', 'MATH 211'] (also accepts wildcards like "CS 4@") */
export function parseCourseList(text) {
  const out = [];
  for (const m of String(text || '').toUpperCase().matchAll(/\b(R\d{3}|[A-Z]{2,5})\s*-?\s*(\d{3,4}[A-Z]?@?|\d{1,2}\*+|\d@)/g)) {
    if (!STOP.has(m[1])) out.push(`${m[1]} ${m[2].replace(/\*+$/, '@')}`);
  }
  return [...new Set(out)];
}
