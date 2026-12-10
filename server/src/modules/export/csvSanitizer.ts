/**
 * AS-16 / DD-13 / Playbook #8: Neutralizes spreadsheet formula injection prefixes (=, +, -, @)
 * by prepending a single quote `'` before RFC 4180 CSV serialization.
 */
const FORMULA_PREFIX_RE = /^[=+\-@]/;

export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (FORMULA_PREFIX_RE.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function serializeCsvRow(values: unknown[]): string {
  return values.map(sanitizeCsvCell).join(',') + '\r\n';
}
