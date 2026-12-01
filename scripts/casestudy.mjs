// A gap is written as "needs input" instead of a guess. My notes override generated text.
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { loadIncluded, DATA } from './lib/load.mjs';
import { sectionText } from './lib/repo-local.mjs';
import { readmeChecks } from './lib/checks.mjs';
import { plainStyleDeep } from './lib/style.mjs';

const NEEDS = 'needs input';
const NOT_MEASURED = 'not measured yet';
const { raw, items } = await loadIncluded();
await mkdir(new URL('casestudies/', DATA), { recursive: true });
await mkdir(new URL('notes/', DATA), { recursive: true });
await mkdir(new URL('../reports/', DATA), { recursive: true });

const NOTE_TEMPLATE = `# Notes for {repo}

Write short answers under each prompt. Anything you write here overrides generated text on the site.

## What problem did you hit?

## What did you decide and why?

## What would you change?

## Any real numbers?
`;

const clean = (md) => md
  .replace(/```[\s\S]*?```/g, '')
  .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
  .replace(/\[\s*\]\([^)]*\)/g, '')
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  .replace(/<[^>]+>/g, '')
  .replace(/[*`]/g, '')
  .replace(/(^|[^\w])_([^_\n]+)_(?!\w)/g, '$1$2') // _emphasis_, but keep snake_case identifiers
  .replace(/^\s*>\s?/gm, '')
  .trim();

const BULLET = /^\s*([-*]|\d+\.) /;
const paragraphs = (md) => clean(md).split(/\n\s*\n/).map((p) => p.replace(/\n/g, ' ').trim()).filter((p) => p && !/^#/.test(p) && !/^\|/.test(p) && !BULLET.test(p));
/** Top-level bullet items, with wrapped continuation lines joined back on. */
function bullets(md) {
  const out = [];
  let open = false;
  for (const line of clean(md).split('\n')) {
    if (/^([-*]|\d+\.) /.test(line)) { out.push(line.replace(/^([-*]|\d+\.) /, '').trim()); open = true; }
    else if (open && line.trim() && !BULLET.test(line) && !/^(#|\|)/.test(line.trim())) out[out.length - 1] += ` ${line.trim()}`;
    else open = false;
  }
  return out;
}

function words(s, n) {
  const w = s.split(/\s+/);
  return w.length <= n ? s : w.slice(0, n).join(' ').replace(/[,;:]$/, '') + '...';
}

function firstSentence(p) {
  const m = /^(.+?[.!?])(\s|$)/.exec(p);
  return m ? m[1] : p;
}

const sec = (readme, re) => sectionText(readme, re);

function parseNotes(md) {
  const out = {};
  for (const [key, re] of [['problem', /problem did you hit/i], ['decisions', /decide/i], ['change', /would you change/i], ['numbers', /real numbers/i]]) {
    const t = sectionText(md, re).trim();
    if (t) out[key] = t;
  }
  return out;
}

function fromReadme(item, ev, notes) {
  const r = (ev.readme ?? '').replace(/\r\n?/g, '\n');
  const intro = r.split(/\n#{2,} /)[0].replace(/^# .*\n/, '');
  const introParas = paragraphs(intro);
  const purposeSec = sec(r, /^(the )?(problem|purpose|why|motivation|overview|about)/i);
  const purpose = notes.problem ?? (paragraphs(purposeSec)[0] ?? introParas[0] ?? NEEDS);
  const tldrBase = item.repo.description || introParas[0] || '';
  const tldr = tldrBase ? words(firstSentence(tldrBase), 25) : NEEDS;

  const archSec = sec(r, /\barchitecture\b|^design$|how it works|\bcomponents\b|^pipeline$/i);
  const archBullets = [...bullets(archSec), ...paragraphs(archSec).map(firstSentence)].slice(0, 3);

  const featSec = sec(r, /\bfeatures\b|what it (does|detects|demonstrates)|capabilities|highlights|^scripts$|at a glance/i);
  const features = [...bullets(featSec), ...clean(featSec).split('\n').filter((l) => /^#{3,4} /.test(l)).map((l) => l.replace(/^#+ /, ''))].slice(0, 5);

  const runSec = sec(r, /quick ?start|getting started|setup|install|usage|how to run|running|run it/i);
  const runCode = [...runSec.matchAll(/```[a-z]*\n([\s\S]*?)```/g)].map((m) => m[1].trim()).slice(0, 2);

  const resultsSec = sec(r, /\bresults?\b|\bbenchmarks?\b|\bmeasure|\bperformance\b|\boutcomes?\b|scenario output/i);
  const resultLines = [...bullets(resultsSec), ...resultsSec.split('\n').filter((l) => /^\|/.test(l) && !/^\|\s*-/.test(l)).slice(1).map((l) => l.split('|').map((c) => clean(c)).filter(Boolean).join(': '))]
    .filter((l) => /\d/.test(l)).slice(0, 6);

  const decSec = sec(r, /\bdecisions?\b|trade-?offs?|design choices|why .* (over|instead)/i);
  const secSec = sec(r, /\bsecurity\b|threat model|hardening/i);
  const testSec = sec(r, /\btest(s|ing)?\b|\bquality\b|\bci\b/i);
  const lessonsSec = sec(r, /\blessons?\b|\blearn(ed|ings)?\b|\blimitations?\b|known (issues|gaps)|what i would (change|do differently)|differently|does not demonstrate|retrospective/i);
  const nextSec = ev.roadmapSection || sec(r, /next steps|\broadmap\b|\btodo\b|\bfuture\b/i);

  const languages = Object.entries(ev.languages ?? {}).filter(([, v]) => v >= 3).map(([k]) => k);
  const stack = languages.map((name) => {
    const re = new RegExp(`[^.\\n]*\\b${name.replace(/[+]/g, '\\+')}\\b[^.\\n]*\\b(because|so that|chosen|instead of|rather than)\\b[^.\\n]*\\.`, 'i');
    const why = re.exec(clean(r))?.[0]?.trim();
    return { name, why: why ? words(why, 30) : NEEDS };
  });

  const testing = [];
  if (ev.tests?.length) testing.push(`${ev.tests.length} test files in the repository, for example ${ev.tests.slice(0, 2).join(' and ')}.`);
  if (ev.workflows?.length) testing.push(`CI workflows: ${ev.workflows.map((w) => w.split('/').pop()).join(', ')}.`);
  if (ev.ci) testing.push(`Last CI run (${ev.ci.workflow}): ${ev.ci.conclusion ?? ev.ci.status}.`);
  if (paragraphs(testSec)[0]) testing.push(paragraphs(testSec)[0]);

  const security = [];
  if (paragraphs(secSec)[0]) security.push(paragraphs(secSec)[0]);
  security.push(...bullets(secSec).slice(0, 4));
  if (ev.securityMd) security.push('The repository has a SECURITY.md with a reporting policy.');

  const decisions = notes.decisions ? [notes.decisions] : [...bullets(decSec), ...paragraphs(decSec)].slice(0, 4);
  const lessons = [...(notes.change ? [notes.change] : []), ...bullets(lessonsSec), ...paragraphs(lessonsSec)].slice(0, 4);
  const results = notes.numbers ? [notes.numbers] : resultLines;

  const role = (ev.contributors?.length ?? 1) <= 1 ? 'solo' : 'team';
  const blob = (f) => (ev.localOnly ? null : `https://github.com/${raw.user}/${item.repo.name}/blob/${item.repo.default_branch}/${f}`);
  const readmeUrl = ev.readmeFile ? blob(ev.readmeFile) : null;

  const answer = (list, fallback = NEEDS) => (list.length ? list.join(' ') : fallback);
  const interview = [
    { q: 'Why did you design it this way?', a: answer(decisions.slice(0, 2), archBullets.length ? `From the README: ${archBullets.join(' ')}` : NEEDS) },
    { q: 'What happens when a part of it fails?', a: answer(lessons.filter((l) => /fail|error|retry|recover|crash|down/i.test(l)).slice(0, 1), NEEDS) },
    { q: 'How would this scale to ten times the load or data?', a: NEEDS },
    { q: 'What are the security considerations?', a: answer(security.slice(0, 2)) },
    { q: 'How do you know it works?', a: answer(testing.slice(0, 2)) },
    { q: 'What would you change if you started again?', a: notes.change ?? answer(lessons.slice(0, 1)) },
    { q: `Why ${languages[0] ?? 'this stack'} and not an alternative?`, a: stack[0]?.why ?? NEEDS },
    { q: 'Tell me about a bug you had to debug here.', a: notes.problem && notes.problem !== purpose ? notes.problem : NEEDS },
  ];

  return {
    source: 'readme-template',
    tldr,
    purpose,
    audience: NEEDS,
    role,
    stack,
    architecture: archBullets.length ? archBullets : ev.mermaid?.length ? ['The diagram below is drawn from the mermaid source in the README.'] : [NEEDS],
    mermaid: ev.mermaid?.[0] ?? null,
    features: features.length ? features : [NEEDS],
    howToRun: { code: runCode, demo: item.repo.homepage ?? null },
    results: results.length ? results : [NOT_MEASURED],
    decisions: decisions.length ? decisions : [NEEDS],
    security: security.length ? security : [NEEDS],
    testing: testing.length ? testing : [NEEDS],
    lessons: lessons.length ? lessons : [NEEDS],
    nextSteps: [...new Set([
      ...bullets(nextSec),
      ...(bullets(nextSec).length ? [] : paragraphs(nextSec).map(firstSentence)),
      ...bullets(sec(r, /^planned$|^next$|^future work$/i)),
      ...(ev.todo ?? []).filter((t) => !t.done).map((t) => t.text),
    ])].slice(0, 8),
    interview,
    evidence: {
      readme: readmeUrl,
      tests: ev.tests?.slice(0, 3).map(blob).filter(Boolean) ?? [],
      workflows: ev.workflows?.map(blob).filter(Boolean) ?? [],
      ci: ev.ci?.url ?? null,
      security: ev.securityMd ? blob('SECURITY.md') : null,
    },
  };
}

const fixReport = {};
for (const item of items) {
  const ev = item.evidence;
  const notePath = new URL(`notes/${item.repo.name}.md`, DATA);
  await access(notePath).catch(() => writeFile(notePath, NOTE_TEMPLATE.replace('{repo}', item.repo.name)));
  const notes = parseNotes(await readFile(notePath, 'utf8'));
  const out = new URL(`casestudies/${item.repo.name}.json`, DATA);
  const checks = readmeChecks(ev, item.sel.status);
  fixReport[item.repo.name] = { score: checks.score, fixes: checks.fixes };

  if (!ev || ev.empty) {
    await writeFile(out, JSON.stringify({ name: item.repo.name, empty: true, tldr: NEEDS, checks: { ...checks, fixes: undefined } }, null, 2) + '\n');
    continue;
  }
  const cs = fromReadme(item, ev, notes);
  const final = plainStyleDeep({ name: item.repo.name, pushed_at: item.repo.pushed_at, ...cs, checks: { score: checks.score, label: checks.label, items: checks.items } });
  await writeFile(out, JSON.stringify(final, null, 2) + '\n');
  console.log(`casestudy: ${item.repo.name} (${cs.source}, readiness ${checks.score}/100)`);
}
// The fix list names files with possible secrets, so it stays local.
await writeFile(new URL('../reports/fix-list.json', DATA), JSON.stringify(fixReport, null, 2));
