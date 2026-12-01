// On an API error the previous file is kept, so a rate limit never empties the site.
import { readFile, writeFile } from 'node:fs/promises';
import site from '../src/data/site.json' with { type: 'json' };

const OUT = new URL('../src/data/repos.raw.json', import.meta.url);
const user = site.githubUser;
const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'atelier-portfolio-sync' };
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

async function main() {
  const repos = [];
  for (let page = 1; page < 20; page++) {
    const res = await fetch(`https://api.github.com/users/${user}/repos?per_page=100&type=owner&page=${page}`, { headers });
    if (!res.ok) throw new Error(`GitHub API ${res.status} ${res.statusText}`);
    const batch = await res.json();
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  const keep = repos
    .filter((r) => !r.private && !r.fork && !r.archived)
    .map((r) => ({
      name: r.name,
      description: r.description ?? '',
      language: r.language ?? null,
      topics: r.topics ?? [],
      html_url: r.html_url,
      homepage: r.homepage || null,
      default_branch: r.default_branch,
      created_at: r.created_at,
      pushed_at: r.pushed_at,
      stargazers_count: r.stargazers_count,
      license: r.license?.spdx_id ?? null,
    }))
    .sort((a, b) => b.pushed_at.localeCompare(a.pushed_at));
  await writeFile(OUT, JSON.stringify({ user, fetchedAt: new Date().toISOString(), repos: keep }, null, 2) + '\n');
  console.log(`sync: ${keep.length} public repos written to src/data/repos.raw.json`);
}

main().catch(async (err) => {
  const prev = await readFile(OUT, 'utf8').catch(() => null);
  console.warn(`sync: ${err.message}. ${prev ? 'Kept the previous repos.raw.json.' : 'No previous file exists.'}`);
  process.exit(prev ? 0 : 1);
});
