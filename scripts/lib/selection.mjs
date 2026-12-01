import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const FILE = process.env.ATELIER_DATA
  ? new URL('selection.json', pathToFileURL(process.env.ATELIER_DATA.replace(/[\\/]?$/, '/')))
  : new URL('../../src/data/selection.json', import.meta.url);
const STATUSES = ['complete', 'in-progress', 'learning'];
const SOURCES = ['personal', 'coursework', 'work'];

/** Load and validate selection.json. Throws a clear error when missing or invalid. */
export async function loadSelection() {
  let text;
  try { text = await readFile(FILE, 'utf8'); } catch {
    throw new Error('src/data/selection.json is missing. Run `npm run select` locally and commit the file.');
  }
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new Error(`src/data/selection.json is not valid JSON: ${e.message}`); }
  for (const [name, s] of Object.entries(data)) {
    if (typeof s.included !== 'boolean') throw new Error(`selection.json: "${name}" needs included: true|false`);
    if (!s.included) continue;
    if (!STATUSES.includes(s.status)) throw new Error(`selection.json: "${name}" status must be one of ${STATUSES.join(', ')}`);
    if (!SOURCES.includes(s.source)) throw new Error(`selection.json: "${name}" source must be one of ${SOURCES.join(', ')}`);
    if (typeof s.featured !== 'boolean') throw new Error(`selection.json: "${name}" featured must be true or false`);
  }
  return data;
}

export const included = (selection, name) => selection[name]?.included === true;
