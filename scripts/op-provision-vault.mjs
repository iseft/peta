// Creates a deployment vault and an empty item for every secret listed in
// deployment/env/<vault>.env, then reports which items still have no value.
//
//   node scripts/op-provision-vault.mjs <vault>
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnvFile } from './op-run.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// Deployment vaults live in the business account only.
const ACCOUNT = 'istvanfabian.1password.eu';

const op = (...args) =>
  execFileSync('op', [...args, '--account', ACCOUNT], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

const vault = process.argv[2];
if (!vault) {
  console.error('usage: node scripts/op-provision-vault.mjs <vault>');
  process.exit(1);
}

const { secrets } = parseEnvFile(readFileSync(join(ROOT, 'deployment', 'env', `${vault}.env`), 'utf8'), vault);
const items = new Set([...secrets.values()].map((reference) => reference.split('/')[3]));

try {
  op('vault', 'get', vault);
} catch {
  op('vault', 'create', vault);
  console.log(`created vault ${vault}`);
}

const existing = new Set(JSON.parse(op('item', 'list', '--vault', vault, '--format', 'json')).map((item) => item.title));
for (const title of [...items].filter((title) => !existing.has(title)).sort()) {
  op('item', 'create', '--vault', vault, '--category', 'API Credential', '--title', title);
  console.log(`created item ${title}`);
}

const empty = [...items].sort().filter((title) => {
  try {
    return op('read', `op://${vault}/${title}/credential`).trim() === '';
  } catch {
    return true;
  }
});
console.log(
  empty.length === 0
    ? `${vault}: all ${items.size} secrets have a value`
    : `${vault}: ${empty.length} of ${items.size} still empty:\n  ${empty.join('\n  ')}`,
);
