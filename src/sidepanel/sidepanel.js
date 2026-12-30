import { getState, setState, onStateChange, DEFAULTS } from '../lib/storage.js';
import { parseAuditText, optionCode, describeOption, parseCode } from '../lib/auditParser.js';
import { generateSchedules, formatMeeting, fmtTime, parseTime, DAYS, DAY_NAMES, PRIORITY_WEIGHTS } from '../lib/schedule.js';
import { DEMO_AUDIT_TEXT, DEMO_SECTIONS } from '../../demo/sample.js';
import { logError, getErrorLog, clearErrorLog } from '../lib/errorLog.js';
import { buildReport, CATEGORIES, mailtoUrl, githubIssueUrl } from '../lib/bugReport.js';
import { REPORT_EMAIL, GITHUB_REPO } from '../config.js';
import { renderTour, TOUR_STEPS } from './tutorial.js';

// ---------- in-memory UI state ----------
let state = structuredClone(DEFAULTS);
let tab = 'needs';
let pasteDraft = '';
let results = null; // last generateSchedules() output
let resultIndex = 0;
const ratings = new Map(); // instructor name -> { status: 'loading'|'done'|'error', teacher, error }
const reviews = new Map(); // teacher id -> reviews[] | 'loading' | { error }
const expanded = new Set(); // section ids with reviews open
let lastError = '';
let tourStep = -1; // -1 = walkthrough closed
const openReqs = new Set(); // requirements whose long option lists are expanded
const CHIP_LIMIT = 12;
const needText = (r) => {
  const unit = r.unit === 'credits' ? (r.count === 1 ? 'credit' : 'credits') : r.count === 1 ? 'class' : 'classes';
  const many = r.options.length > 1;
  return `Need ${r.count} ${unit}${many ? (r.mode === 'all' ? ': all of these' : ` from ${r.options.length} options`) : ''}`;
};
let report = newReportForm();
let diag = null; // diagnostics gathered when the report form opens
let reportNotice = '';

function newReportForm(patch = {}) {
  return { category: 'broken', description: '', expected: '', context: '', includeDiagnostics: true, includeCourses: false, ...patch };
}

// Log unexpected crashes in the panel so they show up in bug reports.
window.addEventListener('error', (e) => logError('side panel', e.error || e.message));
window.addEventListener('unhandledrejection', (e) => logError('side panel', e.reason));

const view = document.getElementById('view');
const IS_PROTOTYPE = !!window.__SB_PROTOTYPE; // set only by the clickable prototype page
const COLORS = ['#2f6feb', '#8250df', '#1a7f37', '#bf3989', '#9a6700', '#0a7ea4', '#cf222e', '#6e7781'];

// ---------- helpers ----------
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') for (const [sk, sv] of Object.entries(v)) el.style.setProperty(sk.startsWith('--') ? sk : sk.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()), sv);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
const send = (msg) =>
  chrome.runtime.sendMessage(msg).then((r) => {
    if (!r?.ok) throw new Error(r?.error || 'Request failed');
    return r.data;
  });
const ratingClass = (t) => (!t || !t.numRatings ? 'r-none' : t.avgRating >= 4 ? 'r-good' : t.avgRating >= 3 ? 'r-ok' : 'r-bad');
const ratingOf = (section) => ratings.get(section.instructor)?.teacher || null;
const planSections = () => state.plan.map((code) => ({ code, sections: state.sections[code] || [] }));

// ---------- startup ----------
async function init() {
  state = await getState();
  document.getElementById('tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tab]');
    if (!b) return;
    tab = b.dataset.tab;
    for (const x of document.querySelectorAll('#tabs button')) x.classList.toggle('active', x === b);
    render();
  });
  document.getElementById('reportBtn').addEventListener('click', () => openReport());
  document.getElementById('tourBtn').addEventListener('click', () => openTour('welcome'));
  onStateChange(async (changes) => {
    state = await getState();
    if (changes.sections || changes.plan || changes.school || changes.demo) {
      results = null;
      if (changes.school || changes.demo) ratings.clear();
    }
    render();
    loadRatings();
  });
  render();
  loadRatings();
  if (!state.tutorialSeen) openTour('welcome');
}

