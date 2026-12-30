// The left side of the prototype: example school pages (fictional) with the extension's
// floating buttons. The buttons do what the real connectors do, using the same parser and
// the same storage keys, so the side panel reacts exactly as it would in Chrome.

import { parseAuditText, optionCode, parseCode, matchesOption, parseCourseList } from './src/lib/auditParser.js';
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
  store.data = { school: SCHOOL, demo: false, tutorialSeen: !!store.data?.tutorialSeen };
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
      <label>Courses <input id="codes" placeholder="e.g. CSCI 2720, MATH 2270" autocomplete="off" style="font:inherit;padding:6px;border-radius:6px;border:1px solid #d0d7de;width:100%;box-sizing:border-box"></label>
      <div class="st">Subject code + number, separated by commas.</div>
      <button id="go">Find sections &amp; ratings</button>
      <div class="st" id="st"></div>
      <button id="open" hidden style="background:#fff;color:#2f6feb;border:1px solid #2f6feb">Open Schedule Helper →</button>
    </div>`;
  const codesBox = document.getElementById('codes');
  codesBox.value = (store.data.plan || []).join(', ');
  codesBox.addEventListener('keydown', (e) => e.key === 'Enter' && document.getElementById('go').click());
  document.getElementById('open').onclick = () => {
    // In Chrome this opens the side panel; here the panel is always visible, so jump to its Sections tab.
    panel.contentDocument?.querySelector('[data-tab=sections]')?.click();
    panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  document.getElementById('go').onclick = async () => {
    const st = document.getElementById('st');
    const { requirements = [], sections = {} } = await chrome.storage.local.get(['requirements', 'sections']);
    const typed = codesBox.value.trim();
    let codes = parseCourseList(typed);
    if (typed && !codes.length) {
      st.textContent = 'Use the subject code and number, like CSCI 2720 (not the full subject name).';
      return;
    }
    if (!codes.length) codes = [...new Set(requirements.flatMap((r) => r.options.map(optionCode)))];
    if (!codes.length) {
      st.textContent = 'Type the courses you want to take in the Courses box above, like CSCI 2720, MATH 2270.';
      return;
    }
    await chrome.storage.local.set({ plan: codes });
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
    st.textContent = `Found ${total} section(s) for ${codes.length} course(s).`;
    document.getElementById('open').hidden = false;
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
    school: SCHOOL, demo: false, tutorialSeen: !!store.data.tutorialSeen, requirements,
    plan: ['CSCI 2720', 'CSCI 3030', 'MATH 2270', 'CSCI 4@', 'ENGL 1102'],
    sections: DEMO_SECTIONS, sectionsTerm: TERM,
  };
  reloadPanel();
  show('reg');
};

startState();
listen();
show('audit');
