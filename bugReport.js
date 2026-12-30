// Builds the text of a bug report. Pure function (no browser APIs) so it can be tested.

export const CATEGORIES = {
  broken: 'Something broke or showed an error',
  match: 'Wrong professor or rating',
  missing: 'Missing courses, sections or requirements',
  idea: 'Suggestion or idea',
};

/**
 * form:  { category, description, expected, includeDiagnostics, includeCourses, context }
 * diag:  { version, browser, school, demo, counts, plan, errors, connector }
 */
export function buildReport(form, diag) {
  const lines = [];
  const title = `[${CATEGORIES[form.category] ? form.category : 'broken'}] ${firstLine(form.description) || 'Bug report'}`;

  lines.push(`## What kind of problem`, CATEGORIES[form.category] || CATEGORIES.broken, '');
  lines.push(`## What happened`, (form.description || '').trim() || '(not filled in)', '');
  if (form.expected?.trim()) lines.push(`## What I expected`, form.expected.trim(), '');
  if (form.context) lines.push(`## Details`, form.context, '');

  if (form.includeDiagnostics) {
    lines.push('## Diagnostic info');
    lines.push(`- Extension version: ${diag.version}`);
    lines.push(`- Browser: ${diag.browser}`);
    lines.push(`- Mode: ${diag.demo ? 'demo' : 'real data'}`);
    lines.push(`- RateMyProfessors school: ${diag.school || 'not selected'}`);
    if (diag.connector) lines.push(`- Last portal used: ${diag.connector}`);
    lines.push(`- Requirements: ${diag.counts.requirements} · Planned courses: ${diag.counts.plan} · Sections: ${diag.counts.sections}`);
    lines.push(`- Professors looked up: ${diag.counts.lookups} (${diag.counts.notFound} not found, ${diag.counts.lookupErrors} errors)`);
    if (form.includeCourses && diag.plan.length) lines.push(`- Planned courses: ${diag.plan.join(', ')}`);
    lines.push('');
    lines.push('## Recent errors');
    if (diag.errors.length) {
      for (const e of diag.errors.slice(-10)) {
        lines.push(`- ${e.at} · ${e.source}${e.host ? ` (${e.host})` : ''} · ${e.message}${e.count > 1 ? ` (×${e.count})` : ''}`);
      }
    } else {
      lines.push('- none');
    }
  }
  return { title: title.slice(0, 120), body: lines.join('\n').trim() };
}

function firstLine(s) {
  return String(s || '').trim().split('\n')[0].slice(0, 80);
}

/** Email links break past ~2,000 characters, so shorten the body if needed. */
export function mailtoUrl(email, report, max = 1800) {
  let body = report.body;
  if (body.length > max) body = body.slice(0, max) + '\n\n…(shortened — use "Copy report" for the full text)';
  return `mailto:${email}?subject=${encodeURIComponent(report.title)}&body=${encodeURIComponent(body)}`;
}

export function githubIssueUrl(repo, report, max = 6000) {
  let body = report.body;
  if (body.length > max) body = body.slice(0, max) + '\n\n…(shortened)';
  return `https://github.com/${repo}/issues/new?title=${encodeURIComponent(report.title)}&body=${encodeURIComponent(body)}&labels=bug-report`;
}
