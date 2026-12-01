// Small mermaid flowchart parser, so README diagrams render without shipping mermaid.js.

type Node = { id: string; label: string; group: string | null; layer: number; row: number; x: number; y: number };
type Edge = { from: string; to: string; label: string };
export type Diagram = { nodes: Node[]; edges: Edge[]; groups: { id: string; label: string }[]; width: number; height: number; vertical: boolean };

const NODE = /([A-Za-z0-9_]+)\s*(\[\[|\[\(|\[\/|\[|\(\(|\(|\{\{|\{|>)\s*"?([^\]\)\}"]*?)"?\s*(\]\]|\)\]|\/\]|\]|\)\)|\)|\}\}|\})/g;
const EDGE = /\s*(-->|---|-\.->|==>|-\.-|--[^->]*-->|==[^=>]*==>|--o|--x)\s*(\|[^|]*\|)?\s*/;

const cleanLabel = (s: string) => s.replace(/<br\s*\/?>/gi, ' / ').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim();

export function parseMermaid(src: string): Diagram | null {
  const lines = src.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('%%') && !/^(classDef|class|style|linkStyle|click)\b/.test(l));
  if (!lines.length || !/^(flowchart|graph)\b/.test(lines[0])) return null;
  const vertical = /\b(TD|TB)\b/.test(lines[0]);
  const nodes = new Map<string, Node>();
  const edges: Edge[] = [];
  const groups: { id: string; label: string }[] = [];
  const stack: string[] = [];

  const touch = (id: string, label?: string) => {
    const n = nodes.get(id);
    if (n) { if (label && n.label === n.id) n.label = cleanLabel(label); return n; }
    const created: Node = { id, label: cleanLabel(label ?? id), group: stack.at(-1) ?? null, layer: 0, row: 0, x: 0, y: 0 };
    nodes.set(id, created);
    return created;
  };

  for (const line of lines.slice(1)) {
    const sg = /^subgraph\s+([A-Za-z0-9_]+)?\s*(\[\s*"?([^"\]]*)"?\s*\])?\s*(.*)$/.exec(line);
    if (sg) {
      const id = sg[1] ?? `g${groups.length}`;
      groups.push({ id, label: cleanLabel(sg[3] ?? sg[4] ?? id).replace(/^"|"$/g, '') || id });
      stack.push(id);
      continue;
    }
    if (line === 'end') { stack.pop(); continue; }
    if (/^direction\b/.test(line)) continue;

    // Declare labelled nodes on this line.
    for (const m of line.matchAll(NODE)) touch(m[1], m[3]);
    // Edges: split the chain on edge operators.
    const plain = line.replace(NODE, '$1');
    const parts = plain.split(EDGE);
    if (parts.length >= 3) {
      // Parts: [lhs, op, label?, rhs, op, label?, rhs ...]
      const chain: { ids: string[]; label: string }[] = [];
      let i = 0;
      chain.push({ ids: parts[0].split('&').map((s) => s.trim()).filter(Boolean), label: '' });
      i = 1;
      while (i < parts.length) {
        const op = parts[i] ?? '';
        const pipe = parts[i + 1];
        const rhs = parts[i + 2] ?? '';
        const inline = /--\s*([^->]+?)\s*-->/.exec(op)?.[1] ?? '';
        chain.push({ ids: rhs.split('&').map((s) => s.trim()).filter(Boolean), label: cleanLabel((pipe ?? '').replace(/\|/g, '') || inline) });
        i += 3;
      }
      for (let k = 1; k < chain.length; k++) {
        for (const a of chain[k - 1].ids) for (const b of chain[k].ids) {
          if (!/^[A-Za-z0-9_]+$/.test(a) || !/^[A-Za-z0-9_]+$/.test(b)) continue;
          touch(a); touch(b);
          edges.push({ from: a, to: b, label: chain[k].label });
        }
      }
    } else if (/^[A-Za-z0-9_]+$/.test(line)) touch(line);
  }
  if (!nodes.size) return null;

  // Longest-path layering (cycles broken by visit order).
  const out = new Map<string, string[]>();
  for (const e of edges) out.set(e.from, [...(out.get(e.from) ?? []), e.to]);
  const indeg = new Map([...nodes.keys()].map((k) => [k, 0]));
  for (const e of edges) indeg.set(e.to, (indeg.get(e.to) ?? 0) + 1);
  const queue = [...nodes.keys()].filter((k) => indeg.get(k) === 0);
  if (!queue.length) queue.push([...nodes.keys()][0]);
  const seen = new Set<string>();
  while (queue.length) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const t of out.get(id) ?? []) {
      const tn = nodes.get(t)!;
      if (!seen.has(t)) tn.layer = Math.max(tn.layer, nodes.get(id)!.layer + 1);
      indeg.set(t, indeg.get(t)! - 1);
      if (indeg.get(t)! <= 0) queue.push(t);
    }
  }
  for (const n of nodes.values()) if (!seen.has(n.id)) n.layer = 0;

  // Rows within a layer, grouped so subgraph members sit together.
  const layers = new Map<number, Node[]>();
  for (const n of nodes.values()) layers.set(n.layer, [...(layers.get(n.layer) ?? []), n]);
  const groupOrder = (g: string | null) => (g ? groups.findIndex((x) => x.id === g) : -1);
  for (const list of layers.values()) list.sort((a, b) => groupOrder(a.group) - groupOrder(b.group)).forEach((n, i) => (n.row = i));

  const NW = 190, NH = 64, GX = 70, GY = 26;
  const maxRows = Math.max(...[...layers.values()].map((l) => l.length));
  const nLayers = layers.size;
  for (const n of nodes.values()) {
    const rowsHere = layers.get(n.layer)!.length;
    const offset = ((maxRows - rowsHere) * (vertical ? NW + GX : NH + GY)) / 2;
    if (vertical) { n.x = 20 + offset + n.row * (NW + GX); n.y = 20 + n.layer * (NH + GX); }
    else { n.x = 20 + n.layer * (NW + GX); n.y = 20 + offset + n.row * (NH + GY); }
  }
  const width = vertical ? 40 + maxRows * (NW + GX) - GX : 40 + nLayers * (NW + GX) - GX;
  const height = vertical ? 40 + nLayers * (NH + GX) - GX : 40 + maxRows * (NH + GY) - GY;
  return { nodes: [...nodes.values()], edges, groups, width, height, vertical };
}

export const NODE_W = 190;
export const NODE_H = 64;

/** Split a label into at most three lines of ~24 chars. */
export function wrap(label: string, max = 24): string[] {
  const words = label.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > max && cur) { lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim();
  }
  if (cur) lines.push(cur);
  return lines.length > 3 ? [...lines.slice(0, 2), lines.slice(2).join(' ').slice(0, max - 1) + '…'] : lines;
}
