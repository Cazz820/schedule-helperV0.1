# Schedule Helper

A Chrome extension that shows students, in one side panel, **which classes they still need**, **which sections are offered**, and **how each professor is rated on RateMyProfessors**. It then builds conflict-free weekly schedules ranked by professor quality.

It runs inside the student's own browser, using portals they are already logged in to. The extension never sees a password, and all data stays on the student's computer.

---

## Try it in 2 minutes

1. Open Chrome and go to `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose this `schedule-helper` folder.
4. Click the extension's toolbar icon to open the side panel.
5. Go to **Settings → Load demo data** to try every step with a fictional school.

---

## First-time walkthrough

The first time anyone opens the side panel, a 9-screen tour explains the back-and-forth between their school's website and the panel, then each tab (Needs, Sections, Schedules, Settings). It ends with three choices: pick your school, try the demo, or start on Needs.

- **Reopen it any time:** **How it works** at the top of the panel, or **How this tab works** at the top of each tab (opens the tour on that tab's screen).
- **Edit the wording:** everything is in `src/sidepanel/tutorial.js`.
- **For every school:** the tour uses no school-specific wording. It explains what to do when a school's pages can't be read automatically (paste the audit, add sections by hand).

---

## How a student uses it

- **Step 1 · Needs:** Open the DegreeWorks audit and click the floating **"Send what I still need"** button. If your school uses something else, paste your audit text or type course codes.
- **Pick courses:** Tap the courses you want this term. Wildcards like "CSCI 4000-level (any)" are supported.
- **Step 2 · Sections:** On the Banner registration page, type the courses in the floating box's **Courses** field (like `HIST 213, CS 280`) and click **Find sections & ratings**, then **Open Schedule Helper**. Each section shows the professor's rating, difficulty, "would take again" percentage, and written reviews.
- **Step 3 · Schedules:** Set preferences (earliest/latest time, days off, minimum rating, open seats only), then click **Build schedules**. Flip through ranked options on a weekly calendar and copy the CRNs (course registration numbers) into registration.

---

## Clickable prototype

`prototype/` holds a web page that runs the real extension code next to example school pages, with made-up data. Anyone can try it in a browser without installing anything.

- **Rebuild after changes:** run `prototype/build.sh`. It copies the current extension files into `prototype/dist/`, so the prototype always matches the extension.
- **Your email stays out:** the prototype uses a placeholder report address, and the build stops if the real one ever slips in.

---

## Bug reports

Students can click **Report a problem** (top of the side panel) or **Wrong match?** under any professor rating.

- **What gets collected:** what happened, what they expected, and optionally technical details: extension version, browser, which portal they last used, item counts, and the last 10 error messages. Course codes are included only if the student ticks a separate box. Names, grades and reviews are never included.
- **They see everything first:** the exact report text is shown before anything is shared.
- **How it's sent:** students can **Copy** or **Download** the report, or click **Email report**. The email address in `src/config.js` is stored scrambled, so bots that scan code for addresses can't read it. It is not truly hidden: a determined person could decode it, and it shows in the "To" line of the student's email. To change it or add GitHub, edit `src/config.js`:
  - `REPORT_EMAIL` adds an **Email report** button (opens their email app with the report filled in).
  - `GITHUB_REPO` adds an **Open on GitHub** button (opens a pre-filled issue on your repository).
- **Automatic error history:** the extension keeps the last 30 errors (for example, "Banner returned 500" or "No sections found for MATH 2270") so reports show what actually broke. Students can clear it from the report screen.

---

## Project layout

| File | What it does |
|---|---|
| `manifest.json` | Tells Chrome what the extension is allowed to do and which pages it runs on. |
| `src/sidepanel/` | The main screen (Needs, Sections, Schedules, Settings tabs). |
| `src/background.js` | Looks up professors on RateMyProfessors and caches results for 7 days. |
| `src/adapters/degreeworks.js` | **Connector** for DegreeWorks degree audits. |
| `src/adapters/banner9.js` | **Connector** for Banner 9 class registration. |
| `src/lib/auditParser.js` | Reads "Still needed: 1 Class in CSCI 3410 or 3420" style text. |
| `src/lib/nameMatch.js` | Matches "Smith, John A." from the portal to "John Smith" on RMP. |
| `src/lib/schedule.js` | Time conflict checks and the schedule generator. |
| `src/lib/rmp.js` | RateMyProfessors client. |
| `src/lib/bugReport.js` | Builds the bug report text and email/GitHub links. |
| `src/lib/errorLog.js` | Keeps the recent error history used in bug reports. |
| `src/config.js` | Where bug reports are sent (email and/or GitHub). |
| `demo/sample.js` | Fictional demo data. |
| `tests/` | Automated tests. Run with `npm test` (needs Node 20+). |

A **connector** (also called an adapter) is a small script that knows how to read one specific school system. Every connector converts that system's data into the same shared format, so the rest of the app doesn't care which school it came from.

---

## Adding support for more schools

Schools use a handful of vendors, so each new connector unlocks many schools at once.

**Registration systems** (provide sections, seats, times, instructors):

- **Banner 9** (Ellucian): ✅ done.
- **PeopleSoft Campus Solutions** (Oracle): next most common. Class search pages are server-rendered HTML, so the connector would read the results table.
- **Workday Student**: growing quickly. Data loads as JSON in the page, so the connector would intercept those responses.
- **Colleague Self-Service** (Ellucian): has JSON endpoints similar to Banner's.

**Degree audit systems** (provide what's still needed):

- **DegreeWorks**: ✅ done.
- **Stellic**, **uAchieve**, **Workday academic progress**: the paste box already handles most of these. A dedicated connector would add one-click import.

To add one, copy `src/adapters/banner9.js`, change the URL pattern in `manifest.json`, and convert that system's data into the section format described at the top of `src/lib/schedule.js`.

---

## Important limits and notes

- **RateMyProfessors has no official API.** This uses the same data endpoint as their website, which can change at any time. RMP's Terms of Use restrict automated access. This extension only looks up professors a student is actually viewing, caches results, and links back to RMP. Before publishing this publicly, read their terms and consider contacting them about permission.
- **School systems differ.** Banner and DegreeWorks are configured differently at each school. Expect to adjust a connector after testing at a real school.
- **Linked sections** (for example, a lecture that requires a specific lab) are treated as separate courses for now. Add the lab as its own course in the plan.
- **Requirements needing 2+ classes** (like "2 Classes in CSCI 4@") currently schedule one class per plan entry.
- **Privacy:** student records are covered by FERPA (the US privacy law for education records). Keeping all data local, as this design does, avoids storing anyone's records on your own server.
