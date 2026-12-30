// Background service worker: answers RateMyProfessors questions for the side panel,
// with a 7-day cache so each professor is looked up at most once a week.

import * as rmp from './lib/rmp.js';
import { parseFacultyName, bestMatch, normalize } from './lib/nameMatch.js';
import { DEMO_TEACHERS, DEMO_REVIEWS } from '../demo/sample.js';
import { logError } from './lib/errorLog.js';

const TTL = 7 * 24 * 60 * 60 * 1000;

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'OPEN_PANEL') {
    // Must run right away: Chrome only opens the side panel straight after the student's click.
    chrome.sidePanel.open({ tabId: sender.tab.id }).then(
      () => sendResponse({ ok: true }),
      (err) => sendResponse({ ok: false, error: err.message }),
    );
    return true;
  }
  handle(msg).then(
    (data) => sendResponse({ ok: true, data }),
    (err) => {
      logError(`background:${msg.type}`, err);
      sendResponse({ ok: false, error: err.message || String(err) });
    },
  );
  return true; // keep the channel open for the async answer
});

async function handle(msg) {
  const { school, demo } = await chrome.storage.local.get(['school', 'demo']);
  switch (msg.type) {
    case 'RMP_SEARCH_SCHOOL':
      return rmp.searchSchools(msg.query);
    case 'RMP_LOOKUP':
      return demo ? demoLookup(msg.name) : lookupProfessor(msg.name, school);
    case 'RMP_REVIEWS':
      return demo ? DEMO_REVIEWS[msg.teacherId] || [] : rmp.getReviews(msg.teacherId);
    default:
      throw new Error(`Unknown message ${msg.type}`);
  }
}

async function lookupProfessor(rawName, school) {
  if (!school?.id) throw new Error('Pick your school in Settings first.');
  const parsed = parseFacultyName(rawName);
  if (!parsed) return null;

  const key = `rmp:${school.id}:${normalize(parsed.first)}:${normalize(parsed.last)}`;
  const cached = (await chrome.storage.local.get(key))[key];
  if (cached && Date.now() - cached.at < TTL) return cached.teacher;

  let teachers = await rmp.searchTeachers(parsed.full, school.id);
  let teacher = bestMatch(parsed, teachers);
  if (!teacher && parsed.first) {
    teachers = await rmp.searchTeachers(parsed.last, school.id);
    teacher = bestMatch(parsed, teachers);
  }
  if (teacher) teacher = { ...teacher, url: rmp.teacherUrl(teacher) };

  await chrome.storage.local.set({ [key]: { at: Date.now(), teacher } });
  return teacher;
}

function demoLookup(rawName) {
  const t = bestMatch(rawName, DEMO_TEACHERS);
  return t ? { ...t, url: null } : null;
}
