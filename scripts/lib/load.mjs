import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { loadSelection } from './selection.mjs';

// The fixture tests point ATELIER_DATA at their own data folder.
export const DATA = process.env.ATELIER_DATA
  ? pathToFileURL(process.env.ATELIER_DATA.replace(/[\\/]?$/, '/'))
  : new URL('../../src/data/', import.meta.url);
export const readJson = async (rel, fallback) => {
  try { return JSON.parse(await readFile(new URL(rel, DATA), 'utf8')); } catch { if (fallback !== undefined) return fallback; throw new Error(`missing ${rel}`); }
};

/** Included repos joined with their evidence. Excluded repos are never returned. */
export async function loadIncluded() {
  const raw = await readJson('repos.raw.json');
  const selection = await loadSelection();
  const items = [];
  for (const repo of raw.repos) {
    if (selection[repo.name]?.included !== true) continue;
    items.push({ repo, sel: selection[repo.name], evidence: await readJson(`evidence/${repo.name}.json`, null) });
  }
  return { raw, selection, items };
}
