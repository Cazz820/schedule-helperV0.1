// First-run walkthrough. Opens automatically the first time someone opens the side panel,
// and any time from "How it works" (top of the panel) or the "How this tab works" links.
// Written for students at any school: no school-specific wording.

/** Step ids, in order. Tabs link to their own step with openTour('<id>'). */
export const TOUR_STEPS = ['welcome', 'flow', 'school', 'needs', 'registration', 'sections', 'schedules', 'settings', 'done'];

const SITE = 'Your school’s website';
const APP = 'Schedule Helper';

/**
 * h: the panel's element helper. i: current step index.
 * act: { next, back, close, pickSchool, tryDemo, startNeeds }
 */
export function renderTour(h, i, act) {
  const b = (text) => h('b', {}, text);
  const li = (...kids) => h('li', {}, ...kids);
  const where = (kind) => h('span', { class: `pill ${kind === SITE ? 'site' : 'app'}` }, kind);
  const flowStep = (n, kind, ...kids) =>
    h('li', { class: 'flow-step' }, h('span', { class: 'flow-n', 'aria-hidden': 'true' }, String(n)), h('div', {}, where(kind), h('div', {}, ...kids)));
  const scoreKey = (cls, badge, text) => h('span', { class: 'row small' }, h('span', { class: `rating ${cls}`, style: { padding: '0 6px', fontSize: '11px' } }, badge), text);

  const steps = {
    welcome: {
      title: 'Welcome to Schedule Helper',
      body: [
        h('p', {}, 'Schedule Helper puts three things in one place, so you can plan next term without juggling tabs:'),
        h('ul', {},
          li(b('What you still need'), ' for your degree'),
          li(b('Which sections are offered'), ': days, times and open seats'),
          li(b('How students rate each professor'), ' on RateMyProfessors')),
        h('p', {}, 'Then it builds weekly schedules with no time conflicts, ranked by professor ratings.'),
        h('p', { class: 'muted small' }, 'Works for any college. It reads your school’s pages for you if your school uses DegreeWorks (degree audits) or Banner (class registration). At other schools, you paste or type the same information. Everything stays in your browser, and Schedule Helper never sees your password.'),
      ],
    },
    flow: {
      title: 'How it works: a little back and forth',
      body: [
        h('p', {}, 'You’ll switch between your school’s website and this panel a few times. Here’s the whole trip:'),
        h('ol', { class: 'flow' },
          flowStep(1, SITE, 'Open your ', b('degree audit'), '. Click ', b('Send what I still need'), ' in the Schedule Helper box in the bottom-right corner.'),
          flowStep(2, APP, 'On ', b('Needs'), ', tap the courses you want to take this term.'),
          flowStep(3, SITE, 'Open your ', b('class registration'), ' or class search page. In the Schedule Helper box, pick the term and click ', b('Find sections & ratings'), '.'),
          flowStep(4, APP, 'Compare professors on ', b('Sections'), ', then build options on ', b('Schedules'), '.'),
          flowStep(5, SITE, 'Register for your classes using the CRNs you copied. Schedule Helper never registers you.')),
        h('p', { class: 'muted small' }, 'Open this panel any time by clicking the Schedule Helper icon in Chrome’s toolbar (top right). If you don’t see it, click the puzzle-piece icon and pin it.'),
      ],
    },
    school: {
      title: 'First: pick your school',
      body: [
        h('p', {}, 'Go to ', b('Settings'), ' and search for your school. This lets Schedule Helper find your professors on RateMyProfessors.'),
        h('p', {}, 'You only do this once.'),
        h('p', { class: 'muted small' }, 'Until you pick a school, everything else still works. Sections just show “–” instead of a rating.'),
      ],
    },
    needs: {
      title: 'Tab 1 · Needs',
      body: [
        h('p', {}, 'Shows every requirement still left in your degree, and the courses that count for each one.'),
        h('p', {}, b('Three ways to fill it in:')),
        h('ul', {},
          li(b('From your degree audit:'), ' click ', b('Send what I still need'), ' in the Schedule Helper box on the audit page.'),
          li(b('Paste it:'), ' no box on your audit page? Select the whole page (Ctrl+A or Cmd+A), copy it, paste it into the big box on Needs, and click ', b('Find what I still need'), '.'),
          li(b('Type it:'), ' add course codes like ', h('code', {}, 'ENGL 102'), ' (subject code + number).')),
        h('p', {}, b('Then pick your courses:'), ' tap a course to add it to ', b('This term’s plan'), '. Tap it again to remove it.'),
        h('p', { class: 'muted small' }, 'Some requirements are grouped: “Pick 1 of these options” means any one choice counts. Long lists have a “Show all” button.'),
      ],
    },
    registration: {
      title: 'On your registration page',
      body: [
        h('p', {}, 'On your school’s class registration or class search page, a ', b('Schedule Helper box'), ' appears in the bottom-right corner:'),
        h('ul', {},
          li(b('Term:'), ' choose the semester you’re planning.'),
          li(b('Courses:'), ' filled in from your plan. You can type more, like ', h('code', {}, 'HIST 213, CS 280'), '.'),
          li(b('Find sections & ratings:'), ' collects every section of those courses.'),
          li(b('Open Schedule Helper:'), ' jumps back to this panel.')),
        h('p', { class: 'muted small' }, 'No box on your registration page? Your school uses a system Schedule Helper can’t read yet. You can still add sections by hand at the bottom of the Sections tab.'),
      ],
    },
    sections: {
      title: 'Tab 2 · Sections',
      body: [
        h('p', {}, 'Lists every section of the courses in your plan: days, times, open seats and CRN (the course registration number you use to sign up).'),
        h('p', {}, b('The colored score'), ' is the professor’s overall quality on RateMyProfessors, out of 5:'),
        h('div', { class: 'score-key' },
          scoreKey('r-good', '4.0+', 'great'), scoreKey('r-ok', '3.0–3.9', 'okay'), scoreKey('r-bad', 'under 3', 'low'), scoreKey('r-none', '–', 'no ratings found')),
        h('ul', {},
          li('Under each name: number of ratings, difficulty, and the percent who would take them again.'),
          li(b('Show reviews'), ' to read what students wrote.'),
          li('Uncheck ', b('use'), ' to leave a section out of your schedules.'),
          li(b('Wrong match?'), ' tells us when a rating belongs to a different professor.')),
      ],
    },
    schedules: {
      title: 'Tab 3 · Schedules',
      body: [
        h('p', {}, 'Builds every combination of your sections that has no time conflicts, then ranks them.'),
        h('ul', {},
          li(b('Preferences:'), ' earliest and latest class times, days off, a minimum professor rating, and open seats only.'),
          li(b('What matters most:'), ' “Best professors” ranks by ratings; “Compact schedule” favors fewer gaps and fewer days on campus.'),
          li('Click ', b('Build schedules'), ', then use ', b('Prev'), ' and ', b('Next'), ' to flip through options on the weekly calendar.'),
          li(b('Copy CRNs for registration'), ', then paste them into your school’s registration page (often called “Enter CRNs” or “Add classes”).')),
        h('p', { class: 'muted small' }, 'Seats change fast. Check that a section is still open when you register.'),
      ],
    },
    settings: {
      title: 'Settings and getting help',
      body: [
        h('ul', {},
          li(b('Settings:'), ' your school for ratings, ', b('Demo mode'), ' (try everything with made-up data), and ', b('Delete all my data'), '.'),
          li(b('Report a problem'), ' (top of this panel): send a bug report or idea. You see exactly what’s shared before you send it.'),
          li(b('How it works'), ' (top of this panel): reopen this tour any time. Each tab also has a “How this tab works” link.')),
        h('p', { class: 'muted small' }, 'Ratings come from RateMyProfessors and can be missing or out of date for some professors. Always confirm requirements with your advisor or official degree audit.'),
      ],
    },
    done: {
      title: 'You’re ready',
      body: [
        h('p', {}, 'Where would you like to start?'),
        h('div', { class: 'tour-choices' },
          h('button', { class: 'btn primary', onclick: act.pickSchool }, 'Pick my school'),
          h('button', { class: 'btn', onclick: act.tryDemo }, 'Try the demo first'),
          h('button', { class: 'btn', onclick: act.startNeeds }, 'Go to Needs')),
      ],
    },
  };

  const id = TOUR_STEPS[i];
  const s = steps[id];
  const last = i === TOUR_STEPS.length - 1;
  const card = h('div', { class: 'tour', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tourTitle', tabindex: '-1' },
    h('div', { class: 'row spread' },
      h('span', { class: 'muted small' }, `Step ${i + 1} of ${TOUR_STEPS.length}`),
      h('button', { class: 'btn link small', onclick: act.close }, last ? 'Close' : 'Skip tour')),
    h('h2', { id: 'tourTitle' }, s.title),
    h('div', { class: 'tour-body' }, ...s.body),
    h('div', { class: 'dots', 'aria-hidden': 'true' }, ...TOUR_STEPS.map((_, n) => h('span', { class: n === i ? 'on' : '' }))),
    h('div', { class: 'row spread' },
      h('button', { class: 'btn', onclick: act.back, disabled: i === 0 }, '‹ Back'),
      last ? null : h('button', { class: 'btn primary', onclick: act.next }, i === 0 ? 'Show me how' : 'Next ›')),
  );
  const backdrop = h('div', {
    class: 'tour-backdrop',
    onkeydown: (e) => {
      if (e.key === 'Escape') act.close();
      else if (e.key === 'ArrowRight' && !last) act.next();
      else if (e.key === 'ArrowLeft' && i > 0) act.back();
    },
  }, card);
  return { backdrop, card };
}
