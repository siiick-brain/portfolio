//   --edit   change already included repos     --reset  ask about every repo again
// CI has no TTY, so it only validates selection.json there.
import { readFile, writeFile } from 'node:fs/promises';
import readline from 'node:readline';
import { writeNeedsInput } from './lib/needs-input.mjs';

const DATA = new URL('../src/data/', import.meta.url);
const SEL = new URL('selection.json', DATA);
const args = new Set(process.argv.slice(2));
const raw = JSON.parse(await readFile(new URL('repos.raw.json', DATA), 'utf8'));
let selection = JSON.parse(await readFile(SEL, 'utf8').catch(() => '{}'));
if (args.has('--reset')) selection = {};

const ci = process.env.CI === 'true' || !process.stdin.isTTY;
if (ci) {
  const { loadSelection } = await import('./lib/selection.mjs');
  await loadSelection();
  const undecided = raw.repos.filter((r) => !selection[r.name]).map((r) => r.name);
  if (undecided.length) console.log(`select: ${undecided.length} undecided repo(s) not published: ${undecided.join(', ')}`);
  await writeNeedsInput().catch(() => {});
  process.exit(0);
}

async function evidenceLine(repo) {
  const ev = JSON.parse(await readFile(new URL(`evidence/${repo.name}.json`, DATA), 'utf8').catch(() => 'null'));
  if (!ev) return 'evidence: run npm run enrich after selecting';
  const yes = (b, l) => (b ? l : `no ${l}`);
  return [yes(ev.readme, 'README'), yes(ev.tests?.length, 'tests'), yes(ev.workflows?.length, 'CI'), yes(ev.docker?.length, 'Docker'), yes(ev.license, 'license')].join(', ');
}

const editing = args.has('--edit');
const pool = raw.repos.filter((r) => (editing ? selection[r.name]?.included : !selection[r.name]));
if (!pool.length) { console.log(editing ? 'select: no included repos to edit.' : 'select: nothing undecided. Use --edit or --reset.'); process.exit(0); }

const lines = await Promise.all(pool.map(evidenceLine));
const ticked = new Set(editing ? pool.map((r) => r.name) : []);
let cursor = 0;
const { stdin, stdout } = process;

function draw() {
  stdout.write('\x1b[2J\x1b[H');
  stdout.write('Tick the repos to publish. Arrows move, space ticks, a = all, n = none, enter confirms.\n\n');
  pool.forEach((r, i) => {
    const mark = ticked.has(r.name) ? '[x]' : '[ ]';
    const ptr = i === cursor ? '>' : ' ';
    stdout.write(`${ptr} ${mark} ${r.name}  (${r.language ?? 'n/a'}, pushed ${r.pushed_at.slice(0, 10)})\n      ${r.description || 'no description'}\n      ${lines[i]}\n`);
  });
}

await new Promise((done) => {
  readline.emitKeypressEvents(stdin);
  stdin.setRawMode(true);
  draw();
  stdin.on('keypress', (_, key) => {
    if (key.ctrl && key.name === 'c') process.exit(130);
    if (key.name === 'up') cursor = (cursor - 1 + pool.length) % pool.length;
    else if (key.name === 'down') cursor = (cursor + 1) % pool.length;
    else if (key.name === 'space') ticked.has(pool[cursor].name) ? ticked.delete(pool[cursor].name) : ticked.add(pool[cursor].name);
    else if (key.name === 'a') pool.forEach((r) => ticked.add(r.name));
    else if (key.name === 'n') ticked.clear();
    else if (key.name === 'return') { stdin.setRawMode(false); stdin.removeAllListeners('keypress'); return done(); }
    draw();
  });
});

const rl = readline.createInterface({ input: stdin, output: stdout });
const ask = (q, opts, def) => new Promise((res) => rl.question(`${q} [${opts.join('/')}] (${def}): `, (a) => res(opts.includes(a.trim()) ? a.trim() : def)));
const today = new Date().toISOString().slice(0, 10);
let order = Math.max(0, ...Object.values(selection).map((s) => s.order ?? 0));

for (const r of pool) {
  if (!ticked.has(r.name)) { selection[r.name] = { included: false, decidedAt: today }; continue; }
  const prev = selection[r.name] ?? {};
  console.log(`\n${r.name}`);
  const status = await ask('  status', ['complete', 'in-progress', 'learning'], prev.status ?? 'complete');
  const source = await ask('  source', ['personal', 'coursework', 'work'], prev.source ?? 'personal');
  const featured = (await ask('  featured', ['yes', 'no'], prev.featured ? 'yes' : 'no')) === 'yes';
  selection[r.name] = { included: true, status, source, featured, order: prev.order ?? ++order, decidedAt: today };
}
rl.close();
await writeFile(SEL, JSON.stringify(selection, null, 2) + '\n');
console.log(`\nselect: saved src/data/selection.json. Commit it so CI knows what to publish.`);
await writeNeedsInput().catch(() => {});
