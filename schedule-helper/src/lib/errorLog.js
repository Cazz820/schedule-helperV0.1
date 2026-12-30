// Keeps the last 30 errors in local storage so a bug report can show what went wrong.
// Stores only the error message, where it happened, and the website's domain — no student data.

export const LOG_KEY = 'errorLog';
const MAX = 30;

export async function logError(source, error, extra = {}) {
  try {
    const message = String(error?.message || error || 'Unknown error').slice(0, 300);
    const { [LOG_KEY]: log = [] } = await chrome.storage.local.get(LOG_KEY);
    const last = log[log.length - 1];
    // Don't fill the log with the same error repeated.
    if (last && last.source === source && last.message === message) {
      last.count = (last.count || 1) + 1;
      last.at = new Date().toISOString();
    } else {
      log.push({ at: new Date().toISOString(), source, message, ...extra });
    }
    await chrome.storage.local.set({ [LOG_KEY]: log.slice(-MAX) });
  } catch {
    /* logging must never break the app */
  }
}

export async function getErrorLog() {
  const { [LOG_KEY]: log = [] } = await chrome.storage.local.get(LOG_KEY);
  return log;
}

export function clearErrorLog() {
  return chrome.storage.local.remove(LOG_KEY);
}