// ---------- first-run walkthrough ----------
function goTab(name) {
  document.querySelector(`[data-tab=${name}]`).click();
}
function openTour(id) {
  tourStep = Math.max(0, TOUR_STEPS.indexOf(id));
  drawTour();
}
function closeTour() {
  tourStep = -1;
  drawTour();
  if (!state.tutorialSeen) setState({ tutorialSeen: true });
}
function drawTour() {
  document.getElementById('tourLayer')?.remove();
  if (tourStep < 0) return;
  const { backdrop, card } = renderTour(h, tourStep, {
    next: () => { tourStep = Math.min(tourStep + 1, TOUR_STEPS.length - 1); drawTour(); },
    back: () => { tourStep = Math.max(tourStep - 1, 0); drawTour(); },
    close: closeTour,
    pickSchool: () => { closeTour(); goTab('settings'); },
    tryDemo: () => { closeTour(); loadDemo(); },
    startNeeds: () => { closeTour(); goTab('needs'); },
  });
  backdrop.id = 'tourLayer';
  document.body.append(backdrop);
  card.focus();
}
/** "How this tab works" line at the top of each tab. */
function tabHelp(text, step) {
  return h('div', { class: 'tab-help small muted' }, text, ' ', h('button', { class: 'btn link', onclick: () => openTour(step) }, 'How this tab works'));
}
async function loadDemo() {
  await setState({ demo: true, requirements: parseAuditText(DEMO_AUDIT_TEXT, 'demo'), plan: ['CSCI 2720', 'CSCI 3030', 'MATH 2270', 'CSCI 4@', 'ENGL 1102'], sections: DEMO_SECTIONS, sectionsTerm: 'Demo Term (fictional)' });
  goTab('needs');
}

// ---------- RateMyProfessors lookups (3 at a time, each name once) ----------
let queue = [];
let active = 0;
function loadRatings() {
  if (!state.demo && !state.school) return;
  const names = new Set(planSections().flatMap((c) => c.sections.map((s) => s.instructor)));
  for (const name of names) {
    if (ratings.has(name) || !name || /^(tba|staff)$/i.test(name)) continue;
    ratings.set(name, { status: 'loading' });
    queue.push(name);
  }
  pump();
}
function pump() {
  while (active < 3 && queue.length) {
    const name = queue.shift();
    active++;
    send({ type: 'RMP_LOOKUP', name })
      .then((teacher) => ratings.set(name, { status: 'done', teacher }))
      .catch((e) => ratings.set(name, { status: 'error', error: e.message }))
      .finally(() => {
        active--;
        pump();
        softRender();
      });
  }
}
let softTimer = null;
function softRender() {
  // Only re-render tabs that show ratings, so typing elsewhere isn't interrupted.
  if (tab !== 'sections' && tab !== 'schedules') return;
  clearTimeout(softTimer);
  softTimer = setTimeout(render, 120);
}

// ---------- render ----------
function render() {
  const badge = document.getElementById('schoolBadge');
  badge.textContent = state.demo ? 'Demo mode' : state.school ? state.school.name : 'No school selected';
  view.replaceChildren(
    ...(lastError ? [h('div', { class: 'card error' }, lastError)] : []),
    ...({ needs: renderNeeds, sections: renderSections, schedules: renderSchedules, settings: renderSettings, report: renderReport }[tab]()),
  );
}

