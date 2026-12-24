/** One CSV file (RFC 4180). Cells that a spreadsheet would run as a formula are neutralised. */
export function csv(head: readonly string[], rows: readonly (readonly unknown[])[]): string {
  const cell = (v: unknown) => {
    const s = v === null || v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v);
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  return [head.join(','), ...rows.map((r) => r.map(cell).join(','))].join('\r\n') + '\r\n';
}
