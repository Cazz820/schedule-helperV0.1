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
  assert.equal(describeOption({ subject: 'CSCI', number: '4@' }), 'CSCI 4000-level (any)');
});