// ----- Tab 1: what the student still needs -----
function renderNeeds() {
  const togglePlan = async (code) => {
    const plan = state.plan.includes(code) ? state.plan.filter((c) => c !== code) : [...state.plan, code];
    await setState({ plan });
  };

  const importCard = h('div', { class: 'card' },
    h('h2', {}, 'Import your degree progress'),
    h('div', { class: 'muted small' },
      'Open your DegreeWorks audit and click the floating “Send what I still need” button. ',
      'Using a different system? Copy your whole audit page (Ctrl/Cmd+A, then Ctrl/Cmd+C) and paste it here, or just type course codes.'),
    h('textarea', { placeholder: 'Paste your degree audit, or a list like: CSCI 1301, MATH 2250', oninput: (e) => (pasteDraft = e.target.value) }, pasteDraft),
    h('div', { class: 'row' },
      h('button', {
        class: 'btn primary',
        onclick: async () => {
          const reqs = parseAuditText(pasteDraft, 'paste');
          if (!reqs.length) {
            lastError = 'No courses found in that text. Try pasting the full audit page, or type codes like “CSCI 1301”.';
            return render();
          }
          lastError = '';
          pasteDraft = '';
          await setState({ requirements: [...state.requirements.filter((r) => r.source !== 'paste'), ...reqs] });
        },
      }, 'Find what I still need'),
    ),
  );

  const reqCard = state.requirements.length
    ? h('div', { class: 'card' },
        h('div', { class: 'row spread' },
          h('h2', {}, 'Still needed'),
          h('button', { class: 'btn link small', onclick: () => setState({ requirements: [] }) }, 'Clear')),
        h('div', { class: 'muted small' }, 'Tap the courses you want to take this term.'),
        ...state.requirements.map((r, i) => {
          const prev = state.requirements[i - 1];
          const groupHead = r.group && (!prev || prev.group !== r.group)
            ? h('div', { class: 'group-head' }, h('b', {}, r.group), h('span', { class: 'muted small' }, ` · ${r.groupNote}`))
            : null;
          const shown = openReqs.has(r.id) ? r.options : r.options.slice(0, CHIP_LIMIT);
          return [groupHead, h('div', { class: `req ${r.group ? 'in-group' : ''}` },
            h('div', {}, h('b', {}, r.label || 'Requirement'), ' ', h('span', { class: 'muted small' }, needText(r))),
            h('div', { class: 'row' },
              ...shown.map((o) => {
                const code = optionCode(o);
                return h('button', { class: `chip ${state.plan.includes(code) ? 'on' : ''}`, onclick: () => togglePlan(code), title: code }, describeOption(o));
              }),
              r.options.length > CHIP_LIMIT
                ? h('button', {
                    class: 'btn link small',
                    onclick: () => { openReqs.has(r.id) ? openReqs.delete(r.id) : openReqs.add(r.id); render(); },
                  }, openReqs.has(r.id) ? 'Show fewer' : `Show all ${r.options.length} options`)
                : null),
          )];
        }))
    : h('div', { class: 'empty' }, 'No requirements yet. Import your audit above, or try Demo mode in Settings.');

  let addInput;
  const planCard = h('div', { class: 'card' },
    h('h2', {}, `This term’s plan (${state.plan.length})`),
    state.plan.length
      ? h('div', { class: 'row' }, ...state.plan.map((code) => h('button', { class: 'chip on', onclick: () => togglePlan(code) }, `${describeOption(parseCode(code))} ✕`)))
      : h('div', { class: 'muted small' }, 'Nothing picked yet.'),
    h('div', { class: 'row' },
      (addInput = h('input', { placeholder: 'Add a course, e.g. HIST 2111', style: { flex: 1 } })),
      h('button', {
        class: 'btn',
        onclick: () => {
          const m = addInput.value.toUpperCase().match(/([A-Z]{2,5})\s*-?\s*(\d{3,4}[A-Z]?@?|\d@)/);
          if (m && !state.plan.includes(`${m[1]} ${m[2]}`)) setState({ plan: [...state.plan, `${m[1]} ${m[2]}`] });
        },
      }, 'Add')),
    state.plan.length ? h('div', { class: 'muted small' }, 'Next: open your registration portal and click “Send open sections”, then go to tab 2.') : null,
  );
  return [tabHelp('Step 1: find what you still need, then pick this term’s courses.', 'needs'), importCard, reqCard, planCard];
}

// ----- Tab 2: sections + professor ratings -----
function renderSections() {
  const help = tabHelp('Step 2: compare sections and professor ratings.', 'sections');
  const out = [help];
  if (!state.plan.length) return [help, h('div', { class: 'empty' }, 'Pick courses in tab 1 first.')];
  if (!state.demo && !state.school)
    out.push(h('div', { class: 'card' }, 'To see RateMyProfessors scores, pick your school in ',
      h('button', { class: 'btn link', onclick: () => document.querySelector('[data-tab=settings]').click() }, 'Settings'), '.'));
  if (state.sectionsTerm) out.push(h('div', { class: 'muted small' }, `Sections from: ${state.sectionsTerm}`));

  const excluded = new Set(state.prefs.excluded);
  const toggleExcluded = (id) => {
    const next = excluded.has(id) ? state.prefs.excluded.filter((x) => x !== id) : [...state.prefs.excluded, id];
    setState({ prefs: { ...state.prefs, excluded: next } });
  };

  for (const { code, sections } of planSections()) {
    const card = h('div', { class: 'card' }, h('h2', {}, describeOption(parseCode(code)), h('span', { class: 'muted small' }, `  ${sections.length} section(s)`)));
    if (!sections.length) {
      card.append(h('div', { class: 'muted small' }, 'No sections loaded yet. Open your registration portal and click “Send open sections for my courses”, or add one by hand below.'));
    }
    for (const s of sections) card.append(renderSection(s, excluded.has(s.id), () => toggleExcluded(s.id)));
    out.push(card);
  }
  out.push(renderManualSection());
  return out;
}

