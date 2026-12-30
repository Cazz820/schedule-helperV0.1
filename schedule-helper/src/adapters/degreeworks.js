// Connector for Ellucian DegreeWorks degree audits (used by 1,000+ colleges).
// Reads the "Still needed:" lines from the audit the student already has open.

(() => {
  if (window.top !== window || window.__scheduleHelperDW) return;
  window.__scheduleHelperDW = true;

  const SOURCE = 'DegreeWorks audit';

  // Records problems (message + website domain only) so a bug report can include them.
  async function logError(message) {
    try {
      const { errorLog = [] } = await chrome.storage.local.get('errorLog');
      errorLog.push({ at: new Date().toISOString(), source: SOURCE, host: location.hostname, message: String(message).slice(0, 300) });
      await chrome.storage.local.set({ errorLog: errorLog.slice(-30) });
    } catch { /* never break the page */ }
  }
  const markUsed = () => chrome.storage.local.set({ lastConnector: { name: SOURCE, host: location.hostname, at: new Date().toISOString() } });

  const lib = import(chrome.runtime.getURL('src/lib/auditParser.js'));

  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
    <style>
      .box{font:13px system-ui,sans-serif;background:#fff;color:#1b1f24;border:1px solid #d0d7de;border-radius:10px;
           box-shadow:0 6px 24px rgba(0,0,0,.15);padding:12px;width:250px;display:grid;gap:8px}
      button{font:inherit;padding:6px 8px;border-radius:6px;background:#2f6feb;color:#fff;border:none;cursor:pointer}
      .status{color:#57606a;font-size:12px} #open{background:#fff;color:#2f6feb;border:1px solid #2f6feb} [hidden]{display:none} .x{position:absolute;top:6px;right:10px;cursor:pointer;color:#57606a}
    </style>
    <div class="box"><span class="x">✕</span>
      <b>Schedule Helper</b>
      <button id="go">Send what I still need</button>
      <div class="status" id="status">Open your audit and expand all sections first.</div>
      <button id="open" hidden>Open Schedule Helper →</button>
    </div>`;
  document.documentElement.appendChild(host);
  const status = (t) => (root.getElementById('status').textContent = t);
  root.querySelector('.x').onclick = () => host.remove();
  root.getElementById('open').onclick = () =>
    chrome.runtime.sendMessage({ type: 'OPEN_PANEL' }).then((r) => {
      if (!r?.ok) status('Click the Schedule Helper icon in Chrome\u2019s toolbar (top right) to continue.');
    });

  // Classic DegreeWorks puts the audit in frames; read any we are allowed to.
  function auditText() {
    let text = document.body?.innerText || '';
    for (const f of document.querySelectorAll('iframe, frame')) {
      try {
        text += '\n' + (f.contentDocument?.body?.innerText || '');
      } catch {
        /* cross-origin frame: skip */
      }
    }
    return text;
  }

  root.getElementById('go').onclick = async () => {
    const { parseAuditText } = await lib;
    const reqs = parseAuditText(auditText(), 'degreeworks');
    if (!reqs.length) {
      status('No "Still needed" items found. Make sure the audit has finished loading and all blocks are expanded.');
      logError(`No "Still needed" items found (page had ${auditText().length} characters of text)`);
      return;
    }
    const { requirements = [] } = await chrome.storage.local.get('requirements');
    const kept = requirements.filter((r) => r.source !== 'degreeworks');
    markUsed();
    await chrome.storage.local.set({ requirements: [...kept, ...reqs] });
    status(`Sent ${reqs.length} requirement(s). Next, pick the courses to take this term in the side panel.`);
    root.getElementById('open').hidden = false;
  };
})();
