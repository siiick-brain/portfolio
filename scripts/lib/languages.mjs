// GitHub's linguist isn't available offline, so this is a rough byte share by extension.
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { walk } from './repo-local.mjs';

const EXT = { py: 'Python', ps1: 'PowerShell', psm1: 'PowerShell', sh: 'Shell', tf: 'HCL', hcl: 'HCL', go: 'Go', rs: 'Rust', js: 'JavaScript', mjs: 'JavaScript', ts: 'TypeScript', cpp: 'C++', cc: 'C++', hpp: 'C++', c: 'C', h: 'C', rego: 'Open Policy Agent', sql: 'SQL', html: 'HTML', css: 'CSS', dart: 'Dart', java: 'Java', cs: 'C#' };

export async function localLanguages(dir) {
  const out = {};
  for (const f of await walk(dir)) {
    if (f.split('/').some((p) => p.startsWith('.'))) continue;
    const lang = EXT[f.split('.').pop()?.toLowerCase()];
    if (/(^|\/)Dockerfile$/.test(f)) out.Dockerfile = (out.Dockerfile ?? 0) + (await stat(join(dir, f))).size;
    if (lang) out[lang] = (out[lang] ?? 0) + (await stat(join(dir, f))).size;
  }
  return out;
}
