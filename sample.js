// Fictional demo data so you can try the tool without connecting a real portal.
// All names, ratings and reviews are made up.

export const DEMO_AUDIT_TEXT = `Major in Computer Science
Data Structures
Still needed: 1 Class in CSCI 2720
Theory of Computing
Still needed: 1 Class in CSCI 3030 or 3360
Calculus III
Still needed: 1 Class in MATH 2270
Upper-Division CS Electives
Still needed: 2 Classes in CSCI 4@
General Education - Writing
Still needed: 1 Class in ENGL 1102`;

const s = (crn, course, title, sec, instructor, seats, max, meetings) => ({
  id: `DEMO-${crn}`, crn, course, title, section: sec, instructor, seatsAvailable: seats, maxSeats: max,
  credits: 3, method: 'In person',
  meetings: meetings.map(([days, start, end, location]) => ({ days: [...days], start, end, location })),
});
// times are minutes after midnight: 480 = 8:00am, 600 = 10:00am, 780 = 1:00pm ...
export const DEMO_SECTIONS = {
  'CSCI 2720': [
    s('10011', 'CSCI 2720', 'Data Structures', '01', 'Okafor, Adaeze', 12, 40, [['MWF', 540, 590, 'Boyd 208']]),
    s('10012', 'CSCI 2720', 'Data Structures', '02', 'Lindqvist, Peter', 3, 40, [['TR', 570, 645, 'Boyd 306']]),
    s('10013', 'CSCI 2720', 'Data Structures', '03', 'Ramos, Elena', 0, 35, [['MWF', 780, 830, 'Boyd 208']]),
  ],
  'CSCI 3030': [
    s('10021', 'CSCI 3030', 'Mathematical Structures', '01', 'Haddad, Samir', 20, 45, [['TR', 660, 735, 'Science 112']]),
    s('10022', 'CSCI 3030', 'Mathematical Structures', '02', 'Brennan, Kate', 8, 45, [['MW', 870, 945, 'Science 112']]),
  ],
  'CSCI 3360': [
    s('10031', 'CSCI 3360', 'Data Science I', '01', 'Nakamura, Yui', 15, 30, [['MWF', 600, 650, 'Boyd 410']]),
  ],
  'MATH 2270': [
    s('10041', 'MATH 2270', 'Calculus III', '01', 'Petrov, Ivan', 5, 40, [['MWF', 480, 530, 'Math 204']]),
    s('10042', 'MATH 2270', 'Calculus III', '02', 'Achebe, Grace', 18, 40, [['TR', 780, 855, 'Math 204']]),
    s('10043', 'MATH 2270', 'Calculus III', '03', 'Staff', 30, 40, [['MWF', 660, 710, 'Math 110']]),
  ],
  'CSCI 4@': [
    s('10051', 'CSCI 4730', 'Operating Systems', '01', 'Lindqvist, Peter', 10, 35, [['MWF', 660, 710, 'Boyd 306']]),
    s('10052', 'CSCI 4370', 'Database Systems', '01', 'Okafor, Adaeze', 6, 35, [['TR', 840, 915, 'Boyd 208']]),
    s('10053', 'CSCI 4800', 'Human-Computer Interaction', '01', 'Nakamura, Yui', 14, 30, [['TR', 570, 645, 'Boyd 410']]),
    s('10054', 'CSCI 4150', 'Numerical Methods', '01', 'Haddad, Samir', 22, 30, [['MW', 1050, 1125, 'Science 201']]),
    s('10055', 'CSCI 4050', 'Software Engineering', '01', 'Brennan, Kate', 2, 40, [[[], null, null, 'Online']]),
  ],
  'ENGL 1102': [
    s('10061', 'ENGL 1102', 'English Composition II', '05', 'Moreau, Claire', 4, 22, [['TR', 660, 735, 'Park 140']]),
    s('10062', 'ENGL 1102', 'English Composition II', '11', 'Osei, Kwame', 9, 22, [['MWF', 720, 770, 'Park 220']]),
  ],
};

const t = (id, firstName, lastName, department, avgRating, avgDifficulty, numRatings, wouldTakeAgainPercent) =>
  ({ id, legacyId: null, firstName, lastName, department, avgRating, avgDifficulty, numRatings, wouldTakeAgainPercent });
export const DEMO_TEACHERS = [
  t('d1', 'Adaeze', 'Okafor', 'Computer Science', 4.7, 3.4, 88, 94),
  t('d2', 'Peter', 'Lindqvist', 'Computer Science', 2.6, 4.3, 61, 41),
  t('d3', 'Elena', 'Ramos', 'Computer Science', 4.2, 2.9, 23, 85),
  t('d4', 'Samir', 'Haddad', 'Computer Science', 3.9, 3.8, 47, 72),
  t('d5', 'Kate', 'Brennan', 'Computer Science', 4.9, 2.7, 112, 98),
  t('d6', 'Yui', 'Nakamura', 'Computer Science', 4.4, 3.1, 30, 90),
  t('d7', 'Ivan', 'Petrov', 'Mathematics', 2.1, 4.6, 74, 28),
  t('d8', 'Grace', 'Achebe', 'Mathematics', 4.6, 3.2, 55, 93),
  t('d9', 'Claire', 'Moreau', 'English', 3.5, 2.4, 19, 70),
  // Kwame Osei intentionally has no profile, to show the "not on RMP" state.
];

const r = (cls, comment, clarity, difficulty, grade, tags) =>
  ({ class: cls, comment, date: '2026-05-10', clarityRating: clarity, helpfulRating: clarity, difficultyRating: difficulty, grade, wouldTakeAgain: clarity >= 4 ? 1 : 0, ratingTags: tags });
export const DEMO_REVIEWS = {
  d1: [r('CSCI2720', 'Clear lectures and fair exams. Office hours were really helpful.', 5, 3, 'A', 'Clear grading--Caring'), r('CSCI4370', 'Projects take time but you learn a lot.', 4, 4, 'B+', 'Tough projects')],
  d2: [r('CSCI4730', 'Knows the material but moves very fast. Start projects early.', 2, 5, 'C+', 'Lecture heavy--Tough grader'), r('CSCI2720', 'Exams did not match the homework.', 2, 4, 'B-', 'Test heavy')],
  d5: [r('CSCI3030', 'Best professor I have had. Explains proofs step by step.', 5, 3, 'A', 'Amazing lectures--Respected')],
  d7: [r('MATH2270', 'Very hard tests, little partial credit.', 2, 5, 'C', 'Tough grader')],
  d8: [r('MATH2270', 'Makes Calc III feel doable. Great practice problems.', 5, 3, 'A-', 'Gives good feedback')],
};
