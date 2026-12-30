// Where bug reports go. Leave a value empty to hide that button;
// students can still copy or download a report.

// The report email is stored scrambled so it never appears as plain text in the code.
// This stops automated address-harvesting bots. It is NOT encryption: anyone determined
// can still decode it, and the address appears in the "To" field when a student emails a report.
const SCRAMBLED_EMAIL = [116, 58, 116, 255, 92, 121, 63, 117, 237, 94, 101, 52, 116, 255, 4, 36, 27, 96, 225, 92, 126, 55, 41, 239, 82, 122];
const KEY = [23, 91, 7, 140, 61];

export const REPORT_EMAIL = SCRAMBLED_EMAIL.map((n, i) => String.fromCharCode(n ^ KEY[i % KEY.length])).join('');

// e.g. 'your-username/schedule-helper' (reports open as a pre-filled GitHub issue)
export const GITHUB_REPO = 'Cazz820/schedule-helperV0.1';