function renderSection(s, isExcluded, onToggle) {
  const r = ratings.get(s.instructor);
  const t = r?.teacher;
  const badgeText = r?.status === 'loading' ? '…' : t?.numRatings ? t.avgRating.toFixed(1) : '–';
  const detail = r?.status === 'error'
    ? h('span', { class: 'error small' }, r.error)
    : r?.status === 'loading'
      ? h('span', { class: 'muted small' }, 'Looking up rating…')
      : t
        ? h('span', { class: 'small' },
            `${t.numRatings} ratings · difficulty ${t.avgDifficulty?.toFixed(1) ?? '–'}/5`,
            t.wouldTakeAgainPercent >= 0 ? ` · ${Math.round(t.wouldTakeAgainPercent)}% would take again` : '')
        : h('span', { class: 'muted small' }, /^(tba|staff)$/i.test(s.instructor) ? 'Instructor not assigned yet' : 'Not found on RateMyProfessors');

  const open = expanded.has(s.id);
  const el = h('div', { class: `sec ${isExcluded ? 'excluded' : ''}` },
    h('div', { class: 'sec-head' },
      h('div', { class: `rating ${ratingClass(t)}`, title: 'RateMyProfessors overall quality (out of 5)' }, badgeText),
      h('div', {},
        h('div', {}, h('b', {}, s.instructor), s.course !== undefined ? h('span', { class: 'muted small' }, `  ${s.course} §${s.section ?? ''}`) : ''),
        detail),
      h('label', { class: 'small', title: 'Include this section when building schedules' },
        h('input', { type: 'checkbox', checked: !isExcluded, onchange: onToggle }), ' use')),
    h('div', { class: 'small muted' },
      s.meetings.map(formatMeeting).join(', '),
      ' · ',
      h('span', { class: s.seatsAvailable <= 0 ? 'seats-0' : '' }, s.seatsAvailable == null ? 'seats ?' : `${s.seatsAvailable}/${s.maxSeats ?? '?'} seats open`),
      s.crn ? ` · CRN ${s.crn}` : ''),
    t ? h('div', { class: 'row small' },
      h('button', { class: 'btn link', onclick: () => toggleReviews(s.id, t) }, open ? 'Hide reviews' : 'Show reviews'),
      t.url ? h('a', { href: t.url, target: '_blank', rel: 'noopener' }, 'Open on RateMyProfessors ↗') : null,
      h('button', { class: 'btn link muted', onclick: () => reportMatch(s, t) }, 'Wrong match?')) : null,
    !t && r?.status === 'done' && !/^(tba|staff)$/i.test(s.instructor)
      ? h('div', { class: 'small' }, h('button', { class: 'btn link muted', onclick: () => reportMatch(s, null) }, 'They are on RateMyProfessors? Tell us'))
      : null,
  );
  if (open && t) el.append(renderReviews(t));
  return el;
}

function toggleReviews(sectionId, teacher) {
  if (expanded.has(sectionId)) expanded.delete(sectionId);
  else {
    expanded.add(sectionId);
    if (!reviews.has(teacher.id)) {
      reviews.set(teacher.id, 'loading');
      send({ type: 'RMP_REVIEWS', teacherId: teacher.id })
        .then((list) => reviews.set(teacher.id, list))
        .catch((e) => reviews.set(teacher.id, { error: e.message }))
        .finally(render);
    }
  }
  render();
}

function renderReviews(t) {
  const list = reviews.get(t.id);
  if (list === 'loading') return h('div', { class: 'reviews muted small' }, 'Loading reviews…');
  if (list?.error) return h('div', { class: 'reviews error small' }, list.error);
  if (!list?.length) return h('div', { class: 'reviews muted small' }, 'No written reviews.');
  return h('div', { class: 'reviews' },
    ...list.map((rv) => h('div', { class: 'review small' },
      h('div', { class: 'muted' },
        [rv.class, rv.date && new Date(rv.date).toLocaleDateString(), `quality ${rv.clarityRating ?? rv.helpfulRating}/5`, `difficulty ${rv.difficultyRating}/5`, rv.grade && `grade ${rv.grade}`]
          .filter(Boolean).join(' · ')),
      h('div', {}, rv.comment || ''),
      rv.ratingTags ? h('div', { class: 'muted' }, rv.ratingTags.split('--').join(' · ')) : null)));
}

