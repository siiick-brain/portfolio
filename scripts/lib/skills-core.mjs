
const FILE_SIGNALS = [
  [/(^|\/)Dockerfile$/i, 'dockerfile'],
  [/(^|\/)(docker-)?compose\.ya?ml$/i, 'docker-compose'],
  [/^\.github\/workflows\/.+\.ya?ml$/i, 'github-actions'],
  [/\.tf$/i, 'terraform'],
  [/(^|\/)terragrunt\.hcl$/i, 'terragrunt'],
  [/(^|\/)Chart\.yaml$/i, 'helm'],
  [/\.rego$/i, 'opa'],
  [/(^|\/)(playbook|site)\.ya?ml$|(^|\/)ansible\//i, 'ansible'],
  [/\.sql$/i, 'sql'],
  [/(^|\/)(test_[^/]+\.py|[^/]+_test\.py|[^/]+\.test\.[jt]s)$|(^|\/)tests?\//i, 'pytest'],
  [/(^|\/)CMakeLists\.txt$/i, 'cmake'],
  [/(^|\/)platformio\.ini$/i, 'firmware'],
  [/\.(v|sv)$/i, 'verilog'],
  [/\.kicad_pcb$/i, 'kicad'],
  [/\.asm$/i, 'assembly'],
  [/(^|\/)k8s\/|(^|\/)kustomization\.ya?ml$/i, 'kubernetes'],
];

const LANG_SIGNALS = { Python: 'python', 'C++': 'c++', C: 'c', Rust: 'rust', Go: 'go', TypeScript: 'typescript', JavaScript: 'javascript', Dart: 'dart', Shell: 'bash', PowerShell: 'powershell', HCL: 'hcl', Assembly: 'assembly', Verilog: 'verilog' };

/**
 * @param {Array<{repo:{name:string, topics?:string[], pushed_at:string, created_at?:string}, evidence:any}>} items included repos only
 * @param {{signals:Record<string,{skill:string, area:string, also?:{skill:string, area:string}[]}>}} skillMap
 */
export function detectSkills(items, skillMap) {
  const skills = new Map();
  const add = (signal, repoItem, where) => {
    const def = skillMap.signals[signal];
    if (!def) return;
    for (const extra of def.also ?? []) credit(extra, repoItem, where);
    credit(def, repoItem, where);
  };
  const credit = (def, repoItem, where) => {
    let s = skills.get(def.skill);
    if (!s) skills.set(def.skill, (s = { name: def.skill, area: def.area, repos: {}, firstUse: null, lastUse: null }));
    const r = (s.repos[repoItem.repo.name] ??= []);
    if (r.length < 5 && !r.includes(where)) r.push(where);
    const first = repoItem.repo.created_at ?? repoItem.repo.pushed_at;
    if (!s.firstUse || first < s.firstUse) s.firstUse = first;
    if (!s.lastUse || repoItem.repo.pushed_at > s.lastUse) s.lastUse = repoItem.repo.pushed_at;
  };

  for (const item of items) {
    const ev = item.evidence ?? {};
    if (ev.empty) continue; // an empty repository proves nothing
    for (const [lang, share] of Object.entries(ev.languages ?? {})) {
      if (LANG_SIGNALS[lang] && share >= 3) add(LANG_SIGNALS[lang], item, `languages: ${lang} ${share}%`);
    }
    for (const t of item.repo.topics ?? []) add(t.toLowerCase(), item, `topic: ${t}`);
    for (const f of ev.files ?? []) {
      for (const [re, sig] of FILE_SIGNALS) if (re.test(f)) add(sig, item, f);
    }
    const readme = (ev.readme ?? '').toLowerCase();
    for (const sig of Object.keys(skillMap.signals)) {
      if (sig.length < 3 || ['python', 'go', 'c', 'c++', 'cpp', 'shell', 'bash', 'google', 'kind', 'delta', 'vault'].includes(sig)) continue;
      // Hardware claims need a topic, file or manifest, not just a README mention.
      if (skillMap.signals[sig].area === 'hardware') continue;
      const re = new RegExp(`(^|[^a-z0-9])${sig.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`);
      if (re.test(readme)) add(sig, item, 'README.md');
    }
  }

  const max = Math.max(1, ...[...skills.values()].map((s) => Object.keys(s.repos).length));
  return [...skills.values()]
    .map((s) => ({ ...s, projectCount: Object.keys(s.repos).length, strength: Object.keys(s.repos).length / max }))
    .sort((a, b) => b.projectCount - a.projectCount || a.name.localeCompare(b.name));
}
