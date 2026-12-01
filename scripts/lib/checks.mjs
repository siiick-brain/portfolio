// In-progress work is not penalised for missing releases.

const CONVENTIONAL = /^(feat|fix|docs|test|tests|chore|refactor|perf|ci|build|style|revert)(\(.+\))?!?: .{6,}/;

export function readmeChecks(ev, status) {
  if (!ev || ev.empty) return { score: 0, label: 'no evidence', items: [], fixes: ['Push the code to GitHub so evidence can be collected.'] };
  const readme = ev.readme ?? '';
  const firstPara = readme.split('\n').filter((l) => l.trim() && !/^(#|!\[|\[!\[|<|```|>)/.test(l.trim()))[0] ?? '';
  const daysSince = ev.commits?.last ? (Date.now() - new Date(ev.commits.last)) / 864e5 : 9999;
  const msgs = ev.commits?.recent ?? [];
  const msgQuality = msgs.length ? msgs.filter((c) => CONVENTIONAL.test(c.message) || c.message.split(' ').length >= 4).length / msgs.length : 0;
  const hasResultsSection = /^#{1,3} .*(results?|benchmark|measure|evidence|performance)/im.test(readme);
  const numbersInResults = hasResultsSection && /\d/.test(readme.split(/^#{1,3} .*(results?|benchmark|measure|evidence|performance).*$/im)[2]?.slice(0, 2000) ?? '');

  const items = [
    { id: 'purpose', label: 'Clear purpose in the first README paragraph', weight: 12, pass: firstPara.split(' ').length >= 8, fix: 'Open the README with one sentence on what the project does and for whom.', cost: 1 },
    { id: 'setup', label: 'Setup instructions', weight: 10, pass: /^#{1,3} .*(quick ?start|getting started|setup|install|usage|run|how to)/im.test(readme) && /```/.test(readme), fix: 'Add a "Quick start" section with copy-paste commands.', cost: 1 },
    { id: 'demo', label: 'Screenshots or demo', weight: 8, pass: /!\[[^\]]*\]\(/.test(readme) || Boolean(ev.homepage), fix: 'Add a screenshot or short GIF near the top of the README.', cost: 2 },
    { id: 'diagram', label: 'Architecture diagram', weight: 8, pass: (ev.mermaid?.length ?? 0) > 0 || (ev.diagrams?.length ?? 0) > 0, fix: 'Add a mermaid architecture diagram to the README.', cost: 2 },
    { id: 'tests', label: 'Tests', weight: 10, pass: (ev.tests?.length ?? 0) > 0, fix: 'Add a tests/ folder with at least the core path covered.', cost: 3 },
    { id: 'ci', label: 'CI/CD with a passing last run', weight: 10, pass: (ev.workflows?.length ?? 0) > 0 && (ev.localOnly || !ev.ci || ev.ci.conclusion === 'success'), fix: ev.workflows?.length ? 'Fix the failing workflow so the last run is green.' : 'Add a GitHub Actions workflow that runs lint and tests.', cost: 2 },
    { id: 'packaging', label: 'Docker or IaC', weight: 8, pass: (ev.docker?.length ?? 0) > 0 || (ev.iac?.length ?? 0) > 0, fix: 'Add a Dockerfile or compose file so it runs the same everywhere.', cost: 3 },
    { id: 'security', label: 'Security notes', weight: 8, pass: Boolean(ev.securityMd) || /^#{1,3} .*(security|threat model)/im.test(readme), fix: 'Add a SECURITY.md or a "Security" README section.', cost: 1 },
    { id: 'license', label: 'License', weight: 4, pass: Boolean(ev.license), fix: 'Add a LICENSE file (MIT is fine for portfolio work).', cost: 1 },
    { id: 'releases', label: 'Releases or tags', weight: 6, pass: (ev.releases?.length ?? 0) + (ev.tags?.length ?? 0) > 0, fix: 'Tag a v0.1.0 release once the main path works.', cost: 1, skipWhen: status === 'in-progress' },
    { id: 'commits', label: 'Recent, steady commits with clear messages', weight: 8, pass: daysSince < 120 && (ev.commits?.count ?? 0) >= 5 && msgQuality >= 0.6, fix: 'Commit in small steps with descriptive messages.', cost: 2 },
    { id: 'results', label: 'Measured results', weight: 8, pass: numbersInResults, fix: 'Add a "Results" section with at least one real measured number.', cost: 2 },
  ].filter((i) => !i.skipWhen);

  const total = items.reduce((a, i) => a + i.weight, 0);
  const got = items.filter((i) => i.pass).reduce((a, i) => a + i.weight, 0);
  const score = Math.round((got / total) * 100);
  const fixes = items.filter((i) => !i.pass).sort((a, b) => a.cost - b.cost || b.weight - a.weight).map((i) => i.fix);
  return {
    score,
    label: status === 'in-progress' ? 'work in progress' : 'readme score',
    items: items.map(({ id, label, pass, weight }) => ({ id, label, pass, weight })),
    fixes,
  };
}
