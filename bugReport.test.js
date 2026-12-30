import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReport, mailtoUrl, githubIssueUrl } from '../src/lib/bugReport.js';

const diag = {
  version: '0.1.0', browser: 'Chrome 131 on macOS', demo: false, school: 'Demo U (Town, ST)',
  connector: 'Banner 9 registration at reg.example.edu', plan: ['CSCI 2720', 'MATH 2270'],
  counts: { requirements: 5, plan: 2, sections: 9, lookups: 6, notFound: 1, lookupErrors: 0 },
  errors: [{ at: '2026-12-30T10:00:00Z', source: 'Banner 9 registration', host: 'reg.example.edu', message: 'Banner returned 500', count: 3 }],
};
const form = { category: 'broken', description: 'Nothing loaded for MATH\nmore detail', expected: '', includeDiagnostics: true, includeCourses: false };

test('report includes description, diagnostics and errors', () => {
  const r = buildReport(form, diag);
  assert.equal(r.title, '[broken] Nothing loaded for MATH');
  assert.match(r.body, /## What happened\nNothing loaded for MATH/);
  assert.match(r.body, /Banner 9 registration at reg\.example\.edu/);
  assert.match(r.body, /Banner returned 500 \(×3\)/);
  assert.doesNotMatch(r.body, /What I expected/);
});

test('course codes only appear when the student opts in', () => {
  assert.doesNotMatch(buildReport(form, diag).body, /CSCI 2720/);
  assert.match(buildReport({ ...form, includeCourses: true }, diag).body, /Planned courses: CSCI 2720, MATH 2270/);
});

test('no diagnostics at all when unchecked', () => {
  const r = buildReport({ ...form, includeDiagnostics: false, includeCourses: true }, diag);
  assert.doesNotMatch(r.body, /Diagnostic|Chrome|CSCI|reg\.example/);
});

test('links are encoded and long bodies are shortened', () => {
  const long = buildReport({ ...form, description: 'x'.repeat(5000) }, diag);
  const mail = mailtoUrl('help@example.com', long);
  assert.ok(mail.startsWith('mailto:help@example.com?subject='));
  assert.ok(decodeURIComponent(mail).includes('shortened'));
  assert.ok(mail.length < 3500);
  assert.match(githubIssueUrl('me/repo', long), /^https:\/\/github\.com\/me\/repo\/issues\/new\?title=/);
});
