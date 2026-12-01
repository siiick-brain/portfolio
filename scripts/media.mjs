import { readFile, mkdir, copyFile, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const data = (f) => readFile(join(root, 'src/data', f), 'utf8').then(JSON.parse);
const [media, selection, localSources] = await Promise.all([data('media.json'), data('selection.json'), data('local-sources.json').catch(() => ({}))]);
const exists = (p) => access(p).then(() => true, () => false);

let copied = 0, missing = 0;
for (const [repo, items] of Object.entries(media)) {
  if (repo.startsWith('_') || selection[repo]?.included !== true) continue;
  const candidates = [localSources[repo] && join(root, localSources[repo]), join(tmpdir(), 'atelier-clones', repo)].filter(Boolean);
  const outDir = join(root, 'src/assets/work', repo);
  await mkdir(outDir, { recursive: true });
  for (const item of items) {
    const out = join(outDir, basename(item.src));
    let from = null;
    for (const c of candidates) if (await exists(join(c, item.src))) { from = join(c, item.src); break; }
    if (from) { await copyFile(from, out); copied++; }
    else if (await exists(out)) { /* keep the committed copy (e.g. in CI for a local-only repo) */ }
    else { console.warn(`[media] ${repo}: ${item.src} not found`); missing++; }
  }
}
console.log(`[media] ${copied} images copied, ${missing} missing`);
