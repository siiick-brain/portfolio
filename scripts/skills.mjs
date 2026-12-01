import { writeFile } from 'node:fs/promises';
import { loadIncluded, readJson, DATA } from './lib/load.mjs';
import { detectSkills } from './lib/skills-core.mjs';

const { items } = await loadIncluded();
const skillMap = await readJson('skill-map.json');
const manual = await readJson('skills.json', { learning: [], manual: [] });

const skills = detectSkills(items, skillMap);
const names = new Set(skills.map((s) => s.name));
const learning = manual.learning.filter((n) => !names.has(n)).map((name) => ({ name, learning: true }));
const unlinkedManual = manual.manual.filter((n) => !names.has(n));

await writeFile(new URL('skills.generated.json', DATA), JSON.stringify({ generatedAt: new Date().toISOString(), skills, learning, unlinkedManual }, null, 2) + '\n');
console.log(`skills: ${skills.length} evidenced, ${learning.length} learning, ${unlinkedManual.length} manual without a project (${unlinkedManual.join(', ') || 'none'})`);
