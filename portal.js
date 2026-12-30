// The left side of the prototype: example school pages (fictional) with the extension's
// floating buttons. The buttons do what the real connectors do, using the same parser and
// the same storage keys, so the side panel reacts exactly as it would in Chrome.

import { parseAuditText, optionCode, parseCode, matchesOption } from './src/lib/auditParser.js';
import { formatMeeting } from './src/lib/schedule.js';
import { DEMO_AUDIT_TEXT, DEMO_SECTIONS } from './demo/sample.js';

const store = window.__sbStore;
const portal = document.getElementById('portal');
const addr = document.getElementById('addr');
const panel = document.getElementById('panel');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const SCHOOL = { id: 'demo', name: 'Demo State University', city: 'Springfield', state: 'ST' };
const ALL_SECTIONS = [...new Map(Object.values(DEMO_SECTIONS).flat().map((s) => [s.id, s])).values()];
const TERM = 'Fall 2027 (example)';
let view = 'audit';

function startState() {
  store.data = { school: SCHOOL, demo: false };
}

// ---------- Degree audit page ----------
function auditBlocks() {
  const lines = DEMO_AUDIT_TEXT.split('\n').slice(1);
  const blocks = [
    { label: 'Introduction to Programming', done: 'Completed: CSCI 1301 (A-), Fall 2026' },
    { label: 'Calculus I and II', done: 'Completed: MATH 2250 (B+), MATH 2260 (B)' },
  ];
  for (let i = 0; i < lines.length; i += 2) blocks.push({ label: lines[i], need: lines[i + 1] });
  return blocks;
}

function renderAudit() {
  addr.textContent = 'https://audit.demostate.example/dashboard';
  portal.innerHTML = `
    <div class="school"><div class="crest" aria-hidden="true">D</div>
      <div><h2>Demo State University</h2><small>Degree audit · B.S. Computer Science · Example student</small></div></div>
    ${auditBlocks().map((b) => `
      <div class="block">
        <h3>${esc(b.label)} ${b.need ? '<span class="tag">Not complete</span>' : '<span class="tag ok">Complete</span>'}</h3>
        <p class="${b.need ? 'need' : 'done'}">${esc(b.need || b.done)}</p>
      </div>`).join('')}
    <div class="float" id="float">
      <b>Schedule Helper</b>
      <button id="go">Send what I still need</button>
      <div class="st" id="st">Open your audit and expand all sections first.</div>
    </div>`;
  document.getElementById('go').onclick = async () => {
    // Same as the real connector: read the page's text and find "Still needed" lines.
    const text = auditBlocks().map((b) => `${b.label}\n${b.need || b.done}`).join('\n');
    const reqs = parseAuditText(text, 'degreeworks');
    const { requirements = [] } = await chrome.storage.local.get('requirements');
    await chrome.storage.local.set({
      requirements: [...requirements.filter((r) => r.source !== 'degreeworks'), ...reqs],
      lastConnector: { name: 'Degree audit (prototype)', host: 'audit.demostate.example', at: new Date().toISOString() },
    });
    document.getElementById('st').textContent = `Sent ${reqs.length} requirements. Now tap courses in the side panel →`;
  };
}

// ---------- Class registration page ----------
function renderRegistration() {
  addr.textContent = 'https://register.demostate.example/class-search';
  portal.innerHTML = `
    <div class="school"><div class="crest" aria-hidden="true">D</div>
      <div><h2>Demo State University</h2><small>Class registration · Class search</small></div></div>
    <div class="form">
      <label>Term <select><option>${esc(TERM)}</option></select></label>
      <label>Subject <input value="All subjects" aria-label="Subject"></label>
    </div>
    <div class="tblwrap"><table>
      <thead><tr><th>Course</th><th>Title</th><th>CRN</th><th>Instructor</th><th>Meets</th><th>Seats</th></tr></thead>
      <tbody>${ALL_SECTIONS.map((s) => `
        <tr><td>${esc(s.course)}-${esc(s.section)}</td><td>${esc(s.title)}</td><td>${esc(s.crn)}</td>
        <td>${esc(s.instructor)}</td><td>${esc(s.meetings.map(formatMeeting).join(', '))}</td>
        <td>${s.seatsAvailable}/${s.maxSeats}</td></tr>`).join('')}</tbody>
    </table></div>
    <div class="float" id="float">
      <b>Schedule Helper</b>
      <label>Term <select id="term"><option>${esc(TERM)}</option></select></label>
      <button id="go">Send open sections for my courses</button>
      <div class="st" id="st"></div>
    </div>`;
  document.getElementById('go').onclick = async () => {
    const st = document.getElementById('st');
    const { plan = [], requirements = [], sections = {} } = await chrome.storage.local.get(['plan', 'requirements', 'sections']);
    const codes = plan.length ? plan : [...new Set(requirements.flatMap((r) => r.options.map(optionCode)))];
    if (!codes.length) {
      st.textContent = 'First import your degree audit (or add courses) in the Schedule Helper side panel.';
      return;
    }
    st.textContent = 'Searching…';
    await new Promise((r) => setTimeout(r, 500));
    const found = {};
    let total = 0;
    for (const code of codes) {
      const opt = parseCode(code);
      found[code] = ALL_SECTIONS.filter((s) => {
        const [subj, num] = s.course.split(' ');
        return matchesOption(opt, subj, num);
      });
      total += found[code].length;
    }
    await chrome.storage.local.set({
      sections: { ...sections, ...found },
      sectionsTerm: TERM,
      lastConnector: { name: 'Class registration (prototype)', host: 'register.demostate.example', at: new Date().toISOString() },
    });
    st.textContent = `Sent ${total} sections for ${codes.length} course(s). See them in the side panel’s Sections tab →`;
  };
}

// ---------- tabs, step tracker, buttons ----------
function show(next) {
  view = next;
  document.getElementById('tab-audit').setAttribute('aria-selected', view === 'audit');
  document.getElementById('tab-reg').setAttribute('aria-selected', view === 'reg');
  (view === 'audit' ? renderAudit : renderRegistration)();
  updateSteps();
}

function currentStep() {
  const d = store.data;
  if (!d.requirements?.length) return 1;
  if (!d.plan?.length) return 2;
  if (!d.plan.some((c) => d.sections?.[c]?.length)) return 3;
  return 4;
}

function updateSteps() {
  const step = currentStep();
  [...document.querySelectorAll('#steps li')].forEach((li, i) => li.classList.toggle('now', i + 1 === step));
  // Nudge toward the page the next step happens on.
  const f = document.getElementById('float');
  const wanted = (step === 1 && view === 'audit') || (step === 3 && view === 'reg');
  f?.classList.toggle('pulse', wanted);
}

function listen() {
  store.listeners.push(() => updateSteps());
}

function reloadPanel() {
  store.listeners.length = 0; // drop the old panel's listeners
  listen();
  panel.src = 'panel.html';
}

document.getElementById('tab-audit').onclick = () => show('audit');
document.getElementById('tab-reg').onclick = () => show('reg');
document.getElementById('reset').onclick = () => {
  startState();
  reloadPanel();
  show('audit');
};
document.getElementById('fill').onclick = () => {
  const requirements = parseAuditText(DEMO_AUDIT_TEXT, 'degreeworks');
  store.data = {
    school: SCHOOL, demo: false, requirements,
    plan: ['CSCI 2720', 'CSCI 3030', 'MATH 2270', 'CSCI 4@', 'ENGL 1102'],
    sections: DEMO_SECTIONS, sectionsTerm: TERM,
  };
  reloadPanel();
  show('reg');
};

startState();
listen();
show('audit');
