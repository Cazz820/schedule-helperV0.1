// Turns degree-audit text into a list of "still needed" requirements.
//
// Works with DegreeWorks-style text ("Still needed: 1 Class in CSCI 3410 or 3420")
// and, as a fallback, with any plain list of course codes ("CSCI 1301, MATH 2250").
//
// A requirement looks like:
//   { id, label, text, count, unit, mode: 'any'|'all', options: [{ subject, number }] }
// `number` may be exact ("1301"), a wildcard ("3@" = any 3000-level), or a range ("3000:3999").

const STOP = new Set(['OR', 'AND', 'IN', 'CLASS', 'CLASSES', 'CREDIT', 'CREDITS', 'HOURS', 'EXCEPT', 'WITH', 'GPA', 'THE', 'OF', 'TO']);
const TOKEN_RE = /\b[A-Z]{2,5}\b|\d{3,4}:\d{3,4}|\b\d{3,4}[A-Z]?@?|\b\d@|@/g;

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
  if (/^\d+@$/.test(n)) return `${opt.subject} ${n.slice(0, -1).padEnd(4, '0')}-level (any)`;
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
  for (const tok of rest.match(TOKEN_RE) || []) {
    if (/^[A-Z]{2,5}$/.test(tok)) {
      if (!STOP.has(tok)) subject = tok;
    } else if (subject && tok !== '@') {
      options.push({ subject, number: tok });
    } else if (subject && tok === '@') {
      options.push({ subject, number: '@' });
    }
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

function findLabel(lines, i) {
  for (let j = i - 1; j >= Math.max(0, i - 4); j--) {
    const l = lines[j];
    if (/still\s+needed/i.test(l)) break;
    if (l.length > 2 && l.length < 80 && !/^\d+(\.\d+)?$/.test(l)) return l;
  }
  return '';
}

let idCounter = 0;
const newId = () => `req-${Date.now().toString(36)}-${(idCounter++).toString(36)}`;

/** Main entry point: any pasted or scraped audit text -> requirements[] */
export function parseAuditText(text, source = 'paste') {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const reqs = [];

  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/still\s+needed\s*:?\s*(.*)/i);
    if (!m) continue;
    let body = m[1];
    if (!body && lines[i + 1]) body = lines[i + 1];
    const parsed = parseNeedClause(body);
    if (parsed && parsed.options.length) {
      reqs.push({ id: newId(), label: findLabel(lines, i), text: body, source, ...parsed });
    }
  }

  if (reqs.length) return dedupeReqs(reqs);

  // Fallback: a plain list of course codes, one requirement per code.
  const codeRe = /\b([A-Z]{2,5})[\s-]?(\d{3,4}[A-Z]?)\b/g;
  const found = [];
  for (const m of String(text || '').toUpperCase().matchAll(codeRe)) {
    if (STOP.has(m[1])) continue;
    found.push({ subject: m[1], number: m[2] });
  }
  return dedupeOptions(found).map((opt) => ({
    id: newId(), label: '', text: optionCode(opt), source, count: 1, unit: 'classes', mode: 'any', options: [opt],
  }));
}

function dedupeReqs(reqs) {
  const seen = new Set();
  return reqs.filter((r) => {
    const k = r.options.map(optionCode).join('|') + '#' + r.count;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
