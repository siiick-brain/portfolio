// Returns file, line and rule only. The value is never returned or printed.
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { walk } from './repo-local.mjs';

export const RULES = [
  ['aws-access-key', /\b(AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['aws-secret-key', /aws_secret_access_key\s*[:=]\s*['"]?[A-Za-z0-9/+=]{40}\b/i],
  ['github-token', /\b(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/],
  ['anthropic-key', /\bsk-ant-[A-Za-z0-9_-]{20,}/],
  ['openai-key', /\bsk-(proj-)?[A-Za-z0-9]{32,}\b/],
  ['slack-token', /\bxox[baprs]-[A-Za-z0-9-]{10,}/],
  ['slack-webhook', /https:\/\/hooks\.slack\.com\/services\/T[A-Z0-9]+\/B[A-Z0-9]+\/[A-Za-z0-9]+/],
  ['google-api-key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['private-key', /-----BEGIN (RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY( BLOCK)?-----/],
  ['azure-storage-key', /AccountKey=[A-Za-z0-9+/=]{80,}/],
];

const SENSITIVE_NAMES = [
  [/(^|\/)\.env(\.[a-z0-9_-]+)?$/i, 'env-file', (f) => !/\.(example|sample|template|dist)$/i.test(f)],
  [/(^|\/)id_(rsa|dsa|ecdsa|ed25519)$/i, 'ssh-private-key-file', () => true],
  [/(^|\/)credentials(\.json)?$/i, 'credentials-file', () => true],
  [/\.(pfx|p12|keystore|jks)$/i, 'keystore-file', () => true],
];

// Known documentation placeholders are not real secrets.
const ALLOW = [/AKIAIOSFODNN7EXAMPLE/, /wJalrXUtnFEMI\/K7MDENG\/bPxRfiCYEXAMPLEKEY/];
const TEXT = /\.(env|ya?ml|json|toml|ini|cfg|conf|py|js|ts|mjs|cjs|tf|tfvars|hcl|sh|ps1|psm1|rb|go|rs|java|kt|cs|cpp|c|h|hpp|md|txt|properties|xml|pem|key)$|(^|\/)(\.env[^/]*|Dockerfile|Makefile)$/i;

export async function scanSecrets(dir) {
  const hits = [];
  for (const f of await walk(dir)) {
    for (const [re, rule, applies] of SENSITIVE_NAMES) if (re.test(f) && applies(f)) hits.push({ file: f, line: 0, rule });
    if (!TEXT.test(f)) continue;
    const s = await stat(join(dir, f)).catch(() => null);
    if (!s || s.size > 512 * 1024) continue;
    const lines = (await readFile(join(dir, f), 'utf8')).split('\n');
    lines.forEach((line, i) => {
      if (ALLOW.some((a) => a.test(line))) return;
      for (const [rule, re] of RULES) if (re.test(line)) hits.push({ file: f, line: i + 1, rule });
    });
  }
  return hits;
}
