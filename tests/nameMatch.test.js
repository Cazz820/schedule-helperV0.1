import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFacultyName, bestMatch } from '../src/lib/nameMatch.js';

const teachers = [
  { id: 1, firstName: 'John', lastName: 'Smith', numRatings: 10 },
  { id: 2, firstName: 'Jane', lastName: 'Smith', numRatings: 40 },
  { id: 3, firstName: 'María', lastName: 'García-López', numRatings: 5 },
  { id: 4, firstName: 'Ludwig', lastName: 'van Beethoven', numRatings: 3 },
];

test('parses common portal name formats', () => {
  assert.deepEqual(parseFacultyName('Smith, John A.'), { first: 'John', last: 'Smith', full: 'John Smith' });
  assert.equal(parseFacultyName('Dr. John A. Smith (P)').last, 'Smith');
  assert.equal(parseFacultyName('Ludwig van Beethoven').last, 'van Beethoven');
  assert.equal(parseFacultyName('TBA'), null);
  assert.equal(parseFacultyName('Staff'), null);
});

test('matches the right professor and rejects wrong first names', () => {
  assert.equal(bestMatch('Smith, Jane', teachers).id, 2);
  assert.equal(bestMatch('Smith, J.', teachers).id, 2); // initial: prefers the profile with more ratings
  assert.equal(bestMatch('Smith, Robert', teachers), null);
  assert.equal(bestMatch('Garcia, Maria', teachers).id, 3); // accents + hyphenated surname
  assert.equal(bestMatch('Ludwig van Beethoven', teachers).id, 4);
  assert.equal(bestMatch('Nobody, Here', teachers), null);
});