function renderManualSection() {
  // For schools without a supported connector: type a section in by hand.
  const f = {};
  const field = (key, ph, w) => (f[key] = h('input', { placeholder: ph, style: { width: w } }));
  return h('details', { class: 'card' },
    h('summary', {}, 'Add a section by hand'),
    h('div', { class: 'row' },
      h('select', {}, ...state.plan.map((c) => h('option', { value: c }, c))),
      field('instructor', 'Instructor (e.g. Smith, Jane)', '180px')),
    h('div', { class: 'row' }, field('days', 'Days (MWF, TR)', '90px'), field('start', 'Start 9:00am', '90px'), field('end', 'End 9:50am', '90px'), field('seats', 'Seats', '60px')),
    h('button', {
      class: 'btn',
      onclick: (e) => {
        const code = e.target.closest('details').querySelector('select').value;
        if (!code) return;
        const days = (f.days.value.toUpperCase().match(/[MTWRFSU]/g) || []);
        const sec = {
          id: `manual-${Date.now()}`, crn: '', course: code, section: '', title: '',
          instructor: f.instructor.value.trim() || 'TBA',
          seatsAvailable: f.seats.value === '' ? null : Number(f.seats.value), maxSeats: null,
          meetings: [{ days, start: parseTime(f.start.value), end: parseTime(f.end.value), location: '' }],
        };
        setState({ sections: { ...state.sections, [code]: [...(state.sections[code] || []), sec] } });
      },
    }, 'Add section'));
}

// ----- Tab 3: generated schedules -----
function renderSchedules() {
  const help = tabHelp('Step 3: build weekly schedules with no time conflicts.', 'schedules');
  if (!state.plan.length) return [help, h('div', { class: 'empty' }, 'Pick courses in tab 1 first.')];
  const p = state.prefs;
  const savePrefs = (patch) => setState({ prefs: { ...p, ...patch } });
  const timeOptions = (sel, label) => [h('option', { value: '' }, label), ...range(7 * 60, 22 * 60, 30).map((m) => h('option', { value: m, selected: sel === m }, fmtTime(m)))];

  const prefsCard = h('div', { class: 'card' },
    h('h2', {}, 'Preferences'),
    h('div', { class: 'prefs' },
      h('label', {}, 'No classes before', h('select', { onchange: (e) => savePrefs({ earliest: e.target.value === '' ? null : +e.target.value }) }, ...timeOptions(p.earliest, 'Any time'))),
      h('label', {}, 'No classes after', h('select', { onchange: (e) => savePrefs({ latest: e.target.value === '' ? null : +e.target.value }) }, ...timeOptions(p.latest, 'Any time'))),
      h('label', {}, 'Minimum professor rating',
        h('select', { onchange: (e) => savePrefs({ minRating: +e.target.value }) },
          ...[0, 2.5, 3, 3.5, 4].map((v) => h('option', { value: v, selected: p.minRating === v }, v ? `${v}+` : 'Any')))),
      h('label', {}, 'What matters most',
        h('select', { onchange: (e) => savePrefs({ priority: e.target.value }) },
          ...Object.entries(PRIORITY_WEIGHTS).map(([k, v]) => h('option', { value: k, selected: p.priority === k }, v.label)))),
      h('label', {}, 'Seats', h('span', {}, h('input', { type: 'checkbox', checked: p.openOnly, onchange: (e) => savePrefs({ openOnly: e.target.checked }) }), ' open sections only')),
    ),
    h('div', { class: 'small muted' }, 'Days off'),
    h('div', { class: 'days' }, ...DAYS.slice(0, 5).map((d) =>
      h('label', {}, h('input', {
        type: 'checkbox', checked: p.daysOff.includes(d),
        onchange: (e) => savePrefs({ daysOff: e.target.checked ? [...p.daysOff, d] : p.daysOff.filter((x) => x !== d) }),
      }), DAY_NAMES[d]))),
    h('button', {
      class: 'btn primary',
      onclick: () => {
        results = generateSchedules(planSections(), { prefs: state.prefs, ratingOf });
        resultIndex = 0;
        render();
      },
    }, 'Build schedules'),
    h('div', { class: 'muted small' }, 'Schedules are ranked by average professor rating, minus a penalty for gaps between classes and extra days on campus. “What matters most” sets how big that penalty is.'),
  );

  const out = [help, prefsCard];
  if (!results) return out;

  if (results.unavailable.length)
    out.push(h('div', { class: 'card error small' }, `No sections fit your preferences for: ${results.unavailable.join(', ')}. They were left out. Try relaxing your filters.`));
  if (results.allConflict) out.push(h('div', { class: 'card error' }, 'Every combination has a time conflict. Try dropping a course or relaxing your filters.'));
  if (!results.schedules.length) return out;

  const sch = results.schedules[resultIndex];
  out.push(h('div', { class: 'card' },
    h('div', { class: 'row spread' },
      h('button', { class: 'btn', disabled: resultIndex === 0, onclick: () => { resultIndex--; render(); } }, '‹ Prev'),
      h('b', {}, `Option ${resultIndex + 1} of ${results.schedules.length}${results.truncated ? '+' : ''}`),
      h('button', { class: 'btn', disabled: resultIndex >= results.schedules.length - 1, onclick: () => { resultIndex++; render(); } }, 'Next ›')),
    h('div', { class: 'small muted' },
      `Avg professor rating ${sch.avgRating.toFixed(2)} · ${sch.daysOnCampus} day(s) on campus · ${Math.round(sch.gapMinutes / 60 * 10) / 10}h of gaps per week`),
    renderCalendar(sch.sections),
    h('div', { class: 'sched-list' }, ...sch.sections.map((s, i) => {
      const t = ratingOf(s);
      return h('div', { class: 'row small' },
        h('span', { style: { width: '10px', height: '10px', borderRadius: '3px', background: COLORS[i % COLORS.length] } }),
        h('b', {}, s.course), h('span', {}, [s.section && `§${s.section}`, s.crn && `CRN ${s.crn}`, s.instructor].filter(Boolean).join(' · ')),
        h('span', { class: `rating ${ratingClass(t)}`, style: { padding: '0 5px', fontSize: '11px' } }, t?.numRatings ? t.avgRating.toFixed(1) : '–'));
    })),
    h('button', {
      class: 'btn',
      onclick: (e) => {
        const crns = sch.sections.map((s) => s.crn).filter(Boolean).join(', ');
        navigator.clipboard.writeText(crns).then(
          () => (e.target.textContent = 'Copied!'),
          () => (e.target.textContent = `Couldn't copy. CRNs: ${crns}`),
        );
      },
    }, 'Copy CRNs for registration'),
  ));
  return out;
}

