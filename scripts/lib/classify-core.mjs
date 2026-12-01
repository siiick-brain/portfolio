// Topics count double and the name or description 1.5x, because README text is noisy.

const norm = (s) => (s ?? '').toLowerCase();
const has = (text, kw) => new RegExp(`(^|[^a-z0-9])${kw.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}([^a-z0-9]|$)`).test(text);

/**
 * @param {{name:string, description?:string, topics?:string[], language?:string|null}} repo
 * @param {{readme?:string}|null} evidence
 * @param {{threshold:number, categories:Record<string,{label:string, keywords:Record<string,number>}>, fallback:{id:string}}} taxonomy
 */
export function classify(repo, evidence, taxonomy) {
  const topics = (repo.topics ?? []).map(norm).join(' ').replace(/-/g, ' ');
  const head = norm(`${repo.name.replace(/[-_]/g, ' ')} ${repo.description} ${repo.language ?? ''}`);
  const body = norm(evidence?.readme).slice(0, 6000);
  const scores = {};
  for (const [id, cat] of Object.entries(taxonomy.categories)) {
    let s = 0;
    for (const [kw, w] of Object.entries(cat.keywords)) {
      const k = norm(kw);
      if (has(topics, k) || has(topics, k.replace(/-/g, ' '))) s += w * 2;
      else if (has(head, k)) s += w * 1.5;
      else if (has(body, k)) s += w;
    }
    scores[id] = s;
  }
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const [top, topScore] = ranked[0];
  if (topScore < taxonomy.threshold) return { primary: taxonomy.fallback.id, tags: [], scores, confidence: 0 };
  const tags = ranked.slice(1).filter(([, s]) => s >= Math.max(taxonomy.threshold, topScore * 0.45)).slice(0, 2).map(([id]) => id);
  return { primary: top, tags, scores, confidence: Math.min(1, topScore / 20) };
}
