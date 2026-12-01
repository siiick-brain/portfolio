const PHRASES = [
  [/\b(leverag(e|es|ed|ing))\b/gi, (m) => m.replace(/leverag/i, 'us')],
  [/\bseamless(ly)?\b/gi, ''],
  [/\brobust\b/gi, 'solid'],
  [/\bcutting[- ]edge\b/gi, 'current'],
  [/\bstate[- ]of[- ]the[- ]art\b/gi, 'current'],
  [/\bdelve(s|d)? into\b/gi, 'look$1 at'],
  [/\bin today's [a-z ]+ (world|landscape),?\s*/gi, ''],
  [/\bit'?s worth noting that\s*/gi, ''],
  [/\bplays a (crucial|pivotal|key) role in\b/gi, 'matters for'],
  [/\b(empower|empowers|empowering)\b/gi, 'help'],
  [/\bunlock(s|ing)?\b/gi, 'enable$1'],
  [/\bshowcas(e|es|ing)\b/gi, 'show$1'],
];

export function plainStyle(text) {
  if (typeof text !== 'string') return text;
  let t = text
    .replace(/\s+—\s+/g, ', ')
    .replace(/—/g, ', ')
    .replace(/\s+–\s+/g, ', ')
    .replace(/(\d)\s*–\s*(\d)/g, '$1 to $2')
    .replace(/–/g, '-');
  for (const [re, rep] of PHRASES) t = t.replace(re, rep);
  return t.replace(/ {2,}/g, ' ').replace(/ ,/g, ',').replace(/,\s*,/g, ',').trim();
}

/** Apply plainStyle to every string inside a JSON-like value. */
export function plainStyleDeep(v) {
  if (typeof v === 'string') return plainStyle(v);
  if (Array.isArray(v)) return v.map(plainStyleDeep);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'code' || k === 'mermaid' || k === 'url' || k === 'file' ? x : plainStyleDeep(x)]));
  return v;
}
