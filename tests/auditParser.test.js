import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAuditText, parseNeedClause, matchesOption, describeOption } from '../src/lib/auditParser.js';
import { DEMO_AUDIT_TEXT } from '../demo/sample.js';

test('parses DegreeWorks "Still needed" lines with labels', () => {
  const reqs = parseAuditText(DEMO_AUDIT_TEXT);
  assert.equal(reqs.length, 5);
  assert.equal(reqs[1].label, 'Theory of Computing');
  assert.deepEqual(reqs[1].options, [{ subject: 'CSCI', number: '3030' }, { subject: 'CSCI', number: '3360' }]);
  assert.equal(reqs[3].count, 2);
  assert.deepEqual(reqs[3].options, [{ subject: 'CSCI', number: '4@' }]);
});

test('carries subject forward and handles and/except/credits', () => {
  const r = parseNeedClause('6 Credits in HIST 2111 or 2112 or POLS 1101 Except HIST 2999');
  assert.equal(r.unit, 'credits');
  assert.equal(r.count, 6);
  assert.deepEqual(r.options.map((o) => `${o.subject} ${o.number}`), ['HIST 2111', 'HIST 2112', 'POLS 1101']);
  assert.equal(parseNeedClause('1 Class in ENGL 1101 and 1102').mode, 'all');
});

test('falls back to a plain list of codes', () => {
  const reqs = parseAuditText('I need CSCI 1301, math-2250 and BIOL1107L');
  assert.deepEqual(reqs.map((r) => r.text), ['CSCI 1301', 'MATH 2250', 'BIOL 1107L']);
});

test('wildcards and ranges match real courses', () => {
  assert.ok(matchesOption({ subject: 'CSCI', number: '4@' }, 'CSCI', '4730'));
  assert.ok(!matchesOption({ subject: 'CSCI', number: '4@' }, 'CSCI', '3730'));
  assert.ok(matchesOption({ subject: 'CSCI', number: '3000:3999' }, 'CSCI', '3360'));
  assert.ok(!matchesOption({ subject: 'CSCI', number: '1301' }, 'MATH', '1301'));
  assert.equal(describeOption({ subject: 'CSCI', number: '4@' }), 'Any CSCI course starting with 4');
});

import { parseCourseList } from '../src/lib/auditParser.js';
test('reads a typed list of course codes', () => {
  assert.deepEqual(parseCourseList('hist 213, CS-280 and math211; CS 4@'), ['HIST 213', 'CS 280', 'MATH 211', 'CS 4@']);
  assert.deepEqual(parseCourseList('History 213'), []); // needs the subject code, not the full name
  assert.deepEqual(parseCourseList(''), []);
});

// Made-up audit with the structure of a real DegreeWorks page (no real student data).
const DW_LIVE = `Minimum 120 Credit Requirement
Still needed:
A minimum of 120 credits are required.
Calculus Requirement Requirement is completeCalculus Requirement
MATH 111
Calculus I
B
4
2025 Fall
HUMANITIES 200-LEVEL GER Not complete
HUMANITIES 200-LEVEL GER
Humanities 200-Level Class Not completeHumanities 200-Level Class
Still needed:
1 Class in
COM 200
or
201
or
HUM 2**
or
R510 201
or
202
Principles of Marketing When the in-progress classes are completed this requirement should be complete
Principles of Marketing
MRKT 330
IP
(3)
2027 Spring
Science Lecture and Lab Not completeScience Lecture and Lab
Still needed:
Choose from 1 of the following:
Chemistry II + Lab Not completeChemistry II + Lab
2 Classes in CHEM 126 and 125A
Physics I + Lab Not completePhysics I + Lab
2 Classes in PHYS 111 and 111A
Intro to Programming Not complete
Intro to Programming
Still needed:
1 Class in CS 113
Free Electives (9 credits) Not complete
Still needed:
6 Credits in @ @ Except @ 0@
Insufficient
Course	Title	Grade	Credits	Term
HIST 213
The Twentieth-Century World
I
0
2026 Fall`;

test('reads a live DegreeWorks page: split lines, groups, wildcards, cross-registration codes', () => {
  const reqs = parseAuditText(DW_LIVE, 'degreeworks');
  const codes = (r) => r.options.map((o) => `${o.subject} ${o.number}`);
  assert.deepEqual(reqs.map((r) => r.label), ['Humanities 200-Level Class', 'Chemistry II + Lab', 'Physics I + Lab', 'Intro to Programming']);
  assert.deepEqual(codes(reqs[0]), ['COM 200', 'COM 201', 'HUM 2@', 'R510 201', 'R510 202']);
  assert.equal(reqs[1].group, 'Science Lecture and Lab');
  assert.equal(reqs[1].groupNote, 'Pick 1 of these options');
  assert.equal(reqs[1].mode, 'all');
  assert.deepEqual(codes(reqs[2]), ['PHYS 111', 'PHYS 111A']);
  assert.equal(reqs[3].group, ''); // group ends at the next requirement heading
  assert.deepEqual(codes(reqs[3]), ['CS 113']);
  const all = reqs.flatMap(codes);
  for (const done of ['MATH 111', 'MRKT 330', 'HIST 213']) assert.ok(!all.includes(done), `${done} is complete/in progress`);
});

test('an audit with nothing left does not guess from completed courses', () => {
  assert.deepEqual(parseAuditText('Degree requirements\nCalculus Requirement Requirement is complete\nMATH 111\nFall 2026'), []);
});
