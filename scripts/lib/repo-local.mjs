import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, readdir, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';

const run = promisify(execFile);
export const CLONE_ROOT = process.env.ATELIER_CLONES ?? join(tmpdir(), 'atelier-clones');

const exists = (p) => access(p).then(() => true, () => false);

/** Clone or update a public repo (or a local git folder). Returns the folder, or null when the repo is empty. */
export async function ensureClone(user, name, localPath = null) {
  const dir = join(CLONE_ROOT, localPath ? `${name}--local` : name);
  const url = localPath ?? `https://github.com/${user}/${name}.git`;
  if (await exists(join(dir, '.git'))) {
    await run('git', ['-C', dir, 'fetch', '--quiet', 'origin']).catch(() => {});
    await run('git', ['-C', dir, 'reset', '--quiet', '--hard', 'origin/HEAD']).catch(() => {});
  } else {
    await run('git', ['clone', '--quiet', url, dir]);
  }
  const { stdout } = await run('git', ['-C', dir, 'rev-list', '--all', '--count']).catch(() => ({ stdout: '0' }));
  return Number(stdout.trim()) > 0 ? dir : null;
}

export async function walk(dir, root = dir, out = []) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (['.git', 'node_modules', '.venv', 'venv', '__pycache__', 'dist', 'build', '.terraform'].includes(entry.name)) continue;
    const p = join(dir, entry.name);
    if (entry.isDirectory()) await walk(p, root, out);
    else out.push(relative(root, p).split(sep).join('/'));
  }
  return out;
}

const MANIFESTS = /(^|\/)(package\.json|requirements[^/]*\.txt|pyproject\.toml|go\.mod|Cargo\.toml|pom\.xml|build\.gradle|CMakeLists\.txt|platformio\.ini|[^/]+\.csproj|vcpkg\.json|conanfile\.txt)$/i;

async function git(dir, args) {
  const { stdout } = await run('git', ['-C', dir, ...args], { maxBuffer: 20 * 1024 * 1024 });
  return stdout.trim();
}

export async function collectLocal(dir) {
  const files = await walk(dir);
  const read = async (f) => readFile(join(dir, f), 'utf8').catch(() => '');
  const readmeFile = files.find((f) => /^readme(\.md|\.rst|\.txt)?$/i.test(f));
  const readme = readmeFile ? (await read(readmeFile)).replace(/\r\n?/g, '\n') : '';

  const manifests = {};
  for (const f of files.filter((f) => MANIFESTS.test(f) && f.split('/').length <= 3).slice(0, 12)) {
    const text = await read(f);
    if (text.length < 60000) manifests[f] = text;
  }

  const log = await git(dir, ['log', '--format=%H%x09%aI%x09%s']).catch(() => '');
  const commits = log ? log.split('\n').map((l) => { const [sha, date, ...msg] = l.split('\t'); return { sha: sha.slice(0, 7), date, message: msg.join('\t') }; }) : [];
  const first = commits.at(-1)?.date ?? null;
  const last = commits[0]?.date ?? null;
  const weeks = first && last ? Math.max(1, (new Date(last) - new Date(first)) / (7 * 864e5)) : 1;
  const activeWeeks = new Set(commits.map((c) => { const d = new Date(c.date); return `${d.getUTCFullYear()}-${Math.floor((d - new Date(Date.UTC(d.getUTCFullYear(), 0, 1))) / (7 * 864e5))}`; })).size;

  const workflows = files.filter((f) => /^\.github\/workflows\/.+\.ya?ml$/i.test(f));
  const tests = files.filter((f) => /(^|\/)(tests?|__tests__|spec)\/|(^|\/)(test_[^/]+\.py|[^/]+_test\.(py|go|cpp)|[^/]+\.(test|spec)\.[jt]sx?)$/i.test(f));
  const todo = [...readme.matchAll(/^\s*[-*] \[( |x|X)\] (.+)$/gm)].map((m) => ({ done: m[1] !== ' ', text: m[2].trim() }));
  const roadmapSection = sectionText(readme, /(roadmap|todo|to do|next steps|planned|future work|status)/i);

  const securityFile = files.find((f) => /(^|\/)SECURITY\.md$/i.test(f));
  return {
    readme,
    readmeFile: readmeFile ?? null,
    headings: readme.split('\n').filter((l) => /^#{1,3} /.test(l)).map((l) => l.replace(/^#+ /, '').trim()),
    files: files.filter((f) => f.split('/').length <= 3).slice(0, 1500),
    fileCount: files.length,
    manifests,
    tests,
    workflows,
    docker: files.filter((f) => /(^|\/)(Dockerfile[^/]*|(docker-)?compose[^/]*\.ya?ml)$/i.test(f)),
    iac: files.filter((f) => /\.tf$|(^|\/)terragrunt\.hcl$|(^|\/)Chart\.yaml$|(^|\/)(playbook|site)[^/]*\.ya?ml$|(^|\/)ansible\/|\.rego$/i.test(f)).slice(0, 60),
    docs: files.filter((f) => /^docs\//i.test(f)).slice(0, 60),
    diagrams: files.filter((f) => /\.(mmd|drawio|puml|excalidraw)$|diagram[^/]*\.(png|svg)$|architecture[^/]*\.(png|svg)$/i.test(f)),
    screenshots: files.filter((f) => /\.(png|jpe?g|gif|webp)$/i.test(f) && !/(^|\/)(node_modules|fixtures?)\//i.test(f)).slice(0, 20),
    mermaid: [...readme.matchAll(/```mermaid\s*\n([\s\S]*?)```/g)].map((m) => m[1].trim()),
    license: files.some((f) => /^(LICENSE|LICENCE|COPYING)(\.\w+)?$/i.test(f)),
    securityMd: securityFile ? (await read(securityFile)).slice(0, 4000) : null,
    todo,
    roadmapSection,
    commits: {
      count: commits.length,
      first,
      last,
      perWeek: Math.round((commits.length / weeks) * 10) / 10,
      activeWeeks,
      recent: commits.slice(0, 30),
    },
  };
}

/** Return the body of the first markdown section whose heading matches. */
export function sectionText(md, re) {
  const lines = md.replace(/\r\n?/g, '\n').split('\n');
  let start = -1, level = 0;
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) fence = !fence; // '#' inside code blocks is not a heading
    const m = fence ? null : /^(#{1,4}) (.+)$/.exec(lines[i]);
    if (!m) continue;
    if (start >= 0 && m[1].length <= level) return lines.slice(start + 1, i).join('\n').trim();
    if (start < 0 && re.test(m[2])) { start = i; level = m[1].length; }
  }
  return start >= 0 ? lines.slice(start + 1).join('\n').trim() : '';
}
