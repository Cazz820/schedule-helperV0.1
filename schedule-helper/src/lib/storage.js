// Everything is stored locally in the browser (chrome.storage.local). Nothing is sent to a server.

export const DEFAULTS = {
  requirements: [], // from the degree audit
  plan: [], // course codes the student wants this term, e.g. ['CSCI 2720', 'CSCI 4@']
  sections: {}, // code -> sections[] (from the registration portal)
  sectionsTerm: '',
  school: null, // { id, name, city, state } on RateMyProfessors
  demo: false,
  tutorialSeen: false, // first-run walkthrough has been closed
  prefs: { earliest: null, latest: null, daysOff: [], openOnly: true, minRating: 0, excluded: [], priority: 'professors' },
};

export async function getState() {
  const stored = await chrome.storage.local.get(Object.keys(DEFAULTS));
  const state = { ...DEFAULTS, ...stored };
  state.prefs = { ...DEFAULTS.prefs, ...(stored.prefs || {}) };
  return state;
}

export function setState(patch) {
  return chrome.storage.local.set(patch);
}

export function onStateChange(cb) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (Object.keys(changes).some((k) => k in DEFAULTS)) cb(changes);
  });
}
