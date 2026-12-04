import { limits, summarize } from './analytics.mjs';

export const fileServices = Object.freeze({
  included: { credits: 1, maxRows: 500, maxColumns: 20 },
  extended: { halalas: 5900, maxRows: limits.rows, maxColumns: limits.columns, maxBytes: 256 * 1024 }
});

function csvRows(text) {
  const cell = /("(?:[^"]|"")*"|[^",\r\n]*)(,|\r\n|\r|\n|$)/gy;
  const rows = [];
  let row = [];
  let match;
  while (cell.lastIndex < text.length && (match = cell.exec(text))) {
    const [, value, separator] = match;
    row.push(value.startsWith('"') ? value.slice(1, -1).replaceAll('""', '"') : value);
    if (row.length > limits.columns || row.at(-1).length > limits.cell) throw new RangeError();
    if (separator === ',' && cell.lastIndex < text.length) continue;
    if (separator === ',') row.push('');
    rows.push(row);
    if (rows.length > limits.rows + 1) throw new RangeError();
    row = [];
  }
  if (cell.lastIndex !== text.length) throw new RangeError();
  return rows;
}

export function assessFile(file) {
  if (!file || file.bytes.length > fileServices.extended.maxBytes || !/\.(csv|json)$/i.test(file.name)) {
    return { service: 'quote' };
  }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(file.bytes);
    const rows = /\.csv$/i.test(file.name) ? csvRows(text) : JSON.parse(text);
    const report = summarize(rows);
    const dimensions = { rows: rows.length - 1, columns: rows[0].length };
    const service = dimensions.rows <= fileServices.included.maxRows && dimensions.columns <= fileServices.included.maxColumns
      ? 'included' : 'extended';
    return { service, ...dimensions, report };
  } catch (error) {
    if (!(error instanceof RangeError || error instanceof SyntaxError || error instanceof TypeError)) throw error;
    return { service: 'quote' };
  }
}
