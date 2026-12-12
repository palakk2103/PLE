import Share from 'react-native-share';
import { pickDocument } from '../kit/form';

/**
 * Excel / CSV for the bulk tools (the web uses SheetJS on a FileReader; the
 * same SheetJS runs here on the picked file's bytes).
 */

const SHEET_TYPES = [
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/csv',
  'text/comma-separated-values',
  'application/csv',
  'text/plain',
];

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** The file at `uri` as base64 (React Native's FileReader reads blobs as data URLs). */
function readBase64(uri) {
  return fetch(uri)
    .then((r) => r.blob())
    .then((blob) => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
      reader.onerror = () => reject(new Error('Could not read the file'));
      reader.readAsDataURL(blob);
    }));
}

/**
 * Let the user pick an .xlsx / .xls / .csv and return `{ name, rows }`: the
 * first sheet as objects keyed by the header row (`sheet_to_json` with
 * `defval: ''`, as on the web), or null when they back out.
 */
export async function pickSheetRows() {
  const file = await pickDocument(SHEET_TYPES);
  if (!file) return null;
  const XLSX = require('xlsx');
  const b64 = await readBase64(file.uri);
  const wb = XLSX.read(b64, { type: 'base64' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return { name: file.name, rows: XLSX.utils.sheet_to_json(ws, { defval: '' }) };
}

/** Build a one-sheet workbook from `rows` and offer it as .xlsx or .csv through the share sheet. */
export async function shareSheet(rows, filename, sheetName = 'Sheet1', format = 'xlsx') {
  const XLSX = require('xlsx');
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  const csv = format === 'csv';
  const b64 = XLSX.write(wb, { type: 'base64', bookType: csv ? 'csv' : 'xlsx' });
  const type = csv ? 'text/csv' : XLSX_TYPE;
  try {
    await Share.open({ url: `data:${type};base64,${b64}`, filename, type, failOnCancel: false, saveToFiles: true });
  } catch (err) {
    if (!/cancel/i.test(String(err?.message || ''))) throw err;
  }
}
