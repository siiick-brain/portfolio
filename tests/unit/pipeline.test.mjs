import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, cp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { classify } from '../../scripts/lib/classify-core.mjs';
import { detectSkills } from '../../scripts/lib/skills-core.mjs';
import { scanSecrets } from '../../scripts/lib/secret-scan.mjs';
import { plainStyle } from '../../scripts/lib/style.mjs';

const run = promisify(execFile);
const ROOT = new URL('../../', import.meta.url);
const read = async (rel) => JSON.parse(await readFile(new URL(rel, ROOT), 'utf8'));
const taxonomy = await read('src/data/taxonomy.json');
const skillMap = await read('src/data/skill-map.json');

const repo = (name, extra = {}) => ({ name, description: '', language: null, topics: [], html_url: `https://github.com/x/${name}`, homepage: null, default_branch: 'main', created_at: '2026-01-01T00:00:00Z', pushed_at: '2026-02-01T00:00:00Z', ...extra });
const evidence = (name, extra = {}) => ({ version: 2, name, pushed_at: '2026-02-01T00:00:00Z', readme: '', headings: [], languages: {}, files: [], fileCount: 0, tests: [], workflows: [], docker: [], iac: [], docs: [], diagrams: [], screenshots: [], mermaid: [], license: false, securityMd: null, todo: [], roadmapSection: '', commits: { count: 3, first: '2026-01-01T00:00:00Z', last: '2026-02-01T00:00:00Z', perWeek: 1, activeWeeks: 2, recent: [] }, ...extra });

const FIXTURES = [
  { repo: repo('esp32-temp-logger', { language: 'C', description: 'ESP32 temperature logger with DS18B20 sensors over 1-Wire', topics: ['esp32', 'iot'] }), evidence: evidence('esp32-temp-logger', { languages: { C: 92, CMake: 8 }, files: ['platformio.ini', 'src/main.c'], readme: '# ESP32 temperature logger\n\nReads DS18B20 sensors on a 1-Wire bus via GPIO and publishes over MQTT.' }), expect: 'hardware' },
  { repo: repo('logsift', { language: 'Rust', description: 'A small CLI that parses nginx logs', topics: ['cli'] }), evidence: evidence('logsift', { languages: { Rust: 100 }, files: ['Cargo.toml', 'src/main.rs'], readme: '# logsift\n\nA command line parser for access logs.' }), expect: 'tools' },
  { repo: repo('inkwell-notes', { language: 'Dart', description: 'Flutter notes app', topics: ['flutter', 'android'] }), evidence: evidence('inkwell-notes', { languages: { Dart: 95, Kotlin: 5 }, files: ['pubspec.yaml', 'lib/main.dart'], readme: '# Inkwell notes\n\nA Flutter notes app for Android and iOS.' }), expect: 'mobile' },
];

test('fixture repos land in hardware, tools and mobile with no code changes', () => {
  for (const f of FIXTURES) assert.equal(classify(f.repo, f.evidence, taxonomy).primary, f.expect, f.repo.name);
});

test('skills change when a repo is ticked or unticked and only reference included repos', () => {
  const [esp, rust, flutter] = FIXTURES;
  const a = detectSkills([esp, rust], skillMap);
  const b = detectSkills([esp], skillMap);
  const names = (s) => new Set(s.map((x) => x.name));
  assert.ok(names(a).has('Rust'), 'Rust present while logsift is ticked');
  assert.ok(!names(b).has('Rust'), 'Rust gone after unticking logsift');
  for (const s of a) for (const r of Object.keys(s.repos)) assert.ok(['esp32-temp-logger', 'logsift'].includes(r), `${s.name} cites ${r}`);
  assert.ok(!a.some((s) => Object.keys(s.repos).includes(flutter.repo.name)));
});

test('an empty repository proves no skills', () => {
  const s = detectSkills([{ repo: repo('empty', { topics: ['siem'] }), evidence: { empty: true } }], skillMap);
  assert.equal(s.length, 0);
});

