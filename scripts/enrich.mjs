// Clones go to the OS temp folder, never into this repo.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { loadSelection, included } from './lib/selection.mjs';
import { collectLocal, ensureClone } from './lib/repo-local.mjs';
import { scanSecrets } from './lib/secret-scan.mjs';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { localLanguages } from './lib/languages.mjs';

const ROOT = new URL('../src/data/', import.meta.url);
const REPORTS = new URL('../reports/', import.meta.url);
const raw = JSON.parse(await readFile(new URL('repos.raw.json', ROOT), 'utf8'));
const selection = await loadSelection();
const force = process.argv.includes('--force');
const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'atelier-portfolio-enrich' };
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
const user = raw.user;
const localSources = JSON.parse(await readFile(new URL('local-sources.json', ROOT), 'utf8').catch(() => '{}'));

async function gh(path) {
  try {
    const res = await fetch(`https://api.github.com${path}`, { headers });
    if (!res.ok) return { error: res.status };
    return await res.json();
  } catch (e) {
    return { error: e.message };
  }
}

async function remote(name) {
  const [runs, releases, tags, issues, milestones, contributors] = await Promise.all([
    gh(`/repos/${user}/${name}/actions/runs?per_page=1&exclude_pull_requests=true`),
    gh(`/repos/${user}/${name}/releases?per_page=20`),
    gh(`/repos/${user}/${name}/tags?per_page=20`),
    gh(`/repos/${user}/${name}/issues?state=all&per_page=100`),
    gh(`/repos/${user}/${name}/milestones?state=all`),
    gh(`/repos/${user}/${name}/contributors?per_page=20`),
  ]);
  const ok = (x) => x && !x.error;
  const run = ok(runs) ? runs.workflow_runs?.[0] : null;
  const allIssues = ok(issues) ? issues : [];
  return {
    apiAvailable: [runs, releases, tags, issues, milestones, contributors].every(ok),
    ci: run ? { workflow: run.name, status: run.status, conclusion: run.conclusion, at: run.updated_at, url: run.html_url } : null,
    releases: ok(releases) ? releases.map((r) => ({ tag: r.tag_name, name: r.name, at: r.published_at })) : [],
    tags: ok(tags) ? tags.map((t) => t.name) : [],
    issues: allIssues.filter((i) => !i.pull_request).map((i) => ({ number: i.number, title: i.title, state: i.state, url: i.html_url })),
    pulls: allIssues.filter((i) => i.pull_request).length,
    milestones: ok(milestones) ? milestones.map((m) => ({ title: m.title, open: m.open_issues, closed: m.closed_issues, state: m.state })) : [],
    contributors: ok(contributors) ? contributors.map((c) => c.login) : [],
  };
}

await mkdir(new URL('evidence/', ROOT), { recursive: true });
await mkdir(REPORTS, { recursive: true });
const secretReport = {};

for (const repo of raw.repos.filter((r) => included(selection, r.name))) {
  const out = new URL(`evidence/${repo.name}.json`, ROOT);
  const prev = JSON.parse(await readFile(out, 'utf8').catch(() => 'null'));
  if (!force && prev?.pushed_at === repo.pushed_at && prev?.version === 2 && !(prev.empty && localSources[repo.name])) {
    secretReport[repo.name] = prev.secretHits ?? 0;
    console.log(`enrich: ${repo.name} cached`);
    continue;
  }
  try {
    let dir = await ensureClone(user, repo.name);
    let localOnly = false;
    if (!dir && localSources[repo.name]) {
      const local = fileURLToPath(new URL(`../${localSources[repo.name]}`, import.meta.url));
      if (existsSync(join(local, '.git'))) {
        dir = await ensureClone(user, repo.name, local);
        localOnly = Boolean(dir);
        if (dir) console.warn(`enrich: ${repo.name} is empty on GitHub; using committed files from ${localSources[repo.name]}. Push it so the link works.`);
      }
    }
    if (!dir && prev?.localOnly) {
      // CI has no access to the local folder: keep the committed evidence until the repo is pushed.
      secretReport[repo.name] = prev.secretHits ?? 0;
      console.warn(`enrich: ${repo.name} is still empty on GitHub; kept the committed local evidence.`);
      continue;
    }
    if (!dir) {
      await writeFile(out, JSON.stringify({ version: 2, name: repo.name, pushed_at: repo.pushed_at, empty: true, readme: '', headings: [], languages: {}, files: [], fileCount: 0 }, null, 2) + '\n');
      console.warn(`enrich: ${repo.name} is an empty repository on GitHub (nothing pushed).`);
      continue;
    }
    const local = await collectLocal(dir);
    let langs = localOnly ? await localLanguages(dir) : await gh(`/repos/${user}/${repo.name}/languages`);
    if (langs?.error) langs = await localLanguages(dir); // rate limited or offline: measure locally instead
    const total = Object.values(langs?.error ? {} : langs).reduce((a, b) => a + b, 0) || 1;
    const hits = await scanSecrets(dir);
    secretReport[repo.name] = hits.length;
    if (hits.length) {
      await writeFile(new URL(`secrets-${repo.name}.json`, REPORTS), JSON.stringify(hits, null, 2));
    }
    const evidence = {
      version: 2,
      name: repo.name,
      pushed_at: repo.pushed_at,
      topics: repo.topics,
      stars: repo.stargazers_count,
      homepage: repo.homepage,
      languages: langs?.error ? {} : Object.fromEntries(Object.entries(langs).map(([k, v]) => [k, Math.round((v / total) * 1000) / 10])),
      ...local,
      ...(await remote(repo.name)),
      secretHits: hits.length,
      localOnly,
    };
    if (localOnly) Object.assign(evidence, { ci: null, releases: [], tags: [], issues: [], pulls: 0, milestones: [], contributors: [] });
    await writeFile(out, JSON.stringify(evidence, null, 2) + '\n');
    console.log(`enrich: ${repo.name} (${local.fileCount} files, ${local.commits.count} commits${hits.length ? `, ${hits.length} SECRET HITS` : ''})`);
  } catch (err) {
    console.warn(`enrich: ${repo.name} failed (${err.message}); ${prev ? 'kept previous evidence' : 'no evidence yet'}`);
  }
}

await writeFile(new URL('secret-scan.json', REPORTS), JSON.stringify(secretReport, null, 2));
const flagged = Object.entries(secretReport).filter(([, n]) => n > 0);
if (flagged.length) console.warn(`enrich: WARNING possible secrets committed in ${flagged.map(([n]) => n).join(', ')}. Details in reports/ (values are never printed).`);
