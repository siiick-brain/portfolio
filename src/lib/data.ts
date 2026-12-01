// Only repos with included: true ever leave this file.
import site from '../data/site.json';
import selectionJson from '../data/selection.json';
import overridesJson from '../data/overrides.json';
import taxonomy from '../data/taxonomy.json';
import skillMap from '../data/skill-map.json';
import rawJson from '../data/repos.raw.json';
import { classify } from '../../scripts/lib/classify-core.mjs';
import { detectSkills } from '../../scripts/lib/skills-core.mjs';

type Status = 'complete' | 'in-progress' | 'learning';
type Sel = { included: boolean; status?: Status; source?: string; featured?: boolean; order?: number };
type Raw = { name: string; description: string; language: string | null; topics: string[]; html_url: string; homepage: string | null; default_branch: string; created_at: string; pushed_at: string };

const evidenceFiles = import.meta.glob('../data/evidence/*.json', { eager: true, import: 'default' }) as Record<string, any>;
const caseFiles = import.meta.glob('../data/casestudies/*.json', { eager: true, import: 'default' }) as Record<string, any>;
const generated = import.meta.glob('../data/{classification,skills.generated}.json', { eager: true, import: 'default' }) as Record<string, any>;
const byName = (files: Record<string, any>) => Object.fromEntries(Object.entries(files).map(([p, v]) => [p.split('/').pop()!.replace('.json', ''), v]));
const evidence = byName(evidenceFiles);
const cases = byName(caseFiles);
const classification: Record<string, { primary: string; tags: string[] }> | undefined = generated['../data/classification.json'];
const skillsGenerated = generated['../data/skills.generated.json'];

const selection = selectionJson as Record<string, Sel>;
const overrides = overridesJson as Record<string, any>;
const raw = rawJson as { user: string; repos: Raw[] };

const STATUS_RANK: Record<Status, number> = { complete: 1, 'in-progress': 2, learning: 3 };
export const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const prettify = (name: string) => name.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const NEEDS = /^(needs input|not measured yet)$/i;
export const isGap = (v: unknown) => typeof v === 'string' && NEEDS.test(v.trim());

function buildWork(repo: Raw) {
  const sel = selection[repo.name] as Required<Sel>;
  const ov = overrides[repo.name] ?? {};
  const ev = evidence[repo.name] ?? null;
  const cs = cases[repo.name] ?? null;
  const cls = ov.category ? { primary: ov.category, tags: ov.tags ?? [] } : classification?.[repo.name] ?? classify(repo, ev, taxonomy as any);
  const languages = Object.entries((ev?.languages ?? {}) as Record<string, number>).filter(([, v]) => v >= 3).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const first = ev?.commits?.first ?? repo.created_at;
  const last = ev?.commits?.last ?? repo.pushed_at;
  const y1 = new Date(first).getFullYear(), y2 = new Date(last).getFullYear();
  return {
    name: repo.name,
    slug: slugify(repo.name),
    title: (ov.title ?? prettify(repo.name)) as string,
    tldr: (ov.summary ?? (cs?.tldr && !isGap(cs.tldr) ? cs.tldr : repo.description || 'Summary needs input.')) as string,
    status: sel.status as Status,
    source: sel.source,
    featured: Boolean(ov.featured ?? sel.featured),
    order: (ov.order ?? sel.order ?? 999) as number,
    category: cls.primary as string,
    tags: (cls.tags ?? []) as string[],
    languages,
    year: y1 === y2 ? String(y2) : `${y1} to ${y2}`,
    url: ev?.localOnly ? null : repo.html_url,
    homepage: repo.homepage,
    localOnly: Boolean(ev?.localOnly),
    empty: !ev || Boolean(ev.empty),
    image: (ov.image ?? null) as string | null,
    evidence: ev,
    caseStudy: cs,
    skills: [] as string[],
  };
}
export type Work = ReturnType<typeof buildWork>;

const included = raw.repos.filter((r) => selection[r.name]?.included === true);
export const works: Work[] = included.map(buildWork).sort((a, b) =>
  Number(b.featured) - Number(a.featured) || STATUS_RANK[a.status] - STATUS_RANK[b.status] || a.order - b.order);

export type Skill = { name: string; area: string; repos: Record<string, string[]>; projectCount: number; strength: number; firstUse: string; lastUse: string; slug: string };
const base: any[] = skillsGenerated?.skills ?? detectSkills(works.filter((w) => !w.empty).map((w) => ({ repo: included.find((r) => r.name === w.name)!, evidence: w.evidence })), skillMap as any);
const detected = base
  .map((s) => ({ ...s, repos: Object.fromEntries(Object.entries(s.repos as Record<string, string[]>).filter(([n]) => selection[n]?.included === true)) }))
  .map((s) => ({ ...s, projectCount: Object.keys(s.repos).length }))
  .filter((s) => s.projectCount > 0);
const maxCount = Math.max(1, ...detected.map((s) => s.projectCount));
export const skills: Skill[] = detected.map((s) => ({ ...s, strength: s.projectCount / maxCount, slug: slugify(s.name) }));
// Mocked integrations and office tools are real but pad the toolbox.
const TOOLBOX_HIDE = new Set(['Slack integrations', 'Jira', 'Excel automation']);
export const toolboxSkills: Skill[] = skills.filter((s) => !TOOLBOX_HIDE.has(s.name));
for (const w of works) w.skills = skills.filter((s) => s.repos[w.name]).map((s) => s.name);

export const catLabel = (id: string): string => (taxonomy.categories as any)[id]?.label ?? taxonomy.fallback.label;

export { site };

import mediaJson from '../data/media.json';
import type { ImageMetadata } from 'astro';
const mediaFiles = import.meta.glob<{ default: ImageMetadata }>('../assets/work/*/*.{png,jpg,jpeg,gif,webp,svg}', { eager: true });
export type Shot = { image: ImageMetadata; caption: string; file: string };
const media = mediaJson as unknown as Record<string, { src: string; caption: string }[]>;
export function shotsFor(name: string): Shot[] {
  return (media[name] ?? []).flatMap((m) => {
    const file = m.src.split('/').pop()!;
    const mod = mediaFiles[`../assets/work/${name}/${file}`];
    return mod ? [{ image: mod.default, caption: m.caption, file }] : [];
  });
}

const GROUPS = [
  { id: 'cloud', label: 'Cloud & DevSecOps', cats: ['cloud', 'devsecops', 'devops'] },
  { id: 'security', label: 'Security & SOC', cats: ['security'] },
  { id: 'data', label: 'Data', cats: ['data'] },
] as const;
export const groupsFor = (w: Work) => GROUPS.filter((g) => [w.category, ...w.tags].some((c) => (g.cats as readonly string[]).includes(c))).map((g) => g.id);

export const nowBuilding = works.filter((w) => w.status === 'in-progress' || w.localOnly);

import pitchesJson from '../data/pitches.json';
export type Pitch = { hook: string; problem: string; built: string[]; proves: string[]; results: { value: string; label: string }[]; limits: string; roles: string[]; stack?: string[]; opening?: string; ask?: { q: string; a: string }[] };
const pitches = pitchesJson as unknown as Record<string, Pitch>;
export const pitchFor = (name: string): Pitch | null => pitches[name] ?? null;