test('secret scan flags a planted fake key without returning its value', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'atelier-secret-'));
  const fake = 'AKIA' + 'QZ7X'.repeat(4); // built at runtime so no key-shaped string is committed
  await writeFile(join(dir, 'config.py'), `KEY = "${fake}"\n`);
  await writeFile(join(dir, '.env'), 'TOKEN=abc\n');
  await writeFile(join(dir, '.env.example'), 'TOKEN=\n');
  const hits = await scanSecrets(dir);
  assert.ok(hits.some((h) => h.rule === 'aws-access-key' && h.file === 'config.py' && h.line === 1));
  assert.ok(hits.some((h) => h.rule === 'env-file' && h.file === '.env'));
  assert.ok(!hits.some((h) => h.file === '.env.example'));
  assert.ok(!JSON.stringify(hits).includes(fake), 'value never returned');
});

test('a new undecided repo is not published and is listed in NEEDS_INPUT.md', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'atelier-data-'));
  for (const f of ['taxonomy.json', 'skill-map.json', 'site.json']) await cp(new URL(`src/data/${f}`, ROOT), join(dir, f));
  await writeFile(join(dir, 'repos.raw.json'), JSON.stringify({ user: 'x', repos: [repo('kept'), repo('brand-new-repo')] }));
  await writeFile(join(dir, 'selection.json'), JSON.stringify({ kept: { included: true, status: 'complete', source: 'personal', featured: false, order: 1, decidedAt: '2026-01-01' } }));
  await mkdir(join(dir, 'evidence'));
  await writeFile(join(dir, 'evidence', 'kept.json'), JSON.stringify(evidence('kept')));
  const env = { ...process.env, ATELIER_DATA: dir, CI: 'true' };
  await run(process.execPath, ['scripts/classify.mjs'], { cwd: new URL('.', ROOT), env });
  const cls = JSON.parse(await readFile(join(dir, 'classification.json'), 'utf8'));
  assert.deepEqual(Object.keys(cls), ['kept'], 'undecided repo is not classified or published');
  const md = await readFile(join(dir, 'NEEDS_INPUT.md'), 'utf8');
  assert.match(md, /brand-new-repo\*\* is new and undecided/);
});

test('build fails with a clear message when selection.json is missing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'atelier-nosel-'));
  const err = await run(process.execPath, ['scripts/check-selection.mjs'], { cwd: new URL('.', ROOT), env: { ...process.env, ATELIER_DATA: dir } }).catch((e) => e);
  assert.equal(err.code, 1);
  assert.match(err.stderr, /selection\.json is missing/);
});

test('style pass removes em dashes and buzzwords', () => {
  assert.equal(plainStyle('Fast — and robust.'), 'Fast, and solid.');
  assert.ok(!plainStyle('We leverage seamless tooling').includes('leverage'));
});

test('no case study field makes a claim without evidence', async () => {
  const sel = await read('src/data/selection.json');
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const TEMPLATES = [/^the repository has a security md/, /^the diagram below is drawn/, /^\d+ test files in the repository/, /^ci workflows /, /^last ci run /];
  for (const [name, s] of Object.entries(sel)) {
    if (!s.included) continue;
    const cs = await read(`src/data/casestudies/${name}.json`);
    if (cs.empty) continue;
    const ev = await read(`src/data/evidence/${name}.json`);
    const notes = await readFile(new URL(`src/data/notes/${name}.md`, ROOT), 'utf8').catch(() => '');
    const stripMd = (md) => md.replace(/```[\s\S]*?```/g, ' ').replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\]\([^)]*\)/g, ']').replace(/<[^>]+>/g, ' ');
    const haystack = norm(stripMd(`${ev.readme} ${notes}`));
    const fields = ['purpose', 'architecture', 'features', 'results', 'decisions', 'security', 'testing', 'lessons', 'nextSteps'];
    for (const f of fields) {
      for (const claim of [].concat(cs[f] ?? [])) {
        const c = norm(claim);
        if (/^(needs input|not measured yet)$/.test(c) || TEMPLATES.some((t) => t.test(c))) continue;
        const probe = c.split(' ').slice(0, 6).join(' ');
        assert.ok(haystack.includes(probe), `${name}.${f}: "${claim.slice(0, 80)}" not found in README or notes`);
      }
    }
    const testLine = [].concat(cs.testing).find((t) => /test files in the repository/.test(t));
    if (testLine) assert.equal(Number(testLine.match(/^(\d+)/)[1]), ev.tests.length, `${name}: test count matches evidence`);
    assert.ok(!JSON.stringify(cs).includes('—'), `${name}: no em dashes`);
  }
});
