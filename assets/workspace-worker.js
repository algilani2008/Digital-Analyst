/* global XLSX */
self.onmessage = async ({ data: { file, limits } }) => {
  try {
    const extension = file.name.split('.').pop().toLowerCase();
    if (extension === 'json') {
      const rows = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
      if (!Array.isArray(rows) || rows.some(row => !Array.isArray(row))) throw new Error();
      return self.postMessage({ rows });
    }

    importScripts('vendor/xlsx-0.20.3.full.min.js');
    let workbook;
    const options = { sheets: 0, sheetRows: limits.rows + 2, raw: true, cellFormula: false, cellHTML: false };
    if (extension === 'csv') {
      workbook = XLSX.read(await file.text(), { ...options, type: 'string' });
    } else {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error();
      workbook = XLSX.read(bytes, options);
    }
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!sheet?.['!ref']) throw new Error();
    const range = XLSX.utils.decode_range(sheet['!ref']);
    if (range.e.r >= limits.rows + 1 || range.e.c >= limits.columns) {
      return self.postMessage({ error: 'invalid_table' });
    }
    range.s = { r: 0, c: 0 };
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: null, range });
    self.postMessage({ rows });
  } catch {
    self.postMessage({ error: 'invalid_file' });
  }
};