function renderCalendar(sections) {
  const timed = sections.flatMap((s, i) => s.meetings.filter((m) => m.start != null).map((m) => ({ s, m, color: COLORS[i % COLORS.length] })));
  const usesWeekend = timed.some(({ m }) => m.days.some((d) => d === 'S' || d === 'U'));
  const days = usesWeekend ? DAYS : DAYS.slice(0, 5);
  const startH = Math.min(8, ...timed.map(({ m }) => Math.floor(m.start / 60)));
  const endH = Math.max(17, ...timed.map(({ m }) => Math.ceil(m.end / 60)));
  const pxPerMin = 0.7;
  const height = (endH - startH) * 60 * pxPerMin;
  const top = (min) => (min - startH * 60) * pxPerMin;

  const hours = h('div', { class: 'hours', style: { height: `${height}px` } },
    ...range(startH, endH, 1).map((hr) => h('div', { class: 'hr', style: { top: `${top(hr * 60)}px` } }, fmtTime(hr * 60).replace(':00', ''))));
  const cols = days.map((d) =>
    h('div', { class: 'col', style: { height: `${height}px` } },
      ...range(startH, endH, 1).map((hr) => h('div', { class: 'hr', style: { top: `${top(hr * 60)}px` } })),
      ...timed.filter(({ m }) => m.days.includes(d)).map(({ s, m, color }) =>
        h('div', { class: 'blk', style: { top: `${top(m.start)}px`, height: `${(m.end - m.start) * pxPerMin}px`, background: color }, title: `${s.course} · ${s.instructor} · ${formatMeeting(m)}` },
          h('b', {}, s.course), h('br'), fmtTime(m.start)))));

  const online = sections.filter((s) => s.meetings.every((m) => m.start == null));
  return h('div', {},
    h('div', { class: 'cal', style: { '--days': days.length } },
      h('div', { class: 'dh' }), ...days.map((d) => h('div', { class: 'dh' }, DAY_NAMES[d])),
      hours, ...cols),
    online.length ? h('div', { class: 'small muted' }, `Online / no set time: ${online.map((s) => s.course).join(', ')}`) : null);
}

