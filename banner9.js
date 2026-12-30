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
      b{font-size:14px} select,button{font:inherit;padding:6px 8px;border-radius:6px;border:1px solid #d0d7de}
      button{background:#2f6feb;color:#fff;border:none;cursor:pointer} button:disabled{opacity:.6}
      .status{color:#57606a;font-size:12px;min-height:1em} .x{position:absolute;top:6px;right:10px;cursor:pointer;color:#57606a}
    </style>
    <div class="box"><span class="x" title="Hide">✕</span>
      <b>Schedule Helper</b>
      <label>Term <select id="term"><option>Loading terms…</option></select></label>
      <button id="go">Send open sections for my courses</button>
      <div class="status" id="status"></div>
    </div>`;
  document.documentElement.appendChild(host);
  const $ = (id) => root.getElementById(id);
  const status = (t) => ($('status').textContent = t);
  root.querySelector('.x').onclick = () => host.remove();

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
    const { parseCode, isExactNumber, matchesOption, optionCode } = await lib;
    const { plan = [], requirements = [], sections = {} } = await chrome.storage.local.get(['plan', 'requirements', 'sections']);
    const codes = plan.length
      ? plan
      : [...new Set(requirements.flatMap((r) => r.options.map(optionCode)))].slice(0, 40);
    if (!codes.length) {
      status('First import your degree audit (or add courses) in the Schedule Helper side panel.');
      return;
    }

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
    status(`Sent ${total} sections for ${codes.length} course(s). Open the side panel to see ratings and build schedules.`);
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
