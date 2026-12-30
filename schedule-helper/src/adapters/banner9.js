// Connector for Ellucian Banner 9 Self-Service registration ("StudentRegistrationSsb").
// Used by hundreds of US colleges. Runs inside the student's own logged-in tab and uses the
// same JSON endpoints Banner's class search page uses, so no password ever touches this extension.

(() => {
  if (window.top !== window || window.__scheduleHelperBanner) return;
  window.__scheduleHelperBanner = true;

  const base = location.pathname.split('/StudentRegistrationSsb')[0] + '/StudentRegistrationSsb/ssb';
  const lib = import(chrome.runtime.getURL('src/lib/auditParser.js'));
  const token = () => document.querySelector('meta[name="synchronizerToken"]')?.content || '';
  const sessionId = () => Math.random().toString(36).slice(2, 7) + Date.now();
  const SOURCE = 'Banner 9 registration';

  // Records problems (message + website domain only) so a bug report can include them.
  async function logError(message) {
    try {
      const { errorLog = [] } = await chrome.storage.local.get('errorLog');
      errorLog.push({ at: new Date().toISOString(), source: SOURCE, host: location.hostname, message: String(message).slice(0, 300) });
      await chrome.storage.local.set({ errorLog: errorLog.slice(-30) });
    } catch { /* never break the page */ }
  }
  const markUsed = () => chrome.storage.local.set({ lastConnector: { name: SOURCE, host: location.hostname, at: new Date().toISOString() } });

  const DAY_KEYS = [['monday', 'M'], ['tuesday', 'T'], ['wednesday', 'W'], ['thursday', 'R'], ['friday', 'F'], ['saturday', 'S'], ['sunday', 'U']];

  // ---- Floating panel (shadow DOM keeps our styles away from the portal's) ----
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
    <style>
      .box{font:13px system-ui,sans-serif;background:#fff;color:#1b1f24;border:1px solid #d0d7de;border-radius:10px;
           box-shadow:0 6px 24px rgba(0,0,0,.15);padding:12px;width:260px;display:grid;gap:8px}
      b{font-size:14px} select,button,input{font:inherit;padding:6px 8px;border-radius:6px;border:1px solid #d0d7de}
      label{display:grid;gap:3px} input{width:100%;box-sizing:border-box} .hint{color:#57606a;font-size:11.5px}
      #open{background:#fff;color:#2f6feb;border:1px solid #2f6feb} [hidden]{display:none}
      button{background:#2f6feb;color:#fff;border:none;cursor:pointer} button:disabled{opacity:.6}
      .status{color:#57606a;font-size:12px;min-height:1em} .x{position:absolute;top:6px;right:10px;cursor:pointer;color:#57606a}
    </style>
    <div class="box"><span class="x" title="Hide">✕</span>
      <b>Schedule Helper</b>
      <label>Term <select id="term"><option>Loading terms…</option></select></label>
      <label>Courses <input id="codes" placeholder="e.g. HIST 213, CS 280" autocomplete="off"></label>
      <div class="hint">Subject code + number, separated by commas.</div>
      <button id="go">Find sections &amp; ratings</button>
      <div class="status" id="status"></div>
      <button id="open" hidden>Open Schedule Helper →</button>
    </div>`;
  document.documentElement.appendChild(host);
  const $ = (id) => root.getElementById(id);
  const status = (t) => ($('status').textContent = t);
  root.querySelector('.x').onclick = () => host.remove();

  // Keep the Courses field in step with the plan in the side panel (unless the student is typing).
  const showPlan = (plan = []) => {
    if (root.activeElement !== $('codes')) $('codes').value = plan.join(', ');
  };
  chrome.storage.local.get('plan').then(({ plan }) => showPlan(plan));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.plan) showPlan(changes.plan.newValue);
  });
  $('codes').addEventListener('keydown', (e) => e.key === 'Enter' && $('go').click());

  // Opens the side panel. Chrome allows this only right after a click.
  $('open').onclick = () => {
    chrome.runtime.sendMessage({ type: 'OPEN_PANEL' }).then((r) => {
      if (!r?.ok) status('Click the Schedule Helper icon in Chrome\u2019s toolbar (top right) to see your sections and ratings.');
    });
  };

  fetch(`${base}/classSearch/getTerms?searchTerm=&offset=1&max=30`, { credentials: 'include' })
    .then((r) => r.json())
    .then((terms) => {
      $('term').innerHTML = '';
      for (const t of terms) $('term').add(new Option(t.description, t.code));
    })
    .catch((e) => {
      status('Could not load terms. Make sure you are signed in. If this keeps happening, use “Report a problem” in the side panel.');
      logError(`Loading terms failed: ${e.message}`);
    });

  $('go').onclick = async () => {
    $('go').disabled = true;
    $('open').hidden = true;
    try {
      await run();
    } catch (e) {
      status(`Something went wrong: ${e.message}. Use “Report a problem” in the side panel to let us know.`);
      logError(`Fetching sections failed: ${e.message}`);
    } finally {
      $('go').disabled = false;
    }
  };

  // ---- Banner requests ----
  async function post(path, body) {
    const res = await fetch(`${base}/${path}`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
        'X-Synchronizer-Token': token(),
      },
      body: new URLSearchParams(body),
    });
    if (!res.ok) throw new Error(`Banner returned ${res.status}`);
    return res;
  }

  async function run() {
    const { parseCode, isExactNumber, matchesOption, optionCode, parseCourseList } = await lib;
    const { requirements = [], sections = {} } = await chrome.storage.local.get(['requirements', 'sections']);
    const typed = $('codes').value.trim();
    let codes = parseCourseList(typed);
    if (typed && !codes.length) {
      status('Use the subject code and number, like HIST 213 (not the full subject name). Codes appear next to each course on your registration page.');
      return;
    }
    if (!codes.length) codes = [...new Set(requirements.flatMap((r) => r.options.map(optionCode)))].slice(0, 40);
    if (!codes.length) {
      status('Type the courses you want to take in the Courses box above, like HIST 213, CS 280.');
      return;
    }
    await chrome.storage.local.set({ plan: codes }); // the side panel shows these as this term's plan

    const term = $('term').value;
    const termName = $('term').selectedOptions[0]?.textContent || term;
    const uniqueSessionId = sessionId();
    await post('term/search?mode=search', { term, studyPath: '', studyPathText: '', startDatepicker: '', endDatepicker: '', uniqueSessionId });

    const found = {};
    let total = 0;
    for (const code of codes) {
      const opt = parseCode(code);
      status(`Searching ${code}…`);
      await post('classSearch/resetDataForm', {});
      const params = new URLSearchParams({
        txt_subject: opt.subject, txt_term: term, startDatepicker: '', endDatepicker: '', uniqueSessionId,
        pageOffset: '0', pageMaxSize: '500', sortColumn: 'subjectDescription', sortDirection: 'asc',
      });
      if (isExactNumber(opt.number)) params.set('txt_courseNumber', opt.number);
      const res = await fetch(`${base}/searchResults/searchResults?${params}`, {
        credentials: 'include',
        headers: { 'X-Requested-With': 'XMLHttpRequest', 'X-Synchronizer-Token': token() },
      });
      const json = await res.json();
      found[code] = (json.data || [])
        .filter((d) => matchesOption(opt, d.subject, d.courseNumber))
        .map((d) => toSection(d, term));
      total += found[code].length;
      await new Promise((r) => setTimeout(r, 250)); // be gentle with the school's server
    }

    const empty = codes.filter((c) => !found[c].length);
    if (empty.length) logError(`No sections found in ${termName} for: ${empty.join(', ')}`);
    markUsed();
    await chrome.storage.local.set({ sections: { ...sections, ...found }, sectionsTerm: termName });
    status(`Found ${total} section(s) for ${codes.length} course(s)${empty.length ? ` (none offered for ${empty.join(', ')})` : ''}.`);
    $('open').hidden = false;
  }

  // ---- Banner JSON -> our section format ----
  const decode = (s) => new DOMParser().parseFromString(String(s ?? ''), 'text/html').documentElement.textContent;
  const toMinutes = (hhmm) => (hhmm ? Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(2)) : null);

  function toSection(d, term) {
    const faculty = d.faculty || [];
    const primary = faculty.find((f) => f.primaryIndicator) || faculty[0];
    const meetings = (d.meetingsFaculty || [])
      .map((m) => m.meetingTime)
      .filter(Boolean)
      .map((mt) => ({
        days: DAY_KEYS.filter(([k]) => mt[k]).map(([, v]) => v),
        start: toMinutes(mt.beginTime),
        end: toMinutes(mt.endTime),
        location: [mt.buildingDescription, mt.room].filter(Boolean).join(' '),
      }));
    return {
      id: `${term}-${d.courseReferenceNumber}`,
      crn: d.courseReferenceNumber,
      course: `${d.subject} ${d.courseNumber}`,
      title: decode(d.courseTitle),
      section: d.sequenceNumber,
      instructor: primary ? decode(primary.displayName) : 'TBA',
      seatsAvailable: d.seatsAvailable,
      maxSeats: d.maximumEnrollment,
      waitlist: d.waitAvailable,
      credits: d.creditHours ?? d.creditHourLow,
      method: d.instructionalMethodDescription || '',
      meetings: meetings.length ? meetings : [{ days: [], start: null, end: null, location: 'Online / TBA' }],
    };
  }
})();