// ----- Settings -----
function renderSettings() {
  let input;
  const resultsBox = h('div', { class: 'row' });
  const search = async () => {
    resultsBox.replaceChildren(h('span', { class: 'muted small' }, 'Searching…'));
    try {
      const schools = await send({ type: 'RMP_SEARCH_SCHOOL', query: input.value });
      resultsBox.replaceChildren(...(schools.length ? schools.map((sc) =>
        h('button', { class: 'chip', onclick: () => setState({ school: sc, demo: false }) }, `${sc.name} (${sc.city}, ${sc.state})`))
        : [h('span', { class: 'muted small' }, 'No schools found.')]));
    } catch (e) {
      resultsBox.replaceChildren(h('span', { class: 'error small' }, e.message));
    }
  };
  return [
    tabHelp('Your school, demo mode and your data.', 'settings'),
    h('div', { class: 'card' },
      h('h2', {}, 'Your school on RateMyProfessors'),
      state.school ? h('div', {}, 'Selected: ', h('b', {}, state.school.name)) : h('div', { class: 'muted small' }, 'Search for your school so professor names can be matched.'),
      h('div', { class: 'row' },
        (input = h('input', { placeholder: 'School name', style: { flex: 1 }, onkeydown: (e) => e.key === 'Enter' && search() })),
        h('button', { class: 'btn', onclick: search }, 'Search')),
      resultsBox),
    h('div', { class: 'card' },
      h('h2', {}, 'Demo mode'),
      h('div', { class: 'muted small' }, 'Loads a fictional degree audit, sections and professor ratings so you can try every step without connecting a real portal.'),
      h('div', { class: 'row' },
        h('button', {
          class: 'btn primary',
          onclick: loadDemo,
        }, 'Load demo data'),
        state.demo ? h('button', { class: 'btn', onclick: () => setState({ demo: false }) }, 'Turn off demo') : null)),
    h('div', { class: 'card' },
      h('h2', {}, 'Your data'),
      h('div', { class: 'muted small' }, 'Everything is stored only in this browser. Nothing is sent anywhere except name lookups to RateMyProfessors.'),
      h('button', {
        class: 'btn',
        onclick: async () => {
          if (!confirm('Delete your saved requirements, plan, sections and cached ratings?')) return;
          await chrome.storage.local.clear();
          ratings.clear();
          reviews.clear();
          state = await getState();
          render();
        },
      }, 'Delete all my data')),
  ];
}

// ----- Bug report -----
async function openReport(patch) {
  if (patch) report = newReportForm(patch);
  reportNotice = '';
  tab = 'report';
  for (const x of document.querySelectorAll('#tabs button')) x.classList.remove('active');
  diag = await gatherDiagnostics();
  render();
  window.scrollTo(0, 0);
}

function reportMatch(section, teacher) {
  const context = teacher
    ? `Portal instructor: "${section.instructor}" (${section.course})\nMatched to RateMyProfessors: ${teacher.firstName} ${teacher.lastName}, ${teacher.department || 'unknown dept'}${teacher.url ? `\n${teacher.url}` : ''}`
    : `Portal instructor: "${section.instructor}" (${section.course})\nShown as: not found on RateMyProfessors`;
  openReport({
    category: 'match',
    description: teacher ? 'This professor was matched to the wrong RateMyProfessors profile.' : 'This professor has a RateMyProfessors profile, but the tool did not find it.',
    context,
  });
}

async function gatherDiagnostics() {
  const { lastConnector } = await chrome.storage.local.get('lastConnector');
  const all = [...ratings.values()];
  const ua = navigator.userAgentData;
  const chromeVer = ua?.brands?.find((b) => /chrom/i.test(b.brand))?.version;
  return {
    version: chrome.runtime.getManifest().version,
    browser: chromeVer ? `Chrome ${chromeVer} on ${ua.platform || 'unknown OS'}` : navigator.userAgent,
    demo: state.demo,
    school: state.school ? `${state.school.name} (${state.school.city}, ${state.school.state})` : '',
    connector: lastConnector ? `${lastConnector.name} at ${lastConnector.host} (${new Date(lastConnector.at).toLocaleString()})` : '',
    plan: state.plan,
    counts: {
      requirements: state.requirements.length,
      plan: state.plan.length,
      sections: Object.values(state.sections).reduce((n, list) => n + list.length, 0),
      lookups: all.length,
      notFound: all.filter((r) => r.status === 'done' && !r.teacher).length,
      lookupErrors: all.filter((r) => r.status === 'error').length,
    },
    errors: await getErrorLog(),
  };
}

