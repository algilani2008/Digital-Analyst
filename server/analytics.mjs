export const limits = Object.freeze({
  projects: 10,
  analyses: 30,
  rows: 2000,
  columns: 40,
  cell: 400,
  bytes: 1024 * 1024
});

const numeric = /^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:e[+-]?[0-9]+)?$/i;

function forecast(values) {
  // One-step drift over the five latest observations, with chronological holdout.
  const predict = end => values[end - 1] + (values[end - 1] - values[end - 5]) / 4;
  const holdout = Math.min(20, Math.max(5, Math.floor(values.length / 4)));
  const errors = [];
  for (let i = values.length - holdout; i < values.length; i++) {
    errors.push(Math.abs(predict(i) - values[i]));
  }
  errors.sort((a, b) => a - b);
  const next = predict(values.length);
  const mae = errors.reduce((sum, error) => sum + error / holdout, 0);
  const radius = errors[Math.ceil(holdout * 0.9) - 1];
  const lower = next - radius;
  const upper = next + radius;
  if (![next, mae, lower, upper].every(Number.isFinite)) return null;
  return { next, mae, lower, upper, holdout };
}

export function summarize(rows, { ordered = false } = {}) {
  if (!Array.isArray(rows) || rows.length < 2 || rows.length > limits.rows + 1 ||
      !Array.isArray(rows[0]) || !rows[0].length || rows[0].length > limits.columns) {
    throw new RangeError('invalid_table');
  }
  if (rows.some(row => !Array.isArray(row) || row.length > rows[0].length ||
      row.some(cell => cell !== null && typeof cell !== 'boolean' &&
        !(typeof cell === 'number' && Number.isFinite(cell)) &&
        !(typeof cell === 'string' && cell.length <= limits.cell)))) {
    throw new RangeError('invalid_table');
  }
  const headers = rows[0].map(cell => String(cell ?? '').trim());
  if (headers.some(header => !header) || new Set(headers).size !== headers.length) {
    throw new RangeError('invalid_headers');
  }
  const data = rows.slice(1).filter(row => row.some(cell => String(cell ?? '').trim()));
  if (!data.length) throw new RangeError('invalid_table');

  const timeSeries = ordered && data.length === rows.length - 1;
  const columns = headers.map((name, index) => {
    let count = 0;
    let missing = 0;
    let sum = 0;
    let min = Infinity;
    let max = -Infinity;
    const values = timeSeries ? [] : null;
    for (const row of data) {
      const cell = String(row[index] ?? '').trim();
      if (!cell) {
        missing++;
        continue;
      }
      if (!numeric.test(cell)) continue;
      const value = Number(cell);
      if (!Number.isFinite(value)) continue;
      count++;
      if (values) values.push(value);
      sum += value;
      min = Math.min(min, value);
      max = Math.max(max, value);
    }
    return {
      name, missing, numeric: count,
      min: count ? min : null,
      max: count ? max : null,
      total: count && Number.isFinite(sum) ? sum : null,
      average: count && Number.isFinite(sum) ? sum / count : null,
      ...(timeSeries && count === data.length && count >= 12 ? { forecast: forecast(values) } : {})
    };
  });
  return { rows: data.length, columns, ...(ordered ? { ordered: true } : {}) };
}

function csvCell(value) {
  let cell = String(value ?? '');
  if (typeof value === 'string' && /^[\s\uFEFF]*[=+\-@＝＋－＠]|^[\t\r\n]/u.test(cell)) cell = "'" + cell;
  return '"' + cell.replaceAll('"', '""') + '"';
}

export function reportRows(report, language) {
  const header = language === 'ar'
    ? ['العمود', 'قيم مفقودة', 'قيم رقمية', 'الأدنى', 'الأعلى', 'المجموع', 'المتوسط']
    : ['Column', 'Missing', 'Numeric', 'Minimum', 'Maximum', 'Total', 'Average'];
  if (report.ordered) {
    header.push(...(language === 'ar'
      ? ['التوقع التالي', 'متوسط الخطأ المطلق', 'الحد الأدنى التجريبي', 'الحد الأعلى التجريبي', 'نقاط الاختبار']
      : ['Next forecast', 'Mean absolute error', 'Empirical lower bound', 'Empirical upper bound', 'Holdout points']));
  }
  const values = report.columns.map(c => {
    const row = [c.name, c.missing, c.numeric, c.min, c.max, c.total, c.average];
    if (report.ordered) row.push(c.forecast?.next, c.forecast?.mae, c.forecast?.lower, c.forecast?.upper, c.forecast?.holdout);
    return row;
  });
  return [header, ...values];
}

export function reportCsv(report, language) {
  return '\uFEFF' + reportRows(report, language).map(row => row.map(csvCell).join(',')).join('\r\n');
}
