import { loadSelection } from './lib/selection.mjs';
try {
  const sel = await loadSelection();
  const n = Object.values(sel).filter((s) => s.included).length;
  if (!n) throw new Error('src/data/selection.json includes no repos. Run `npm run select` and tick at least one.');
  console.log(`check: selection.json is valid (${n} included)`);
} catch (e) {
  console.error(`check: ${e.message}`);
  process.exit(1);
}
