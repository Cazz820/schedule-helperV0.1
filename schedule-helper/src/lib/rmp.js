// RateMyProfessors client.
//
// RMP has no official public API. This uses the same GraphQL endpoint their website uses.
// It can change without notice, and RMP's Terms of Use restrict automated access, so:
//   - lookups happen only when a student views a section (no bulk crawling),
//   - results are cached for 7 days,
//   - every rating links back to the professor's RMP page.

const ENDPOINT = 'https://www.ratemyprofessors.com/graphql';
const AUTH = 'Basic dGVzdDp0ZXN0'; // the public token RMP's own site sends

async function gql(query, variables) {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: AUTH },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`RateMyProfessors returned ${res.status}`);
  const json = await res.json();
  if (json.errors?.length) throw new Error(json.errors[0].message);
  return json.data;
}

export async function searchSchools(text) {
  const data = await gql(
    `query SchoolSearch($text: String!) {
      newSearch { schools(query: { text: $text }, first: 10) {
        edges { node { id legacyId name city state } }
      } }
    }`,
    { text },
  );
  return data.newSearch.schools.edges.map((e) => e.node);
}

export async function searchTeachers(text, schoolID) {
  const data = await gql(
    `query TeacherSearch($text: String!, $schoolID: ID!) {
      newSearch { teachers(query: { text: $text, schoolID: $schoolID }, first: 10) {
        edges { node {
          id legacyId firstName lastName department
          avgRating avgDifficulty numRatings wouldTakeAgainPercent
        } }
      } }
    }`,
    { text, schoolID },
  );
  return data.newSearch.teachers.edges.map((e) => e.node);
}

export async function getReviews(teacherId, first = 8) {
  const data = await gql(
    `query Reviews($id: ID!, $first: Int) {
      node(id: $id) { ... on Teacher {
        ratings(first: $first) { edges { node {
          class comment date clarityRating helpfulRating difficultyRating grade wouldTakeAgain ratingTags
        } } }
      } }
    }`,
    { id: teacherId, first },
  );
  return (data.node?.ratings?.edges || []).map((e) => e.node);
}

export function teacherUrl(t) {
  return t?.legacyId ? `https://www.ratemyprofessors.com/professor/${t.legacyId}` : null;
}
