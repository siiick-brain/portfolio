import { writeFile } from 'node:fs/promises';
import { loadIncluded, readJson, DATA } from './lib/load.mjs';
import { classify } from './lib/classify-core.mjs';
import { writeNeedsInput } from './lib/needs-input.mjs';

const { items } = await loadIncluded();
const taxonomy = await readJson('taxonomy.json');
const result = {};

for (const { repo, evidence } of items) {
  const c = classify(repo, evidence, taxonomy);
  result[repo.name] = { primary: c.primary, tags: c.tags, confidence: Math.round(c.confidence * 100) / 100 };
  console.log(`classify: ${repo.name.padEnd(34)} ${c.primary}${c.tags.length ? ` (+${c.tags.join(', ')})` : ''}`);
}

await writeFile(new URL('classification.json', DATA), JSON.stringify(result, null, 2) + '\n');
await writeNeedsInput();