function renderReport() {
  const preview = h('pre', { class: 'report-preview' });
  const update = () => {
    preview.textContent = buildReport(report, diag).body;
  };
  const bind = (key, prop = 'value') => (e) => {
    report[key] = e.target[prop];
    update();
  };
  const done = (msg) => {
    reportNotice = msg;
    render();
  };
  const ready = () => {
    if (report.description.trim()) return true;
    reportNotice = '';
    lastError = 'Please describe what happened first.';
    render();
    lastError = '';
    return false;
  };
  const current = () => buildReport(report, diag);

  update();
  return [
    h('div', { class: 'card' },
      h('div', { class: 'row spread' },
        h('h2', {}, 'Report a problem'),
        h('button', { class: 'btn link small', onclick: () => document.querySelector('[data-tab=needs]').click() }, '‹ Back')),
      h('div', { class: 'muted small' }, 'Tell us what went wrong or what would make this better. You will see exactly what gets shared before you send it.'),
      h('label', { class: 'small muted' }, 'What kind of problem?'),
      h('select', { onchange: bind('category') },
        ...Object.entries(CATEGORIES).map(([k, v]) => h('option', { value: k, selected: report.category === k }, v))),
      h('label', { class: 'small muted' }, 'What happened? *'),
      h('textarea', { placeholder: 'e.g. I clicked “Send open sections” on my registration page and nothing showed up for MATH 2270.', oninput: bind('description') }, report.description),
      h('label', { class: 'small muted' }, 'What did you expect to happen? (optional)'),
      h('textarea', { style: { minHeight: '50px' }, oninput: bind('expected') }, report.expected),
      h('label', { class: 'check small' },
        h('input', { type: 'checkbox', checked: report.includeDiagnostics, onchange: bind('includeDiagnostics', 'checked') }),
        h('span', {}, 'Include technical details', h('br'), h('span', { class: 'muted' }, 'Version, browser, which portal you used, item counts and recent error messages. No names, grades or reviews.'))),
      h('label', { class: 'check small' },
        h('input', { type: 'checkbox', checked: report.includeCourses, onchange: bind('includeCourses', 'checked') }),
        h('span', {}, 'Include my planned course codes', h('br'), h('span', { class: 'muted' }, 'Helps when sections or requirements are missing.'))),
    ),
    h('div', { class: 'card' },
      h('h2', {}, 'What will be shared'),
      preview,
      h('div', { class: 'row' },
        h('button', {
          class: 'btn primary',
          onclick: async () => {
            if (!ready()) return;
            const r = current();
            try {
              await navigator.clipboard.writeText(`${r.title}\n\n${r.body}`);
              done('Copied! Paste it into an email or message to the person who shared this tool.');
            } catch {
              done('Your browser blocked copying. Select the text in the box above and copy it by hand.');
            }
          },
        }, 'Copy report'),
        REPORT_EMAIL ? h('button', { class: 'btn', onclick: () => { if (!ready()) return; if (IS_PROTOTYPE) return done('Prototype: in the real extension, this opens the student\u2019s email app with the report addressed to you.'); window.open(mailtoUrl(REPORT_EMAIL, current())); done('Your email app should open with the report filled in.'); } }, 'Email report') : null,
        GITHUB_REPO ? h('button', { class: 'btn', onclick: () => { if (!ready()) return; window.open(githubIssueUrl(GITHUB_REPO, current()), '_blank'); done('A GitHub issue page opened in a new tab. Review it and click “Submit”.'); } }, 'Open on GitHub') : null,
        h('button', {
          class: 'btn',
          onclick: () => {
            if (!ready()) return;
            if (IS_PROTOTYPE) return done('Prototype: in the real extension, this saves the report as a text file.');
            const r = current();
            const a = h('a', { href: URL.createObjectURL(new Blob([`${r.title}\n\n${r.body}`], { type: 'text/plain' })), download: `schedule-helper-report-${new Date().toISOString().slice(0, 10)}.txt` });
            a.click();
            done('Report downloaded.');
          },
        }, 'Download'),
      ),
      reportNotice ? h('div', { class: 'success small' }, reportNotice) : null,
      diag?.errors.length
        ? h('button', {
            class: 'btn link small',
            onclick: async () => {
              await clearErrorLog();
              diag = await gatherDiagnostics();
              done('Error history cleared.');
            },
          }, `Clear error history (${diag.errors.length})`)
        : null,
    ),
  ];
}

function range(a, b, step) {
  const out = [];
  for (let x = a; x <= b; x += step) out.push(x);
  return out;
}

init();
